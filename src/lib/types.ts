import type { Headers } from './http';

export type ListConfig = {
  id: string;
  name: string;
  kind: 'xtream' | 'stalker' | 'm3u';
  url: string;
  username?: string;
  password?: string;
  mac?: string;
  serial?: string;
  deviceId?: string;
  epgUrl?: string;
  /** Xtream: oblik slike za TV kanale (bez vrijednosti = ts) */
  format?: 'ts' | 'm3u8';
  /** naziv kojim se player predstavlja serveru */
  agent?: string;
};

export type Category = { id: string; name: string };

export type Channel = {
  id: string;
  name: string;
  number?: number;
  logo?: string;
  categoryId: string;
  epgId?: string;
  /** koliko dana unatrag pružatelj čuva program */
  archiveDays?: number;
  archive?: { mode: string; source?: string };
  /** interni podatak za reprodukciju (id streama, cmd ili URL) */
  ref: string;
};

export type VodItem = {
  id: string;
  name: string;
  poster?: string;
  categoryId: string;
  year?: string;
  rating?: string;
  ref: string;
  ext?: string;
  extra?: any;
};

export type VodInfo = {
  plot?: string;
  backdrop?: string;
  genre?: string;
  cast?: string;
  director?: string;
  year?: string;
  rating?: string;
  runtime?: string;
  trailer?: string;
};

export type Episode = {
  id: string;
  title: string;
  season: number;
  episode: number;
  ref: string;
  ext?: string;
  plot?: string;
  image?: string;
};

export type SeriesInfo = VodInfo & { episodes: Episode[] };

export type Programme = { start: number; stop: number; title: string; desc?: string; id?: string };

export type Playable = { url: string; headers?: Headers };

export type Page<T> = { items: T[]; more: boolean };

export type AccountInfo = { status: string; expires?: number; maxConnections?: string; activeConnections?: string; created?: number; trial?: boolean; formats?: string[]; timezone?: string };

export interface TvProvider {
  /** vlastiti XMLTV vodič, ako ga lista ima */
  guide?: import('./guide').XmlGuide;
  connect(): Promise<AccountInfo>;
  liveCategories(): Promise<Category[]>;
  channels(): Promise<Channel[]>;
  vodCategories(): Promise<Category[]>;
  vod(categoryId: string, page: number): Promise<Page<VodItem>>;
  vodInfo(item: VodItem): Promise<VodInfo>;
  seriesCategories(): Promise<Category[]>;
  series(categoryId: string, page: number): Promise<Page<VodItem>>;
  seriesInfo(item: VodItem): Promise<SeriesInfo>;
  search(query: string): Promise<{ movies: VodItem[]; series: VodItem[] }>;
  epg(channel: Channel): Promise<Programme[]>;
  /** raw: neprekidan tok za snimanje i pauzu uživo (HLS se ne može samo prepisati u datoteku) */
  playChannel(channel: Channel, raw?: boolean): Promise<Playable>;
  /** raspored jednog dana za gledanje unatrag */
  epgDay(channel: Channel, from: number, to: number): Promise<Programme[]>;
  /** offset = sekunde od početka emisije */
  playArchive(channel: Channel, p: Programme, offset: number): Promise<Playable>;
  /** može li se u arhivi početi s bilo koje minute */
  archiveSeek: boolean;
  playVod(item: VodItem): Promise<Playable>;
  playEpisode(series: VodItem, ep: Episode): Promise<Playable>;
}

export const PLAYER_UA = 'DannyTV/1.0 (Android TV)';

/** izvuče YouTube id iz URL-a ili golog id-a */
export function youtubeId(v?: string | null): string | undefined {
  if (!v) return undefined;
  const m = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(v);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(v.trim()) ? v.trim() : undefined;
}

export const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
