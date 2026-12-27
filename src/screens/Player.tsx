import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import type { Subtitle } from '../lib/addons';
import { getProgress, getState, saveProgress, useStore } from '../lib/store';
import { cueAt, langName, langRank, loadCues, type Cue } from '../lib/subtitles';
import { Power } from '../platform/power';
import { FocusGroup, isTV, useRemote } from '../platform/tv';
import { useBack } from '../ui/back';
import type { EngineRef, Fit } from '../ui/engine.types';
import { Button, Press } from '../ui/kit';
import { endsWithVideo, goToSleep, sleepGroups } from '../ui/sleep';
import { useSession } from '../lib/session';
import { useNav, type PlayRequest } from '../ui/nav';
import { commonOptions, KeepAwake, PlayError, setSetting, SidePanel, StatsBox, Surface, useMatchRate, usePlayback } from '../ui/playback';
import { C, clock } from '../ui/theme';
import { ExternalPanel } from '../ui/External';
import { Trailer } from '../ui/Trailer';

export function PlayerScreen({ req }: { req: PlayRequest }) {
  const nav = useNav();
  const engine = useRef<EngineRef>(null);
  const [start] = useState(() => getProgress(req.progressKey));
  // Arhiva se ne može premotavati unutar streama, pa tražimo novi link od te minute.
  const loadAt = req.archive?.loadAt;
  const [base, setBase] = useState(() => (loadAt && start > 30 ? Math.floor(start / 60) * 60 : 0));
  const pb = usePlayback(loadAt ? () => loadAt(base) : req.load, loadAt ? `${req.progressKey}@${base}` : req.progressKey, false);
  const jump = (n: number) => {
    if (loadAt) { const b = Math.floor(n / 60) * 60; if (b === base) pb.retry(); else setBase(b); } else engine.current?.seek(n);
    setT((x) => ({ ...x, pos: n }));
  };
  const [paused, setPaused] = useState(false);
  const [bar, setBar] = useState(true);
  const [panel, setPanel] = useState<'subs' | 'more' | 'sleep' | 'ext' | null>(null);
  const [fit, setFit] = useState<Fit>('contain');
  const [t, setT] = useState({ pos: start, dur: req.archive?.dur ?? 0 });
  const sleep = useSession((x) => x.sleep);
  const asleep = useSession((x) => x.asleep);
  const [barFocus, setBarFocus] = useState(false);
  const [delayMs, setDelayMs] = useState(0);
  useEffect(() => { Power?.setAudioDelay(delayMs); }, [delayMs]);
  useEffect(() => () => Power?.setAudioDelay(0), []);
  const rate = useStore((s) => s.settings.rate);
  useStore((s) => s.settings.showStats);
  useMatchRate(pb, rate !== 'off' && !pb.src?.ytId, req.progressKey);
  useEffect(() => () => Power?.resetRate(), []);
  const [stay, setStay] = useState(false);
  const [lent, setLent] = useState(false); // video je predan vanjskom playeru, naš pušta vezu
  useEffect(() => { const a = AppState.addEventListener('change', (x) => { if (x === 'active') setLent(false); }); return () => a.remove(); }, []);
  const [target, setTarget] = useState<number | null>(null);
  const seekTimer = useRef<any>(undefined);
  const lastSave = useRef(0);
  const cur = useRef(t);
  cur.current = t;

  const store = useCallback(() => {
    const { pos, dur } = cur.current;
    if (!req.local && pos > 30 && dur > 0) saveProgress({ key: req.progressKey, pos, dur, at: Date.now(), title: req.title, subtitle: req.subtitle, poster: req.poster, meta: req.meta });
  }, [req]);
  useEffect(() => store, [store]);

  // --- titlovi ---
  const { subSize, autoSubs } = useStore((s) => s.settings);
  const [subs, setSubs] = useState<Subtitle[]>([]);
  const [sub, setSub] = useState<Subtitle | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [delay, setDelay] = useState(0);
  const [subMsg, setSubMsg] = useState('');
  const pick = useCallback(async (s: Subtitle | null) => {
    setSub(s); setCues([]); setSubMsg('');
    if (!s) return;
    try { setCues(await loadCues(s.url)); } catch (e: any) { setSubMsg(e.message); setSub(null); }
  }, []);
  useEffect(() => {
    let on = true;
    req.subtitles?.().then((l) => {
      if (!on) return;
      const sorted = [...l].sort((a, b) => langRank(a.lang) - langRank(b.lang));
      setSubs(sorted);
      if (autoSubs && sorted[0] && langRank(sorted[0].lang) <= 2) void pick(sorted[0]);
    }).catch(() => undefined);
    return () => { on = false; };
  }, [req]);

  // --- upravljanje ---
  const touch = useRef<any>(undefined);
  const wake = useCallback(() => {
    setBar(true);
    clearTimeout(touch.current);
    touch.current = setTimeout(() => setBar(false), getState().settings.infoSecs * 1000);
  }, []);
  useEffect(() => { wake(); return () => clearTimeout(touch.current); }, []);
  const barVisible = bar || paused;
  // zadnjih 25 sekundi epizode nudi sljedeću
  const left = t.dur > 300 && t.pos > 0 ? Math.ceil(t.dur - t.pos) : Infinity;
  const offer = !!req.next && !stay && !pb.error && !panel && left <= 25 && target === null;

  const seekBy = (d: number) => {
    if (loadAt) d = Math.abs(d) < 60 ? Math.sign(d) * 60 : d * 5; // arhiva ide po minutama
    const dur = cur.current.dur;
    if (!dur) return;
    setTarget((old) => {
      const n = Math.max(0, Math.min(dur - 2, (old ?? cur.current.pos) + d));
      clearTimeout(seekTimer.current);
      seekTimer.current = setTimeout(() => { jump(n); setTarget(null); }, loadAt ? 900 : 500);
      return n;
    });
    wake();
  };
  useRemote((k, up) => {
    if (up || panel || pb.error || asleep || (offer && !barVisible)) return;
    if (['playPause', 'play', 'pause'].includes(k)) { setPaused((p) => (k === 'playPause' ? !p : k === 'pause')); wake(); return; }
    if (k === 'fastForward' || k === 'longRight') return seekBy(60);
    if (k === 'rewind' || k === 'longLeft') return seekBy(-60);
    if (barFocus || !barVisible) {
      if (k === 'right') return seekBy(10);
      if (k === 'left') return seekBy(-10);
    }
    wake();
  });
  useBack(() => { if (offer) { setStay(true); return true; } if (barVisible && !paused && !pb.error && isTV) { setBar(false); return true; } nav.back(); return true; }, !panel);

  const external = Power && !req.local && !pb.src?.ytId ? () => setPanel('ext') : undefined;
  const shown = target ?? t.pos;
  const text = cues.length ? cueAt(cues, t.pos - delay) : '';

  useEffect(() => {
    // Na TV-u YouTube video otvara prava YouTube aplikacija jer se u njoj može upravljati daljinskim.
    if (pb.src?.ytId && isTV) { void Linking.openURL(`https://www.youtube.com/watch?v=${pb.src.ytId}`).catch(() => undefined); nav.back(); }
  }, [pb.src]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <KeepAwake />
      {pb.src?.ytId && !isTV ? <Trailer id={pb.src.ytId} muted={false} interactive style={StyleSheet.absoluteFill} /> : null}
      {lent ? null : <Surface pb={pb} engineRef={engine} paused={paused || asleep} fit={fit} startAt={!loadAt && start > 30 ? start : 0}
        onDuration={(d) => setT((x) => ({ ...x, dur: req.archive?.dur ?? (d || x.dur) }))}
        onTime={(p, d) => {
          if (target === null) setT({ pos: base + p, dur: req.archive?.dur ?? (d || cur.current.dur) });
          if (Date.now() - lastSave.current > 15000) { lastSave.current = Date.now(); store(); }
        }}
        onEnd={() => { store(); if (endsWithVideo()) { goToSleep(); nav.back(); } else if (req.next && !stay) req.next.go(); else nav.back(); }} />}

      {text ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 40, right: 40, bottom: barVisible ? 122 : 30, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 22 * subSize, lineHeight: 29 * subSize, fontWeight: '600', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } }}>{text}</Text>
        </View>
      ) : null}

      {!pb.src?.ytId && !barVisible && !pb.error && !offer ? <Press autoFocus label="Prikaži kontrole" style={StyleSheet.absoluteFill as any} onPress={wake} /> : null}
      {!isTV && !pb.src?.ytId && barVisible && !pb.error ? <Press label="Sakrij kontrole" style={StyleSheet.absoluteFill as any} onPress={() => setBar(false)} /> : null}
      {pb.buffering && !pb.error ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator size="large" color={C.ember} /></View> : null}
      {pb.error && panel !== 'ext' ? <PlayError pb={pb} onBack={nav.back} onExternal={external} /> : null}

      <StatsBox pb={pb} />
      {offer ? (
        <FocusGroup style={{ position: 'absolute', right: 28, bottom: barVisible ? 140 : 30, width: 350, padding: 16, borderRadius: 12, backgroundColor: 'rgba(16,19,24,0.95)' }}>
          <Text style={{ color: C.dim, fontSize: 13, fontVariant: ['tabular-nums'] }}>Sljedeća epizoda za {Math.max(0, left)} s</Text>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: 16, fontWeight: '700', marginTop: 3, marginBottom: 12 }}>{req.next!.title}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small primary autoFocus={!barVisible} icon="skip-next" title="Pusti odmah" onPress={() => { store(); req.next!.go(); }} />
            <Button small title="Ne prelazi dalje" onPress={() => setStay(true)} />
          </View>
        </FocusGroup>
      ) : null}
      {barVisible && !pb.error && !pb.src?.ytId ? (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 24, paddingBottom: 14, backgroundColor: 'rgba(8,10,13,0.75)' }}>
            <Text numberOfLines={1} style={{ color: C.text, fontSize: 19, fontWeight: '700' }}>{req.title}</Text>
            {req.subtitle ? <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13, marginTop: 2 }}>{req.subtitle}</Text> : null}
          </View>
          <FocusGroup style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 24, paddingVertical: 14, backgroundColor: 'rgba(8,10,13,0.88)' }}>
            <Press label="Traka vremena" onFocus={() => setBarFocus(true)} onBlur={() => setBarFocus(false)} style={{ paddingVertical: 7 }}>
              {(f) => (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={s.t}>{clock(shown)}</Text>
                  <View style={{ flex: 1, height: f ? 7 : 4, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.25)' }}>
                    <View style={{ height: '100%', borderRadius: 4, width: `${t.dur ? (shown / t.dur) * 100 : 0}%`, backgroundColor: f ? C.focus : C.ember }} />
                  </View>
                  <Text style={s.t}>{t.dur ? clock(t.dur) : '--:--'}</Text>
                </View>
              )}
            </Press>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <Button icon={loadAt ? 'fast-rewind' : 'replay-10'} title={loadAt ? '1 min' : ''} onPress={() => seekBy(-10)} />
              <Button icon={paused ? 'play-arrow' : 'pause'} title={paused ? 'Nastavi' : 'Pauza'} autoFocus primary onPress={() => { setPaused(!paused); wake(); }} />
              <Button icon={loadAt ? 'fast-forward' : 'forward-10'} title={loadAt ? '1 min' : ''} onPress={() => seekBy(10)} />
              <Button icon="subtitles" title="Titlovi" active={!!sub} onPress={() => setPanel('subs')} />
              <Button icon="tune" title="Zvuk i slika" onPress={() => setPanel('more')} />
              {external ? <Button icon="open-in-new" title="Vanjski player" onPress={external} /> : null}
              <Button icon="bedtime" title="" active={!!sleep} onPress={() => setPanel('sleep')} />
              {start > 30 ? <Button icon="skip-previous" title="Od početka" onPress={() => { jump(0); wake(); }} /> : null}
              {req.next ? <Button icon="skip-next" title="Sljedeća" onPress={() => { store(); req.next!.go(); }} /> : null}
            </View>
          </FocusGroup>
        </>
      ) : null}

      {panel === 'ext' ? <ExternalPanel title={[req.title, req.subtitle].filter(Boolean).join('  ')} pos={loadAt ? 0 : t.pos} load={async () => (loadAt ? loadAt(Math.floor(cur.current.pos / 60) * 60) : req.load())} onLeave={() => { store(); setPaused(true); setLent(true); }} onClose={() => setPanel(null)} /> : null}
      {panel === 'more' ? <SidePanel title="Zvuk i slika" onClose={() => setPanel(null)} groups={commonOptions(pb, fit, setFit, delayMs, Power ? setDelayMs : undefined)} /> : null}
      {panel === 'sleep' ? <SidePanel title="Sleep timer" onClose={() => setPanel(null)} groups={sleepGroups(sleep, { label: 'Na kraju videa', value: { end: true } })} /> : null}
      {panel === 'subs' ? (
        <SidePanel title="Titlovi" onClose={() => setPanel(null)} groups={[
          { title: subMsg || undefined, items: [{ key: 'off', label: 'Isključeno', on: !sub && (pb.text === undefined || pb.text < 0), act: () => { void pick(null); pb.setText(-1); } }] },
          ...(sub ? [{ title: `Podešavanje (kašnjenje ${delay.toFixed(1).replace('.', ',')} s)`, items: [
            { key: 'd-', label: 'Prikaži ranije', note: '−0,5 s', icon: 'fast-rewind' as const, act: () => setDelay((d) => d - 0.5) },
            { key: 'd+', label: 'Prikaži kasnije', note: '+0,5 s', icon: 'fast-forward' as const, act: () => setDelay((d) => d + 0.5) },
            { key: 's+', label: 'Veća slova', icon: 'add' as const, act: () => setSetting({ subSize: Math.min(2, subSize + 0.1) }) },
            { key: 's-', label: 'Manja slova', icon: 'remove' as const, act: () => setSetting({ subSize: Math.max(0.6, subSize - 0.1) }) },
          ] }] : []),
          ...(pb.tracks.text.length ? [{ title: 'U videu', items: pb.tracks.text.map((x) => ({ key: 'e' + x.id, label: x.name, on: !sub && pb.text === x.id, act: () => { void pick(null); pb.setText(x.id); } })) }] : []),
          { title: 'Iz dodataka', items: subs.length ? subs.slice(0, 60).map((x, i) => ({ key: x.addon + x.id + i, label: langName(x.lang), note: x.addon, on: sub === x, act: () => { pb.setText(-1); void pick(x); } })) : [{ key: 'none', label: req.subtitles ? 'Nema pronađenih titlova' : 'Za ovaj video nema titlova', act: () => undefined }] },
        ]} />
      ) : null}
    </View>
  );
}
const s = StyleSheet.create({ t: { color: C.text, fontSize: 13, fontVariant: ['tabular-nums'], minWidth: 44, textAlign: 'center' } });
