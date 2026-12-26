import { getJson, normalizeBase } from './http';
import type { AccountInfo, Category, Channel, Episode, ListConfig, Page, Playable, Programme, SeriesInfo, TvProvider, VodInfo, VodItem } from './types';

const STB_UA =
  'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';

export function portalEndpoints(raw: string): string[] {
  const url = normalizeBase(raw);
  if (/\.php$/i.test(url)) return [url];
  const origin = /^https?:\/\/[^/]+/i.exec(url)![0];
  const path = url.slice(origin.length).replace(/\/(c|index\.html)(\/.*)?$/i, '');
  const list = [`${origin}${path}/portal.php`, `${origin}${path}/server/load.php`, `${origin}/portal.php`, `${origin}/stalker_portal/server/load.php`];
  if (/stalker_portal/i.test(path)) list.unshift(list.splice(1, 1)[0]);
  return [...new Set(list)];
}

export function normalizeMac(raw: string): string {
  const hex = raw.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (hex.length !== 12) throw new Error('MAC adresa mora imati 12 znakova, npr. 00:1A:79:12:34:56');
  return hex.match(/../g)!.join(':');
}

const cleanCmd = (cmd: string) => cmd.trim().replace(/^(ffmpeg|ffrt\d*|auto|ch|rtmp)\s+/i, '').split(/\s+/)[0];
const rows = (js: any): any[] => (Array.isArray(js) ? js : Array.isArray(js?.data) ? js.data : []);

export class StalkerProvider implements TvProvider {
  private endpoint = '';
  private token = '';
  private mac: string;
  private ready?: Promise<AccountInfo>;
  private live?: Promise<Channel[]>;

  constructor(private cfg: ListConfig) {
    this.mac = normalizeMac(cfg.mac ?? '');
  }

  private get headers() {
    return {
      'User-Agent': STB_UA,
      'X-User-Agent': 'Model: MAG250; Link: WiFi',
      Cookie: `mac=${encodeURIComponent(this.mac)}; stb_lang=en; timezone=Europe%2FZagreb`,
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    } as Record<string, string>;
  }

  private async raw(endpoint: string, params: Record<string, string | number>) {
    const q = Object.entries({ ...params, JsHttpRequest: '1-xml' })
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
    return (await getJson(`${endpoint}?${q}`, this.headers))?.js;
  }

  connect(): Promise<AccountInfo> {
    this.ready ??= this.login();
    this.ready.catch(() => (this.ready = undefined));
    return this.ready;
  }

  private async login(): Promise<AccountInfo> {
    this.token = '';
    let last: any;
    const known = this.endpoint ? [this.endpoint] : portalEndpoints(this.cfg.url);
    for (const ep of known) {
      try {
        const js = await this.raw(ep, { type: 'stb', action: 'handshake', token: '' });
        if (js?.token) {
          this.endpoint = ep;
          this.token = js.token;
          break;
        }
        last = new Error('Portal radi, ali nije prihvatio tu MAC adresu.');
      } catch (e) {
        last ??= new Error('Portal nije pronađen na toj adresi.');
      }
    }
    if (!this.token) throw last;
    if (this.cfg.username) {
      const ok = await this.raw(this.endpoint, {
        type: 'stb', action: 'do_auth', login: this.cfg.username, password: this.cfg.password ?? '',
        device_id: this.cfg.deviceId ?? '', device_id2: this.cfg.deviceId ?? '',
      });
      if (!ok) throw new Error('Portal nije prihvatio korisničko ime ili lozinku.');
    }
    const p = await this.raw(this.endpoint, {
      type: 'stb', action: 'get_profile', hd: 1, stb_type: 'MAG250', num_banks: 2, auth_second_step: this.cfg.username ? 1 : 0,
      ...(this.cfg.serial ? { sn: this.cfg.serial } : {}),
      ...(this.cfg.deviceId ? { device_id: this.cfg.deviceId, device_id2: this.cfg.deviceId } : {}),
    });
    if (String(p?.blocked ?? '0') === '1') throw new Error(p?.block_msg || 'Portal je blokirao ovaj uređaj (MAC).');
    const exp = Date.parse(p?.expire_billing_date ?? p?.end_date ?? '');
    return { status: 'Active', expires: exp > 0 ? exp : undefined };
  }

  private async call(params: Record<string, string | number>) {
    await this.connect();
    try {
      const js = await this.raw(this.endpoint, params);
      if (js !== undefined && js !== null) return js;
    } catch {
      // token je najčešće istekao: ponovna prijava pa još jedan pokušaj
    }
    this.ready = undefined;
    await this.connect();
    return this.raw(this.endpoint, params);
  }

  private async cats(type: string, action: string): Promise<Category[]> {
    return rows(await this.call({ type, action }))
      .filter((c) => c.id !== '*')
      .map((c) => ({ id: String(c.id), name: String(c.title ?? c.name) }));
  }
  liveCategories = () => this.cats('itv', 'get_genres');
  vodCategories = () => this.cats('vod', 'get_categories');
  seriesCategories = () => this.cats('series', 'get_categories').catch(() => []);

  private image(v: any): string | undefined {
    if (!v) return undefined;
    const s = String(v);
    if (/^https?:/i.test(s)) return s;
    const origin = /^https?:\/\/[^/]+/i.exec(this.endpoint)![0];
    if (s.startsWith('/')) return origin + s;
    return `${this.endpoint.replace(/\/(portal|server\/load)\.php$/, '')}/misc/logos/320/${s}`;
  }

  channels(): Promise<Channel[]> {
    this.live ??= (async () => {
      let list = rows(await this.call({ type: 'itv', action: 'get_all_channels' }));
      if (!list.length) {
        // neki portali nemaju get_all_channels pa listamo stranicu po stranicu
        for (let p = 1; p <= 400; p++) {
          const js = await this.call({ type: 'itv', action: 'get_ordered_list', genre: '*', p });
          const page = rows(js);
          list = list.concat(page);
          if (!page.length || list.length >= Number(js?.total_items ?? 0)) break;
        }
      }
      return list.map((c, i) => ({
        id: String(c.id),
        name: String(c.name ?? ''),
        number: Number(c.number) || i + 1,
        logo: this.image(c.logo),
        categoryId: String(c.tv_genre_id),
        archiveDays: Number(c.enable_tv_archive ?? c.archive ?? 0) ? Math.max(1, Math.ceil((Number(c.tv_archive_duration) || 24) / 24)) : undefined,
        epgId: c.xmltv_id ? String(c.xmltv_id) : undefined,
        ref: String(c.cmd ?? ''),
      }));
    })();
    this.live.catch(() => (this.live = undefined));
    return this.live;
  }

  private mapVod = (s: any): VodItem => ({
    id: String(s.id),
    name: String(s.name ?? ''),
    poster: this.image(s.screenshot_uri ?? s.cover ?? s.pic),
    categoryId: String(s.category_id ?? ''),
    year: s.year ? String(s.year).slice(0, 4) : undefined,
    rating: s.rating_imdb && s.rating_imdb !== 'N/A' ? String(s.rating_imdb) : undefined,
    ref: String(s.cmd ?? ''),
    extra: {
      plot: s.description, genre: s.genres_str, cast: s.actors, director: s.director,
      series: Array.isArray(s.series) ? s.series : [],
    },
  });

  private async list(type: string, params: Record<string, string | number>, page: number): Promise<Page<VodItem>> {
    const js = await this.call({ type, action: 'get_ordered_list', sortby: 'added', ...params, p: page + 1 });
    const items = rows(js).map(this.mapVod);
    const per = Number(js?.max_page_items) || items.length || 1;
    return { items, more: items.length > 0 && (page + 1) * per < Number(js?.total_items ?? 0) };
  }
  vod = (categoryId: string, page: number) => this.list('vod', { category: categoryId }, page);
  series = (categoryId: string, page: number) => this.list('series', { category: categoryId }, page);

  async vodInfo(item: VodItem): Promise<VodInfo> {
    const e = item.extra ?? {};
    return { plot: e.plot, genre: e.genre, cast: e.cast, director: e.director, year: item.year, rating: item.rating };
  }

  async seriesInfo(item: VodItem): Promise<SeriesInfo> {
    const seasons = rows(await this.call({ type: 'series', action: 'get_ordered_list', movie_id: item.id, season_id: 0, episode_id: 0, p: 1 }));
    const episodes: Episode[] = [];
    seasons.forEach((s, i) => {
      const season = Number(/\d+/.exec(String(s.name ?? ''))?.[0]) || i + 1;
      for (const n of Array.isArray(s.series) ? s.series : []) {
        episodes.push({ id: `${s.id}:${n}`, title: `Epizoda ${n}`, season, episode: Number(n), ref: String(s.cmd ?? '') });
      }
    });
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { ...(await this.vodInfo(item)), episodes };
  }

  async search(query: string) {
    const [movies, series] = await Promise.all([
      this.list('vod', { category: '*', search: query }, 0).then((r) => r.items).catch(() => []),
      this.list('series', { category: '*', search: query }, 0).then((r) => r.items).catch(() => []),
    ]);
    return { movies, series };
  }

  async epg(channel: Channel): Promise<Programme[]> {
    return rows(await this.call({ type: 'itv', action: 'get_short_epg', ch_id: channel.id, size: 10 }))
      .map((e) => ({
        start: Number(e.start_timestamp) * 1000,
        stop: Number(e.stop_timestamp) * 1000,
        title: String(e.name ?? ''),
        desc: e.descr ? String(e.descr) : undefined,
      }))
      .filter((p) => p.start && p.stop)
      .sort((a, b) => a.start - b.start);
  }

  archiveSeek = false;
  async epgDay(channel: Channel, from: number, to: number): Promise<Programme[]> {
    const out: Programme[] = [];
    const d = new Date(from + 12 * 3600e3);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (let p = 1; p <= 12; p++) {
      const js = await this.call({ type: 'epg', action: 'get_simple_data_table', ch_id: channel.id, date, p });
      const l = rows(js);
      out.push(...l.map((e) => ({ id: String(e.id), start: Number(e.start_timestamp) * 1000, stop: Number(e.stop_timestamp) * 1000, title: String(e.name ?? ''), desc: e.descr ? String(e.descr) : undefined })));
      if (!l.length || out.length >= Number(js?.total_items ?? 0)) break;
    }
    return out.filter((p) => p.start && p.stop > from && p.start < to).sort((a, b) => a.start - b.start);
  }
  playArchive = async (_: Channel, p: Programme) => {
    if (!p.id) throw new Error('Portal za ovu emisiju nema snimku.');
    return this.link('tv_archive', `auto /media/${p.id}.mpg`);
  };

  private async link(type: string, cmd: string, series: string | number = ''): Promise<Playable> {
    const js = await this.call({ type, action: 'create_link', cmd, series, forced_storage: 0, disable_ad: 0 });
    const url = js?.cmd ? cleanCmd(String(js.cmd)) : '';
    if (!/^[a-z]+:\/\//i.test(url)) throw new Error(js?.error ? `Portal: ${js.error}` : 'Portal nije vratio link za reprodukciju.');
    return { url, headers: { 'User-Agent': STB_UA } };
  }
  playChannel = (c: Channel) => this.link('itv', c.ref);
  playVod = (v: VodItem) => this.link('vod', v.ref);
  playEpisode = (_: VodItem, e: Episode) => this.link('vod', e.ref, e.episode);
}
