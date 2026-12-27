import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useKeepAwake } from 'expo-keep-awake';
import { getState, setChan, setState, useStore, type ChannelPrefs } from '../lib/store';
import type { Playable } from '../lib/types';
import { useReturnFocus } from '../platform/focus';
import { FocusGroup } from '../platform/tv';
import { Power } from '../platform/power';
import { useBack } from './back';
import { Engine, HAS_EXO } from './Engine';
import type { Buffer, EngineKind, EngineRef, Fit, Track, VideoStats } from './engine.types';
import { Button, Press, Icon, type IconName } from './kit';
import { C } from './theme';

const NO: ChannelPrefs = {};
/** Sve što se o slici zna dok svira; osvježava se bez ponovnog crtanja ekrana */
export type Live = Partial<VideoStats> & { measured?: number; moved: number; drawn: number; pos: number };
const fresh = (): Live => ({ moved: Date.now(), drawn: Date.now(), pos: -1 });
const RATES = [24, 25, 30, 50, 60];
const TV_RATES = RATES.slice(1); // TV programi nemaju 24

/**
 * Zajednička logika: dohvati link, pusti ga, prebaci na drugi player ako prvi ne uspije.
 * Prazan id znači da ništa ne svira. Uz memo (ključ kanala) pamte se player, zvuk, slika i međuspremnik tog kanala.
 */
export function usePlayback(load: () => Promise<Playable & { ytId?: string }>, id: string, live: boolean, memo = '') {
  const chosen = useStore((s) => (memo ? s.engines[memo] : undefined));
  const prefs = useStore((s) => (memo ? s.chan[memo] : undefined)) ?? NO;
  const setting = useStore((s) => s.settings.engine);
  const baseBuffer = useStore((s) => s.settings.buffer);
  const pref = chosen ?? setting;
  const first: EngineKind = !HAS_EXO || pref === 'vlc' ? 'vlc' : 'exo';
  const [src, setSrc] = useState<(Playable & { ytId?: string }) | null>(null);
  // privremena zamjena playera vrijedi samo za kanal na kojem se dogodila
  const [swap, setSwap] = useState<{ on: string; kind: EngineKind }>();
  const here = `${id}|${first}`;
  const kind = swap?.on === here ? swap.kind : first;
  const [run, setRun] = useState(0);
  const [error, setError] = useState<string>();
  const [buffering, setBuffering] = useState(true);
  const [tracks, setTracks] = useState<{ audio: Track[]; text: Track[] }>({ audio: [], text: [] });
  const [audio, setAudioId] = useState<number>();
  const [text, setText] = useState<number>();
  const pos = useRef(0);
  const tries = useRef(0);
  const info = useRef<Live>(fresh());
  const samples = useRef<[number, number][]>([]);
  const heals = useRef<number[]>([]);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => { tries.current = 0; pos.current = 0; heals.current = []; }, [id, first]);
  useEffect(() => {
    let on = true;
    info.current = fresh(); samples.current = [];
    setSrc(null); setError(undefined); setBuffering(true); setTracks({ audio: [], text: [] }); setAudioId(undefined); setText(undefined);
    if (!id) return;
    loadRef.current().then((s) => on && setSrc(s), (e) => on && (setError(e?.message ?? 'Ne mogu dohvatiti link.'), setBuffering(false)));
    return () => { on = false; };
  }, [id, run]);

  useEffect(() => {
    if (!live) return;
    // Kad se TV ugasi ili otvori druga aplikacija, prijenos se prekida (oslobađa vezu kod pružatelja), a pri povratku kreće svjež.
    let away = false;
    const a = AppState.addEventListener('change', (st) => {
      if (st === 'background') { away = true; setSrc(null); }
      else if (st === 'active' && away) { away = false; tries.current = 0; setRun((r) => r + 1); }
    });
    return () => a.remove();
  }, [live]);

  // zapis zvuka koji je korisnik na ovom kanalu odabrao prošli put
  useEffect(() => {
    const want = prefs.audio?.[kind];
    if (audio !== undefined || !want || tracks.audio.length < 2) return;
    const t = tracks.audio.find((x) => x.name === want);
    if (t && t !== tracks.audio[0]) setAudioId(t.id);
  }, [tracks.audio]);

  const other = () => setSwap({ on: here, kind: kind === 'exo' ? 'vlc' : 'exo' });
  const fail = useCallback((m: string) => {
    tries.current++;
    if (tries.current === 1 && HAS_EXO && (memo && getState().engines[memo] ? false : getState().settings.engine === 'auto')) {
      setSwap({ on: here, kind: first === 'exo' ? 'vlc' : 'exo' });
      setBuffering(true);
    } else if (live && tries.current < 5) {
      setTimeout(() => setRun((r) => r + 1), 1500);
    } else {
      setError(m);
      setBuffering(false);
    }
  }, [live, id, memo, here]);

  return {
    src, kind, error, buffering, tracks, audio, text, pos, info, setText, setBuffering, setTracks, fail, memo, prefs,
    buffer: prefs.buffer ?? baseBuffer,
    setAudio: (n: number) => {
      setAudioId(n);
      const name = tracks.audio.find((x) => x.id === n)?.name;
      if (memo && name) setChan(memo, { audio: { ...prefs.audio, [kind]: name } });
    },
    ok: () => { tries.current = 0; },
    /** player javlja napredak: iz toga znamo teče li slika i koliko sličica u sekundi ima */
    note: (p: number, st?: VideoStats) => {
      const now = Date.now();
      const i = info.current;
      if (Math.abs(p - i.pos) > 0.01) { i.moved = now; i.pos = p; }
      if (!st) { i.drawn = now; return; } // radio ili player koji ne broji sličice
      if (st.frames !== i.frames || !st.frames) i.drawn = now;
      if (st.frames < (i.frames ?? 0)) samples.current = [];
      Object.assign(i, st);
      const l = samples.current;
      l.push([now, st.frames]);
      while (l.length > 2 && now - l[0][0] > 8000) l.shift();
      const dt = (now - l[0][0]) / 1000;
      if (dt > 5) {
        const f = (st.frames - l[0][1]) / dt;
        i.measured = (live ? TV_RATES : RATES).find((r) => Math.abs(f - r) / r < 0.025);
      }
    },
    /** slika je stala: prvo nova veza, zatim drugi player, pa opet nova veza */
    heal: () => {
      const now = Date.now();
      const l = (heals.current = heals.current.filter((t) => now - t < 180e3));
      l.push(now);
      info.current = fresh();
      if (l.length > 6) { setError('Kanal se stalno prekida. Probaj kasnije ili odaberi drugi.'); setBuffering(false); return; }
      if (HAS_EXO && l.length % 2 === 0) other();
      setBuffering(true);
      setRun((r) => r + 1);
    },
    retry: () => { tries.current = 0; heals.current = []; setRun((r) => r + 1); },
    switchEngine: HAS_EXO ? () => {
      const k: EngineKind = kind === 'exo' ? 'vlc' : 'exo';
      if (memo) { setSwap(undefined); setState((s) => ({ engines: { ...s.engines, [memo]: k } })); } else other();
      tries.current = 0; setTracks({ audio: [], text: [] }); setAudioId(undefined); setText(undefined); setError(undefined); setBuffering(true); info.current = fresh(); samples.current = [];
    } : undefined,
  };
}
export type Playback = ReturnType<typeof usePlayback>;

export function Surface({ pb, engineRef, paused, muted, fit, live, shared, startAt, onTime, onEnd, onDuration, style }: {
  pb: Playback; engineRef?: React.Ref<EngineRef>; paused?: boolean; muted?: boolean; fit?: Fit; live?: boolean; shared?: boolean; startAt?: number;
  onTime?: (p: number, d: number) => void; onEnd?: () => void; onDuration?: (d: number) => void; style?: any;
}) {
  // Čuvar: kad slika ili vrijeme predugo stoje, sam obnovi prijenos. Prvo otvaranje dobije više vremena.
  const guard = !!live && !paused && !pb.src?.url?.startsWith('http://127.0.0.1') && !!pb.src?.url && !pb.error;
  const latest = useRef(pb); latest.current = pb;
  useEffect(() => {
    if (!guard) return;
    Object.assign(latest.current.info.current, { moved: Date.now(), drawn: Date.now() });
    const patience = pb.buffer === 'long' ? 14000 : 9000;
    const t = setInterval(() => {
      const { info, heal } = latest.current;
      if (!getState().settings.heal) return;
      const i = info.current;
      if (Date.now() - Math.min(i.moved, i.drawn) > (i.pos < 0 ? 20000 : patience)) heal();
    }, 1000);
    return () => clearInterval(t);
  }, [guard, pb.src?.url, pb.kind, pb.buffer]);
  if (!pb.src?.url || pb.error) return null;
  return (
    <Engine
      key={pb.src.url + pb.kind + (live ? pb.buffer : '')}
      buffer={pb.buffer}
      ref={engineRef}
      kind={pb.kind} url={pb.src.url} headers={pb.src.headers} paused={paused} muted={muted} fit={fit} live={live} shared={shared}
      startAt={pb.pos.current || startAt}
      audioTrack={pb.audio} textTrack={pb.text}
      style={style ?? StyleSheet.absoluteFill}
      onReady={(d) => { pb.setTracks({ audio: d.audio, text: d.text }); onDuration?.(d.duration); }}
      onTime={(p, d, st) => { pb.note(p, st); if (p > 0) { if (!live) pb.pos.current = p; pb.ok(); } onTime?.(p, d); }}
      onBuffer={pb.setBuffering}
      onError={pb.fail}
      onEnd={onEnd}
    />
  );
}

export const KeepAwake = () => { useKeepAwake(); return null; };

export type Option = { key: string; label: string; note?: string; on?: boolean; icon?: IconName; img?: string; act: () => void };
/** Bočni izbornik u playeru (titlovi, zvuk, player) */
export function SidePanel({ title, groups, onClose }: { title: string; groups: { title?: string; items: Option[] }[]; onClose: () => void }) {
  useReturnFocus();
  useBack(() => { onClose(); return true; });
  let focusedOne = false;
  const hasOn = groups.some((g) => g.items.some((i) => i.on));
  return (
    <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
      <Press style={{ flex: 1 }} onPress={onClose} label="Zatvori izbornik" />
      <FocusGroup trap style={{ width: 320, backgroundColor: 'rgba(16,19,24,0.97)', paddingTop: 22, paddingHorizontal: 14 }}>
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 8, marginLeft: 8 }}>{title}</Text>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {groups.map((g, gi) => (
            <View key={gi} style={{ marginBottom: 10 }}>
              {g.title ? <Text style={{ color: C.faint, fontSize: 12, marginLeft: 8, marginVertical: 5 }}>{g.title}</Text> : null}
              {g.items.map((o) => {
                const af = !focusedOne && (o.on || !hasOn);
                if (af) focusedOne = true;
                return (
                  <Press key={o.key} onPress={o.act} autoFocus={af} label={o.label} style={(f) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, minHeight: 38, borderRadius: 7, backgroundColor: f ? C.focus : 'transparent' })}>
                    {(f) => (
                      <>
                        <View style={{ width: o.img ? 30 : 18 }}>{o.img ? <Image source={{ uri: o.img }} style={{ width: 28, height: 28, borderRadius: 6 }} /> : o.on ? <Icon name="check" size={17} color={f ? C.onFocus : C.ember} /> : o.icon ? <Icon name={o.icon} size={17} color={f ? C.onFocus : C.dim} /> : null}</View>
                        <Text numberOfLines={1} style={{ flex: 1, color: f ? C.onFocus : C.text, fontSize: 14 }}>{o.label}</Text>
                        {o.note ? <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.faint, fontSize: 11, maxWidth: 110 }}>{o.note}</Text> : null}
                      </>
                    )}
                  </Press>
                );
              })}
            </View>
          ))}
        </ScrollView>
      </FocusGroup>
    </View>
  );
}

const FITS: { v: Fit; label: string }[] = [{ v: 'contain', label: 'Cijela slika' }, { v: 'cover', label: 'Popuni ekran (reže rubove)' }, { v: 'fill', label: 'Rastegni' }];
const BUFFERS: { v: Buffer; label: string; note: string }[] = [{ v: 'short', label: 'Kratak', note: 'brže mijenjanje' }, { v: 'normal', label: 'Normalan', note: '' }, { v: 'long', label: 'Dugačak', note: 'ako šteka' }];
export const secs = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${(Math.abs(ms) / 1000).toFixed(2).replace('.', ',')} s`;
export function commonOptions(pb: Playback, fit: Fit, setFit: (f: Fit) => void, delay = 0, setDelay?: (ms: number) => void) {
  const forChannel = pb.memo ? ' (pamti se za ovaj kanal)' : '';
  const shift = (d: number) => setDelay!(Math.max(-3000, Math.min(3000, delay + d)));
  return [
    { title: 'Zvuk' + forChannel, items: pb.tracks.audio.length ? pb.tracks.audio.map((t, i) => ({ key: 'a' + t.id, label: t.name, on: pb.audio === undefined ? i === 0 : pb.audio === t.id, act: () => pb.setAudio(t.id) })) : [{ key: 'a', label: 'Samo jedan zapis', on: true, act: () => undefined }] },
    { title: 'Slika' + forChannel, items: FITS.map((f) => ({ key: f.v, label: f.label, on: fit === f.v, act: () => setFit(f.v) })) },
    ...(pb.switchEngine ? [{ title: pb.memo ? 'Player' + forChannel : 'Player (promijeni ako nema zvuka ili slika šteka)', items: (['exo', 'vlc'] as const).map((k) => ({ key: k, label: k === 'exo' ? 'ExoPlayer' : 'VLC', on: pb.kind === k, act: () => { if (pb.kind !== k) pb.switchEngine!(); } })) }] : []),
    ...(pb.memo ? [{ title: 'Međuspremnik' + forChannel, items: BUFFERS.map((b) => ({ key: 'b' + b.v, label: b.label, note: b.note, on: pb.buffer === b.v, act: () => { if (pb.buffer !== b.v) setChan(pb.memo, { buffer: b.v }); } })) }] : []),
    ...(setDelay ? [{ title: `Pomak zvuka: ${delay ? secs(delay) : 'nema'}`, items: [
      { key: 'd+', label: 'Zvuk kasnije', note: 'ako žuri', icon: 'fast-forward' as const, act: () => shift(50) },
      { key: 'd-', label: 'Zvuk ranije', note: 'ako kasni', icon: 'fast-rewind' as const, act: () => shift(-50) },
      ...(delay ? [{ key: 'd0', label: 'Poništi pomak', icon: 'restore' as const, act: () => setDelay(0) }] : []),
    ] }] : []),
    { title: 'Podaci', items: [{ key: 'st', label: 'Rezolucija i brzina veze', on: getState().settings.showStats, act: () => setSetting({ showStats: !getState().settings.showStats }) }] },
  ];
}

const CODECS: [RegExp, string][] = [[/hevc|h265|hvc|hev/i, 'H.265'], [/avc|h264/i, 'H.264'], [/av01|av1/i, 'AV1'], [/vp0?9/i, 'VP9'], [/mpeg2|mp2v|mpgv/i, 'MPEG-2']];
/** Mali okvir s podacima o slici i brzini veze */
export function StatsBox({ pb }: { pb: Playback }) {
  const on = useStore((s) => s.settings.showStats);
  const [, tick] = useState(0);
  const rx = useRef<{ t: number; b: number; list: number[] }>({ t: 0, b: 0, list: [] });
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      const b = Power?.rxBytes() ?? 0;
      const now = Date.now();
      if (rx.current.t && b >= rx.current.b) rx.current.list = [...rx.current.list, ((b - rx.current.b) * 8) / ((now - rx.current.t) / 1000)].slice(-6);
      rx.current.t = now; rx.current.b = b;
      tick((x) => x + 1);
    }, 1000);
    return () => { clearInterval(t); rx.current = { t: 0, b: 0, list: [] }; };
  }, [on]);
  if (!on || pb.error) return null;
  const i = pb.info.current;
  const l = rx.current.list;
  const mb = l.length ? l.reduce((a, b) => a + b, 0) / l.length / 1e6 : 0;
  const fps = i.fps || i.measured;
  const q = !i.h ? '' : i.h >= 2000 ? '4K' : i.h >= 1000 ? 'Full HD' : i.h >= 700 ? 'HD' : 'SD';
  const rows = [
    i.w ? `${i.w} × ${i.h}  ${q}` : 'Čekam podatke o slici',
    [fps ? `${String(Math.round(fps * 100) / 100).replace('.', ',')} sl/s` : '', i.codec ? CODECS.find(([r]) => r.test(i.codec!))?.[1] ?? i.codec : '', pb.kind === 'exo' ? 'ExoPlayer' : 'VLC'].filter(Boolean).join(' · '),
    [mb ? `Veza ${mb.toFixed(1).replace('.', ',')} Mb/s` : '', Power?.screenRate() ? `TV ${Math.round(Power.screenRate())} Hz` : ''].filter(Boolean).join(' · '),
  ];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 18, left: 22, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(8,10,13,0.75)' }}>
      {rows.filter(Boolean).map((x, n) => <Text key={n} style={{ color: n ? C.dim : C.text, fontSize: 12, lineHeight: 17, fontVariant: ['tabular-nums'] }}>{x}</Text>)}
    </View>
  );
}

/** Prebaci TV na osvježavanje koje odgovara videu, čim se broj sličica pouzdano zna */
export function useMatchRate(pb: Playback, on: boolean, id: string) {
  const info = pb.info;
  useEffect(() => {
    if (!on || !Power) return;
    const t = setInterval(() => {
      const f = info.current.fps || info.current.measured;
      if (!f || f < 20 || f > 61) return;
      clearInterval(t);
      Power!.matchRate(f);
    }, 1000);
    return () => clearInterval(t);
  }, [on, id, pb.src?.url]);
}

export const PlayError = ({ pb, onBack, onExternal }: { pb: Playback; onBack: () => void; onExternal?: () => void }) => (
  <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
    <Icon name="error-outline" size={36} color={C.bad} />
    <Text style={{ color: C.text, fontSize: 17, fontWeight: '600', marginTop: 8 }}>Reprodukcija nije uspjela</Text>
    <Text style={{ color: C.dim, fontSize: 13, marginTop: 6, marginBottom: 16, textAlign: 'center', maxWidth: 460 }}>{pb.error}</Text>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button title="Pokušaj ponovno" icon="refresh" primary autoFocus onPress={pb.retry} />
      {onExternal ? <Button title="Vanjski player" icon="open-in-new" onPress={onExternal} /> : null}
      <Button title="Natrag" onPress={onBack} />
    </View>
  </View>
);
export const setSetting = (p: Partial<import('../lib/store').Settings>) => setState((s) => ({ settings: { ...s.settings, ...p } }));
