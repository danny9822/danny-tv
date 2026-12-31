import React, { useEffect, useSyncExternalStore } from 'react';
import { countClick, splitSong, type Station } from '../lib/radio';
import { setSleep, useSession } from '../lib/session';
import { getState, setState } from '../lib/store';
import { Power } from '../platform/power';
import { KeepAwake } from './awake';

export type RadioState = 'off' | 'load' | 'play' | 'pause' | 'error';
type Song = { artist?: string; title?: string };
type S = { on?: Station; list: Station[]; state: RadioState; song: Song; error?: string; log: (Song & { at: number })[] };
let s: S = { list: [], state: 'off', song: {}, log: [] };
const subs = new Set<() => void>();
const set = (p: Partial<S>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
export const useRadio = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => s, () => s);
/** bez pjesme: popis stanica se ne crta ponovno svaki put kad krene nova */
export function useRadioOn(): { id?: string; state: RadioState } {
  const k = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => `${s.state}|${s.on?.id ?? ''}`, () => '');
  const i = k.indexOf('|');
  return { id: k.slice(i + 1) || undefined, state: k.slice(0, i) as RadioState };
}
export const radioOn = () => !!s.on;

/** Radio svira u zasebnom Android servisu, pa ne ovisi o tome što je na ekranu */
export function playRadio(st: Station, list?: Station[]) {
  if (!Power) return;
  set({ on: st, list: list ?? s.list, state: 'load', song: {}, error: undefined, log: s.on?.id === st.id ? s.log : [] });
  Power.radioPlay(st.id, st.name, [st.url, ...(st.alt ? [st.alt] : [])], !!st.hls, st.country ?? '');
  countClick(st);
  setState((x) => ({ radioRecent: [st, ...x.radioRecent.filter((r) => r.id !== st.id)].slice(0, 30) }));
}
export function stopRadio() {
  if (!s.on) return;
  set({ on: undefined, state: 'off', song: {}, error: undefined, log: [] });
  Power?.radioStop();
}
export const toggleRadio = () => { if (s.state === 'error' && s.on) playRadio(s.on); else Power?.radioPause(s.state !== 'pause'); };
export function stepRadio(d: 1 | -1) {
  const i = s.list.findIndex((x) => x.id === s.on?.id);
  const n = s.list.length;
  if (n) playRadio(s.list[i < 0 ? 0 : (i + d + n) % n]);
}
export const isRadioFav = (id: string) => getState().radioFavs.some((x) => x.id === id);
export const toggleRadioFav = (st: Station) => setState((x) => ({ radioFavs: x.radioFavs.some((r) => r.id === st.id) ? x.radioFavs.filter((r) => r.id !== st.id) : [...x.radioFavs, st] }));
export const addOwnRadio = (st: Station) => setState((x) => ({ radioOwn: [...x.radioOwn, st] }));
export const removeOwnRadio = (id: string) => setState((x) => ({ radioOwn: x.radioOwn.filter((r) => r.id !== id), radioFavs: x.radioFavs.filter((r) => r.id !== id), radioRecent: x.radioRecent.filter((r) => r.id !== id) }));

Power?.addListener('radio', (e) => {
  if (e.step) return stepRadio(e.step > 0 ? 1 : -1);
  if (!s.on || e.id !== s.on.id) return;
  if (e.state === 'off') { if (e.slept) setSleep(undefined); return set({ on: undefined, state: 'off', song: {}, log: [] }); }
  const song = splitSong(e.title ?? '', s.on.name);
  const fresh = song.title && song.title !== s.log[0]?.title;
  set({ state: e.state, song, error: e.error || undefined, ...(fresh ? { log: [{ ...song, at: Date.now() }, ...s.log].slice(0, 8) } : {}) });
});

/** Dok radio svira ekran ne ide u mirovanje, a sleep timer vrijedi i kad je otvorena druga aplikacija */
export function RadioWatch() {
  const { on, state } = useRadio();
  const sleep = useSession((x) => x.sleep);
  const at = sleep && 'at' in sleep ? sleep.at : 0;
  useEffect(() => { if (on) Power?.radioSleep(at); }, [on?.id, at]);
  return on && state !== 'pause' && state !== 'error' ? <KeepAwake /> : null;
}
