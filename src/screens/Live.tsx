import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { channelWatched, getState, setState, toggle, useStore } from '../lib/store';
import type { Channel, TvProvider } from '../lib/types';
import { FocusGroup, isTV, useRemote } from '../platform/tv';
import { useBack } from '../ui/back';
import { ExternalPanel } from '../ui/External';
import { lend, putOnAir, useStage } from '../ui/stage';
import { allowedChannels } from '../lib/visibility';
import { nowPlaying, useAccess, useEpg, useNow } from '../ui/hooks';
import { Button, Icon, Pic, Press } from '../ui/kit';
import { sleepGroups, sleepLabel } from '../ui/sleep';
import { useSession } from '../lib/session';
import { archiveReq } from './Catchup';
import { RecordPanel, useRecordings } from './Recordings';
import { Power } from '../platform/power';
import { useNav } from '../ui/nav';
import { commonOptions, KeepAwake, PlayError, SidePanel, StatsBox } from '../ui/playback';
import { C, clock, time } from '../ui/theme';

/** TV kanal preko cijelog ekrana: gore/dolje mijenja kanal, OK info, lijevo popis, desno zadnje gledani kanal, brojevi skaču na kanal. */
export function LiveScreen({ channels: from, index, provider, listId, active = true }: { channels: Channel[]; index: number; provider: TvProvider; listId: string; active?: boolean }) {
  const nav = useNav();
  const [channels, setChannels] = useState(from);
  const access = useAccess();
  const [i, setI] = useState(index);
  const ch = channels[i];
  const { pb, fit, setFit, moving, delay, setDelay, shift, canPause, togglePause, goLive, notice } = useStage();
  const held = shift?.state === 'hold';
  useStore((x) => x.settings.showStats); // kvačica u izborniku
  useLayoutEffect(() => putOnAir({ ch, provider, listId }), [ch]);
  const [info, setInfo] = useState(true);
  const [list, setList] = useState(false);
  const [panel, setPanel] = useState<'more' | 'sleep' | 'rec' | 'ext' | false>(false);
  const sleep = useSession((x) => x.sleep);
  const asleep = useSession((x) => x.asleep);
  const [digits, setDigits] = useState('');
  const recs = useRecordings(5000);
  const recNow = recs.items.find((r) => r.active && r.channel === `${listId}:${ch.id}`);
  const favs = useStore((s) => s.favChannels[listId]);
  const fav = !!favs?.includes(ch.id);
  const real = useNow();
  const lag = shift?.lag ?? 0;
  const now = (held ? shift!.since : real) - lag; // kod pauze info traka pokazuje ono što se gleda
  const epg = useEpg(listId, provider, ch);
  const cur = nowPlaying(epg, now);
  const next = epg?.find((p) => p.start >= (cur?.stop ?? now));

  const hide = useRef<any>(undefined);
  const wake = useCallback(() => { setInfo(true); clearTimeout(hide.current); hide.current = setTimeout(() => setInfo(false), getState().settings.infoSecs * 1000); }, []);
  useEffect(() => {
    wake();
    const seen = setTimeout(() => channelWatched(listId, ch.id), 3000);
    return () => { clearTimeout(hide.current); clearTimeout(seen); };
  }, [ch.id]);
  const zap = (d: number) => setI((x) => (x + d + channels.length) % channels.length);
  // Desno: na kanal koji se gledao prije ovoga, i kad je iz druge grupe
  const last = async () => {
    const s = getState();
    const id = [s.lastChannel[listId], s.prevChannel[listId]].find((x) => x && x !== ch.id);
    const at = channels.findIndex((c) => c.id === id);
    if (at >= 0) return setI(at);
    wake();
    if (!id) return;
    try {
      const [cats, all] = await Promise.all([provider.liveCategories(), provider.channels()]);
      const ok = allowedChannels(all, cats, getState().listPrefs[listId], access);
      const n = ok.findIndex((c) => c.id === id);
      if (n >= 0) { setChannels(ok); setI(n); }
    } catch { /* ostajemo na ovom kanalu */ }
  };
  const toggleFav = () => setState((s) => ({ favChannels: { ...s.favChannels, [listId]: toggle(s.favChannels[listId], ch.id) } }));
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (!digits) return;
    const t = setTimeout(() => {
      const f = channels.findIndex((c) => c.number === Number(digits));
      if (f >= 0) setI(f);
      setDigits('');
    }, 1500);
    return () => clearTimeout(t);
  }, [digits]);

  useRemote((k, up) => {
    if (up || panel || list || pb.error || asleep || !active) return;
    if (/^\d$/.test(k)) return setDigits((d) => (d + k).slice(-4));
    if (k === 'channelUp') return zap(1);
    if (k === 'channelDown') return zap(-1);
    if (k === 'playPause' || k === 'pause' || k === 'play') { if (canPause && !(k === 'play' && !held) && !(k === 'pause' && held)) togglePause(); return wake(); }
    if (menu) return wake();
    if (k === 'up') zap(getState().settings.zapUp);
    else if (k === 'down') zap(-getState().settings.zapUp);
    else if (k === 'left') setList(true);
    else if (k === 'right') void last();
  });
  useBack(() => {
    if (list) setList(false);
    else if (menu) setMenu(false);
    else nav.back();
    return true;
  }, !panel && active);

  const p = cur ? Math.min(1, (now - cur.start) / (cur.stop - cur.start)) : 0;
  return (
    <View style={{ flex: 1, backgroundColor: pb.error ? '#000' : 'transparent' }}>
      <KeepAwake />
      {!list && !panel && !menu && !pb.error ? (
        <Press autoFocus label="Kanal" style={StyleSheet.absoluteFill as any} onPress={() => { wake(); if (held) togglePause(); else setMenu(true); }} onLongPress={toggleFav} />
      ) : null}
      {held && !panel && !list ? <Held since={shift!.since} name={ch.name} /> : null}
      <StatsBox pb={pb} />
      {notice ? <Text style={{ position: 'absolute', top: 24, alignSelf: 'center', color: C.text, fontSize: 14, backgroundColor: 'rgba(8,10,13,0.9)', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8, overflow: 'hidden' }}>{notice}</Text> : null}
      {pb.buffering && !pb.error && !held ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator size="large" color={C.ember} /></View> : null}
      {pb.error && panel !== 'ext' ? <PlayError pb={pb} onBack={nav.back} onExternal={Power ? () => setPanel('ext') : undefined} /> : null}
      {digits ? <Text style={{ position: 'absolute', top: 28, right: 32, color: C.text, fontSize: 34, fontWeight: '700' }}>{digits}</Text> : null}

      {(info || menu) && !moving && !list && !pb.error ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 28, paddingVertical: 18, backgroundColor: 'rgba(8,10,13,0.9)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pic uri={ch.logo} name={ch.name} fit="contain" style={{ width: 76, height: 50, borderRadius: 6 }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{ch.number}  {ch.name} {fav ? '★ ' : ''}{recNow ? <Text style={{ color: C.bad }}>● snima se</Text> : null}</Text>
              <Text numberOfLines={1} style={{ color: C.text, fontSize: 19, fontWeight: '700', marginTop: 1 }}>{cur?.title ?? (epg ? 'Nema podataka o programu' : ' ')}</Text>
              {cur ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 }}>
                  <Text style={s.t}>{time(cur.start)}</Text>
                  <View style={{ flex: 1, maxWidth: 340, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)' }}><View style={{ width: `${p * 100}%`, height: 4, borderRadius: 2, backgroundColor: C.ember }} /></View>
                  <Text style={s.t}>{time(cur.stop)}</Text>
                </View>
              ) : null}
              {next ? <Text numberOfLines={1} style={{ color: C.dim, fontSize: 12, marginTop: 4 }}>Slijedi {time(next.start)}  {next.title}</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: C.text, fontSize: 18, fontWeight: '600' }}>{time(real)}</Text>
              {shift && !held ? <Text style={{ color: C.ember, fontSize: 12, marginTop: 2 }}>kasniš {clock(lag / 1000)}</Text> : null}
            </View>
          </View>
          {menu || !isTV ? (
            <FocusGroup style={{ gap: 8, marginTop: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button autoFocus small icon="format-list-bulleted" title="Kanali" onPress={() => { setMenu(false); setList(true); }} />
                {canPause ? <Button small icon={held ? 'play-arrow' : 'pause'} title={held ? 'Nastavi' : 'Pauza'} onPress={() => { setMenu(false); togglePause(); }} /> : null}
                {shift ? <Button small icon="live-tv" title="Uživo" onPress={() => { setMenu(false); goLive(); }} /> : null}
                <Button small icon="tune" title="Zvuk i slika" onPress={() => { setMenu(false); setPanel('more'); }} />
                <Button small icon="event-note" title="Raspored" onPress={() => nav.push({ name: 'schedule', ch, provider, listId })} />
                {ch.archiveDays ? <Button small icon="history" title="Gledaj unatrag" onPress={() => nav.push({ name: 'catchup', ch, provider, listId })} /> : null}
                {ch.archiveDays && cur && provider.archiveSeek ? <Button small icon="replay" title="Od početka" onPress={() => nav.push({ name: 'play', req: archiveReq(ch, cur, provider, listId) })} /> : null}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button small icon={fav ? 'star' : 'star-border'} title={fav ? 'Makni iz favorita' : 'U favorite'} onPress={toggleFav} />
                {Power ? <Button small icon="fiber-manual-record" active={!!recNow} title={recNow ? 'Snima se' : 'Snimi'} onPress={() => { setMenu(false); setPanel('rec'); }} /> : null}
                {Power ? <Button small icon="open-in-new" title="Vanjski player" onPress={() => { setMenu(false); setPanel('ext'); }} /> : null}
                <Button small icon="grid-view" title="Više kanala" onPress={() => nav.replace({ name: 'multi', ids: [ch.id], channels, provider, listId })} />
                <Button small icon="bedtime" title={sleepLabel(sleep) ?? 'Sleep timer'} active={!!sleep} onPress={() => { setMenu(false); setPanel('sleep'); }} />
                {!isTV ? <Button small icon="keyboard-arrow-up" title="Sljedeći" onPress={() => zap(1)} /> : null}
                {!isTV ? <Button small icon="keyboard-arrow-down" title="Prethodni" onPress={() => zap(-1)} /> : null}
              </View>
            </FocusGroup>
          ) : null}
        </View>
      ) : null}
      {list ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          <FocusGroup trap style={{ width: 400, maxWidth: '88%', backgroundColor: 'rgba(16,19,24,0.96)', paddingVertical: 14 }}>
            <FlatList data={channels} keyExtractor={(c, n) => c.id + n} initialScrollIndex={Math.max(0, Math.min(channels.length - 1, i - 3))} initialNumToRender={10} windowSize={5} getItemLayout={(_, n) => ({ length: ROW, offset: ROW * n, index: n })}
              renderItem={({ item, index: n }) => <Row ch={item} on={n === i} now={real} provider={provider} listId={listId} onArchive={item.archiveDays ? () => { setList(false); nav.push({ name: 'catchup', ch: item, provider, listId }); } : undefined} onPress={() => { setI(n); setList(false); }} />} />
          </FocusGroup>
          <Press style={{ flex: 1 }} label="Zatvori popis" onPress={() => setList(false)} />
        </View>
      ) : null}
      {panel === 'ext' ? <ExternalPanel title={ch.name} load={() => provider.playChannel(ch)} onLeave={() => lend(true)} onClose={() => setPanel(false)} /> : null}
      {panel === 'rec' ? <RecordPanel ch={ch} cur={cur} provider={provider} listId={listId} now={recNow} onClose={() => { setPanel(false); recs.reload(); }} /> : null}
      {panel === 'sleep' ? <SidePanel title="Sleep timer" onClose={() => setPanel(false)} groups={sleepGroups(sleep, cur ? { label: `Na kraju emisije (${time(cur.stop)})`, value: { at: cur.stop } } : undefined)} /> : null}
      {panel === 'more' ? <SidePanel title="Zvuk i slika" onClose={() => setPanel(false)} groups={[
        ...(pb.tracks.text.length ? [{ title: 'Titlovi', items: [{ key: 'off', label: 'Isključeno', on: pb.text === undefined || pb.text < 0, act: () => pb.setText(-1) }, ...pb.tracks.text.map((x) => ({ key: 't' + x.id, label: x.name, on: pb.text === x.id, act: () => pb.setText(x.id) }))] }] : []),
        ...commonOptions(pb, fit, setFit, delay, Power ? setDelay : undefined)]} /> : null}
    </View>
  );
}
const ROW = 64;
function Row({ ch, on, now, provider, listId, onPress, onArchive }: { ch: Channel; on: boolean; now: number; provider: TvProvider; listId: string; onPress: () => void; onArchive?: () => void }) {
  const epg = useEpg(listId, provider, ch);
  const cur = nowPlaying(epg, now);
  const left = cur ? Math.max(1, Math.round((cur.stop - now) / 60e3)) : 0;
  return (
    <Press autoFocus={on} onPress={onPress} onLongPress={onArchive} label={ch.name} style={(f) => ({ height: ROW - 4, marginBottom: 4, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, marginHorizontal: 6, borderRadius: 8, backgroundColor: f ? C.focus : 'transparent' })}>
      {(f) => {
        const soft = f ? '#4a4d54' : C.dim;
        return (
          <>
            <Pic uri={ch.logo} fit="contain" style={{ width: 46, height: 32, borderRadius: 4 }} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {on ? <Icon name="play-arrow" size={15} color={f ? C.onFocus : C.ember} /> : null}
                <Text numberOfLines={1} style={{ flexShrink: 1, color: f ? C.onFocus : on ? C.ember : C.text, fontSize: 14, fontWeight: '600' }}>{ch.number}  {ch.name}</Text>
                {ch.archiveDays ? <Icon name="history" size={15} color={f ? C.onFocus : C.ember} /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 }}>
                <Text numberOfLines={1} style={{ flex: 1, color: soft, fontSize: 12 }}>{cur?.title ?? (epg ? 'Nema programa' : ' ')}</Text>
                {cur ? <Text style={{ color: soft, fontSize: 11, fontVariant: ['tabular-nums'] }}>{time(cur.start)}–{time(cur.stop)} · još {left} min</Text> : null}
              </View>
              <View style={{ height: 3, borderRadius: 2, marginTop: 4, overflow: 'hidden', backgroundColor: cur ? (f ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)') : 'transparent' }}>
                {cur ? <View style={{ height: 3, borderRadius: 2, width: `${Math.max(1, Math.min(100, ((now - cur.start) / (cur.stop - cur.start)) * 100))}%`, backgroundColor: C.ember }} /> : null}
              </View>
            </View>
          </>
        );
      }}
    </Press>
  );
}

/** Pauzirani program: koliko dugo traje pauza i kako nastaviti */
function Held({ since, name }: { since: number; name: string }) {
  const now = useNow(1000);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <View style={{ alignItems: 'center', paddingHorizontal: 30, paddingVertical: 20, borderRadius: 14, backgroundColor: 'rgba(8,10,13,0.8)' }}>
        <Icon name="pause" size={44} color={C.text} />
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '700', marginTop: 6 }}>{name}</Text>
        <Text style={{ color: C.text, fontSize: 16, marginTop: 4, fontVariant: ['tabular-nums'] }}>Pauza {clock(Math.max(0, now - since) / 1000)}</Text>
        <Text style={{ color: C.dim, fontSize: 13, marginTop: 8 }}>Pritisni OK za nastavak</Text>
      </View>
    </View>
  );
}
const s = StyleSheet.create({ t: { color: C.dim, fontSize: 12, fontVariant: ['tabular-nums'] } });
