import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import build from '../build.json';
import type { Channel, TvProvider } from '../lib/types';
import type { Fit } from './engine.types';
import { Surface, usePlayback, type Playback } from './playback';
import { useLayout } from './theme';

/**
 * TV kanal svira na jednom mjestu, ispod svih ekrana. Vodič i puni ekran su prozirni iznad njega,
 * pa se pri prijelazu mijenja samo veličina slike, a prijenos teče bez prekida.
 */
type OnAir = { ch: Channel; provider: TvProvider; listId: string };
type S = { on?: OnAir; quiet: boolean; slot: boolean };
let s: S = { quiet: false, slot: false };
const subs = new Set<() => void>();
const set = (p: Partial<S>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
const useS = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => s, () => s);

export function putOnAir(on: OnAir) {
  if (s.on?.ch.id === on.ch.id && s.on.listId === on.listId) return;
  set({ on, quiet: false });
}
/** gasi prijenos; vodič ga nakon toga ne pali sam */
export const stopOnAir = () => set({ on: undefined, quiet: true });
export const wasStopped = () => s.quiet;
/** aplikacija je tek pokrenuta (i nakon izlaska, kad proces ostane živ): vodič smije sam otvoriti zadnji kanal */
export const start = { fresh: true };
export const freshStart = () => { start.fresh = true; set({ on: undefined, quiet: false }); };
export const useOnAir = (listId: string) => { const { on } = useS(); return on?.listId === listId ? on.ch : undefined; };
/** vodič javlja da na njemu postoji mjesto za mali pregled */
export function usePreviewSlot() { useEffect(() => { set({ slot: true }); return () => set({ slot: false }); }, []); }

export const PREVIEW = { top: 14, right: 14, width: 277, height: 156 };
type View_ = 'full' | 'preview' | 'off';
const Ctx = createContext<{ pb: Playback; view: View_; fit: Fit; setFit: (f: Fit) => void; moving: boolean; landed: () => void }>(null as any);
export const useStage = () => useContext(Ctx);

export function StageProvider({ where, children }: { where: 'live' | 'home' | 'other'; children: React.ReactNode }) {
  const { on, slot } = useS();
  const view: View_ = !on ? 'off' : where === 'live' ? 'full' : where === 'home' && slot ? 'preview' : 'off';
  const key = view === 'off' || !on ? '' : `${on.listId}:${on.ch.id}`;
  const pb = usePlayback(() => on!.provider.playChannel(on!.ch), key, true, true);
  useEffect(() => { if ((build as any).debug && key) void fetch(`${(build as any).debug}/player?k=${encodeURIComponent(`${key.split(':').pop()} ${pb.kind}`)}`).catch(() => undefined); }, [key, pb.kind]);
  const [fit, setFit] = useState<Fit>('contain');
  // dok se slika povećava ili smanjuje, vodič ostaje vidljiv ispod nje
  const [last, setLast] = useState(view);
  const [moving, setMoving] = useState(false);
  if (last !== view) { setLast(view); setMoving(last !== 'off' && view !== 'off'); }
  const landed = useCallback(() => setMoving(false), []);
  const v = useMemo(() => ({ pb, view, fit, setFit, moving, landed }), [pb, view, fit, moving]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/**
 * Slika je uvijek velika kao ekran, a u vodiču je samo smanjena transformacijom. Zato prijelaz radi grafika TV-a:
 * nema novog rasporeda ni nove površine za video, pa ni crnog treptaja. Dok traje, slika je iznad vodiča.
 */
export function StageSurface() {
  const { view } = useStage();
  return view === 'off' ? null : <Zoom />;
}
function Zoom() {
  const { pb, view, fit, moving, landed } = useStage();
  const { width, height } = useLayout();
  const full = view === 'full';
  const [v] = useState(() => new Animated.Value(full ? 1 : 0));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    Animated.timing(v, { toValue: full ? 1 : 0, duration: 320, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => { if (finished) landed(); });
  }, [full]);
  const at = (from: number, to: number) => v.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View collapsable={false} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, zIndex: moving ? 1 : 0, backgroundColor: '#000', overflow: 'hidden',
      transform: [
        { translateX: at((width - PREVIEW.width) / 2 - PREVIEW.right, 0) },
        { translateY: at(PREVIEW.top + PREVIEW.height / 2 - height / 2, 0) },
        { scale: at(Math.min(PREVIEW.width / width, PREVIEW.height / height), 1) },
      ] }}>
      <Surface pb={pb} live fit={full ? fit : 'contain'} onEnd={() => pb.fail('Prijenos je prekinut.')} />
    </Animated.View>
  );
}
