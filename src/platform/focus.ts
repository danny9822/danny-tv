import { createContext, useContext, useEffect, useRef } from 'react';
import { listenFocus } from './focusEvents';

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
  useEffect(() => () => { setTimeout(() => focusView(before), 80); }, []);
}

/** Pamti fokus sloja i vraća ga kad sloj opet postane aktivan */
export function useLayerFocus(on: boolean): FocusMemory {
  const mem = useRef<FocusMemory>({ last: null, preferred: null }).current;
  const was = useRef(on);
  // Android sam prebaci fokus čim se ekran iznad zatvori, zato pamtimo stanje iz trenutka kad je sloj sakriven
  const left = useRef<Ref | null>(null);
  useEffect(() => {
    const back = on && !was.current;
    if (!on && was.current) left.current = mem.last;
    was.current = on;
    if (!back) return;
    const t = setTimeout(() => { if (!focusView(left.current)) focusView(mem.preferred); }, 80);
    return () => clearTimeout(t);
  }, [on]);
  return mem;
}
/** Kartica koja ostaje složena: pri povratku na nju fokus uđe na mjesto gdje je bio, a ekran oko nje i dalje zna zadnji fokus */
export function useTabFocus(on: boolean): FocusMemory {
  const outer = useContext(FocusMemoryCtx);
  const own = useRef<FocusMemory>({ last: null, preferred: null }).current;
  const mem = useRef<FocusMemory>({
    get last() { return own.last; }, set last(v) { own.last = v; outer.last = v; },
    get preferred() { return own.preferred; }, set preferred(v) { own.preferred = v; outer.preferred = v; },
  }).current;
  const was = useRef(on);
  useEffect(() => {
    const back = on && !was.current;
    was.current = on;
    if (!back) return;
    outer.preferred = own.preferred;
    const t = setTimeout(() => { if (!focusView(own.last)) focusView(own.preferred); }, 80);
    return () => clearTimeout(t);
  }, [on]);
  return mem;
}
export const useFocusMemory = () => useContext(FocusMemoryCtx);

/**
 * Fokus gumba. Na Android TV-u u staroj arhitekturi obični onFocus nikad ne stigne (React Native ga tamo preskače),
 * pa pratimo događaje daljinskog koji nose oznaku odabranog elementa.
 */
export function useFocusEvents(ref: Ref, onChange: (focused: boolean) => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => listenFocus(ref, (f) => cb.current(f)), []);
}
