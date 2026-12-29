import { getJson, normalizeBase } from './http';
import { fold, PLAYER_UA, youtubeId } from './types';
import type { AccountInfo, Category, Channel, Episode, ListConfig, Page, Playable, Programme, SeriesInfo, TvProvider, VodInfo, VodItem } from './types';

const arr = (v: any): any[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const str = (v: any): string | undefined => (v === null || v === undefined || v === '' ? undefined : String(v));

export function b64(s: string): string {
  try {
    const bin = atob(s);
    let pct = '';
    for (let i = 0; i < bin.length; i++) pct += '%' + bin.charCodeAt(i).toString(16).padStart(2, '0');
    return decodeURIComponent(pct);
  } catch {
    return s;
  }
}

export class XtreamProvider implements TvProvider {
  private base: string;
  private headers: { 'User-Agent': string };
  private live?: Promise<Channel[]>;
  private all: { vod?: Promise<VodItem[]>; series?: Promise<VodItem[]> } = {};
  private cats = new Map<string, Promise<VodItem[]>>();

  constructor(private cfg: ListConfig) {
    this.headers = { 'User-Agent': cfg.agent || PLAYER_UA };
    this.base = normalizeBase(cfg.url).replace(/\/(player_api|get|xmltv)\.php.*$/i, '').replace(/\/c$/, '');
  }

  archiveSeek = true;
  /** koliko je sat na serveru ispred UTC-a; arhiva traži vrijeme servera */
  private offset?: Promise<number>;
  private serverOffset() {
    this.offset ??= this.api().then((r) => serverOffset(r?.server_info));
    this.offset.catch(() => (this.offset = undefined));
    return this.offset;
  }

  private get user() {
    return encodeURIComponent(this.cfg.username ?? '');
  }
  private get pass() {
    return encodeURIComponent(this.cfg.password ?? '');
  }

  private api(action?: string, params: Record<string, string> = {}) {
    const q = Object.entries({ ...(action ? { action } : {}), ...params })
      .map(([k, v]) => `&${k}=${encodeURIComponent(v)}`)
      .join('');
    return getJson(`${this.base}/player_api.php?username=${this.user}&password=${this.pass}${q}`, this.headers);
  }

  async connect(): Promise<AccountInfo> {
    const r = await this.api();
    const u = r?.user_info;
    if (!u || String(u.auth) === '0') throw new Error('Prijava nije uspjela. Provjeri korisničko ime i lozinku.');
    if (u.status && !['Active', 'Trial'].includes(u.status)) throw new Error(`Račun nije aktivan (${u.status}).`);
    return { status: u.status ?? 'Active', expires: Number(u.exp_date) * 1000 || undefined, maxConnections: str(u.max_connections), activeConnections: str(u.active_cons),
      created: Number(u.created_at) * 1000 || undefined, trial: String(u.is_trial) === '1', formats: arr(u.allowed_output_formats).map(String), timezone: str(r.server_info?.timezone) };
  }

  private async categories(action: string): Promise<Category[]> {
    return arr(await this.api(action)).map((c) => ({ id: String(c.category_id), name: String(c.category_name) }));
  }
  liveCategories = () => this.categories('get_live_categories');
  vodCategories = () => this.categories('get_vod_categories');
  seriesCategories = () => this.categories('get_series_categories');

  channels(): Promise<Channel[]> {
    this.live ??= this.api('get_live_streams').then((r) =>
      arr(r).map((s, i) => ({
        id: String(s.stream_id),
        name: String(s.name ?? ''),
        number: Number(s.num) || i + 1,
        logo: str(s.stream_icon),
        categoryId: String(s.category_id),
        epgId: str(s.epg_channel_id),
        archiveDays: Number(s.tv_archive) ? Number(s.tv_archive_duration) || 1 : undefined,
        ref: String(s.stream_id),
      })),
    );
    this.live.catch(() => (this.live = undefined));
    return this.live;
  }

  private mapVod = (s: any): VodItem => ({
    id: String(s.stream_id),
    name: String(s.name ?? s.title ?? ''),
    poster: str(s.stream_icon),
    categoryId: String(s.category_id),
    year: str(s.year),
    rating: str(s.rating),
    ref: String(s.stream_id),
    ext: str(s.container_extension) ?? 'mp4',
  });
  private mapSeries = (s: any): VodItem => ({
    id: String(s.series_id),
    name: String(s.name ?? s.title ?? ''),
    poster: str(s.cover),
    categoryId: String(s.category_id),
    year: str(s.year) ?? str(s.releaseDate ?? s.release_date)?.slice(0, 4),
    rating: str(s.rating),
    ref: String(s.series_id),
  });

  private cached(key: string, load: () => Promise<VodItem[]>) {
    let p = this.cats.get(key);
    if (!p) {
      p = load();
      this.cats.set(key, p);
      p.catch(() => this.cats.delete(key));
    }
    return p;
  }

  async vod(categoryId: string, page: number): Promise<Page<VodItem>> {
    const items = await this.cached('v' + categoryId, async () =>
      arr(await this.api('get_vod_streams', { category_id: categoryId })).map(this.mapVod));
    return slice(items, page);
  }
  async series(categoryId: string, page: number): Promise<Page<VodItem>> {
    const items = await this.cached('s' + categoryId, async () =>
      arr(await this.api('get_series', { category_id: categoryId })).map(this.mapSeries));
    return slice(items, page);
  }

  async vodInfo(item: VodItem): Promise<VodInfo> {
    const r = await this.api('get_vod_info', { vod_id: item.ref });
    return info(r?.info);
  }

  async seriesInfo(item: VodItem): Promise<SeriesInfo> {
    const r = await this.api('get_series_info', { series_id: item.ref });
    const episodes: Episode[] = [];
    for (const [season, list] of Object.entries(r?.episodes ?? {})) {
      for (const e of arr(list)) {
        episodes.push({
          id: String(e.id),
          title: String(e.title ?? `Epizoda ${e.episode_num}`),
          season: Number(e.season ?? season) || Number(season) || 1,
          episode: Number(e.episode_num) || 0,
          ref: String(e.id),
          ext: str(e.container_extension) ?? 'mp4',
          plot: str(e.info?.plot),
          image: str(e.info?.movie_image),
        });
      }
    }
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { ...info(r?.info), episodes };
  }

  async search(query: string) {
    this.all.vod ??= this.api('get_vod_streams').then((r) => arr(r).map(this.mapVod));
    this.all.series ??= this.api('get_series').then((r) => arr(r).map(this.mapSeries));
    this.all.vod.catch(() => (this.all.vod = undefined));
    this.all.series.catch(() => (this.all.series = undefined));
    const q = fold(query);
    const pick = (l: VodItem[]) => l.filter((i) => fold(i.name).includes(q)).slice(0, 60);
    const [m, s] = await Promise.all([this.all.vod.catch(() => []), this.all.series.catch(() => [])]);
    return { movies: pick(m), series: pick(s) };
  }

  async epg(channel: Channel): Promise<Programme[]> {
    const r = await this.api('get_short_epg', { stream_id: channel.ref, limit: '12' });
    return mapEpg(r);
  }

  async epgDay(channel: Channel, from: number, to: number): Promise<Programme[]> {
    const r = await this.api('get_simple_data_table', { stream_id: channel.ref });
    return mapEpg(r).filter((p) => p.stop > from && p.start < to);
  }

  async playArchive(c: Channel, p: Programme, offset: number): Promise<Playable> {
    const start = p.start + offset * 1000;
    const mins = Math.max(1, Math.ceil((p.stop - start) / 60e3) + 1);
    const d = new Date(start + (await this.serverOffset())).toISOString(); // 2026-12-26T20:05:00.000Z
    return this.url(`timeshift`, `${mins}/${d.slice(0, 10)}:${d.slice(11, 13)}-${d.slice(14, 16)}/${c.ref}`, 'ts');
  }

  private url(kind: string, id: string, ext: string): Playable {
    return { url: `${this.base}/${kind}/${this.user}/${this.pass}/${id}.${ext}`, headers: this.headers };
  }
  playChannel = async (c: Channel, raw?: boolean) => this.url('live', c.ref, raw ? 'ts' : this.cfg.format ?? 'ts');
  playVod = async (v: VodItem) => this.url('movie', v.ref, v.ext ?? 'mp4');
  playEpisode = async (_: VodItem, e: Episode) => this.url('series', e.ref, e.ext ?? 'mp4');
}

const PAGE = 120;
export function slice<T>(items: T[], page: number): Page<T> {
  return { items: items.slice(page * PAGE, (page + 1) * PAGE), more: items.length > (page + 1) * PAGE };
}

function info(i: any): VodInfo {
  if (!i || Array.isArray(i)) return {};
  return {
    plot: str(i.plot ?? i.description),
    backdrop: str(arr(i.backdrop_path)[0] ?? (typeof i.backdrop_path === 'string' ? i.backdrop_path : undefined)),
    genre: str(i.genre),
    cast: str(i.cast ?? i.actors),
    director: str(i.director),
    year: str(i.releasedate ?? i.releaseDate ?? i.release_date)?.slice(0, 4),
    rating: str(i.rating),
    runtime: str(i.duration),
    trailer: youtubeId(str(i.youtube_trailer ?? i.trailer)),
  };
}

function mapEpg(r: any): Programme[] {
  return arr(r?.epg_listings)
    .map((e) => ({
      start: Number(e.start_timestamp) * 1000,
      stop: Number(e.stop_timestamp ?? e.end_timestamp) * 1000,
      title: b64(String(e.title ?? '')),
      desc: b64(String(e.description ?? '')),
    }))
    .filter((p) => p.start && p.stop)
    .sort((a, b) => a.start - b.start);
}

export function serverOffset(i: any): number {
  const now = Number(i?.timestamp_now) * 1000;
  const local = Date.parse(String(i?.time_now ?? '').replace(' ', 'T') + 'Z');
  return now && local ? Math.round((local - now) / 900e3) * 900e3 : 0;
}
