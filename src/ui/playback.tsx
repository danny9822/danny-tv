import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useKeepAwake } from 'expo-keep-awake';
import { getState, setState, useStore } from '../lib/store';
import type { Playable } from '../lib/types';
import { useReturnFocus } from '../platform/focus';
import { FocusGroup } from '../platform/tv';
import { useBack } from './back';
import { Engine, HAS_EXO } from './Engine';
import type { EngineKind, EngineRef, Fit, Track } from './engine.types';
import { Button, Press, Icon, type IconName } from './kit';
import { C } from './theme';

/**
 * Zajednička logika: dohvati link, pusti ga, prebaci na drugi player ako prvi ne uspije.
 * Prazan id znači da ništa ne svira. S remember se ručno odabrani player pamti za taj id (kanal).
 */
export function usePlayback(load: () => Promise<Playable & { ytId?: string }>, id: string, live: boolean, remember = false) {
  const chosen = useStore((s) => (remember ? s.engines[id] : undefined));
  const setting = useStore((s) => s.settings.engine);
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
  const [audio, setAudio] = useState<number>();
  const [text, setText] = useState<number>();
  const pos = useRef(0);
  const tries = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => { tries.current = 0; pos.current = 0; }, [id, first]);
  useEffect(() => {
    let on = true;
    setSrc(null); setError(undefined); setBuffering(true); setTracks({ audio: [], text: [] }); setAudio(undefined); setText(undefined);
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

  const fail = useCallback((m: string) => {
    tries.current++;
    if (tries.current === 1 && HAS_EXO && (remember && getState().engines[id] ? false : getState().settings.engine === 'auto')) {
      setSwap({ on: here, kind: first === 'exo' ? 'vlc' : 'exo' });
      setBuffering(true);
    } else if (live && tries.current < 5) {
      setTimeout(() => setRun((r) => r + 1), 1500);
    } else {
      setError(m);
      setBuffering(false);
    }
  }, [live, id, remember, here]);

  return {
    src, kind, error, buffering, tracks, audio, text, pos, setAudio, setText, setBuffering, setTracks, fail,
    ok: () => { tries.current = 0; },
    retry: () => { tries.current = 0; setRun((r) => r + 1); },
    switchEngine: HAS_EXO ? () => { const k: EngineKind = kind === 'exo' ? 'vlc' : 'exo'; if (remember) setState((s) => ({ engines: { ...s.engines, [id]: k } })); else setSwap({ on: here, kind: k }); tries.current = 0; setTracks({ audio: [], text: [] }); setAudio(undefined); setText(undefined); setError(undefined); setBuffering(true); } : undefined,
    remember,
  };
}
export type Playback = ReturnType<typeof usePlayback>;

export function Surface({ pb, engineRef, paused, muted, fit, live, shared, startAt, onTime, onEnd, onDuration, style }: {
  pb: Playback; engineRef?: React.Ref<EngineRef>; paused?: boolean; muted?: boolean; fit?: Fit; live?: boolean; shared?: boolean; startAt?: number;
  onTime?: (p: number, d: number) => void; onEnd?: () => void; onDuration?: (d: number) => void; style?: any;
}) {
  if (!pb.src?.url || pb.error) return null;
  return (
    <Engine
      key={pb.src.url + pb.kind}
      ref={engineRef}
      kind={pb.kind} url={pb.src.url} headers={pb.src.headers} paused={paused} muted={muted} fit={fit} live={live} shared={shared}
      startAt={pb.pos.current || startAt}
      audioTrack={pb.audio} textTrack={pb.text}
      style={style ?? StyleSheet.absoluteFill}
      onReady={(d) => { pb.setTracks({ audio: d.audio, text: d.text }); onDuration?.(d.duration); }}
      onTime={(p, d) => { if (p > 0) { if (!live) pb.pos.current = p; pb.ok(); } onTime?.(p, d); }}
      onBuffer={pb.setBuffering}
      onError={pb.fail}
      onEnd={onEnd}
    />
  );
}

export const KeepAwake = () => { useKeepAwake(); return null; };

export type Option = { key: string; label: string; note?: string; on?: boolean; icon?: IconName; act: () => void };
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
                        <View style={{ width: 18 }}>{o.on ? <Icon name="check" size={17} color={f ? C.onFocus : C.ember} /> : o.icon ? <Icon name={o.icon} size={17} color={f ? C.onFocus : C.dim} /> : null}</View>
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
export function commonOptions(pb: Playback, fit: Fit, setFit: (f: Fit) => void) {
  return [
    { title: 'Zvuk', items: pb.tracks.audio.length ? pb.tracks.audio.map((t, i) => ({ key: 'a' + t.id, label: t.name, on: pb.audio === undefined ? i === 0 : pb.audio === t.id, act: () => pb.setAudio(t.id) })) : [{ key: 'a', label: 'Samo jedan zapis', on: true, act: () => undefined }] },
    { title: 'Slika', items: FITS.map((f) => ({ key: f.v, label: f.label, on: fit === f.v, act: () => setFit(f.v) })) },
    ...(pb.switchEngine ? [{ title: pb.remember ? 'Player (pamti se za ovaj kanal)' : 'Player (promijeni ako nema zvuka ili slika šteka)', items: (['exo', 'vlc'] as const).map((k) => ({ key: k, label: k === 'exo' ? 'ExoPlayer' : 'VLC', on: pb.kind === k, act: () => { if (pb.kind !== k) pb.switchEngine!(); } })) }] : []),
  ];
}

export const PlayError = ({ pb, onBack }: { pb: Playback; onBack: () => void }) => (
  <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
    <Icon name="error-outline" size={36} color={C.bad} />
    <Text style={{ color: C.text, fontSize: 17, fontWeight: '600', marginTop: 8 }}>Reprodukcija nije uspjela</Text>
    <Text style={{ color: C.dim, fontSize: 13, marginTop: 6, marginBottom: 16, textAlign: 'center', maxWidth: 460 }}>{pb.error}</Text>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button title="Pokušaj ponovno" icon="refresh" primary autoFocus onPress={pb.retry} />
      <Button title="Natrag" onPress={onBack} />
    </View>
  </View>
);
export const setSetting = (p: Partial<import('../lib/store').Settings>) => setState((s) => ({ settings: { ...s.settings, ...p } }));
