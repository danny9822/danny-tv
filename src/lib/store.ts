import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { getSecure, setSecure } from '../platform/secure';
import type { Addon } from './addons';
import type { Station } from './radio';
import { type ListConfig, type VodItem } from './types';
import { isUnlocked } from './session';
import type { ListPrefs } from './visibility';

export type LibraryItem = { id: string; type: string; name: string; poster?: string };
/** Nastavak gledanja: ili film/epizoda iz dodatka, ili iz videoteke liste */
export type Progress = {
  key: string; pos: number; dur: number; at: number; title: string; subtitle?: string; poster?: string;
  meta?: { type: string; id: string; videoId?: string };
};
/** Što je korisnik namjestio na pojedinom kanalu */
export type ChannelPrefs = { fit?: 'contain' | 'cover' | 'fill'; buffer?: 'short' | 'normal' | 'long'; delay?: number; audio?: Partial<Record<'exo' | 'vlc', string>> };
export type Settings = {
  buffer: 'short' | 'normal' | 'long';
  heal: boolean; showStats: boolean; rate: 'off' | 'movies' | 'all';
  engine: 'auto' | 'exo' | 'vlc';
  trailers: boolean;
  trailerSound: boolean;
  trailerDelay: number;
  subSize: number;
  autoSubs: boolean;
  // izgled
  accent: string; theme: string; textScale: number; rowSize: number; posterSize: number;
  showNumbers: boolean; showLogos: boolean; showPreview: boolean; showAll: boolean; showRecent: boolean;
  sort: 'list' | 'name' | 'number'; infoSecs: number; autoFull: number; zapUp: 1 | -1;
  startTab: string; hiddenTabs: string[];
  // epg
  epgOffset: number; guideHours: number;
  // povijest, pokretanje
  history: boolean; startLast: boolean; autoBoot: boolean; autoWake: boolean;
  autoUpdate: boolean;
  // roditeljska zaštita
  lockSettings: boolean; lockAdult: boolean; lockedLists: string[]; lockedTabs: string[]; relock: number;
};
/** Podsjetnik na emisiju: samo obavijest ili i prebacivanje na kanal */
export type Reminder = { id: string; listId: string; chId: string; chName: string; logo?: string; title: string; start: number; stop: number; mode: 'remind' | 'switch' };
export type State = {
  ready: boolean;
  lists: ListConfig[];
  activeList?: string;
  addons: Addon[];
  debridKey?: string;
  favChannels: Record<string, string[]>;
  favVod: Record<string, (VodItem & { kind: 'movie' | 'series' })[]>;
  library: LibraryItem[];
  progress: Progress[];
  lastChannel: Record<string, string>;
  /** kanal gledan prije zadnjeg, za brzi povratak desnom tipkom */
  prevChannel: Record<string, string>;
  recent: Record<string, string[]>;
  listPrefs: Record<string, ListPrefs>;
  /** zadnji raspored za više kanala odjednom */
  multi: Record<string, string[]>;
  /** player koji je korisnik sam odabrao, po kanalu (lista:kanal) */
  engines: Record<string, 'exo' | 'vlc'>;
  chan: Record<string, ChannelPrefs>;
  reminders: Reminder[];
  radioFavs: Station[]; radioOwn: Station[]; radioRecent: Station[];
  pin?: string;
  /** broj prihvaćene verzije uvjeta */
  terms?: number;
  settings: Settings;
};

const DEFAULT: State = {
  ready: false, lists: [], addons: [], favChannels: {}, favVod: {}, library: [], progress: [], lastChannel: {}, prevChannel: {}, recent: {}, listPrefs: {}, multi: {}, engines: {}, chan: {}, reminders: [], radioFavs: [], radioOwn: [], radioRecent: [],
  settings: { engine: 'auto', buffer: 'normal', heal: true, showStats: false, rate: 'movies', trailers: true, trailerSound: true, trailerDelay: 1.5, subSize: 1, autoSubs: true,
    accent: 'orange', theme: 'dark', textScale: 1, rowSize: 42, posterSize: 98,
    showNumbers: true, showLogos: true, showPreview: true, showAll: true, showRecent: true, sort: 'list', infoSecs: 5, autoFull: 15, zapUp: -1,
    startTab: 'tv', hiddenTabs: [], epgOffset: 0, guideHours: 2,
    history: true, startLast: true, autoBoot: false, autoWake: false, autoUpdate: true,
    lockSettings: true, lockAdult: true, lockedLists: [], lockedTabs: [], relock: 0,
  },
};

let state = DEFAULT;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
const SECURE: (keyof State)[] = ['lists', 'debridKey', 'pin'];

export const getState = () => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  subs.forEach((f) => f());
  if (SECURE.some((k) => k in p)) {
    // svaka lista u svoj zapis: sigurna pohrana na iOS-u ne voli velike vrijednosti
    void setSecure('lists', JSON.stringify(state.lists.map((l) => l.id)));
    for (const l of state.lists) void setSecure('list_' + l.id, JSON.stringify(l));
    void setSecure('debrid', state.debridKey ?? '');
    void setSecure('pin', state.pin ?? '');
  }
  clearTimeout(timer);
  timer = setTimeout(save, 400);
}
export function save() {
  clearTimeout(timer);
  const { ready, lists, debridKey, pin, ...rest } = state;
  return AsyncStorage.setItem('state', JSON.stringify({ ...rest, v: 3 })).catch(() => undefined);
}

export async function hydrate() {
  let saved: Partial<State> = {};
  try {
    saved = JSON.parse((await AsyncStorage.getItem('state')) ?? '{}');
  } catch { /* oštećen zapis: krećemo od početka */ }
  const lists: ListConfig[] = [];
  try {
    for (const id of JSON.parse((await getSecure('lists')) ?? '[]')) {
      const l = await getSecure('list_' + id);
      if (l) lists.push(JSON.parse(l));
    }
  } catch { /* isto */ }
  const old = (saved as any).v;
  const settings = { ...DEFAULT.settings, ...saved.settings };
  if ((old ?? 0) < 3 && saved.settings?.zapUp) settings.zapUp = saved.settings.zapUp === 1 ? -1 : 1; // korisnik je tražio obrnut smjer
  if (!old) settings.trailerSound = true; // do 1.0.4 zvuk trailera je bio isključen
  if ((settings.startTab as string) === 'debrid') settings.startTab = 'tv';
  state = { ...DEFAULT, ...saved, settings, lists, debridKey: (await getSecure('debrid')) || undefined, pin: (await getSecure('pin')) || undefined, ready: true };
  subs.forEach((f) => f());
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => sel(state), () => sel(state));
}

export const toggle = (l: string[] = [], id: string) => (l.includes(id) ? l.filter((x) => x !== id) : [id, ...l]);

export function saveProgress(p: Progress) {
  if (!state.settings.history) return;
  setState((s) => {
    const rest = s.progress.filter((x) => x.key !== p.key && !(p.meta && x.meta?.id === p.meta.id));
    const done = p.dur > 0 && p.pos / p.dur > 0.93;
    return { progress: done ? rest : [p, ...rest].slice(0, 60) };
  });
}
export const getProgress = (key: string) => state.progress.find((p) => p.key === key)?.pos ?? 0;

export const setListPrefs = (id: string, fn: (p: ListPrefs) => Partial<ListPrefs>) =>
  setState((s) => ({ listPrefs: { ...s.listPrefs, [id]: { ...s.listPrefs[id], ...fn(s.listPrefs[id] ?? {}) } } }));

export const setChan = (key: string, p: ChannelPrefs) => setState((s) => ({ chan: { ...s.chan, [key]: { ...s.chan[key], ...p } } }));

export function channelWatched(listId: string, id: string) {
  setState((s) => ({
    ...(s.lastChannel[listId] && s.lastChannel[listId] !== id ? { prevChannel: { ...s.prevChannel, [listId]: s.lastChannel[listId] } } : {}),
    lastChannel: { ...s.lastChannel, [listId]: id },
    ...(s.settings.history ? { recent: { ...s.recent, [listId]: [id, ...(s.recent[listId] ?? []).filter((x) => x !== id)].slice(0, 30) } } : {}),
  }));
}
export function removeList(id: string) {
  const drop = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));
  void setSecure('list_' + id, '');
  setState((s) => ({
    lists: s.lists.filter((l) => l.id !== id), activeList: s.activeList === id ? undefined : s.activeList,
    favChannels: drop(s.favChannels), favVod: drop(s.favVod), recent: drop(s.recent), lastChannel: drop(s.lastChannel), prevChannel: drop(s.prevChannel), listPrefs: drop(s.listPrefs),
    engines: Object.fromEntries(Object.entries(s.engines).filter(([k]) => !k.startsWith(id + ':'))),
    reminders: s.reminders.filter((r) => r.listId !== id),
    chan: Object.fromEntries(Object.entries(s.chan).filter(([k]) => !k.startsWith(id + ':'))),
    progress: s.progress.filter((p) => !p.key.startsWith(id + ':')),
    settings: { ...s.settings, lockedLists: s.settings.lockedLists.filter((x) => x !== id) },
  }));
}
export const isListLocked = (id: string) => !!state.pin && !isUnlocked() && state.settings.lockedLists.includes(id);

const BACKUP = ['lists', 'activeList', 'addons', 'debridKey', 'favChannels', 'favVod', 'library', 'progress', 'recent', 'lastChannel', 'listPrefs', 'multi', 'engines', 'chan', 'radioFavs', 'radioOwn', 'radioRecent', 'settings'] as const;
/** Sve osim PIN-a. Sadrži i lozinke lista, pa korisnik mora čuvati datoteku. */
export const makeBackup = () => JSON.stringify({ app: 'danny-tv', v: 1, data: Object.fromEntries(BACKUP.map((k) => [k, state[k]])) });
export function restoreBackup(b: any) {
  const d = b?.data;
  if (b?.app !== 'danny-tv' || !d || !Array.isArray(d.lists) || !Array.isArray(d.addons)) throw new Error('To nije sigurnosna kopija Danny TV-a.');
  const p: any = {};
  for (const k of BACKUP) {
    const def = DEFAULT[k];
    if (d[k] === undefined || (def !== undefined && (Array.isArray(def) !== Array.isArray(d[k]) || typeof def !== typeof d[k]))) continue;
    p[k] = d[k];
  }
  // samopokretanje ovisi o dozvolama na ovom uređaju, pa ga ne prenosimo
  p.settings = { ...DEFAULT.settings, ...p.settings, autoBoot: state.settings.autoBoot, autoWake: state.settings.autoWake };
  setState(p);
}
