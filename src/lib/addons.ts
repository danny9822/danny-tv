import { getJson, getText } from './http';
import { youtubeId } from './types';

export type Catalog = { type: string; id: string; name?: string; extra?: { name: string; isRequired?: boolean; options?: string[] }[]; extraRequired?: string[]; extraSupported?: string[] };
export type Manifest = {
  id: string; name: string; version?: string; description?: string; logo?: string; types?: string[];
  resources?: (string | { name: string; types?: string[]; idPrefixes?: string[] })[];
  idPrefixes?: string[]; catalogs?: Catalog[];
  behaviorHints?: { configurationRequired?: boolean; configurable?: boolean; adult?: boolean };
};
export type Addon = { url: string; manifest: Manifest; enabled: boolean };

export type MetaVideo = { id: string; title: string; season?: number; episode?: number; released?: string; thumbnail?: string; overview?: string; streams?: Stream[] };
export type Meta = {
  id: string; type: string; name: string; poster?: string; posterShape?: string; background?: string; logo?: string;
  description?: string; releaseInfo?: string; imdbRating?: string; runtime?: string; genres?: string[]; cast?: string[];
  trailer?: string; videos?: MetaVideo[]; defaultVideoId?: string;
};
export type Stream = {
  addon: string; name: string; description: string; url?: string; ytId?: string; headers?: Record<string, string>;
  subtitles?: Subtitle[]; filename?: string; videoSize?: number; videoHash?: string; bingeGroup?: string;
};
export type Subtitle = { id: string; url: string; lang: string; addon: string };
export type Row = { key: string; title: string; addon: Addon; catalog: Catalog };

export const CINEMETA = 'https://v3-cinemeta.strem.io/manifest.json';
export const OPENSUBTITLES = 'https://opensubtitles-v3.strem.io/manifest.json';

export function normalizeAddonUrl(raw: string): string {
  let u = raw.trim().replace(/^stremio:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  u = u.replace(/\/configure\/?$/i, '/manifest.json');
  return u;
}

/** Prima manifest.json ili datoteku s popisom više dodataka (JSON ili jedan link po retku). */
export async function loadAddons(rawUrl: string): Promise<Addon[]> {
  const url = normalizeAddonUrl(rawUrl);
  const text = await getText(url, {}, 20000);
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.split(/\s+/).filter((l) => /^(https?|stremio):\/\/\S+manifest\.json$/i.test(l));
  }
  if (data?.id && data?.name && data?.resources) {
    if (data.behaviorHints?.configurationRequired) {
      throw new Error('Taj dodatak treba prvo podesiti. Otvori njegovu stranicu za postavke u pregledniku, pa ovdje upiši link koji dobiješ.');
    }
    return [{ url, manifest: data, enabled: true }];
  }
  const urls: string[] = (Array.isArray(data) ? data : data?.addons ?? [])
    .map((a: any) => (typeof a === 'string' ? a : a?.transportUrl ?? a?.manifestUrl ?? a?.url))
    .filter((u: any) => typeof u === 'string' && normalizeAddonUrl(u) !== url)
    .slice(0, 60);
  if (!urls.length) throw new Error('Na tom linku nema dodatka. Link obično završava na /manifest.json');
  const res = await Promise.all(urls.map((u) => loadOne(u).catch(() => null)));
  const ok = res.filter(Boolean) as Addon[];
  if (!ok.length) throw new Error('Nijedan dodatak s popisa se ne odaziva.');
  return ok;
}
async function loadOne(raw: string): Promise<Addon> {
  const url = normalizeAddonUrl(raw);
  const manifest = await getJson<Manifest>(url, {}, 20000);
  if (!manifest?.id || !manifest?.resources) throw new Error('Neispravan manifest');
  return { url, manifest, enabled: true };
}

const enc = encodeURIComponent;
export function resourceUrl(addon: Addon, resource: string, type: string, id: string, extra: Record<string, string | number> = {}) {
  const [path, query] = addon.url.split('?');
  const base = path.replace(/\/manifest\.json$/i, '');
  const ex = Object.entries(extra).map(([k, v]) => `${k}=${enc(String(v))}`).join('&');
  return `${base}/${resource}/${enc(type)}/${enc(id)}${ex ? '/' + ex : ''}.json${query ? '?' + query : ''}`;
}

export function supports(addon: Addon, resource: string, type: string, id: string): boolean {
  if (!addon.enabled) return false;
  for (const r of addon.manifest.resources ?? []) {
    const name = typeof r === 'string' ? r : r.name;
    if (name !== resource) continue;
    const types = (typeof r === 'object' && r.types) || addon.manifest.types;
    const pref = (typeof r === 'object' && r.idPrefixes) || addon.manifest.idPrefixes;
    if (types && !types.includes(type)) continue;
    if (pref?.length && !pref.some((p) => id.startsWith(p))) continue;
    return true;
  }
  return false;
}

const required = (c: Catalog) => [...(c.extra ?? []).filter((e) => e.isRequired).map((e) => e.name), ...(c.extraRequired ?? [])];
const has = (c: Catalog, name: string) => !!c.extra?.some((e) => e.name === name) || !!c.extraSupported?.includes(name);

export const TYPE_NAMES: Record<string, string> = { movie: 'Filmovi', series: 'Serije', channel: 'Kanali', tv: 'TV', anime: 'Anime' };

export function homeRows(addons: Addon[]): Row[] {
  return addons.filter((a) => a.enabled).flatMap((addon) =>
    (addon.manifest.catalogs ?? []).filter((c) => !required(c).length).map((catalog) => ({
      key: `${addon.url}|${catalog.type}|${catalog.id}`,
      title: `${catalog.name ?? addon.manifest.name} · ${TYPE_NAMES[catalog.type] ?? catalog.type}`,
      addon, catalog,
    })));
}

export const canPage = (r: Row) => has(r.catalog, 'skip');

export async function loadCatalog(row: Row, extra: Record<string, string | number> = {}): Promise<Meta[]> {
  const r = await getJson(resourceUrl(row.addon, 'catalog', row.catalog.type, row.catalog.id, extra), {}, 20000);
  return (Array.isArray(r?.metas) ? r.metas : []).map(normalizeMeta);
}

export async function searchAddons(addons: Addon[], query: string): Promise<{ row: Row; items: Meta[] }[]> {
  const rows = addons.filter((a) => a.enabled).flatMap((addon) =>
    (addon.manifest.catalogs ?? [])
      .filter((c) => has(c, 'search') && required(c).every((x) => x === 'search'))
      .map((catalog) => ({ key: `${addon.url}|${catalog.type}|${catalog.id}`, title: `${addon.manifest.name} · ${TYPE_NAMES[catalog.type] ?? catalog.type}`, addon, catalog })));
  const res = await Promise.all(rows.map((row) => loadCatalog(row, { search: query }).then((items) => ({ row, items })).catch(() => ({ row, items: [] }))));
  return res.filter((r) => r.items.length);
}

export function normalizeMeta(m: any): Meta {
  const tr = m.trailerStreams?.[0]?.ytId ?? m.trailers?.[0]?.source ?? m.trailer;
  return {
    id: String(m.id), type: String(m.type), name: String(m.name ?? ''), poster: m.poster, posterShape: m.posterShape,
    background: m.background, logo: m.logo, description: m.description, releaseInfo: m.releaseInfo ? String(m.releaseInfo) : m.year ? String(m.year) : undefined,
    imdbRating: m.imdbRating ? String(m.imdbRating) : undefined, runtime: m.runtime, genres: m.genres ?? m.genre, cast: m.cast,
    trailer: youtubeId(tr), defaultVideoId: m.behaviorHints?.defaultVideoId,
    videos: Array.isArray(m.videos)
      ? m.videos.map((v: any) => ({
          id: String(v.id), title: v.title ?? v.name ?? (v.episode ? `Epizoda ${v.episode}` : ''), season: v.season, episode: v.episode ?? v.number,
          released: v.released, thumbnail: v.thumbnail, overview: v.overview ?? v.description,
          streams: Array.isArray(v.streams) ? v.streams : undefined,
        }))
      : undefined,
  };
}

const metaCache = new Map<string, Promise<Meta | null>>();
export function loadMeta(addons: Addon[], type: string, id: string): Promise<Meta | null> {
  const key = `${type}|${id}`;
  let p = metaCache.get(key);
  if (!p) {
    p = (async () => {
      for (const a of addons.filter((x) => supports(x, 'meta', type, id))) {
        try {
          const r = await getJson(resourceUrl(a, 'meta', type, id), {}, 15000);
          if (r?.meta?.id) return normalizeMeta(r.meta);
        } catch { /* sljedeći dodatak */ }
      }
      return null;
    })();
    if (metaCache.size > 300) metaCache.clear();
    metaCache.set(key, p);
    p.then((m) => { if (!m) metaCache.delete(key); });
  }
  return p;
}

export function normalizeStream(s: any, addon: string): Stream | null {
  // Bez izravnog linka (npr. samo torrent hash) aplikacija nema što pustiti.
  if (!s?.url && !s?.ytId) return null;
  if (s.url && !/^https?:/i.test(s.url)) return null;
  const h = s.behaviorHints ?? {};
  return {
    addon, name: String(s.name ?? addon), description: String(s.description ?? s.title ?? ''), url: s.url, ytId: s.ytId,
    headers: h.proxyHeaders?.request, filename: h.filename, videoSize: h.videoSize, videoHash: h.videoHash, bingeGroup: h.bingeGroup,
    subtitles: Array.isArray(s.subtitles) ? s.subtitles.map((x: any) => ({ id: String(x.id ?? x.url), url: x.url, lang: String(x.lang ?? ''), addon })) : undefined,
  };
}

/** Rezultati stižu dodatak po dodatak, da spori dodaci ne koče brze. */
export async function loadStreams(addons: Addon[], type: string, id: string, onPart: (s: Stream[]) => void): Promise<{ skipped: number; failed: string[] }> {
  let skipped = 0;
  const failed: string[] = [];
  await Promise.all(addons.filter((a) => supports(a, 'stream', type, id)).map(async (a) => {
    try {
      const r = await getJson(resourceUrl(a, 'stream', type, id), {}, 40000);
      const all = Array.isArray(r?.streams) ? r.streams : [];
      const ok = all.map((s: any) => normalizeStream(s, a.manifest.name)).filter(Boolean) as Stream[];
      skipped += all.length - ok.length;
      if (ok.length) onPart(ok);
    } catch {
      failed.push(a.manifest.name);
    }
  }));
  return { skipped, failed };
}

export async function loadSubtitles(addons: Addon[], type: string, id: string, stream?: Stream): Promise<Subtitle[]> {
  const extra: Record<string, string | number> = {};
  if (stream?.videoHash) extra.videoHash = stream.videoHash;
  if (stream?.videoSize) extra.videoSize = stream.videoSize;
  if (stream?.filename) extra.filename = stream.filename;
  const res = await Promise.all(addons.filter((a) => supports(a, 'subtitles', type, id)).map(async (a) => {
    try {
      const r = await getJson(resourceUrl(a, 'subtitles', type, id, extra), {}, 20000);
      return (r?.subtitles ?? []).filter((s: any) => s?.url).map((s: any) => ({ id: String(s.id ?? s.url), url: s.url, lang: String(s.lang ?? ''), addon: a.manifest.name }));
    } catch {
      return [];
    }
  }));
  return [...(stream?.subtitles ?? []), ...res.flat()];
}
