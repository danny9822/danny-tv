import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { countries, countryName, GENRES, NEAR, ownStation, stations, type Query, type Station } from '../lib/radio';
import { useSession } from '../lib/session';
import { useStore } from '../lib/store';
import { Power } from '../platform/power';
import { FocusGroup, isTV, useRemote } from '../platform/tv';
import { useBack } from '../ui/back';
import { useRowScroll } from '../ui/hooks';
import { Button, Empty, ErrorText, Field, H1, Icon, Loading, Pic, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { SidePanel, type Option } from '../ui/playback';
import { addOwnRadio, isRadioFav, playRadio, removeOwnRadio, stepRadio, stopRadio, toggleRadio, toggleRadioFav, useRadio, useRadioOn, type RadioState } from '../ui/radio';
import { sleepGroups, sleepLabel } from '../ui/sleep';
import { quietForRadio } from '../ui/stage';
import { Text } from '../ui/Text';
import { C, time, useLayout } from '../ui/theme';

type Group = { id: string; name: string; head?: boolean };
const START: Group[] = [
  { id: '*fav', name: 'Favoriti' }, { id: '*recent', name: 'Zadnje slušano' }, { id: '*own', name: 'Moje stanice' }, { id: '*find', name: 'Traži stanicu' }, { id: '*all', name: 'Sve stanice' },
];
const play = (st: Station, list: Station[]) => { quietForRadio(); playRadio(st, list); };
const LABEL: Record<RadioState, string> = { off: '', load: 'Spajam…', play: 'Svira', pause: 'Pauzirano', error: 'Ne radi' };

export function RadioScreen() {
  const { phone } = useLayout();
  const nav = useNav();
  const radio = useRadioOn();
  const [cat, setCat] = useState(() => 'c:HR');
  const [all, setAll] = useState<Group[]>();
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<any>(null);
  const [menu, setMenu] = useState<Station>();
  const favs = useStore((s) => s.radioFavs);
  useEffect(() => { if (favs.length) setCat('*fav'); }, []);
  const more = () => { setErr(''); countries().then((l) => setAll(l.map((c) => ({ id: 'c:' + c.code, name: `${c.name} (${c.n})` }))), (e) => setErr(e.message)); };
  const groups = useMemo<Group[]>(() => [
    ...START, { id: 'h1', name: 'Države', head: true }, ...(all ?? NEAR.map((c) => ({ id: 'c:' + c, name: countryName(c) }))),
    ...(all ? [] : [{ id: '*more', name: err || 'Sve države…' }]),
    { id: 'h2', name: 'Žanrovi', head: true }, ...GENRES.map(([t, n]) => ({ id: 't:' + t, name: n })),
  ], [all, err]);
  if (!Power) return <Empty icon="radio" title="Radio radi samo na Google TV-u" />;
  const open = (g: Group) => (g.id === '*more' ? more() : setCat(g.id));
  const items = (st: Station): Option[] => [
    { key: 'f', label: isRadioFav(st.id) ? 'Makni iz favorita' : 'U favorite', icon: 'star', act: () => { toggleRadioFav(st); setMenu(undefined); } },
    ...(st.own ? [{ key: 'd', label: 'Obriši stanicu', icon: 'delete' as const, act: () => { if (radio.id === st.id) stopRadio(); removeOwnRadio(st.id); setMenu(undefined); } }] : []),
  ];
  const body = (
    <View style={{ flex: 1 }}>
      {radio.id ? <NowBar /> : null}
      <Stations key={cat} cat={cat} onMenu={setMenu} onOpen={(st, list) => (radio.id === st.id && radio.state !== 'error' ? nav.push({ name: 'radio' }) : play(st, list))} />
    </View>
  );
  const panel = menu ? <SidePanel title={menu.name} groups={[{ items: items(menu) }]} onClose={() => setMenu(undefined)} /> : null;
  if (phone) {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 12 }} showsHorizontalScrollIndicator={false}>
          {groups.filter((g) => !g.head).map((g) => <Button small key={g.id} title={g.name} active={g.id === cat} onPress={() => open(g)} />)}
        </ScrollView>
        {body}{panel}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row', paddingTop: 18 }}>
      <FocusGroup target={sel} style={{ width: 200, paddingHorizontal: 10 }}>
        <FlatList data={groups} keyExtractor={(g) => g.id} initialNumToRender={20} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} renderItem={({ item: g }) => g.head ? <Text style={{ color: C.faint, fontSize: 12, marginTop: 12, marginBottom: 4, marginLeft: 10 }}>{g.name}</Text> : (
          <Press viewRef={cat === g.id ? setSel : undefined} autoFocus={cat === g.id} onPress={() => open(g)} label={g.name} style={(f) => ({ height: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : g.id === cat ? C.raised : 'transparent' })}>
            {(f) => <Text numberOfLines={1} style={{ color: f ? C.onFocus : g.id === cat ? C.ember : C.dim, fontSize: 13, fontWeight: g.id === cat ? '700' : '500' }}>{g.name}</Text>}
          </Press>
        )} />
      </FocusGroup>
      {body}{panel}
    </View>
  );
}

function NowBar() {
  const nav = useNav();
  const { on, state, song } = useRadio();
  if (!on) return null;
  return (
    <FocusGroup style={{ paddingRight: 20, paddingLeft: 6, paddingBottom: 12 }}>
      <Press label={`Sada svira: ${on.name}`} onPress={() => nav.push({ name: 'radio' })} style={(f) => ({ height: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, borderRadius: 9, backgroundColor: f ? C.focus : C.panel })}>
        {(f) => (
          <>
            <Logo st={on} size={42} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 15, fontWeight: '700' }}>{song.title ? [song.artist, song.title].filter(Boolean).join(' – ') : on.name}</Text>
              <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.dim, fontSize: 12 }}>{song.title ? on.name : LABEL[state]}</Text>
            </View>
            <Icon name={state === 'pause' ? 'pause' : state === 'error' ? 'error-outline' : 'graphic-eq'} size={24} color={f ? C.onFocus : C.ember} />
          </>
        )}
      </Press>
    </FocusGroup>
  );
}

function Logo({ st, size }: { st: Station; size: number }) {
  const box = { width: size, height: size, borderRadius: Math.min(12, size / 8), backgroundColor: C.raised };
  if (!st.logo) return <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}><Icon name="radio" size={size * 0.45} color={C.faint} /></View>;
  return <Pic uri={st.logo} name={size > 60 ? st.name : ''} fit="contain" style={box} />;
}

const Tile = memo(function Tile({ item, row, w, here, fav, onPress, onMenu, onRow }: { item: Station; row: number; w: number; here?: RadioState; fav: boolean; onPress: (s: Station) => void; onMenu: (s: Station) => void; onRow: (n: number) => void }) {
  return (
    <Press label={item.name} onPress={() => onPress(item)} onLongPress={() => onMenu(item)} onFocus={() => onRow(row)} style={{ width: w, paddingHorizontal: 5, marginBottom: 12, alignItems: 'center' }}>
      {(f) => (
        <>
          <View style={{ borderWidth: 2, borderColor: f ? C.focus : here ? C.ember : 'transparent', borderRadius: 14, padding: 2 }}>
            <Logo st={item} size={Math.min(w - 20, 104)} />
            {here ? <View style={{ position: 'absolute', right: 6, bottom: 6, borderRadius: 12, padding: 3, backgroundColor: C.ember }}><Icon name={here === 'pause' ? 'pause' : here === 'error' ? 'error-outline' : 'graphic-eq'} size={16} color={C.onFocus} /></View> : null}
            {fav ? <View style={{ position: 'absolute', left: 6, top: 6, borderRadius: 10, padding: 2, backgroundColor: 'rgba(0,0,0,0.7)' }}><Icon name="star" size={13} color={C.ember} /></View> : null}
          </View>
          <Text numberOfLines={2} style={{ color: f ? C.text : here ? C.ember : C.dim, fontSize: 12, lineHeight: 15, height: 30, marginTop: 4, textAlign: 'center' }}>{item.name}</Text>
        </>
      )}
    </Press>
  );
});

function Stations({ cat, onOpen, onMenu }: { cat: string; onOpen: (s: Station, list: Station[]) => void; onMenu: (s: Station) => void }) {
  const nav = useNav();
  const { width, height, phone } = useLayout();
  const on = useRadioOn();
  const favs = useStore((s) => s.radioFavs);
  const own = useStore((s) => s.radioOwn);
  const recent = useStore((s) => s.radioRecent);
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');
  const [st, set] = useState<{ items: Station[]; page: number; more: boolean; err?: string }>();
  const { toRow, listProps } = useRowScroll();
  const run = useRef(0);
  const busy = useRef(false);
  const local = cat === '*fav' ? favs : cat === '*own' ? own : cat === '*recent' ? recent : undefined;
  const query: Query | undefined = local ? undefined : cat === '*find' ? (find.length > 1 ? { name: find } : undefined) : cat === '*all' ? {} : cat.startsWith('c:') ? { country: cat.slice(2) } : { tag: cat.slice(2) };
  useEffect(() => { const t = setTimeout(() => setFind(q.trim()), 600); return () => clearTimeout(t); }, [q]);
  const load = async (page: number, prev: Station[]) => {
    if (!query || busy.current) return;
    const me = run.current;
    busy.current = true;
    try {
      const r = await stations(query, page);
      const have = new Set(prev.map((x) => x.id));
      if (me === run.current) set({ items: [...prev, ...r.items.filter((x) => !have.has(x.id))], page, more: r.more });
    } catch (e: any) { if (me === run.current) set({ items: prev, page, more: false, err: e.message }); }
    if (me === run.current) busy.current = false;
  };
  useEffect(() => { run.current++; busy.current = false; set(undefined); void load(0, []); return () => { run.current++; }; }, [find]);
  const items = local ?? st?.items;
  const act = useRef({ items, onOpen, onMenu }); act.current = { items, onOpen, onMenu };
  const press = useCallback((x: Station) => act.current.onOpen(x, act.current.items ?? [x]), []);
  const hold = useCallback((x: Station) => act.current.onMenu(x), []);
  const area = phone ? width - 12 : width - 60 - 200 - 20;
  const cols = Math.max(3, Math.floor(area / 128));
  const w = Math.floor(area / cols);
  const top = cat === '*find' ? <View style={{ paddingHorizontal: 6, paddingRight: 20, maxWidth: 480 }}><Field label="Naziv stanice" value={q} onChangeText={setQ} returnKeyType="search" open /></View>
    : cat === '*own' ? <FocusGroup style={{ flexDirection: 'row', paddingLeft: 6, paddingBottom: 12 }}><Button small icon="add" title="Dodaj stanicu" onPress={() => nav.push({ name: 'addRadio' })} /></FocusGroup> : null;
  const none = cat === '*fav' ? ['Još nemaš favorite', 'Drži OK na stanici i odaberi U favorite.'] : cat === '*own' ? ['Još nemaš svojih stanica', 'Ako neke stanice nema u katalogu, dodaj je preko linka.'] : cat === '*recent' ? ['Još ništa nisi slušao', undefined] : st?.err ? ['Ne mogu učitati stanice', st.err] : ['Nema stanica', undefined];
  return (
    <View style={{ flex: 1 }}>
      {top}
      {!items ? (query ? <Loading /> : null) : !items.length ? <Empty icon="radio" title={none[0]!} text={none[1]}>{st?.err ? <Button primary icon="refresh" title="Pokušaj ponovno" onPress={() => { set(undefined); void load(0, []); }} /> : null}</Empty> : (
        <FocusGroup style={{ flex: 1 }}>
          <FlatList {...listProps} removeClippedSubviews={false} data={items} key={cols} numColumns={cols} keyExtractor={(x) => x.id} initialNumToRender={cols * 4} windowSize={5} contentContainerStyle={{ paddingBottom: phone ? 30 : height * 0.5 }}
            onEndReachedThreshold={1.5} onEndReached={() => { if (!local && st?.more) void load(st.page + 1, st.items); }}
            renderItem={({ item, index }) => {
              return <Tile item={item} row={Math.floor(index / cols)} w={w} here={on.id === item.id ? on.state : undefined} fav={cat !== '*fav' && favs.some((x) => x.id === item.id)} onPress={press} onMenu={hold} onRow={toRow} />;
            }} />
        </FocusGroup>
      )}
    </View>
  );
}

/** Veliki prikaz onoga što svira */
export function RadioPlayerScreen() {
  const nav = useNav();
  const { phone } = useLayout();
  const { on, state, song, error, log, list } = useRadio();
  const [dark, setDark] = useState(false);
  const [panel, setPanel] = useState(false);
  const sleep = useSession((s) => s.sleep);
  const fav = useStore((s) => s.radioFavs.some((x) => x.id === on?.id));
  useEffect(() => { if (!on) nav.back(); }, [!on]);
  useEffect(() => { if (!dark) return; Power?.dim(true); return () => Power?.dim(false); }, [dark]);
  useRemote(() => { if (dark) setDark(false); });
  useBack(() => { setDark(false); return true; }, dark);
  if (!on) return null;
  if (dark) return <Press autoFocus label="Upali sliku" onPress={() => setDark(false)} style={{ ...StyleSheet.absoluteFillObject, backgroundColor: '#000' } as any} />;
  const about = [countryName(on.country), on.codec, on.bitrate ? `${on.bitrate} kb/s` : ''].filter(Boolean).join(' · ');
  const past = log.filter((x) => x.title !== song.title);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: phone ? 20 : 40, paddingTop: phone ? 60 : 40, justifyContent: 'center' }}>
      <View style={{ flexDirection: phone ? 'column' : 'row', alignItems: 'center', gap: phone ? 18 : 34 }}>
        <Logo st={on} size={phone ? 170 : 220} />
        <View style={{ flex: phone ? undefined : 1, width: phone ? '100%' : undefined }}>
          <Text numberOfLines={1} style={{ color: C.ember, fontSize: 17, fontWeight: '700' }}>{on.name}</Text>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: 30, lineHeight: 36, fontWeight: '800', marginTop: 6 }}>{song.title ?? (state === 'play' ? 'Uživo' : LABEL[state])}</Text>
          {song.artist ? <Text numberOfLines={1} style={{ color: C.dim, fontSize: 20, marginTop: 2 }}>{song.artist}</Text> : null}
          <Text style={{ color: state === 'error' ? C.bad : C.faint, fontSize: 13, marginTop: 10 }}>{state === 'error' ? error : [state === 'play' ? '' : LABEL[state], about].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 28 }}>
        {list.length > 1 ? <Button icon="skip-previous" title="Prethodna" onPress={() => stepRadio(-1)} /> : null}
        <Button primary autoFocus icon={state === 'pause' || state === 'error' ? 'play-arrow' : 'pause'} title={state === 'pause' ? 'Nastavi' : state === 'error' ? 'Pokušaj ponovno' : 'Pauza'} onPress={toggleRadio} />
        {list.length > 1 ? <Button icon="skip-next" title="Sljedeća" onPress={() => stepRadio(1)} /> : null}
        <Button icon={fav ? 'star' : 'star-border'} title={fav ? 'U favoritima' : 'U favorite'} active={fav} onPress={() => toggleRadioFav(on)} />
        <Button icon="brightness-2" title="Ugasi sliku" onPress={() => setDark(true)} />
        <Button icon="bedtime" title={sleepLabel(sleep) ?? 'Sleep timer'} active={!!sleep} onPress={() => setPanel(true)} />
      </FocusGroup>
      <View style={{ height: 82, marginTop: 24 }}>
        {past.length ? <Text style={{ color: C.faint, fontSize: 12, marginBottom: 4 }}>Prije toga</Text> : null}
        {past.slice(0, 3).map((x) => <Text key={x.at} numberOfLines={1} style={{ color: C.dim, fontSize: 13, lineHeight: 20 }}>{time(x.at)}  {[x.artist, x.title].filter(Boolean).join(' – ')}</Text>)}
      </View>
      {panel ? <SidePanel title="Sleep timer" groups={sleepGroups(sleep)} onClose={() => setPanel(false)} /> : null}
    </View>
  );
}

export function AddRadioScreen() {
  const nav = useNav();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [st, set] = useState<{ busy?: boolean; err?: string }>({});
  const add = async () => {
    set({ busy: true });
    try {
      addOwnRadio(await ownStation(name, url));
      nav.back();
    } catch (e: any) { set({ err: e.message }); }
  };
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 28, maxWidth: 620 }} keyboardShouldPersistTaps="handled">
      <H1>Dodaj stanicu</H1>
      <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginVertical: 10 }}>Treba izravan link zvuka, npr. .mp3, .aac, .m3u8 ili .pls. Lakše je zalijepiti ga s mobitela.</Text>
      <Field label="Naziv" value={name} onChangeText={setName} />
      <Field label="Link stanice" placeholder="https://" keyboardType="url" value={url} onChangeText={setUrl} />
      <ErrorText>{st.err}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button primary autoFocus={isTV} icon="add" title={st.busy ? 'Dodajem…' : 'Dodaj'} disabled={st.busy} onPress={add} />
        <Button icon="phone-iphone" title="Unesi s mobitela" onPress={() => nav.replace({ name: 'remote' })} />
        <Button title="Odustani" onPress={nav.back} />
      </View>
    </ScrollView>
  );
}
