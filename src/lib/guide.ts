import pako from 'pako';
import { getBytes } from './http';
import { fold, PLAYER_UA, type Channel, type Programme } from './types';

export type GuideChannel = { id: string; name: string };

const unxml = (s: string) =>
  s.replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function xmltvTime(s: string): number {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-])?(\d\d)?(\d\d)?/.exec(s);
  if (!m) return 0;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  const off = m[7] ? (+m[8] * 60 + +m[9]) * 60000 * (m[7] === '-' ? -1 : 1) : 0;
  return t - off;
}

/** "HR: RTL 2 FHD" i "RTL2" daju isti ključ */
export const nameKey = (n: string) =>
  fold(n).replace(/^[\s|\[(]*[a-z]{2,5}\s*[|\]):]+/, '').replace(/\b(u?hd|fhd|4k|8k|sd|hevc|h\.?26[45]|raw|backup|50fps)\b/g, '').replace(/[^a-z0-9+]/g, '');

/** Čita XMLTV bez DOM parsera; zadržava samo tražene kanale i današnji raspored. */
export async function parseXmltv(xml: string, wanted: Set<string> | ((c: GuideChannel[]) => Set<string>), now = Date.now(), pastHours: (id: string) => number = () => 14) {
  const channels: GuideChannel[] = [];
  for (const m of xml.matchAll(/<channel\s[^>]*?id="([^"]*)"[^>]*>([\s\S]*?)<\/channel>/g)) {
    const names = [...m[2].matchAll(/<display-name[^>]*>([\s\S]*?)<\/display-name>/g)];
    for (const d of names) channels.push({ id: unxml(m[1]), name: unxml(d[1].trim()) });
    if (!names.length) channels.push({ id: unxml(m[1]), name: unxml(m[1]) });
  }
  const want = typeof wanted === 'function' ? wanted(channels) : wanted;
  const programmes = new Map<string, Programme[]>();
  let pos = xml.indexOf('<programme');
  let at = Date.now();
  while (pos >= 0) {
    const end = xml.indexOf('</programme>', pos);
    if (end < 0) break;
    const headEnd = xml.indexOf('>', pos);
    const head = xml.slice(pos, headEnd);
    const id = unxml(/channel="([^"]*)"/.exec(head)?.[1] ?? '');
    if (want.has(id)) {
      const start = xmltvTime(/start="([^"]*)"/.exec(head)?.[1] ?? '');
      const stop = xmltvTime(/stop="([^"]*)"/.exec(head)?.[1] ?? '');
      if (stop > now - pastHours(id) * 3600e3 && start < now + 72 * 3600e3) {
        const body = xml.slice(headEnd + 1, end);
        const list = programmes.get(id) ?? [];
        list.push({
          start, stop,
          title: unxml(/<title[^>]*>([\s\S]*?)<\/title>/.exec(body)?.[1]?.trim() ?? ''),
          desc: unxml(/<desc[^>]*>([\s\S]*?)<\/desc>/.exec(body)?.[1]?.trim() ?? '') || undefined,
        });
        programmes.set(id, list);
      }
    }
    pos = xml.indexOf('<programme', end);
    if (Date.now() - at > 7) { await new Promise((r) => setTimeout(r, 0)); at = Date.now(); } // sučelje mora stići nacrtati svaku sličicu
  }
  for (const l of programmes.values()) l.sort((a, b) => a.start - b.start);
  return { programmes, channels };
}

/** Raspakira u malim komadima, da se sučelje za to vrijeme ne zaledi */
export async function gunzip(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const z = new pako.Inflate();
  const parts: Uint8Array[] = [];
  let size = 0;
  (z as any).onData = (c: Uint8Array) => { parts.push(c); size += c.length; };
  let at = Date.now();
  for (let i = 0; i < data.length; i += 32768) {
    z.push(data.subarray(i, i + 32768), i + 32768 >= data.length);
    if (z.err) throw new Error('EPG datoteka je oštećena.');
    if (Date.now() - at > 7) { await new Promise((r) => setTimeout(r, 0)); at = Date.now(); }
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Vlastiti EPG (XMLTV link) za jednu listu */
export class XmlGuide {
  private data?: Promise<{ programmes: Map<string, Programme[]>; channels: GuideChannel[]; match: Map<string, string> }>;
  constructor(private url: string, private list: () => Promise<Channel[]>, private assigned: () => Record<string, string>) {}

  reload() { this.data = undefined; }

  private load() {
    this.data ??= (async () => {
      const all = await this.list();
      let bytes = await getBytes(this.url, { 'User-Agent': PLAYER_UA }, 180000);
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await gunzip(bytes);
      const xml = new TextDecoder('utf-8').decode(bytes);
      const match = new Map<string, string>();
      const days = new Map<string, number>();
      const res = await parseXmltv(xml, (chs) => {
        const ids = new Set(chs.map((c) => c.id));
        const byName = new Map<string, string>();
        for (const c of chs) { const k = nameKey(c.name); if (k && !byName.has(k)) byName.set(k, c.id); }
        const map = this.assigned();
        for (const c of all) {
          const id = map[c.id] ?? (c.epgId && (ids.has(c.epgId) || !ids.size) ? c.epgId : byName.get(nameKey(c.name)));
          if (id) {
            match.set(c.id, id);
            if (c.archiveDays) days.set(id, c.archiveDays);
          }
        }
        return new Set(match.values());
      }, Date.now(), (id) => Math.max(14, (days.get(id) ?? 0) * 24));
      return { ...res, match };
    })();
    this.data.catch(() => undefined); // neuspjeli EPG ne skidamo ponovno za svaki kanal
    return this.data;
  }

  async epg(ch: Channel): Promise<Programme[]> {
    const d = await this.load();
    const l = d.programmes.get(d.match.get(ch.id) ?? '') ?? [];
    const from = Date.now() - 14 * 3600e3;
    return l.length && l[0].stop < from ? l.filter((p) => p.stop > from) : l;
  }
  async day(ch: Channel, from: number, to: number): Promise<Programme[]> {
    const d = await this.load();
    return (d.programmes.get(d.match.get(ch.id) ?? '') ?? []).filter((p) => p.stop > from && p.start < to);
  }
  channels = async () => (await this.load()).channels;
}
