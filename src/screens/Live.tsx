import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { channelWatched, getState, setState, toggle, useStore } from '../lib/store';
import type { Channel, TvProvider } from '../lib/types';
import { FocusGroup, isTV, useRemote } from '../platform/tv';
import { useBack } from '../ui/back';
import { putOnAir, useStage } from '../ui/stage';
import { allowedChannels } from '../lib/visibility';
import { nowPlaying, useAccess, useEpg, useNow } from '../ui/hooks';
import { Button, Icon, Pic, Press } from '../ui/kit';
import { sleepGroups, sleepLabel } from '../ui/sleep';
import { useSession } from '../lib/session';
import { archiveReq } from './Catchup';
import { RecordPanel, useRecordings } from './Recordings';
import { Power } from '../platform/power';
import { useNav } from '../ui/nav';
import { commonOptions, KeepAwake, PlayError, SidePanel } from '../ui/playback';
import { C, time } from '../ui/theme';

/** TV kanal preko cijelog ekrana: gore/dolje mijenja kanal, OK info, lijevo popis, desno zadnje gledani kanal, brojevi skaču na kanal. */
export function LiveScreen({ channels: from, index, provider, listId, active = true }: { channels: Channel[]; index: number; provider: TvProvider; listId: string; active?: boolean }) {
  const nav = useNav();
  const [channels, setChannels] = useState(from);
  const access = useAccess();
  const [i, setI] = useState(index);
  const ch = channels[i];
  const { pb, fit, setFit, moving } = useStage();
  useLayoutEffect(() => putOnAir({ ch, provider, listId }), [ch]);
  useEffect(() => () => setFit('contain'), []);
  const [info, setInfo] = useState(true);
  const [list, setList] = useState(false);
  const [panel, setPanel] = useState<'more' | 'sleep' | 'rec' | false>(false);
  const sleep = useSession((x) => x.sleep);
  const asleep = useSession((x) => x.asleep);
  const [digits, setDigits] = useState('');
  const recs = useRecordings(5000);
  const recNow = recs.items.find((r) => r.active && r.channel === `${listId}:${ch.id}`);
  const favs = useStore((s) => s.favChannels[listId]);
  const fav = !!favs?.includes(ch.id);
  const now = useNow();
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
        <Press autoFocus label="Kanal" style={StyleSheet.absoluteFill as any} onPress={() => { wake(); setMenu(true); }} onLongPress={toggleFav} />
      ) : null}
      {pb.buffering && !pb.error ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator size="large" color={C.ember} /></View> : null}
      {pb.error ? <PlayError pb={pb} onBack={nav.back} /> : null}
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
            <Text style={{ color: C.text, fontSize: 18, fontWeight: '600' }}>{time(now)}</Text>
          </View>
          {menu || !isTV ? (
            <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              <Button autoFocus small icon="format-list-bulleted" title="Kanali" onPress={() => { setMenu(false); setList(true); }} />
              <Button small icon={fav ? 'star' : 'star-border'} title={fav ? 'Makni iz favorita' : 'U favorite'} onPress={toggleFav} />
              {ch.archiveDays && cur && provider.archiveSeek ? <Button small icon="replay" title="Od početka" onPress={() => nav.push({ name: 'play', req: archiveReq(ch, cur, provider, listId) })} /> : null}
              {ch.archiveDays ? <Button small icon="history" title="Gledaj unatrag" onPress={() => nav.push({ name: 'catchup', ch, provider, listId })} /> : null}
              <Button small icon="grid-view" title="Više kanala" onPress={() => nav.replace({ name: 'multi', ids: [ch.id], channels, provider, listId })} />
              {Power ? <Button small icon="fiber-manual-record" active={!!recNow} title={recNow ? 'Snima se' : 'Snimi'} onPress={() => { setMenu(false); setPanel('rec'); }} /> : null}
              <Button small icon="tune" title="Zvuk i slika" onPress={() => { setMenu(false); setPanel('more'); }} />
              <Button small icon="bedtime" title={sleepLabel(sleep) ?? 'Sleep timer'} active={!!sleep} onPress={() => { setMenu(false); setPanel('sleep'); }} />
              {!isTV ? <Button small icon="keyboard-arrow-up" title="Sljedeći" onPress={() => zap(1)} /> : null}
              {!isTV ? <Button small icon="keyboard-arrow-down" title="Prethodni" onPress={() => zap(-1)} /> : null}
            </FocusGroup>
          ) : null}
        </View>
      ) : null}
      {list ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          <FocusGroup trap style={{ width: 330, maxWidth: '88%', backgroundColor: 'rgba(16,19,24,0.96)', paddingVertical: 14 }}>
            <FlatList data={channels} keyExtractor={(c, n) => c.id + n} initialScrollIndex={Math.max(0, i - 4)} getItemLayout={(_, n) => ({ length: 44, offset: 44 * n, index: n })}
              renderItem={({ item, index: n }) => <Row ch={item} on={n === i} provider={provider} listId={listId} onPress={() => { setI(n); setList(false); }} />} />
          </FocusGroup>
          <Press style={{ flex: 1 }} label="Zatvori popis" onPress={() => setList(false)} />
        </View>
      ) : null}
      {panel === 'rec' ? <RecordPanel ch={ch} cur={cur} provider={provider} listId={listId} now={recNow} onClose={() => { setPanel(false); recs.reload(); }} /> : null}
      {panel === 'sleep' ? <SidePanel title="Sleep timer" onClose={() => setPanel(false)} groups={sleepGroups(sleep, cur ? { label: `Na kraju emisije (${time(cur.stop)})`, value: { at: cur.stop } } : undefined)} /> : null}
      {panel === 'more' ? <SidePanel title="Zvuk i slika" onClose={() => setPanel(false)} groups={[
        ...(pb.tracks.text.length ? [{ title: 'Titlovi', items: [{ key: 'off', label: 'Isključeno', on: pb.text === undefined || pb.text < 0, act: () => pb.setText(-1) }, ...pb.tracks.text.map((x) => ({ key: 't' + x.id, label: x.name, on: pb.text === x.id, act: () => pb.setText(x.id) }))] }] : []),
        ...commonOptions(pb, fit, setFit)]} /> : null}
    </View>
  );
}
function Row({ ch, on, provider, listId, onPress }: { ch: Channel; on: boolean; provider: TvProvider; listId: string; onPress: () => void }) {
  const epg = useEpg(listId, provider, ch);
  return (
    <Press autoFocus={on} onPress={onPress} label={ch.name} style={(f) => ({ height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginHorizontal: 6, borderRadius: 7, backgroundColor: f ? C.focus : 'transparent' })}>
      {(f) => (
        <>
          <Pic uri={ch.logo} fit="contain" style={{ width: 40, height: 28, borderRadius: 4 }} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: f ? C.onFocus : on ? C.ember : C.text, fontSize: 13, fontWeight: '600' }}>{ch.number}  {ch.name}</Text>
            <Text numberOfLines={1} style={{ color: f ? '#4a4d54' : C.faint, fontSize: 11 }}>{nowPlaying(epg)?.title ?? ''}</Text>
          </View>
          {on ? <Icon name="play-arrow" size={16} color={f ? C.onFocus : C.ember} /> : null}
        </>
      )}
    </Press>
  );
}
const s = StyleSheet.create({ t: { color: C.dim, fontSize: 12, fontVariant: ['tabular-nums'] } });
