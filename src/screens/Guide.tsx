import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Text } from '../ui/Text';
import { getState, setListPrefs, setState, toggle, useStore } from '../lib/store';
import type { Channel, ListConfig, Programme, TvProvider } from '../lib/types';
import { Power } from '../platform/power';
import { FocusGroup, useRemote } from '../platform/tv';
import { useBack } from '../ui/back';
import { allowedChannels, arrange, groupLocked } from '../lib/visibility';
import { LockedGroup, PinGate } from '../ui/lock';
import { nowPlaying, useAccess, useActiveList, useAsync, useEpg, useNow } from '../ui/hooks';
import { Button, Empty, Icon, Loading, Pic, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { ExternalPanel } from '../ui/External';
import { SidePanel, type Option } from '../ui/playback';
import { PREVIEW, putOnAir, start, stopOnAir, useAutoFull, useOnAir, usePreviewSlot, useStage, wasStopped } from '../ui/stage';
import { alpha, C, time, useLayout } from '../ui/theme';


/** Mala pohrana za jednu vrijednost koju prati samo tko treba */
const makeSpot = () => {
  let v: Channel | undefined;
  const subs = new Set<() => void>();
  return { get: () => v, set: (c?: Channel) => { if (c !== v) { v = c; subs.forEach((f) => f()); } }, sub: (f: () => void) => { subs.add(f); return () => void subs.delete(f); } };
};
type Spot = ReturnType<typeof makeSpot>;

export function GuideScreen({ active, shown }: { active: boolean; shown: boolean }) {
  const { cfg, provider } = useActiveList();
  const nav = useNav();
  const locked = useStore((s) => s.settings.lockedLists);
  if (!cfg || !provider) {
    return <Empty icon="live-tv" title="Dodaj svoju TV listu" text="Xtream prijava, MAG portal s MAC adresom ili M3U link."><Button primary autoFocus icon="add" title="Dodaj listu" onPress={() => nav.push({ name: 'addList' })} />{Power ? <Button icon="phonelink" title="Unesi s mobitela" onPress={() => nav.push({ name: 'remote' })} /> : null}</Empty>;
  }
  return <PinGate on={locked.includes(cfg.id)} title={`${cfg.name} je zaključana`}><Guide key={cfg.id} cfg={cfg} provider={provider} active={active} shown={shown} /></PinGate>;
}

function Guide({ cfg, provider, active, shown }: { cfg: ListConfig; provider: TvProvider; active: boolean; shown: boolean }) {
  const nav = useNav();
  const { phone, width } = useLayout();
  const q = useAsync(async () => {
    await provider.connect();
    const [cats, channels] = await Promise.all([provider.liveCategories(), provider.channels()]);
    return { cats, channels };
  }, [provider]);
  const favs = useStore((s) => s.favChannels[cfg.id]);
  const [cat, setCat] = useState<string>(() => (getState().favChannels[cfg.id]?.length ? '*fav' : '*'));
  const spot = useRef(makeSpot()).current; // kanal na kojem je fokus: mijenja se stalno, pa ga prati samo zaglavlje
  const setFocus = spot.set;
  const [sel, setSel] = useState<any>(null);
  const [begin, setBegin] = useState<{ id: string; cat: string; n?: number }>();
  const playing = useOnAir(cfg.id);
  const setPlaying = (ch?: Channel) => (ch ? putOnAir({ ch, provider, listId: cfg.id }) : stopOnAir());
  const now = useNow();
  const t0 = Math.floor(now / 1800e3) * 1800e3;

  const st = useStore((s) => s.settings);
  const ROW = Math.round(st.rowSize * Math.max(1, st.textScale));
  const prefs = useStore((s) => s.listPrefs[cfg.id]);
  const recent = useStore((s) => s.recent[cfg.id]);
  const access = useAccess();
  const [menu, setMenu] = useState<Channel>();
  const [ext, setExt] = useState<Channel>();
  const allowed = useMemo(() => allowedChannels(q.data?.channels ?? [], q.data?.cats ?? [], prefs, access), [q.data, prefs, access]);
  const groups = useMemo(() => {
    const used = new Set(q.data?.channels.map((c) => c.categoryId));
    return [
      { id: '*fav', name: 'Favoriti', locked: false },
      ...(st.showRecent && st.history ? [{ id: '*rec', name: 'Nedavno gledano', locked: false }] : []),
      ...(st.showAll ? [{ id: '*', name: 'Svi kanali', locked: false }] : []),
      ...arrange((q.data?.cats ?? []).filter((c) => used.has(c.id)), prefs, 'live').map((c) => ({ ...c, locked: groupLocked(prefs, 'live', c, access) })),
    ];
  }, [q.data, prefs, access, st.showAll, st.showRecent, st.history]);
  useEffect(() => { if (q.data && !groups.some((g) => g.id === cat)) setCat(groups.find((g) => !g.locked && g.id[0] !== '*')?.id ?? '*fav'); }, [groups]);
  const catLocked = !!groups.find((g) => g.id === cat)?.locked;
  const list = useMemo(() => {
    if (cat === '*fav' || cat === '*rec') {
      const by = new Map(allowed.map((c) => [c.id, c]));
      return ((cat === '*fav' ? favs : recent) ?? []).map((id) => by.get(id)).filter(Boolean) as Channel[];
    }
    const l = cat === '*' ? allowed : allowed.filter((c) => c.categoryId === cat);
    if (st.sort === 'name') return [...l].sort((a, b) => a.name.localeCompare(b.name, 'hr'));
    if (st.sort === 'number') return [...l].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
    return l;
  }, [allowed, cat, favs, recent, st.sort]);

  useEffect(() => {
    if (!q.data) return;
    const last = allowed.find((c) => c.id === getState().lastChannel[cfg.id]);
    if (last && !wasStopped()) setPlaying(last);
    setFocus(last ?? allowed[0]);
    const at = last && list.includes(last) ? last : list[0];
    if (at) setBegin({ id: at.id, cat });
    if (last && start.fresh && active && getState().settings.startLast) nav.push({ name: 'live', channels: allowed, index: allowed.indexOf(last), provider, listId: cfg.id });
    start.fresh = false;
  }, [q.data]);
  // Natrag u vodiču prvo zaustavi kanal koji svira u kutu
  useBack(() => { if (!playing) return false; setPlaying(undefined); return true; }, active && !menu && !ext);
  useEffect(() => { if (begin && begin.cat !== cat) setBegin(undefined); }, [cat]); // početni fokus vrijedi samo jednom
  // iz punog ekrana se vraćamo na kanal koji se zadnji gledao, i ako je u međuvremenu promijenjen
  const leftOn = useRef<string>(undefined);
  useEffect(() => {
    if (!active) { leftOn.current = playing?.id ?? leftOn.current; return; }
    const was = leftOn.current;
    leftOn.current = undefined;
    if (was && playing && playing.id !== spot.get()?.id && list.some((c) => c.id === playing.id)) { setBegin({ id: playing.id, cat, n: Date.now() }); setFocus(playing); }
  }, [active]);
  // ponovno zaključavanje mora ugasiti i pregled zaključanog kanala
  useEffect(() => { if (q.data && active && playing && !allowed.some((c) => c.id === playing.id)) setPlaying(undefined); const at = spot.get(); if (allowed.length && (!at || !allowed.includes(at))) setFocus(allowed[0]); }, [allowed, active]);

  const listRef = useRef(list); listRef.current = list;
  const playRef = useRef(playing); playRef.current = playing;
  const press = useCallback((c: Channel) => {
    if (phone || !getState().settings.showPreview || playRef.current?.id === c.id) {
      nav.push({ name: 'live', channels: listRef.current, index: Math.max(0, listRef.current.indexOf(c)), provider, listId: cfg.id });
    } else setPlaying(c);
  }, [phone, provider]);
  const touch = useAutoFull(active && !menu && !ext && !phone && st.showPreview, st.autoFull, () => {
    const c = playRef.current;
    if (!c) return;
    const l = listRef.current.includes(c) ? listRef.current : allowed;
    const at = l.findIndex((x) => x.id === c.id);
    if (at >= 0) nav.push({ name: 'live', channels: l, index: at, provider, listId: cfg.id });
  });
  const more = useCallback((c: Channel) => setMenu(c), []);
  const rest = useRef<any>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);
  // Desno na kanalu otvara njegov raspored. Pritisak kojim se tek dolazi iz grupa na kanal se ne broji.
  const zone = useRef('');
  const skip = useRef(false);
  const land = useCallback((c: Channel) => { touch(); if (zone.current === 'grupe') skip.current = true; zone.current = 'kanali'; setFocus(c); }, []);
  useRemote((k, up) => {
    if (up || !active || menu || ext) return;
    const fresh = skip.current;
    skip.current = false;
    const c = spot.get();
    if (k === 'right' && zone.current === 'kanali' && !fresh && c && !phone) nav.push({ name: 'schedule', ch: c, provider, listId: cfg.id });
  });
  const fav = useCallback((c: Channel) => setState((s) => ({ favChannels: { ...s.favChannels, [cfg.id]: toggle(s.favChannels[cfg.id], c.id) } })), []);

  if (q.loading) return <Loading text={`Učitavam ${cfg.name}…`} />;
  if (q.error) return <Empty icon="cloud-off" title={`${cfg.name} nije dostupna`} text={q.error}><Button primary autoFocus title="Pokušaj ponovno" icon="refresh" onPress={q.retry} /><Button title="Postavke" onPress={() => nav.goTab('settings')} /></Empty>;

  const numW = st.showNumbers ? 0 : -30;
  // ako je početni kanal u međuvremenu skriven, fokus ide na prvi koji je ostao
  const firstId = begin?.cat === cat ? (list.some((c) => c.id === begin.id) ? begin.id : list[0]?.id) : undefined;
  const gridW = width - 60 - 168 - 196 - 24 - numW;
  const rows = (
    <FocusGroup style={{ flex: 1 }}>
      {catLocked ? <LockedGroup key={cat} /> : list.length ? (
        <FlatList key={cat + (begin?.cat === cat ? '!' + (begin.n ?? '') : '')} data={list} initialScrollIndex={begin?.cat === cat ? Math.max(0, Math.min(list.length - 1, list.findIndex((c) => c.id === begin.id) - 3)) : 0} keyExtractor={(c, i) => c.id + i} getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
          initialNumToRender={9} maxToRenderPerBatch={4} windowSize={3} removeClippedSubviews={false}
          renderItem={({ item }) => <ChannelRow ch={item} t0={t0} now={now} provider={provider} listId={cfg.id} gridW={phone ? 0 : gridW} playing={playing?.id === item.id} fav={!!favs?.includes(item.id)} onPress={press} onFav={more} onFocus={land} first={firstId === item.id} row={ROW} span={st.guideHours * 3600e3} numbers={st.showNumbers} logos={st.showLogos} />} />
      ) : <Empty icon="star-border" title={cat === '*fav' ? 'Još nemaš favorite' : cat === '*rec' ? 'Još nisi ništa gledao' : 'Grupa je prazna'} text={cat === '*fav' ? 'Na kanalu drži tipku OK i odaberi U favorite.' : undefined} />}
    </FocusGroup>
  );

  const menuItems = (c: Channel): Option[] => {
    const done = (f: () => void) => () => { f(); setMenu(undefined); };
    const flip = (k: 'hiddenChannels' | 'lockedChannels') => done(() => setListPrefs(cfg.id, (p) => ({ [k]: toggle(p[k], c.id) })));
    return [
      ...(playing?.id === c.id ? [{ key: 'stop', label: 'Zaustavi', icon: 'stop' as const, act: done(() => setPlaying(undefined)) }] : []),
      { key: 'sch', label: 'Raspored i podsjetnici', icon: 'event-note', act: done(() => nav.push({ name: 'schedule', ch: c, provider, listId: cfg.id })) },
      { key: 'f', label: favs?.includes(c.id) ? 'Makni iz favorita' : 'U favorite', icon: 'star-border', act: done(() => fav(c)) },
      ...(c.archiveDays ? [{ key: 'a', label: 'Gledaj unatrag', icon: 'history' as const, note: `${c.archiveDays} d`, act: done(() => nav.push({ name: 'catchup', ch: c, provider, listId: cfg.id })) }] : []),
      ...(Power ? [{ key: 'ext', label: 'Vanjski player', icon: 'open-in-new' as const, act: done(() => setExt(c)) }] : []),
      { key: 'm', label: 'Više kanala odjednom', icon: 'grid-view', act: done(() => nav.push({ name: 'multi', ids: [c.id], channels: allowed, provider, listId: cfg.id })) },
      ...(cat === '*rec' ? [{ key: 'r', label: 'Makni iz nedavno gledanih', icon: 'history' as const, act: done(() => setState((s) => ({ recent: { ...s.recent, [cfg.id]: (s.recent[cfg.id] ?? []).filter((x) => x !== c.id) } }))) }] : []),
      { key: 'h', label: 'Sakrij kanal', icon: 'visibility-off', act: flip('hiddenChannels') },
      ...(getState().pin && !access.on ? [{ key: 'l', label: prefs?.lockedChannels?.includes(c.id) ? 'Otključaj kanal' : 'Zaključaj kanal', icon: 'lock-outline' as const, act: flip('lockedChannels') }] : []),
      ...(provider.guide ? [{ key: 'e', label: 'Dodijeli EPG', icon: 'event-note' as const, act: done(() => nav.push({ name: 'epgPick', ch: c, listId: cfg.id, provider })) }] : []),
      ...(access.on ? [] : [{ key: 'g', label: 'Uredi grupe', icon: 'playlist-add-check' as const, act: done(() => nav.push({ name: 'groups', listId: cfg.id })) }]),
    ];
  };
  const panel = menu ? <SidePanel title={menu.name} onClose={() => setMenu(undefined)} groups={[{ items: menuItems(menu) }]} /> : ext ? <ExternalPanel title={ext.name} load={() => provider.playChannel(ext)} onClose={() => setExt(undefined)} /> : null;

  if (phone) {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 12 }} showsHorizontalScrollIndicator={false}>
          {groups.map((g) => <Button key={g.id} small title={g.name} active={cat === g.id} onPress={() => setCat(g.id)} />)}
        </ScrollView>
        {rows}{panel}
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Header spot={spot} shown={shown} provider={provider} listId={cfg.id} now={now} playing={playing} name={cfg.name} preview={st.showPreview} />
      <View style={{ flexDirection: 'row', height: 22, paddingLeft: 168 + 196 + numW }}>
        {Array.from({ length: st.guideHours * 2 }, (_, n) => <Text key={n} style={{ width: gridW / (st.guideHours * 2), color: C.faint, fontSize: 11 }}>{time(t0 + n * 1800e3)}</Text>)}
      </View>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <FocusGroup target={sel} style={{ width: 168, paddingLeft: 8, paddingRight: 8 }}>
          <FlatList data={groups} keyExtractor={(g) => g.id} showsVerticalScrollIndicator={false} renderItem={({ item: g }) => (
            <Press viewRef={cat === g.id ? setSel : undefined} onPress={() => { clearTimeout(rest.current); setCat(g.id); }} onFocus={() => { touch(); zone.current = 'grupe'; clearTimeout(rest.current); rest.current = setTimeout(() => setCat(g.id), 160); }} label={g.name} style={(f) => ({ height: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : cat === g.id ? C.raised : 'transparent' })}>
              {(f) => <Text numberOfLines={1} style={{ color: f ? C.onFocus : cat === g.id ? C.ember : C.dim, fontSize: 13, fontWeight: cat === g.id ? '700' : '500' }}>{g.locked ? '🔒 ' : ''}{g.name}</Text>}
            </Press>
          )} />
        </FocusGroup>
        {rows}
      </View>
      {panel}
    </View>
  );
}

function Header({ spot, shown, provider, listId, now, playing, name, preview }: { spot: Spot; shown: boolean; provider: TvProvider; listId: string; now: number; playing?: Channel; name: string; preview: boolean }) {
  const ch = useSyncExternalStore(spot.sub, spot.get, spot.get);
  const epg = useEpg(listId, provider, ch);
  const cur = nowPlaying(epg, now);
  return (
    <View style={{ height: 184, flexDirection: 'row', padding: 14, paddingLeft: 18, gap: 18 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.faint, fontSize: 12 }}>{name}   {time(now)}</Text>
        {ch ? (
          <>
            <Text numberOfLines={1} style={{ color: C.text, fontSize: 22, fontWeight: '700', marginTop: 6 }}>{cur?.title ?? ch.name}</Text>
            <Text numberOfLines={1} style={{ color: C.ember, fontSize: 13, marginTop: 3 }}>{ch.number}  {ch.name}{cur ? `   ${time(cur.start)}–${time(cur.stop)}` : ''}</Text>
            <Text numberOfLines={4} style={{ color: C.dim, fontSize: 13, lineHeight: 18, marginTop: 6 }}>{cur?.desc ?? ''}</Text>
          </>
        ) : null}
      </View>
      {preview ? <View style={{ width: PREVIEW.width, height: PREVIEW.height, borderRadius: playing ? 0 : 8, overflow: 'hidden', backgroundColor: playing ? 'transparent' : '#000' }}>
        <Preview shown={shown} />
        {playing ? null : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.faint, fontSize: 12 }}>OK za pregled, još jednom za cijeli ekran</Text></View>
        )}
      </View> : null}
    </View>
  );
}
/** Slika je na pozornici ispod vodiča; ovdje su samo poruke iznad nje */
function Preview({ shown }: { shown: boolean }) {
  usePreviewSlot(shown);
  const { pb, view, shift } = useStage();
  if (view !== 'preview') return null;
  if (shift?.state === 'hold') return <Empty icon="pause" title="Pauzirano" />;
  return pb.error ? <Empty icon="error-outline" title="Kanal ne radi" /> : pb.buffering ? <Loading /> : null;
}

const ChannelRow = memo(function ChannelRow({ ch, t0, now, provider, listId, gridW, playing, fav, onPress, onFav, onFocus, first, row, span, numbers, logos }: {
  first: boolean;  row: number; span: number; numbers: boolean; logos: boolean;
  ch: Channel; t0: number; now: number; provider: TvProvider; listId: string; gridW: number; playing: boolean; fav: boolean; onPress: (c: Channel) => void; onFav: (c: Channel) => void; onFocus: (c: Channel) => void;
}) {
  const epg = useEpg(listId, provider, ch);
  const cur = nowPlaying(epg, now);
  const bells = useStore((s) => (s.reminders.length ? s.reminders.filter((r) => r.chId === ch.id && r.listId === listId).map((r) => r.start).join() : ''));
  return (
    <Press autoFocus={first} onPress={() => onPress(ch)} onLongPress={() => onFav(ch)} onFocus={() => onFocus(ch)} label={ch.name} style={{ height: row, flexDirection: 'row', paddingBottom: 3 }}>
      {(f) => (
        <>
          <View style={{ width: gridW ? (numbers ? 192 : 162) : undefined, flex: gridW ? undefined : 1, marginRight: 4, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderRadius: 6, backgroundColor: f ? C.focus : C.panel }}>
            {numbers ? <Text style={{ width: 26, color: f ? C.onFocus : C.faint, fontSize: 11, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{ch.number}</Text> : null}
            {logos ? <Pic uri={ch.logo} fit="contain" style={{ width: 34, height: 24, borderRadius: 3 }} /> : null}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: f ? C.onFocus : playing ? C.ember : C.text, fontSize: 13, fontWeight: '600' }}>{ch.name}</Text>
              {!gridW && cur ? <Text numberOfLines={1} style={{ color: C.faint, fontSize: 11 }}>{cur.title}</Text> : null}
            </View>
            {ch.archiveDays ? <Icon name="history" size={12} color={f ? C.onFocus : C.faint} /> : null}
            {fav ? <Icon name="star" size={13} color={f ? C.onFocus : C.ember} /> : null}
          </View>
          {gridW ? <View style={{ width: gridW }}><Timeline epg={epg} t0={t0} now={now} w={gridW} SPAN={span} bells={bells} /><View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 5, backgroundColor: f ? 'rgba(255,255,255,0.09)' : 'transparent' }} /></View> : null}
        </>
      )}
    </Press>
  );
});

const Timeline = memo(function Timeline({ epg, t0, now, w, SPAN, bells }: { SPAN: number; epg?: Programme[]; t0: number; now: number; w: number; bells: string }) {
  const x = (t: number) => Math.max(0, Math.min(w, ((t - t0) / SPAN) * w));
  const vis = (epg ?? []).filter((p) => p.stop > t0 && p.start < t0 + SPAN);
  return (
    <View style={{ flex: 1, width: w, overflow: 'hidden' }}>
      {vis.length ? vis.map((p) => {
        const on = p.start <= now && p.stop > now;
        const l = x(p.start);
        return (
          <View key={p.start} style={{ position: 'absolute', left: l, width: Math.max(2, x(p.stop) - l - 2), top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 5, overflow: 'hidden', backgroundColor: on ? C.raised : C.panel }}>
            {on ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: x(now) - l, backgroundColor: alpha(C.ember, 0.16) }} /> : null}
            <Text numberOfLines={1} style={{ color: on ? C.text : C.dim, fontSize: 12 }}>{bells && bells.split(',').includes(String(p.start)) ? '🔔 ' : ''}{p.title}</Text>
          </View>
        );
      }) : <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 5, backgroundColor: C.panel }}><Text style={{ color: C.faint, fontSize: 12 }}>{epg ? 'Nema podataka o programu' : ''}</Text></View>}
      <View style={{ position: 'absolute', left: x(now), top: 0, bottom: 0, width: 1.5, backgroundColor: C.ember }} />
    </View>
  );
});
