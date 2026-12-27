import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { getState, setState, useStore } from '../lib/store';
import type { Category, Channel, TvProvider } from '../lib/types';
import { arrange, groupLocked } from '../lib/visibility';
import { useReturnFocus } from '../platform/focus';
import { FocusGroup, isTV } from '../platform/tv';
import { useSession } from '../lib/session';
import { useBack } from '../ui/back';
import { useAccess, useAsync } from '../ui/hooks';
import { Button, Icon, Pic, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { KeepAwake, SidePanel, Surface, usePlayback } from '../ui/playback';
import { Text } from '../ui/Text';
import { C, useLayout } from '../ui/theme';

const MAX = 4;
/** Do četiri kanala odjednom; čuje se onaj koji je odabran. */
export function MultiScreen({ ids, channels, provider, listId, active }: { ids: string[]; channels: Channel[]; provider: TvProvider; listId: string; active: boolean }) {
  const nav = useNav();
  const { width, height, phone } = useLayout();
  const by = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const [list, setList] = useState<string[]>(ids);
  const saved = useStore((s) => s.multi[listId])?.filter((x) => by.has(x));
  const [sel, setSel] = useState(ids[0]);
  const [pick, setPick] = useState<number | null>(null); // mjesto koje se puni
  const [menu, setMenu] = useState<number | null>(null);
  const [hint, setHint] = useState(true);
  const asleep = useSession((s) => s.asleep);
  const info = useAsync(() => provider.connect(), [listId]);
  const max = Number(info.data?.maxConnections) || 0;
  useEffect(() => { const t = setTimeout(() => setHint(false), 8000); return () => clearTimeout(t); }, [list.length]);
  useEffect(() => { if (list.length > 1) setState((s) => ({ multi: { ...s.multi, [listId]: list } })); }, [list]);
  useBack(() => {
    if (pick !== null) setPick(null); else nav.back();
    return true;
  }, active && menu === null);

  const put = (at: number, id: string) => { setList((l) => { const n = l.filter((x, i) => x !== id || i === at); n[Math.min(at, n.length)] = id; return n; }); setSel(id); setPick(null); };
  const remove = (at: number) => { const n = list.filter((_, i) => i !== at); setMenu(null); if (!n.length) return nav.back(); setList(n); setSel(n[0]); };
  const tiles = list.length < MAX ? list.length + 1 : list.length;
  const portrait = height > width;
  const cols = tiles <= 2 ? (portrait ? 1 : 2) : 2;
  const rowsN = Math.ceil(tiles / cols);
  const w = Math.min(width / cols, ((height / rowsN) * 16) / 9);
  const h = (w * 9) / 16;
  const on = active && !asleep;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <KeepAwake />
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center' }}>
        {list.map((id, i) => <Tile key={id} listId={listId} ch={by.get(id)!} w={w} h={h} on={on} loud={sel === id} first={sel === id} provider={provider} onFocus={() => setSel(id)} onPress={() => { if (!isTV && sel !== id) setSel(id); else setMenu(i); }} />)}
        {list.length < MAX ? (
          <Press label="Dodaj kanal" onPress={() => setPick(list.length)} style={(f) => ({ width: w, height: h, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: f ? C.focus : '#000', backgroundColor: C.panel })}>
            <Icon name="add" size={34} color={C.dim} /><Text style={{ color: C.dim, fontSize: 14, marginTop: 4 }}>Dodaj kanal</Text>
          </Press>
        ) : null}
      </View>
      {hint && on && pick === null && menu === null ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 16, left: 0, right: 0, alignItems: 'center' }}>
          <Text style={{ color: C.text, fontSize: 13, textAlign: 'center', backgroundColor: 'rgba(8,10,13,0.88)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, overflow: 'hidden', maxWidth: '92%' }}>
            {max && list.length > max ? `Tvoja lista dopušta najviše ${max === 1 ? 'jednu vezu' : `${max} veze`} odjednom, pa neki kanali možda neće raditi.` : isTV ? 'Strelicama biraš kanal koji se čuje, OK za izbornik' : 'Dodirni kanal da ga čuješ, još jednom za izbornik'}
          </Text>
        </View>
      ) : null}
      {!isTV ? <View style={{ position: 'absolute', top: phone ? 50 : 14, left: 14 }}><Button small icon="arrow-back" title="Natrag" onPress={nav.back} /></View> : null}
      {menu !== null && list[menu] ? (
        <SidePanel title={by.get(list[menu])!.name} onClose={() => setMenu(null)} groups={[{ items: [
          { key: 'full', label: 'Cijeli ekran', icon: 'fullscreen', act: () => { const c = by.get(list[menu])!; nav.replace({ name: 'live', channels, index: channels.indexOf(c), provider, listId }); } },
          { key: 'ch', label: 'Promijeni kanal', icon: 'swap-horiz', act: () => { setPick(menu); setMenu(null); } },
          { key: 'rm', label: 'Makni', icon: 'close', act: () => remove(menu) },
        ] }, ...(saved && saved.length > 1 && saved.join() !== list.join() ? [{ items: [{ key: 'last', label: 'Vrati zadnji raspored', note: `${saved.length} kanala`, icon: 'restore' as const, act: () => { setList(saved); setSel(saved[0]); setMenu(null); } }] }] : [])]} />
      ) : null}
      {pick !== null ? <Picker channels={channels} provider={provider} listId={listId} taken={list} onPick={(id) => put(pick, id)} onClose={() => setPick(null)} /> : null}
    </View>
  );
}

function Tile({ listId, ch, w, h, on, loud, first, provider, onFocus, onPress }: { listId: string; ch: Channel; w: number; h: number; on: boolean; loud: boolean; first: boolean; provider: TvProvider; onFocus: () => void; onPress: () => void }) {
  const pb = usePlayback(() => provider.playChannel(ch), `${listId}:${ch.id}`, true, `${listId}:${ch.id}`);
  const [af] = useState(first); // fokus samo pri dodavanju
  return (
    <Press autoFocus={af} label={ch.name} onFocus={onFocus} onPress={onPress} style={{ width: w, height: h, borderWidth: 3, borderColor: loud ? C.ember : '#000', overflow: 'hidden', backgroundColor: '#000' }}>
      {on ? <Surface pb={pb} live shared muted={!loud} onEnd={() => pb.fail('Prijenos je prekinut.')} /> : null}
      {pb.buffering && !pb.error ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={C.ember} /></View> : null}
      {pb.error ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 12 }]}><Icon name="error-outline" color={C.dim} /><Text style={{ color: C.dim, fontSize: 12, marginTop: 4, textAlign: 'center' }}>Kanal se ne može otvoriti</Text></View> : null}
      <View style={{ position: 'absolute', left: 8, top: 8, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 }}>
        <Icon name={loud ? 'volume-up' : 'volume-off'} size={13} color={loud ? C.ember : C.dim} /><Text numberOfLines={1} style={{ color: C.text, fontSize: 12 }}>{ch.name}</Text>
      </View>
    </Press>
  );
}

/** Izbor kanala po grupama, sa svim skrivanjima i zaključavanjima */
function Picker({ channels, provider, listId, taken, onPick, onClose }: { channels: Channel[]; provider: TvProvider; listId: string; taken: string[]; onPick: (id: string) => void; onClose: () => void }) {
  useReturnFocus();
  const prefs = useStore((s) => s.listPrefs[listId]);
  const access = useAccess();
  const q = useAsync<Category[]>(() => provider.liveCategories(), [listId]);
  const favs = getState().favChannels[listId] ?? [];
  const has = new Set(channels.map((c) => c.categoryId));
  const groups = [...(favs.length ? [{ id: '*fav', name: 'Favoriti' }] : []), { id: '*', name: 'Svi kanali' }, ...arrange(q.data ?? [], prefs, 'live').filter((g) => has.has(g.id) && !groupLocked(prefs, 'live', g, access))];
  const [sel, setSel] = useState<any>(null);
  const [g, setG] = useState(groups[0].id);
  const list = channels.filter((c) => !taken.includes(c.id) && (g === '*' || (g === '*fav' ? favs.includes(c.id) : c.categoryId === g)));
  return (
    <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
      <Press style={{ flex: 1 }} label="Zatvori izbor" onPress={onClose} />
      <FocusGroup trap style={{ width: 520, maxWidth: '94%', flexDirection: 'row', backgroundColor: C.panel, paddingTop: isTV ? 16 : 54, paddingHorizontal: 10, gap: 8 }}>
        <FocusGroup target={sel} style={{ width: 170 }}><FlatList data={groups} keyExtractor={(x) => x.id} renderItem={({ item: x }) => (
          <Press viewRef={g === x.id ? setSel : undefined} label={x.name} onPress={() => setG(x.id)} onFocus={() => setG(x.id)} style={(f) => ({ height: 36, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : g === x.id ? C.raised : 'transparent' })}>
            {(f) => <Text numberOfLines={1} style={{ color: f ? C.onFocus : g === x.id ? C.ember : C.dim, fontSize: 13, fontWeight: '600' }}>{x.name}</Text>}
          </Press>
        )} /></FocusGroup>
        <FlatList key={g} style={{ flex: 1 }} data={list} keyExtractor={(c) => c.id} getItemLayout={(_, i) => ({ length: 42, offset: 42 * i, index: i })} renderItem={({ item: c, index }) => (
          <Press label={c.name} autoFocus={index === 0 && g === groups[0].id} onPress={() => onPick(c.id)} style={(f) => ({ height: 42, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : 'transparent' })}>
            {(f) => <><Pic uri={c.logo} fit="contain" style={{ width: 38, height: 26, borderRadius: 4 }} /><Text numberOfLines={1} style={{ flex: 1, color: f ? C.onFocus : C.text, fontSize: 13 }}>{c.name}</Text></>}
          </Press>
        )} />
      </FocusGroup>
    </View>
  );
}
