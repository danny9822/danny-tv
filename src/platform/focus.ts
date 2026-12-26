import { createContext, useContext, useEffect, useRef } from 'react';

type Ref = { current: any };
/** Što je zadnje bilo odabrano na jednom ekranu, da se fokus vrati kad se ekran iznad njega zatvori */
export type FocusMemory = { last: Ref | null; preferred: Ref | null };
export const FocusMemoryCtx = createContext<FocusMemory>({ last: null, preferred: null });
export const anywhere: { last: Ref | null } = { last: null };

export function focusView(r: Ref | null | undefined): boolean {
  const el = r?.current;
  if (!el) return false;
  if (el.requestTVFocus) el.requestTVFocus();
  else el.focus?.();
  return true;
}

/** Za bočne izbornike: kad se zatvore, vrati fokus gdje je bio */
export function useReturnFocus() {
  const before = useRef(anywhere.last).current;
  useEffect(() => () => { setTimeout(() => { if (!anywhere.last?.current) focusView(before); }, 80); }, []);
}

/** Pamti fokus sloja i vraća ga kad sloj opet postane aktivan */
export function useLayerFocus(on: boolean): FocusMemory {
  const mem = useRef<FocusMemory>({ last: null, preferred: null }).current;
  const was = useRef(on);
  useEffect(() => {
    const back = on && !was.current;
    was.current = on;
    if (!back) return;
    const t = setTimeout(() => { if (!(mem.last?.current && focusView(mem.last))) focusView(mem.preferred); }, 80);
    return () => clearTimeout(t);
  }, [on]);
  return mem;
}
export const useFocusMemory = () => useContext(FocusMemoryCtx);
