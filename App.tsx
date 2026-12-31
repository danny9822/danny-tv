import { AccountScreen } from './src/screens/Account';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, Animated, AppState, BackHandler, Platform, StatusBar, StyleSheet, View } from 'react-native';
import { Text } from './src/ui/Text';
import { Power } from './src/platform/power';
import { allowedChannels } from './src/lib/visibility';
import { providerFor } from './src/ui/hooks';
import { ReminderWatch } from './src/ui/ReminderWatch';
import { ScheduleScreen } from './src/screens/Schedule';
import { isUnlocked, lock, setAsleep, session, useSession } from './src/lib/session';
import { getState, hydrate, isListLocked, save, setState, useStore, type Reminder } from './src/lib/store';
import { FocusMemoryCtx, useLayerFocus, useReturnFocus, useTabFocus } from './src/platform/focus';
import { FocusGroup, FocusLayer, isTV, useModalOpen, useRemoteLock } from './src/platform/tv';
import { CatchupScreen } from './src/screens/Catchup';
import { MultiScreen } from './src/screens/Multi';
import { RecordingsScreen } from './src/screens/Recordings';
import { RemoteScreen } from './src/screens/Remote';
import { checkUpdate, UpdateCard, useUpdate } from './src/screens/Update';
import { DebridScreen } from './src/screens/Debrid';
import { MetaScreen, StreamsScreen, VodScreen } from './src/screens/Details';
import { DiscoverScreen } from './src/screens/Discover';
import { GuideScreen } from './src/screens/Guide';
import { LiveScreen } from './src/screens/Live';
import { PlayerScreen } from './src/screens/Player';
import { AddRadioScreen, RadioPlayerScreen, RadioScreen } from './src/screens/Radio';
import { SearchScreen } from './src/screens/Search';
import { AddAddonScreen, AddListScreen, EpgPickScreen, GroupsScreen, SettingsScreen } from './src/screens/Settings';
import { VodTab } from './src/screens/Vod';
import { handleBack } from './src/ui/back';
import { Button, FadeIn, Icon, Press, refreshKit, type IconName } from './src/ui/kit';
import { radioOn, RadioWatch, stopRadio } from './src/ui/radio';
import { PinGate } from './src/ui/lock';
import { TERMS } from './src/lib/legal';
import { TermsScreen } from './src/screens/Terms';
import { freshStart, putOnAir, quietForRadio, StageProvider, StageSurface, stopOnAir, useStage } from './src/ui/stage';
import { Asleep, SleepWatch } from './src/ui/sleep';
import { NavCtx, TAB_NAMES, type Nav, type Route, type Tab } from './src/ui/nav';
import { applyTheme, C, useLayout } from './src/ui/theme';

const TABS: { id: Tab; icon: IconName }[] = [
  { id: 'tv', icon: 'live-tv' },
  { id: 'vod', icon: 'video-library' },
  { id: 'discover', icon: 'theaters' },
  { id: 'radio', icon: 'radio' },
  { id: 'search', icon: 'search' },
  { id: 'settings', icon: 'settings' },
];

/** Ove kartice ostaju složene u pozadini, pa se povratak na njih vidi odmah */
const KEEP: Tab[] = ['tv', 'vod', 'discover', 'radio'];

const onAir = (r: Route) => { if (r.name === 'live') putOnAir({ ch: r.channels[r.index], provider: r.provider, listId: r.listId }); else if (r.name === 'play' || r.name === 'multi') stopRadio(); };

export default function App() {
  const ready = useStore((s) => s.ready);
  const terms = useStore((s) => s.terms);
  const [shown, setShown] = useState(false);
  const st = useStore((s) => s.settings);
  const asleep = useSession((s) => s.asleep);
  const look = [st.accent, st.theme, st.textScale, st.rowSize, st.posterSize].join();
  useMemo(() => { applyTheme(st); refreshKit(); }, [look]);
  const [tab, setTab] = useState<Tab>('tv');
  const seen = useRef(new Set<Tab>()).current;
  seen.add(tab);
  const [stack, setStack] = useState<{ key: number; r: Route }[]>([]);
  const { phone } = useLayout();
  useEffect(() => {
    freshStart();
    const t0 = Date.now();
    void hydrate().then(() => {
      const st = getState().settings;
      if (radioOn()) { quietForRadio(); setTab('radio'); } else setTab(st.startTab as Tab);
      if (st.autoUpdate) void checkUpdate();
      if (st.autoWake) Power?.setAutoStart(st.autoBoot, true); // servis se vrati ako ga je TV ugasio
      setTimeout(() => setShown(true), Math.max(0, 1200 - (Date.now() - t0)));
    });
    let away = false;
    const a = AppState.addEventListener('change', (s) => {
      if (s === 'background') { away = true; void save(); lock(); }
      else if (s === 'active' && away) { away = false; if (getState().settings.autoUpdate) void checkUpdate(); if (session().asleep) setAsleep(false); }
    });
    return () => a.remove();
  }, []);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const nav = useMemo<Nav>(() => ({
    push: (r) => { onAir(r); setStack((s) => [...s, { key: Date.now() + Math.random(), r }]); },
    replace: (r) => { onAir(r); setStack((s) => [...s.slice(0, -1), { key: Date.now() + Math.random(), r }]); },
    back,
    goTab: setTab,
  }), []);
  // Podsjetnik: prebaci na kanal s bilo kojeg ekrana, uz ista skrivanja i zaključavanja kao u vodiču
  const openChannel = useCallback(async (r: Reminder) => {
    const cfg = getState().lists.find((l) => l.id === r.listId);
    if (!cfg) return;
    setTab('tv');
    setStack([]);
    if (getState().activeList !== cfg.id) setState({ activeList: cfg.id });
    if (isListLocked(cfg.id)) return;
    try {
      const p = providerFor(cfg);
      await p.connect();
      const [cats, all] = await Promise.all([p.liveCategories(), p.channels()]);
      const st = getState();
      const ok = allowedChannels(all, cats, st.listPrefs[cfg.id], { on: !!st.pin && !isUnlocked(), adult: st.settings.lockAdult });
      const index = ok.findIndex((c) => c.id === r.chId);
      if (index >= 0) nav.push({ name: 'live', channels: ok, index, provider: p, listId: cfg.id });
    } catch { /* lista nije dostupna: ostaje otvoren vodič */ }
  }, []);
  const [exit, setExit] = useState(false);
  const onBack = useRef(() => undefined as void);
  onBack.current = () => {
    if (getState().terms !== TERMS) return void BackHandler.exitApp();
    if (exit) setExit(false);
    else if (handleBack()) return;
    else if (stack.length) back();
    else if (tab !== st.startTab) setTab(st.startTab as Tab);
    else setExit(true);
  };
  // Drži Natrag: izlazak iz gledanja i gašenje prijenosa, kao u TiviMateu
  const onLongBack = useRef(() => undefined as void);
  onLongBack.current = () => {
    stopRadio();
    const i = stack.findIndex((x) => ['live', 'multi', 'play'].includes(x.r.name));
    if (i < 0 || stack[i].r.name !== 'play') { stopOnAir(); setStack([]); setTab(st.startTab as Tab); } else setStack((x) => x.slice(0, i));
  };
  useEffect(() => {
    const sub = Power?.addListener('longBack', () => onLongBack.current());
    if (Platform.OS === 'web') {
      const f = (e: any) => { if (e.key === 'Escape') onBack.current(); };
      window.addEventListener('keydown', f);
      return () => { window.removeEventListener('keydown', f); sub?.remove(); };
    }
    // jedna stalna prijava koja uvijek vraća true: Android nikad ne zatvara aplikaciju sam od sebe
    const h = BackHandler.addEventListener('hardwareBackPress', () => { onBack.current(); return true; });
    return () => { h.remove(); sub?.remove(); };
  }, []);

  if (!ready || !shown) return <Splash />;
  if (terms !== TERMS) return <TermsScreen />;
  const top = stack.length - 1;
  const home = top < 0;
  return (
    <NavCtx.Provider value={nav}>
      <StageProvider where={asleep ? 'other' : home ? 'home' : stack[top].r.name === 'live' ? 'live' : 'other'}>
      <View key={look} style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar barStyle="light-content" hidden={isTV || stack[top]?.r.name === 'play' || stack[top]?.r.name === 'live'} />
        <StageSurface />
        <Layer clear under on={home && !asleep}>
          <View style={{ flex: 1, flexDirection: phone ? 'column-reverse' : 'row', paddingTop: phone ? (Platform.OS === 'ios' ? 50 : 24) : 0 }}>
            <Menu tab={tab} onTab={setTab} phone={phone} />
            <View style={{ flex: 1 }}>
              {TABS.filter((t) => t.id === tab || (KEEP.includes(t.id) && seen.has(t.id))).map(({ id: t }) => (
                <TabBox key={t} on={t === tab} live={home && !asleep}>
                  <FadeIn><PinGate on={st.lockedTabs.includes(t)} title={`${TAB_NAMES[t]}: zaključano`}><TabView tab={t} active={home && !asleep && t === tab} shown={t === tab} /></PinGate></FadeIn>
                </TabBox>
              ))}
            </View>
          </View>
        </Layer>
        {home && !asleep ? <UpdateCard /> : null}
        {stack.map((s, i) => <Layer key={s.key} clear={s.r.name === 'live'} on={i === top && !asleep}>{s.r.name === 'live' || s.r.name === 'play' ? <Screen r={s.r} active={i === top && !asleep} /> : <FadeIn><Screen r={s.r} active={i === top && !asleep} /></FadeIn>}</Layer>)}
        {exit ? <ExitAsk onStay={() => setExit(false)} /> : null}
        <ReminderWatch onSwitch={openChannel} />
        <RadioWatch />
        {asleep ? <Asleep /> : <SleepWatch />}
      </View>
      </StageProvider>
    </NavCtx.Provider>
  );
}
function ExitAsk({ onStay }: { onStay: () => void }) {
  useRemoteLock();
  useReturnFocus();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }]}>
      <FocusGroup trap style={{ padding: 22, borderRadius: 12, backgroundColor: C.raised, alignItems: 'center' }}>
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 14 }}>Izaći iz aplikacije?</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button autoFocus title="Ostani" onPress={onStay} />
          <Button title="Izađi" onPress={() => { onStay(); stopRadio(); stopOnAir(); BackHandler.exitApp(); }} />
        </View>
      </FocusGroup>
    </View>
  );
}
/** Učitavanje */
/** Neon se upali kao prava cijev: dvaput zatreperi pa ostane svijetliti */
function Splash() {
  const [glow] = useState(() => new Animated.Value(0.25));
  const [name] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const native = Platform.OS !== 'web';
    const to = (toValue: number, duration: number) => Animated.timing(glow, { toValue, duration, useNativeDriver: native });
    Animated.parallel([
      Animated.sequence([to(1, 70), to(0.35, 90), to(0.9, 60), to(0.5, 80), to(1, 260)]),
      Animated.timing(name, { toValue: 1, delay: 380, duration: 420, useNativeDriver: native }),
    ]).start();
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#0C0E12', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.Image source={require('./assets/logo.png')} style={{ width: 230, height: 230, opacity: glow }} />
      <Animated.View style={{ marginTop: -26, alignItems: 'center', opacity: name }}>
        <Text style={{ color: '#FFFFFF', fontSize: 38, fontWeight: '800' }}>Danny TV</Text>
        <ActivityIndicator color="#48C6FF" style={{ marginTop: 14 }} />
      </Animated.View>
    </View>
  );
}
function Layer({ on, clear, under, children }: { on: boolean; clear?: boolean; under?: boolean; children: React.ReactNode }) {
  const free = !useModalOpen() && on;
  const mem = useLayerFocus(free);
  const { moving } = useStage();
  return (
    <FocusMemoryCtx.Provider value={mem}>
      <FocusLayer on={free} style={[StyleSheet.absoluteFill, !clear && { backgroundColor: C.bg }, !on && !(under && moving) && { display: 'none' }, clear && !under && moving && { zIndex: 2 }]}>{children}</FocusLayer>
    </FocusMemoryCtx.Provider>
  );
}

function TabBox({ on, live, children }: { on: boolean; live: boolean; children: React.ReactNode }) {
  const mem = useTabFocus(on);
  return <FocusMemoryCtx.Provider value={mem}><FocusLayer on={on && live} style={[{ flex: 1 }, !on && { display: 'none' }]}>{children}</FocusLayer></FocusMemoryCtx.Provider>;
}
function TabView({ tab, active, shown }: { tab: Tab; active: boolean; shown: boolean }) {
  switch (tab) {
    case 'tv': return <GuideScreen active={active} shown={shown} />;
    case 'vod': return <VodTab />;
    case 'discover': return <DiscoverScreen active={active} />;
    case 'radio': return <RadioScreen />;
    case 'search': return <SearchScreen />;
    case 'settings': return <SettingsScreen />;
  }
}
function Screen({ r, active }: { r: Route; active: boolean }) {
  switch (r.name) {
    case 'play': return <PlayerScreen req={r.req} />;
    case 'live': return <LiveScreen {...r} active={active} />;
    case 'catchup': return <CatchupScreen {...r} />;
    case 'schedule': return <ScheduleScreen {...r} />;
    case 'multi': return <MultiScreen {...r} active={active} />;
    case 'debrid': return <DebridScreen />;
    case 'remote': return <RemoteScreen />;
    case 'radio': return <RadioPlayerScreen />;
    case 'addRadio': return <AddRadioScreen />;
    case 'recordings': return <RecordingsScreen />;
    case 'vod': return <VodScreen {...r} active={active} />;
    case 'meta': return <MetaScreen {...r} active={active} />;
    case 'streams': return <StreamsScreen {...r} />;
    case 'account': return <AccountScreen listId={r.listId} />;
    case 'addList': return <AddListScreen edit={r.edit} />;
    case 'groups': return <GroupsScreen listId={r.listId} fresh={r.fresh} />;
    case 'epgPick': return <EpgPickScreen ch={r.ch} listId={r.listId} provider={r.provider} />;
    case 'addAddon': return <AddAddonScreen />;
  }
}

function Menu({ tab, onTab, phone }: { tab: Tab; onTab: (t: Tab) => void; phone: boolean }) {
  const [sel, setSel] = useState<any>(null);
  const [count, setCount] = useState(0);
  const hidden = useStore((s) => s.settings.hiddenTabs);
  const fresh = !!useUpdate().next;
  const tabs = TABS.filter((t) => !hidden.includes(t.id));
  const { moving } = useStage();
  // pri povratku iz punog ekrana Android na tren označi izbornik; zato se otvara tek kad fokus stvarno ostane na njemu
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (phone || moving) return setOpen(false);
    // između dvije stavke fokus na tren nije ni na jednoj, pa se traka zatvara tek kad ga stvarno nema
    const t = setTimeout(() => setOpen(count > 0), count ? 140 : 90);
    return () => clearTimeout(t);
  }, [count > 0, phone, moving]);
  if (phone) {
    return (
      <View style={{ flexDirection: 'row', backgroundColor: C.panel, paddingBottom: Platform.OS === 'ios' ? 22 : 4, paddingTop: 6 }}>
        {tabs.map((t) => (
          <Press key={t.id} onPress={() => onTab(t.id)} label={TAB_NAMES[t.id]} style={{ flex: 1, alignItems: 'center', minHeight: 46, justifyContent: 'center' }}>
            <Icon name={t.icon} size={22} color={tab === t.id ? C.ember : C.dim} />
            <Text numberOfLines={1} style={{ color: tab === t.id ? C.ember : C.dim, fontSize: 10, marginTop: 2 }}>{TAB_NAMES[t.id]}</Text>
          </Press>
        ))}
      </View>
    );
  }
  return (
    <View style={{ width: 60, zIndex: 10 }}>
      <FocusGroup target={sel} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: open ? 168 : 60, backgroundColor: C.panel, paddingHorizontal: 8, justifyContent: 'center', gap: 6 }}>
        {tabs.map((t) => (
          <Press key={t.id} viewRef={tab === t.id ? setSel : undefined} onPress={() => onTab(t.id)} label={TAB_NAMES[t.id]} onFocus={() => setCount((c) => c + 1)} onBlur={() => setCount((c) => Math.max(0, c - 1))}
            style={(f) => ({ height: 42, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 11, borderRadius: 8, backgroundColor: f && !moving ? C.focus : 'transparent' })}>
            {(f) => <><Icon name={t.icon} size={22} color={f && !moving ? C.onFocus : tab === t.id ? C.ember : C.dim} />{fresh && t.id === 'settings' ? <View style={{ position: 'absolute', left: 28, top: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: C.ember }} /> : null}{open ? <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 14, fontWeight: '600' }}>{TAB_NAMES[t.id]}</Text> : null}</>}
          </Press>
        ))}
      </FocusGroup>
    </View>
  );
}
