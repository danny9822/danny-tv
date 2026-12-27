import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Text } from '../ui/Text';
import { getState, useStore } from '../lib/store';
import type { ListConfig, TvProvider, VodItem } from '../lib/types';
import { FocusGroup } from '../platform/tv';
import { arrange, groupLocked } from '../lib/visibility';
import { PinGate } from '../ui/lock';
import { useAccess, useActiveList, useAsync, useRowScroll } from '../ui/hooks';
import { Button, Empty, Loading, Poster, Press } from '../ui/kit';
import { useRecordings } from './Recordings';
import { useNav } from '../ui/nav';
import { C, useLayout } from '../ui/theme';

export function VodTab() {
  const { cfg, provider } = useActiveList();
  const nav = useNav();
  const locked = useStore((s) => s.settings.lockedLists);
  if (!cfg || !provider) return <Empty icon="video-library" title="Videoteka tvoje liste" text="Kad dodaš TV listu, ovdje su njezini filmovi i serije."><Button primary autoFocus icon="add" title="Dodaj listu" onPress={() => nav.push({ name: 'addList' })} /></Empty>;
  return <PinGate on={locked.includes(cfg.id)} title={`${cfg.name} je zaključana`}><Library key={cfg.id} cfg={cfg} provider={provider} /></PinGate>;
}

function Library({ cfg, provider }: { cfg: ListConfig; provider: TvProvider }) {
  const { phone } = useLayout();
  const nav = useNav();
  const recs = useRecordings(0);
  const [kind, setKind] = useState<'movie' | 'series'>('movie');
  const favs = useStore((s) => s.favVod[cfg.id]);
  const cats = useAsync(async () => { await provider.connect(); return kind === 'movie' ? provider.vodCategories() : provider.seriesCategories(); }, [provider, kind]);
  const [sel, setSel] = useState<any>(null);
  const [cat, setCat] = useState<string>();
  const prefs = useStore((s) => s.listPrefs[cfg.id]);
  const access = useAccess();
  const group = kind === 'movie' ? 'vod' : 'series';
  const shown = useMemo(() => arrange(cats.data ?? [], prefs, group), [cats.data, prefs, group]);
  const isLocked = (g: { id: string; name: string }) => groupLocked(prefs, group, g, access);
  const lockedIds = new Set((cats.data ?? []).filter(isLocked).map((g) => g.id));
  useEffect(() => setCat(cats.data ? shown.find((g) => !isLocked(g))?.id ?? '*fav' : undefined), [cats.data]);
  const groups = useMemo(() => [{ id: '*fav', name: 'Favoriti' }, ...shown], [shown]);
  const tabs = (
    <FocusGroup style={{ flexDirection: 'row', gap: 8, padding: phone ? 12 : 0, paddingBottom: 10 }}>
      <Button small autoFocus title="Filmovi" active={kind === 'movie'} onPress={() => setKind('movie')} />
      <Button small title="Serije" active={kind === 'series'} onPress={() => setKind('series')} />
      {recs.items.length ? <Button small icon="fiber-manual-record" title="" onPress={() => nav.push({ name: 'recordings' })} /> : null}
    </FocusGroup>
  );
  const body = cats.error ? <Empty icon="cloud-off" title="Videoteka nije dostupna" text={cats.error}><Button autoFocus primary icon="refresh" title="Pokušaj ponovno" onPress={cats.retry} /></Empty>
    : !cat ? <Loading /> : lockedIds.has(cat) ? <PinGate on title="Zaključana grupa"><Loading /></PinGate> : <Grid key={kind + cat} cat={cat} kind={kind} provider={provider} listId={cfg.id} favs={(favs ?? []).filter((f) => f.kind === kind && !lockedIds.has(f.categoryId))} />;
  if (phone) {
    return (
      <View style={{ flex: 1 }}>{tabs}
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 10 }} showsHorizontalScrollIndicator={false}>
          {groups.map((g) => <Button small key={g.id} title={g.name} active={g.id === cat} onPress={() => setCat(g.id)} />)}
        </ScrollView>{body}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row', paddingTop: 18 }}>
      <View style={{ width: 200, paddingHorizontal: 10 }}>
        {tabs}
        <FocusGroup target={sel} style={{ flex: 1 }}>
          <FlatList data={groups} keyExtractor={(g) => g.id} showsVerticalScrollIndicator={false} renderItem={({ item: g }) => (
            <Press viewRef={cat === g.id ? setSel : undefined} onPress={() => setCat(g.id)} label={g.name} style={(f) => ({ height: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : g.id === cat ? C.raised : 'transparent' })}>
              {(f) => <Text numberOfLines={1} style={{ color: f ? C.onFocus : g.id === cat ? C.ember : C.dim, fontSize: 13, fontWeight: g.id === cat ? '700' : '500' }}>{lockedIds.has(g.id) ? '🔒 ' : ''}{g.name}</Text>}
            </Press>
          )} />
        </FocusGroup>
      </View>
      {body}
    </View>
  );
}

function Grid({ cat, kind, provider, listId, favs }: { cat: string; kind: 'movie' | 'series'; provider: TvProvider; listId: string; favs: VodItem[] }) {
  const nav = useNav();
  const { width, height, phone } = useLayout();
  const progress = useStore((s) => s.progress);
  const [st, set] = useState<{ items: VodItem[]; page: number; more: boolean; err?: string }>();
  const { toRow, listProps } = useRowScroll();
  const busy = useRef(false);
  const load = async (page: number, prev: VodItem[]) => {
    if (busy.current || cat === '*fav') return;
    busy.current = true;
    try {
      const r = await (kind === 'movie' ? provider.vod(cat, page) : provider.series(cat, page));
      set({ items: [...prev, ...r.items], page, more: r.more });
    } catch (e: any) { set({ items: prev, page, more: false, err: e.message }); }
    busy.current = false;
  };
  useEffect(() => { void load(0, []); }, []);
  const items = cat === '*fav' ? favs : st?.items;
  const area = phone ? width - 12 : width - 60 - 200 - 12;
  const cols = Math.max(3, Math.floor(area / (getState().settings.posterSize + 20)));
  const w = Math.floor(area / cols) - 14;
  if (!items) return <Loading />;
  if (!items.length) return <Empty icon="movie" title={st?.err ? 'Ne mogu učitati' : cat === '*fav' ? 'Još nemaš favorite' : 'Ovdje nema naslova'} text={st?.err ?? (cat === '*fav' ? 'Otvori naslov i odaberi Favorit.' : undefined)} />;
  return (
    <FocusGroup style={{ flex: 1 }}>
      <FlatList {...listProps} removeClippedSubviews={false} data={items} key={cols} numColumns={cols} keyExtractor={(v, i) => v.id + i} initialNumToRender={cols * 3} windowSize={5} contentContainerStyle={{ paddingLeft: phone ? 6 : 0, paddingBottom: phone ? 30 : height * 0.5 }}
        onEndReachedThreshold={1.5} onEndReached={() => { if (st?.more) void load(st.page + 1, st.items); }}
        renderItem={({ item, index }) => {
          const p = progress.find((x) => x.key.startsWith(`${listId}:${kind}:${item.id}:`));
          return <View style={{ width: w + 14, marginBottom: 10 }}><Poster width={w} onFocus={() => toRow(Math.floor(index / cols))} name={item.name} uri={item.poster} badge={Number(item.rating) > 0 ? Number(item.rating).toFixed(1).replace('.', ',') : undefined} progress={p ? p.pos / p.dur : undefined} onPress={() => nav.push({ name: 'vod', item, kind, provider, listId })} /></View>;
        }} />
    </FocusGroup>
  );
}
