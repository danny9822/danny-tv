import { fold, type Category, type Channel } from './types';

export type Kind = 'live' | 'vod' | 'series';
/** hide: prikazano je sve osim ids. show: prikazano je samo ids, pa su i nove grupe skrivene. */
export type Filter = { mode: 'hide' | 'show'; ids: string[] };
export type ListPrefs = Partial<Record<Kind, Filter>> & {
  /** redoslijed grupa, npr. "live:12" */
  order?: string[];
  lockedGroups?: string[];
  hiddenChannels?: string[];
  lockedChannels?: string[];
  epgMap?: Record<string, string>;
};
/** on = zaštita je trenutačno aktivna (PIN postoji i nije otključano) */
export type Access = { on: boolean; adult: boolean };

const ADULT = /(^|[^a-z])(xxx|adults?|porno?|erotik\w*|erotic\w*|za odrasle|18\s*\+)([^a-z]|$)/i;
export const isAdult = (name: string) => ADULT.test(fold(name));

export const isShown = (f: Filter | undefined, id: string) => !f || (f.mode === 'hide' ? !f.ids.includes(id) : f.ids.includes(id));

export function setShown(f: Filter | undefined, ids: string[], show: boolean): Filter {
  const cur = f ?? { mode: 'hide' as const, ids: [] };
  const set = new Set(cur.ids);
  const add = (cur.mode === 'show') === show;
  for (const id of ids) add ? set.add(id) : set.delete(id);
  return { mode: cur.mode, ids: [...set] };
}

export const groupLocked = (p: ListPrefs | undefined, kind: Kind, c: Category, a: Access) =>
  a.on && (!!p?.lockedGroups?.includes(`${kind}:${c.id}`) || (a.adult && isAdult(c.name)));

/** Grupe koje korisnik želi vidjeti, njegovim redoslijedom */
export function arrange(groups: Category[], p: ListPrefs | undefined, kind: Kind): Category[] {
  const pos = new Map((p?.order ?? []).map((k, i) => [k, i]));
  const at = (c: Category) => pos.get(`${kind}:${c.id}`) ?? 1e9;
  return groups.filter((g) => isShown(p?.[kind], g.id)).map((g, i) => ({ g, i })).sort((a, b) => at(a.g) - at(b.g) || a.i - b.i).map((x) => x.g);
}

/** Kanali iz prikazanih i nezaključanih grupa; vrijedi za Sve kanale, favorite, nedavno i pretragu */
export function allowedChannels(all: Channel[], groups: Category[], p: ListPrefs | undefined, a: Access): Channel[] {
  const bad = new Set(groups.filter((g) => !isShown(p?.live, g.id) || groupLocked(p, 'live', g, a)).map((g) => g.id));
  const hid = new Set([...(p?.hiddenChannels ?? []), ...(a.on ? p?.lockedChannels ?? [] : [])]);
  return bad.size || hid.size ? all.filter((c) => !bad.has(c.categoryId) && !hid.has(c.id)) : all;
}

const PREFIX = /^[\s|\[(┃★●•►#]*([A-ZČĆŠŽĐ]{2,12}(?:[-/ ][A-ZČĆŠŽĐ]{2})?)\s*(?:[|\])┃:►•●★]|[-–]\s)/;
export const prefixOf = (name: string) => PREFIX.exec(name)?.[1];
/** Oznake zemalja s početka naziva ("HR| Sport", "[DE] Kino") uz broj grupa */
export function prefixes(groups: Category[]): { name: string; ids: string[] }[] {
  const m = new Map<string, string[]>();
  for (const g of groups) {
    const p = prefixOf(g.name);
    if (p) m.set(p, [...(m.get(p) ?? []), g.id]);
  }
  const first = ['HR', 'CRO', 'EX-YU', 'EXYU', 'BIH', 'BA', 'SR', 'RS', 'SLO', 'SI'];
  const r = (n: string) => { const i = first.indexOf(n); return i < 0 ? 99 : i; };
  return [...m].map(([name, ids]) => ({ name, ids })).sort((a, b) => r(a.name) - r(b.name) || b.ids.length - a.ids.length);
}
