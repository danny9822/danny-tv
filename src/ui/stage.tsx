import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, Easing, Platform } from 'react-native';
import build from '../build.json';
import type { Channel, TvProvider } from '../lib/types';
import type { Fit } from './engine.types';
import { Power } from '../platform/power';
import { remoteLock, useRemote } from '../platform/tv';
import { setChan, useStore } from '../lib/store';
import { Surface, useMatchRate, usePlayback, type Playback } from './playback';
import { useLayout } from './theme';

/**
 * TV kanal svira na jednom mjestu, ispod svih ekrana. Vodič i puni ekran su prozirni iznad njega,
 * pa se pri prijelazu mijenja samo veličina slike, a prijenos teče bez prekida.
 */
type OnAir = { ch: Channel; provider: TvProvider; listId: string };
type S = { on?: OnAir; quiet: boolean; slot: boolean; away?: boolean };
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
export function usePreviewSlot(shown: boolean) { useEffect(() => { if (!shown) return; set({ slot: true }); return () => set({ slot: false }); }, [shown]); }
/** Vanjski player preuzima kanal: naš pušta vezu dok se korisnik ne vrati */
export const lend = (away: boolean) => set({ away });

/** Dok je preko vodiča otvoreno pitanje za izlaz, slika se ne smije sama povećati */
const holds = { n: 0 };
export function useHold() { useEffect(() => { holds.n++; return () => void holds.n--; }, []); }
/**
 * Slika iz malog prozora sama ide na cijeli ekran nakon secs sekundi bez pritiska tipke.
 * Samo dok prijenos stvarno teče: bez kanala, uz učitavanje, grešku ili pauzu ne radi ništa.
 */
export function useAutoFull(on: boolean, secs: number, go: () => void) {
  const { pb, view, shift } = useStage();
  const last = useRef(0);
  const touch = useCallback(() => { last.current = Date.now(); }, []);
  const ready = on && secs > 0 && view === 'preview' && !!pb.src?.url && !pb.error && !pb.buffering && shift?.state !== 'hold';
  const r = useRef({ go, info: pb.info }); r.current = { go, info: pb.info };
  useRemote(touch);
  useEffect(() => { touch(); }, [on, view, pb.src?.url]);
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => {
      const now = Date.now();
      if (holds.n || remoteLock.on) return touch();
      const i = r.current.info.current;
      if (now - last.current < secs * 1000 || i.pos < 0 || now - Math.max(i.moved, i.drawn) > 3000) return;
      touch();
      r.current.go();
    }, 1000);
    return () => clearInterval(t);
  }, [ready, secs]);
  return touch;
}

export const PREVIEW = { top: 14, right: 14, width: 277, height: 156 };
type View_ = 'full' | 'preview' | 'off';
/** Pauza TV programa: hold = pauzirano, play = gleda se s kašnjenjem lag (ms) */
type Shift = { key: string; n: number; state: 'hold' | 'play'; since: number; lag: number; url?: string; fresh: boolean };
type StageValue = {
  pb: Playback; view: View_; fit: Fit; setFit: (f: Fit) => void; moving: boolean; landed: () => void;
  delay: number; setDelay: (ms: number) => void;
  shift?: Shift; canPause: boolean; togglePause: () => void; goLive: () => void; notice?: string;
};
const Ctx = createContext<StageValue>(null as any);
export const useStage = () => useContext(Ctx);

export function StageProvider({ where, children }: { where: 'live' | 'home' | 'other'; children: React.ReactNode }) {
  const { on, slot, away } = useS();
  const view: View_ = !on || away ? 'off' : where === 'live' ? 'full' : where === 'home' && slot ? 'preview' : 'off';
  const key = view === 'off' || !on ? '' : `${on.listId}:${on.ch.id}`;
  const [shiftState, setShift] = useState<Shift>();
  const shift = shiftState?.key === key ? shiftState : undefined;
  // dok je prvi put pauzirano, player je ugašen da oslobodi vezu, a program se sprema na disk
  const id = !shift ? key : shift.fresh ? '' : `${key}#${shift.n}`;
  const pb = usePlayback(() => (shift?.url ? Promise.resolve({ url: shift.url }) : on!.provider.playChannel(on!.ch)), id, true, key);
  const rate = useStore((s) => s.settings.rate);
  useMatchRate(pb, view === 'full' && rate === 'all', id);
  useEffect(() => { if ((build as any).debug && key) void fetch(`${(build as any).debug}/player?k=${encodeURIComponent(`${key.split(':').pop()} ${pb.kind}`)}`).catch(() => undefined); }, [key, pb.kind]);

  const fit: Fit = pb.prefs.fit ?? 'contain';
  const setFit = useCallback((f: Fit) => { if (key) setChan(key, { fit: f }); }, [key]);
  const delay = pb.prefs.delay ?? 0;
  const setDelay = useCallback((ms: number) => { if (key) setChan(key, { delay: ms }); }, [key]);
  useEffect(() => { Power?.setAudioDelay(key ? delay : 0); }, [key, delay]);

  const [notice, setNotice] = useState<string>();
  const say = useCallback((t: string) => setNotice(t), []);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(undefined), 5000); return () => clearTimeout(t); }, [notice]);
  const goLive = useCallback(() => { setShift(undefined); Power?.stopShift(); }, []);
  // promjena kanala, izlazak ili gašenje TV-a: spremljeni dio se briše
  useEffect(() => { if (shiftState && shiftState.key !== key) goLive(); }, [key]);
  useEffect(() => { const a = AppState.addEventListener('change', (x) => { if (x === 'background') goLive(); if (x === 'active') lend(false); }); return () => a.remove(); }, []);
  const now = useRef(shift); now.current = shift;
  const canPause = !!Power && !!key && !pb.error && (!!shift || !!pb.src?.url);
  const togglePause = useCallback(() => {
    const s = now.current;
    if (!s) {
      if (!Power || !on || !key || !pb.src?.url) return;
      const n = Date.now();
      setShift({ key, n, state: 'hold', since: n, lag: 0, fresh: true });
      // mali razmak da pružatelj stigne zatvoriti staru vezu; neke liste dopuštaju samo jednu
      setTimeout(async () => {
        try {
          const live = await on.provider.playChannel(on.ch, true);
          if (now.current?.n !== n) return;
          const url = Power!.startShift(live.url, live.headers ?? {});
          setShift((x) => (x?.n === n ? { ...x, url } : x));
        } catch { if (now.current?.n === n) { goLive(); say('Ovaj kanal se ne može pauzirati.'); } }
      }, 400);
      return;
    }
    if (s.state === 'play') return setShift({ ...s, state: 'hold', since: Date.now() });
    if (!s.url) return;
    const st = Power!.shiftState();
    if (s.fresh && !(st.size > 0)) { goLive(); return say(st.error || 'Ovaj kanal se ne može pauzirati.'); }
    setShift({ ...s, state: 'play', lag: s.lag + Date.now() - s.since, fresh: false });
  }, [key, on, pb.src?.url]);
  // ako spremanje stane dok je pauzirano, reci to odmah, a ne tek kad korisnik nastavi
  useEffect(() => {
    if (!shift?.url || shift.state !== 'hold') return;
    const t = setInterval(() => {
      const st = Power!.shiftState();
      if (st.error && !(st.size > 0)) { goLive(); say(st.error); } else if (st.error) { clearInterval(t); say(`${st.error}. Možeš gledati dio spremljen do sada.`); }
    }, 2000);
    return () => clearInterval(t);
  }, [shift?.url, shift?.state]);

  // dok se slika povećava ili smanjuje, vodič ostaje vidljiv ispod nje
  const [last, setLast] = useState(view);
  const [moving, setMoving] = useState(false);
  if (last !== view) { setLast(view); setMoving(last !== 'off' && view !== 'off'); }
  const landed = useCallback(() => setMoving(false), []);
  const v = useMemo(() => ({ pb, view, fit, setFit, moving, landed, delay, setDelay, shift, canPause, togglePause, goLive, notice }), [pb, view, fit, moving, delay, shift, canPause, togglePause, notice]);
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
  const { pb, view, fit, moving, landed, shift, goLive } = useStage();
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
      <Surface pb={pb} live fit={full ? fit : 'contain'} paused={shift?.state === 'hold'} onEnd={() => (shift ? goLive() : pb.fail('Prijenos je prekinut.'))} />
    </Animated.View>
  );
}
