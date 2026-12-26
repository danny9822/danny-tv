import { XmlGuide } from './guide';
import { getText } from './http';
import { fold, PLAYER_UA } from './types';
import type { AccountInfo, Category, Channel, Episode, ListConfig, Playable, Programme, SeriesInfo, TvProvider, VodInfo, VodItem } from './types';
import { slice } from './xtream';

type Entry = { name: string; attrs: Record<string, string>; url: string; headers: Record<string, string>; group: string };

export function parseM3u(text: string): { epgUrl?: string; entries: Entry[] } {
  const entries: Entry[] = [];
  let epgUrl: string | undefined;
  let cur: Omit<Entry, 'url'> | null = null;
  let extGroup = '';
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTM3U')) {
      epgUrl = (/(?:url-tvg|x-tvg-url)="([^"]+)"/i.exec(line)?.[1] ?? '').split(',')[0].trim() || undefined;
    } else if (line.startsWith('#EXTINF')) {
      const attrs: Record<string, string> = {};
      let rest = line;
      for (const m of line.matchAll(/([\w-]+)="([^"]*)"/g)) {
        attrs[m[1].toLowerCase()] = m[2];
        rest = rest.replace(m[0], '');
      }
      const name = rest.slice(rest.indexOf(',') + 1).trim() || attrs['tvg-name'] || 'Bez naziva';
      cur = { name, attrs, headers: {}, group: attrs['group-title'] ?? '' };
    } else if (line.startsWith('#EXTGRP:')) {
      extGroup = line.slice(8).trim();
    } else if (line.startsWith('#EXTVLCOPT:') && cur) {
      const m = /^http-(user-agent|referrer|origin)=(.*)$/i.exec(line.slice(11));
      if (m) cur.headers[{ 'user-agent': 'User-Agent', referrer: 'Referer', origin: 'Origin' }[m[1].toLowerCase()]!] = m[2];
    } else if (!line.startsWith('#')) {
      const [url, opts] = line.split('|');
      const e = cur ?? { name: url.split('/').pop() || url, attrs: {}, headers: {}, group: '' };
      for (const kv of (opts ?? '').split('&')) {
        const i = kv.indexOf('=');
        if (i > 0) e.headers[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
      }
      entries.push({ ...e, url, group: e.group || extGroup || 'Ostalo' });
      cur = null;
    }
  }
  return { epgUrl, entries };
}

/** Popunjava predloške za gledanje unatrag kakve koriste M3U liste */
export function archiveUrl(live: string, mode: string, source: string | undefined, start: number, stop: number, now = Date.now()): string {
  const s = Math.floor(start / 1000);
  const n = Math.floor(now / 1000);
  const dur = Math.max(60, Math.floor(stop / 1000) - s);
  const d = new Date(start);
  const two = (x: number) => String(x).padStart(2, '0');
  const v: Record<string, string> = {
    utc: `${s}`, start: `${s}`, lutc: `${n}`, now: `${n}`, timestamp: `${n}`, utcend: `${s + dur}`, end: `${s + dur}`, duration: `${dur}`, durmin: `${Math.ceil(dur / 60)}`, offset: `${n - s}`,
    Y: `${d.getFullYear()}`, m: two(d.getMonth() + 1), d: two(d.getDate()), H: two(d.getHours()), M: two(d.getMinutes()), S: two(d.getSeconds()),
  };
  const fill = (t: string) => t.replace(/\$?\{(\w+)(?::(\d+))?\}/g, (all, k, div) => (v[k] === undefined ? all : div && Number(div) ? String(Math.floor(Number(v[k]) / Number(div))) : v[k]));
  if (/^(flussonic|fs)/i.test(mode) && !source) {
    const m = /^(.*\/)([^/?]+)(\?.*)?$/.exec(live)!;
    return /\.m3u8$/i.test(m[2]) ? `${m[1]}${m[2].replace(/(\.m3u8)$/i, `-${s}-${dur}$1`).replace(/^(index|video|mono)-/i, '$1-')}${m[3] ?? ''}` : `${m[1]}timeshift_abs-${s}.ts${m[3] ?? ''}`;
  }
  if (/^shift$/i.test(mode) || !source) return `${live}${live.includes('?') ? '&' : '?'}utc=${s}&lutc=${n}`;
  const f = fill(source);
  return /^https?:/i.test(f) ? f : live + f;
}

const EP = /^(.*?)[\s._-]*S(\d{1,2})\s*[._-]?\s*E(\d{1,3})\b[\s._-]*(.*)$/i;
const VOD_EXT = /\.(mp4|mkv|avi|mov|m4v|wmv|mpg|webm)(\?|$)/i;

export class M3uProvider implements TvProvider {
  private loaded?: Promise<{ channels: Channel[]; movies: VodItem[]; series: Map<string, VodItem & { eps: Episode[] }> }>;
  guide?: XmlGuide;
  private headers = new Map<string, Record<string, string>>();

  constructor(private cfg: ListConfig, private assigned: () => Record<string, string> = () => ({})) {}

  private load() {
    this.loaded ??= (async () => {
      const text = await getText(this.cfg.url, { 'User-Agent': PLAYER_UA }, 120000);
      const { epgUrl, entries } = parseM3u(text);
      if (!entries.length) throw new Error('Na toj adresi nema M3U liste.');
      const channels: Channel[] = [];
      const movies: VodItem[] = [];
      const series = new Map<string, VodItem & { eps: Episode[] }>();
      for (const e of entries) {
        if (Object.keys(e.headers).length) this.headers.set(e.url, e.headers);
        const logo = e.attrs['tvg-logo'] || undefined;
        const ep = EP.exec(e.name);
        if (ep && (VOD_EXT.test(e.url) || e.url.includes('/series/'))) {
          const name = ep[1].trim();
          const key = `${e.group}|${name}`;
          const s = series.get(key) ?? { id: key, name, poster: logo, categoryId: e.group, ref: key, eps: [] };
          s.eps.push({ id: e.url, title: ep[4] || `Epizoda ${+ep[3]}`, season: +ep[2], episode: +ep[3], ref: e.url });
          series.set(key, s);
        } else if (VOD_EXT.test(e.url) || e.url.includes('/movie/')) {
          movies.push({ id: e.url, name: e.name, poster: logo, categoryId: e.group, ref: e.url });
        } else {
          const at = e.attrs;
          const mode = at.catchup || at['catchup-type'] || (Number(at.timeshift || at['tvg-rec']) > 0 ? 'shift' : '');
          const a = { on: !!mode && mode !== '0', mode, source: at['catchup-source'], days: Number(at['catchup-days'] || at.timeshift || at['tvg-rec']) || 1 };
          channels.push({
            id: e.url, name: e.name, number: Number(e.attrs['tvg-chno']) || channels.length + 1, logo,
            archiveDays: a.on ? a.days : undefined, archive: a.on ? { mode: a.mode, source: a.source } : undefined,
            categoryId: e.group, epgId: e.attrs['tvg-id'] || undefined, ref: e.url,
          });
        }
      }
      const guideUrl = this.cfg.epgUrl || epgUrl;
      if (guideUrl) this.guide = new XmlGuide(guideUrl, async () => channels, this.assigned);
      return { channels, movies, series };
    })();
    this.loaded.catch(() => (this.loaded = undefined));
    return this.loaded;
  }

  async connect(): Promise<AccountInfo> {
    await this.load();
    return { status: 'Active' };
  }
  private group(items: { categoryId: string }[]): Category[] {
    return [...new Set(items.map((i) => i.categoryId))].map((g) => ({ id: g, name: g }));
  }
  liveCategories = async () => this.group((await this.load()).channels);
  vodCategories = async () => this.group((await this.load()).movies);
  seriesCategories = async () => this.group([...(await this.load()).series.values()]);
  channels = async () => (await this.load()).channels;
  vod = async (cat: string, page: number) => slice((await this.load()).movies.filter((m) => m.categoryId === cat), page);
  series = async (cat: string, page: number) => slice([...(await this.load()).series.values()].filter((s) => s.categoryId === cat) as VodItem[], page);
  vodInfo = async (): Promise<VodInfo> => ({});
  async seriesInfo(item: VodItem): Promise<SeriesInfo> {
    const eps = [...((await this.load()).series.get(item.id)?.eps ?? [])];
    return { episodes: eps.sort((a, b) => a.season - b.season || a.episode - b.episode) };
  }
  async search(query: string) {
    const d = await this.load();
    const q = fold(query);
    return {
      movies: d.movies.filter((m) => fold(m.name).includes(q)).slice(0, 60),
      series: [...d.series.values()].filter((m) => fold(m.name).includes(q)).slice(0, 60) as VodItem[],
    };
  }

  async epg(channel: Channel): Promise<Programme[]> {
    await this.load();
    return this.guide ? this.guide.epg(channel) : [];
  }

  archiveSeek = true;
  async epgDay(channel: Channel, from: number, to: number): Promise<Programme[]> {
    await this.load();
    return this.guide ? this.guide.day(channel, from, to) : [];
  }
  playArchive = async (c: Channel, p: Programme, offset: number) => {
    const base = await this.play(c.ref);
    return { ...base, url: archiveUrl(c.ref, c.archive?.mode ?? 'shift', c.archive?.source, p.start + offset * 1000, p.stop) };
  };

  private play = async (ref: string): Promise<Playable> => ({ url: ref, headers: { 'User-Agent': PLAYER_UA, ...this.headers.get(ref) } });
  playChannel = (c: Channel) => this.play(c.ref);
  playVod = (v: VodItem) => this.play(v.ref);
  playEpisode = (_: VodItem, e: Episode) => this.play(e.ref);
}
