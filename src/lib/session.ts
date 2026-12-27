// Stanje koje ne smije preživjeti gašenje: otključana zaštita i sleep timer.
import { useSyncExternalStore } from 'react';

export type Sleep = { at: number } | { end: true };
type S = { unlockedUntil: number; sleep?: Sleep; asleep: boolean; stop: number };
let s: S = { unlockedUntil: 0, asleep: false, stop: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<S>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
export const session = () => s;
export function useSession<T>(sel: (x: S) => T): T {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => sel(s), () => sel(s));
}

let relock: ReturnType<typeof setTimeout> | undefined;
/** minutes = 0: otključano do izlaska iz aplikacije ili gašenja TV-a */
export function unlock(minutes: number) {
  clearTimeout(relock);
  set({ unlockedUntil: minutes ? Date.now() + minutes * 60e3 : Infinity });
  if (minutes) relock = setTimeout(lock, minutes * 60e3);
}
export function lock() { clearTimeout(relock); set({ unlockedUntil: 0 }); }
export const isUnlocked = () => s.unlockedUntil > Date.now();

export const setSleep = (sleep?: Sleep) => set({ sleep });
export function addSleep(min: number) {
  const base = s.sleep && 'at' in s.sleep ? s.sleep.at : Date.now();
  const at = base + min * 60e3;
  set({ sleep: at > Date.now() + 30e3 ? { at } : undefined });
}
export const setAsleep = (asleep: boolean) => set({ asleep, ...(asleep ? { sleep: undefined } : {}) });
/** ugasi i mali pregled kanala u vodiču */
export const stopPreview = () => set({ stop: s.stop + 1 });
