// Radio stanice iz otvorenog kataloga Radio Browser (radio-browser.info) i vlastiti linkovi.
import { getJson, getText } from './http';

export type Station = { id: string; name: string; url: string; alt?: string; logo?: string; country?: string; tags?: string; codec?: string; bitrate?: number; hls?: boolean; own?: boolean };
export type Query = { country?: string; tag?: string; name?: string };

const UA = { 'User-Agent': 'DannyTV/1.0' };
const HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];
let hosts: string[] = [];
let finding: Promise<void> | undefined;

/** Katalog drži više ravnopravnih servera; popis dolazi od njih samih, a redoslijed je slučajan da se ne opterećuje isti */
async function findHosts() {
  try {
    const l = await getJson<{ name: string }[]>('https://all.api.radio-browser.info/json/servers', UA, 8000);
    const names = [...new Set(l.map((x) => x.name).filter((n) => /^[\w.-]+\.radio-browser\.info$/.test(n)))];
    hosts = names.length ? names.sort(() => Math.random() - 0.5) : [...HOSTS];
  } catch { hosts = [...HOSTS]; }
}
async function api<T>(path: string): Promise<T> {
  if (!hosts.length) await (finding ??= findHosts().finally(() => { finding = undefined; }));
  let err: any;
  for (const h of hosts.slice(0, 4)) {
    try {
      const r = await getJson<T>(`https://${h}${path}`, UA, 12000);
      if (hosts[0] !== h) hosts = [h, ...hosts.filter((x) => x !== h)]; // server koji radi ide prvi
      return r;
    } catch (e) { err = e; }
  }
  hosts = [];
  throw new Error(err?.message?.startsWith('Server ne odgovara') ? 'Katalog radija ne odgovara. Pokušaj ponovno.' : 'Ne mogu do kataloga radija. Provjeri internet.');
}

export function toStation(r: any): Station {
  const url = String(r.url_resolved || r.url || '').trim();
  const alt = String(r.url || '').trim();
  return {
    id: r.stationuuid, name: String(r.name ?? '').replace(/\s+/g, ' ').trim() || 'Bez naziva', url,
    ...(alt && alt !== url ? { alt } : {}),
    ...(/^https?:/i.test(r.favicon ?? '') ? { logo: r.favicon } : {}),
    country: r.countrycode || undefined, tags: r.tags || undefined,
    codec: r.codec && r.codec !== 'UNKNOWN' ? r.codec : undefined, bitrate: r.bitrate > 0 ? r.bitrate : undefined,
    ...(r.hls ? { hls: true } : {}),
  };
}
/** ista stanica je u katalogu često upisana više puta */
export function unique(l: Station[]): Station[] {
  const seen = new Set<string>();
  return l.filter((s) => {
    const k = s.url.toLowerCase().replace(/^https?:\/\//, '').replace(/[/;]+$/, '');
    return s.url && !seen.has(k) && !!seen.add(k);
  });
}
export const PAGE = 90;
export async function stations(q: Query, page = 0): Promise<{ items: Station[]; more: boolean }> {
  const p = [
    q.country && `countrycode=${encodeURIComponent(q.country)}`, q.tag && `tag=${encodeURIComponent(q.tag)}`, q.name && `name=${encodeURIComponent(q.name)}`,
    'hidebroken=true', 'order=clickcount', 'reverse=true', `limit=${PAGE}`, `offset=${page * PAGE}`,
  ].filter(Boolean).join('&');
  const r = await api<any[]>(`/json/stations/search?${p}`);
  return { items: unique(r.map(toStation)), more: r.length === PAGE };
}
/** katalog po ovome zna koje su stanice slušane; tako ih i sortira */
export const countClick = (s: Station) => { if (!s.own) void api(`/json/url/${s.id}`).catch(() => undefined); };

const NAMES: Record<string, string> = {
  HR: 'Hrvatska', BA: 'Bosna i Hercegovina', RS: 'Srbija', SI: 'Slovenija', ME: 'Crna Gora', MK: 'Sjeverna Makedonija', AT: 'Austrija', DE: 'Njemačka', CH: 'Švicarska', IT: 'Italija', HU: 'Mađarska',
  GB: 'Ujedinjeno Kraljevstvo', US: 'SAD', FR: 'Francuska', ES: 'Španjolska', PT: 'Portugal', NL: 'Nizozemska', BE: 'Belgija', LU: 'Luksemburg', IE: 'Irska', PL: 'Poljska', CZ: 'Češka', SK: 'Slovačka', RO: 'Rumunjska',
  BG: 'Bugarska', GR: 'Grčka', TR: 'Turska', AL: 'Albanija', XK: 'Kosovo', SE: 'Švedska', NO: 'Norveška', DK: 'Danska', FI: 'Finska', IS: 'Island', EE: 'Estonija', LV: 'Latvija', LT: 'Litva', UA: 'Ukrajina', RU: 'Rusija', BY: 'Bjelorusija', MD: 'Moldavija',
  CA: 'Kanada', MX: 'Meksiko', BR: 'Brazil', AR: 'Argentina', CL: 'Čile', CO: 'Kolumbija', PE: 'Peru', VE: 'Venezuela', UY: 'Urugvaj', EC: 'Ekvador', CU: 'Kuba', DO: 'Dominikanska Republika', JM: 'Jamajka',
  AU: 'Australija', NZ: 'Novi Zeland', JP: 'Japan', CN: 'Kina', KR: 'Južna Koreja', IN: 'Indija', ID: 'Indonezija', PH: 'Filipini', TH: 'Tajland', VN: 'Vijetnam', IL: 'Izrael', AE: 'Ujedinjeni Arapski Emirati', EG: 'Egipat', MA: 'Maroko', TN: 'Tunis', DZ: 'Alžir', ZA: 'Južnoafrička Republika', NG: 'Nigerija', KE: 'Kenija', CY: 'Cipar', MT: 'Malta', MC: 'Monako',
};
export const NEAR = ['HR', 'BA', 'RS', 'SI', 'ME', 'MK', 'AT', 'DE', 'CH', 'IT', 'HU', 'GB', 'US'];
export const countryName = (c?: string, other?: string) => (c ? NAMES[c] ?? other ?? c : '');
export async function countries(): Promise<{ code: string; name: string; n: number }[]> {
  const r = await api<any[]>('/json/countries?hidebroken=true');
  const by = new Map<string, { code: string; name: string; n: number }>();
  for (const x of r) {
    const code = x.iso_3166_1;
    if (!/^[A-Z]{2}$/.test(code ?? '')) continue;
    const old = by.get(code);
    if (old) old.n += x.stationcount; else by.set(code, { code, name: countryName(code, x.name), n: x.stationcount });
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, 'hr'));
}
export const GENRES: [string, string][] = [
  ['hits', 'Hitovi'], ['pop', 'Pop'], ['rock', 'Rock'], ['folk', 'Narodna i folk'], ['dance', 'Dance'], ['house', 'House'], ['techno', 'Techno'], ['electronic', 'Elektronska'], ['hip hop', 'Hip-hop'], ['80s', '80-e'], ['90s', '90-e'], ['oldies', 'Stari hitovi'],
  ['love songs', 'Ljubavne'], ['chillout', 'Za opuštanje'], ['jazz', 'Jazz'], ['blues', 'Blues'], ['country', 'Country'], ['metal', 'Metal'], ['reggae', 'Reggae'], ['latin', 'Latino'], ['classical', 'Klasična'], ['soundtrack', 'Filmska glazba'], ['christmas', 'Božićna'], ['children', 'Dječja'], ['news', 'Vijesti'], ['talk', 'Razgovor'], ['sports', 'Sport'],
];

/** Većina stanica šalje „Izvođač - Pjesma” */
export function splitSong(raw: string, station = ''): { artist?: string; title?: string } {
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(t) || t.toLowerCase() === station.toLowerCase()) return {};
  const i = t.search(/ [-–—] /);
  if (i < 0) return { title: t };
  const artist = t.slice(0, i).trim();
  const title = t.slice(i + 3).trim();
  return title ? { ...(artist ? { artist } : {}), title } : { title: artist };
}

/** Prvi link iz .pls, .m3u ili .asx datoteke */
export function firstLink(text: string): string | undefined {
  return /^\s*File\d+\s*=\s*(https?:\/\/\S+)/im.exec(text)?.[1] ?? /<ref\s+href\s*=\s*"(https?:\/\/[^"]+)"/i.exec(text)?.[1] ?? /^\s*(https?:\/\/\S+)/im.exec(text)?.[1];
}
export async function ownStation(name: string, link: string): Promise<Station> {
  let url = link.trim();
  if (!url) throw new Error('Upiši link stanice.');
  if (!/^\w+:\/\//.test(url)) url = 'http://' + url;
  if (!/^https?:\/\/[^\s/]+\S*$/i.test(url)) throw new Error('Link nije ispravan. Mora početi s http:// ili https://');
  if (/\.(pls|m3u|asx)(\?|$)/i.test(url)) {
    const got = firstLink(await getText(url, UA, 12000));
    if (!got) throw new Error('U toj datoteci nema linka stanice.');
    url = got;
  }
  return { id: 'own:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim() || url.replace(/^https?:\/\//, '').split(/[/:?]/)[0], url, own: true, ...(/\.m3u8(\?|$)/i.test(url) ? { hls: true } : {}) };
}
