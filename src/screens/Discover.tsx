import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, View } from 'react-native';
import { Text } from '../ui/Text';
import { canPage, homeRows, loadCatalog, loadMeta, type Meta, type Row } from '../lib/addons';
import { getState, setState, useStore } from '../lib/store';
import { Button, Empty, HRow, Poster } from '../ui/kit';
import { useNav } from '../ui/nav';
import { useRowScroll } from '../ui/hooks';
import { C, useLayout } from '../ui/theme';
import { Backdrop, facts } from './Details';

export function DiscoverScreen({ active }: { active: boolean }) {
  const nav = useNav();
  const { height, width, phone } = useLayout();
  const addons = useStore((s) => s.addons);
  const library = useStore((s) => s.library);
  const progress = useStore((s) => s.progress);
  const rows = useMemo(() => homeRows(addons), [addons]);
  const box = useRef<{ hero?: Meta; set?: (m: any) => void }>({}).current; // istaknuti naslov crta samo svoj dio, redovi miruju
  const setHero = useCallback((v: any) => { box.hero = typeof v === 'function' ? v(box.hero) : v; box.set?.(box.hero); }, []);
  const timer = useRef<any>(undefined);
  const want = useRef('');

  // Omot se mora zadržati u fokusu trenutak prije nego dohvatimo detalje i pustimo trailer
  const focus = useCallback((m: Meta) => {
    want.current = m.id;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setHero(m);
      const full = await loadMeta(addons, m.type, m.id);
      if (want.current === m.id && full) setHero({ ...m, ...Object.fromEntries(Object.entries(full).filter(([, v]) => v !== undefined)) } as Meta);
    }, 300);
  }, [addons]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const cont = progress.filter((p) => p.meta);
  const { toRow, listProps } = useRowScroll();
  const all = useMemo<(Row | { key: '*cont' | '*lib' })[]>(() => [...(cont.length ? [{ key: '*cont' as const }] : []), ...(library.length ? [{ key: '*lib' as const }] : []), ...rows], [!cont.length, !library.length, rows]);
  const open = useCallback((m: Meta) => nav.push({ name: 'meta', type: m.type, id: m.id, preview: m }), []);

  if (!rows.length && !library.length) {
    return <Empty icon="extension" title="Nema dodataka s filmovima" text="Dodaj ih preko manifest.json linka, isto kao u Stremiju."><Button primary autoFocus icon="add" title="Dodaj dodatak" onPress={() => nav.push({ name: 'addAddon' })} /></Empty>;
  }
  const pw = getState().settings.posterSize + 14;
  const heroH = phone ? (width * 9) / 16 + 40 : height * 0.5;
  const stub = (p: { type: string; id: string; name: string; poster?: string }): Meta => ({ id: p.id, type: p.type, name: p.name, poster: p.poster });
  return (
    <View style={{ flex: 1 }}>
      <Hero box={box} active={active} height={heroH} />
      <FlatList {...listProps} style={phone ? undefined : { flexGrow: 0, flexShrink: 0, height: height - heroH }} data={all} extraData={[cont, library]} keyExtractor={(r) => r.key} initialNumToRender={4} windowSize={7} removeClippedSubviews={false} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: phone ? 60 : heroH }} // i zadnji red mora moći doći na vrh popisa
        renderItem={({ item, index }) => {
          if (item.key === '*cont') {
            return <HRow title="Nastavi gledati (drži OK za brisanje)" data={cont} keyOf={(p) => p.key} itemWidth={pw} render={(p) => {
              const m = stub({ ...p.meta!, name: p.title, poster: p.poster });
              return <View style={{ width: pw }}><Poster name={p.title} uri={p.poster} progress={p.dur ? p.pos / p.dur : 0} onFocus={() => { toRow(index); focus(m); }} onPress={() => open(m)} onLongPress={() => setState((x) => ({ progress: x.progress.filter((y) => y.key !== p.key) }))} /></View>;
            }} />;
          }
          if (item.key === '*lib') return <HRow title="Moja biblioteka" data={library} keyOf={(p) => p.id} itemWidth={pw} render={(p) => <View style={{ width: pw }}><Poster name={p.name} uri={p.poster} onFocus={() => { toRow(index); focus(stub(p)); }} onPress={() => open(stub(p))} /></View>} />;
          return <CatalogRow row={item as Row} index={index} first={item === rows[0]} toRow={toRow} onFocus={focus} onOpen={open} setHero={setHero} />;
        }} />
    </View>
  );
}

function Hero({ box, active, height: heroH }: { box: { hero?: Meta; set?: (m: any) => void }; active: boolean; height: number }) {
  const { height, width, phone } = useLayout();
  const [hero, set] = useState(box.hero);
  useEffect(() => { box.set = set; set(box.hero); return () => { box.set = undefined; }; }, []);
  return (
    <>
      <Backdrop uri={hero?.background ?? hero?.poster} trailer={hero?.trailer} active={active} height={phone ? (width * 9) / 16 : height * 0.68} />
      <View pointerEvents="none" style={{ height: heroH, justifyContent: 'flex-end', paddingHorizontal: 26, paddingBottom: 14 }}>
        {hero ? (
          <View style={{ maxWidth: 440 }}>
            {hero.logo ? <Image source={{ uri: hero.logo }} accessibilityLabel={hero.name} resizeMode="contain" style={{ width: 220, height: 68 }} /> : <Text numberOfLines={2} style={{ color: C.text, fontSize: 28, lineHeight: 32, fontWeight: '800' }}>{hero.name}</Text>}
            <Text numberOfLines={1} style={{ color: C.dim, fontSize: 12, marginTop: 6 }}>{facts([hero.releaseInfo, hero.imdbRating && `IMDb ${hero.imdbRating}`, hero.runtime, hero.genres?.slice(0, 3).join(', ')])}</Text>
            {!phone ? <Text numberOfLines={3} style={{ color: C.text, fontSize: 13, lineHeight: 18, marginTop: 5 }}>{hero.description}</Text> : null}
          </View>
        ) : null}
      </View>
    </>
  );
}

const CatalogRow = memo(function CatalogRow({ row, index, toRow, first, onFocus, onOpen, setHero }: { row: Row; index: number; toRow: (i: number) => void; first: boolean; onFocus: (m: Meta) => void; onOpen: (m: Meta) => void; setHero: (f: any) => void }) {
  const [items, setItems] = useState<Meta[]>();
  const [err, setErr] = useState(false);
  const busy = useRef(false);
  const end = useRef(false);
  const more = useCallback(async (from: Meta[]) => {
    if (busy.current || end.current) return;
    busy.current = true;
    try {
      const part = await loadCatalog(row, from.length ? { skip: from.length } : {});
      const ids = new Set(from.map((m) => m.id));
      const fresh = part.filter((m) => !ids.has(m.id));
      if (!fresh.length || !canPage(row)) end.current = true;
      setItems([...from, ...fresh]);
      if (first && !from.length && fresh[0]) setHero((h: Meta) => h ?? fresh[0]);
    } catch { if (!from.length) setErr(true); }
    busy.current = false;
  }, [row]);
  useEffect(() => { void more([]); }, [more]);
  if (err || items?.length === 0) return err ? <Text style={{ color: C.faint, fontSize: 12, marginLeft: 24, marginBottom: 14 }}>{row.title}: dodatak ne odgovara</Text> : null;
  const wide = items?.[0]?.posterShape === 'landscape';
  const w = wide ? getState().settings.posterSize * 1.7 : getState().settings.posterSize;
  if (!items) return <View style={{ height: 60 + getState().settings.posterSize * 1.5, paddingLeft: 24 }}><Text style={{ color: C.text, fontSize: 14, fontWeight: '600', marginBottom: 6 }}>{row.title}</Text><View style={{ flexDirection: 'row', gap: 10 }}>{Array.from({ length: 8 }, (_, i) => <View key={i} style={{ width: getState().settings.posterSize, height: getState().settings.posterSize * 1.5, borderRadius: 6, backgroundColor: C.panel }} />)}</View></View>;
  return (
    <HRow title={row.title} data={items} keyOf={(m) => m.id} itemWidth={w + 14} onEnd={() => more(items)}
      render={(m, i) => <View style={{ width: w + 14 }}><Poster wide={wide} width={w} name={m.name} uri={m.poster} autoFocus={first && i === 0} onFocus={() => { toRow(index); onFocus(m); }} onPress={() => onOpen(m)} /></View>} />
  );
});
