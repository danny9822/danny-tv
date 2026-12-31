import { useEffect, useSyncExternalStore } from 'react';

/** Dok je preko svega otvoreno pitanje, ekrani ispod ne smiju reagirati na tipke */
export const remoteLock = { n: 0, get on() { return this.n > 0; } };
let open = 0;
const subs = new Set<() => void>();
const add = (d: number) => { open += d; subs.forEach((f) => f()); };
/** true dok je otvoren neki prozorčić: ekrani ispod tada ne smiju ni primiti fokus, npr. kad se kanali učitaju tek nakon njega */
export const useModalOpen = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => open > 0, () => open > 0);
/** Za svaki prozorčić preko ekrana. Tipke popuste malo kasnije, da ona koja ga je zatvorila ne stigne do ekrana ispod */
export function useRemoteLock() {
  useEffect(() => {
    remoteLock.n++; add(1);
    return () => { add(-1); setTimeout(() => { remoteLock.n--; }, 150); };
  }, []);
}
