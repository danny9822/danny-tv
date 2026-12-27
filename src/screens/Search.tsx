import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../ui/Text';
import { searchAddons, type Meta, type Row } from '../lib/addons';
import { getState, isListLocked, useStore } from '../lib/store';
import { fold, type Channel, type VodItem } from '../lib/types';
import { allowedChannels, groupLocked, isShown, type Kind } from '../lib/visibility';
import { useAccess, useActiveList } from '../ui/hooks';
import { Field, HRow, Loading, Pic, Poster, Press, RowBox, RowScroll } from '../ui/kit';
import { useNav } from '../ui/nav';
import { C } from '../ui/theme';

type Res = { ch: Channel[]; movies: VodItem[]; series: VodItem[]; addons: { row: Row; items: Meta[] }[] };
export function SearchScreen() {
  const nav = useNav();
  const { cfg, provider } = useActiveList();
  const addons = useStore((s) => s.addons);
  const [q, setQ] = useState('');
  const [r, setR] = useState<Partial<Res>>({});
  const access = useAccess();
  const prefs = useStore((s) => (cfg ? s.listPrefs[cfg.id] : undefined));
  const lockedTabs = useStore((s) => s.settings.lockedTabs);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (q.trim().length < 2) { setR({}); setLeft(0); return; }
    let on = true;
    const t = setTimeout(() => {
      setR({});
      const jobs: Promise<Partial<Res>>[] = [];
      if (!(access.on && lockedTabs.includes('discover'))) jobs.push(searchAddons(addons, q.trim()).then((a) => ({ addons: a })));
      if (provider && cfg && !isListLocked(cfg.id)) {
        const cats = (k: Kind) => (k === 'live' ? provider.liveCategories() : k === 'vod' ? provider.vodCategories() : provider.seriesCategories());
        const only = async (k: Kind, l: VodItem[]) => {
          const bad = new Set((await cats(k)).filter((g) => !isShown(prefs?.[k], g.id) || groupLocked(prefs, k, g, access)).map((g) => g.id));
          return l.filter((v) => !bad.has(v.categoryId));
        };
        jobs.push((async () => {
          const all = allowedChannels(await provider.channels(), await cats('live'), prefs, access);
          return { ch: all.filter((c) => fold(c.name).includes(fold(q.trim()))).slice(0, 40) };
        })());
        if (!(access.on && lockedTabs.includes('vod'))) jobs.push(provider.search(q.trim()).then(async (f) => ({ movies: await only('vod', f.movies), series: await only('series', f.series) })));
      }
      setLeft(jobs.length);
      jobs.forEach((j) => j.then((p) => on && setR((x) => ({ ...x, ...p }))).catch(() => undefined).finally(() => on && setLeft((n) => n - 1)));
    }, 600);
    return () => { on = false; clearTimeout(t); };
  }, [q, provider, addons, access, prefs]);
  const vod = (kind: 'movie' | 'series') => (v: VodItem) => <View style={{ width: getState().settings.posterSize + 14 }}><Poster name={v.name} uri={v.poster} onPress={() => nav.push({ name: 'vod', item: v, kind, provider: provider!, listId: cfg!.id })} /></View>;
  const none = q.trim().length >= 2 && !left && !r.ch?.length && !r.movies?.length && !r.series?.length && !r.addons?.length;
  return (
    <RowScroll contentContainerStyle={{ paddingTop: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <RowBox top style={{ paddingHorizontal: 24, maxWidth: 520 }}><Field label="Traži kanale, filmove i serije" value={q} onChangeText={setQ} returnKeyType="search" open /></RowBox>
      {left ? <View style={{ height: 50 }}><Loading /></View> : null}
      {none ? <Text style={{ color: C.dim, marginLeft: 24 }}>Nema rezultata za „{q.trim()}”.</Text> : null}
      {r.ch?.length ? <RowBox><HRow title="Kanali" data={r.ch} keyOf={(c) => c.id} itemWidth={134} render={(c, i) => (
        <Press label={c.name} onPress={() => nav.push({ name: 'live', channels: r.ch!, index: i, provider: provider!, listId: cfg!.id })} style={(f) => ({ width: 124, marginRight: 10, padding: 8, borderRadius: 8, backgroundColor: f ? C.focus : C.panel })}>
          {(f) => <><Pic uri={c.logo} name={c.name} fit="contain" style={{ width: '100%', height: 52, borderRadius: 4 }} /><Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 12, marginTop: 5 }}>{c.name}</Text></>}
        </Press>
      )} /></RowBox> : null}
      {r.movies?.length ? <RowBox><HRow title="Videoteka · Filmovi" data={r.movies} keyOf={(v) => v.id} itemWidth={getState().settings.posterSize + 14} render={vod('movie')} /></RowBox> : null}
      {r.series?.length ? <RowBox><HRow title="Videoteka · Serije" data={r.series} keyOf={(v) => v.id} itemWidth={getState().settings.posterSize + 14} render={vod('series')} /></RowBox> : null}
      {r.addons?.map((a) => <RowBox key={a.row.key}><HRow title={a.row.title} data={a.items} keyOf={(m) => m.id} itemWidth={getState().settings.posterSize + 14} render={(m) => <View style={{ width: getState().settings.posterSize + 14 }}><Poster name={m.name} uri={m.poster} onPress={() => nav.push({ name: 'meta', type: m.type, id: m.id, preview: m })} /></View>} /></RowBox>)}
    </RowScroll>
  );
}
