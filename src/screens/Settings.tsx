import React, { useEffect, useMemo, useState } from 'react';
import { Image, AppState, FlatList, ScrollView, View } from 'react-native';
import { CINEMETA, OPENSUBTITLES } from '../lib/addons';
import { AllDebrid } from '../lib/alldebrid';
import type { GuideChannel } from '../lib/guide';
import { lock, unlock } from '../lib/session';
import { getState, removeList, setListPrefs, setState, toggle, useStore, type Settings } from '../lib/store';
import { fold, type Channel, type ListConfig, type TvProvider } from '../lib/types';
import { arrange, isAdult, isShown, prefixes, setShown, type Kind } from '../lib/visibility';
import { Power } from '../platform/power';
import { FocusGroup, isTV } from '../platform/tv';
import { HAS_EXO } from '../ui/Engine';
import { clearEpg, dropProvider, providerFor, useAsync } from '../ui/hooks';
import { Button, Empty, ErrorText, Field, H1, Icon, Loading, Pic, Press, type IconName } from '../ui/kit';
import { NewPin, PinGate } from '../ui/lock';
import { TAB_NAMES, useNav, type Tab } from '../ui/nav';
import { setSetting } from '../ui/playback';
import { Text } from '../ui/Text';
import { connectList, installAddons } from './actions';
import { FULL } from '../lib/legal';
import { dropReminder } from '../lib/reminders';
import { RemotePanel } from './Remote';
import { UpdatePage } from './Update';
import { RecordingList } from './Recordings';
import { ACCENTS, C, THEMES, useLayout, time } from '../ui/theme';

const KIND = { xtream: 'Xtream', stalker: 'MAG portal', m3u: 'M3U' };
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ marginBottom: 22 }}><Text style={{ color: C.text, fontSize: 16, fontWeight: '700', marginBottom: 8 }}>{title}</Text>{children}</View>
);
const Item = ({ title, note, pic, children }: { title: string; note?: string; pic?: string; children?: React.ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8, backgroundColor: C.panel, marginBottom: 6 }}>
    {pic !== undefined ? <Pic uri={pic || undefined} name={title[0]} fit="contain" style={{ width: 34, height: 34, borderRadius: 6 }} /> : null}
    <View style={{ flex: 1, minWidth: 170 }}><Text style={{ color: C.text, fontSize: 14, fontWeight: '600' }}>{title}</Text>{note ? <Text numberOfLines={3} style={{ color: C.faint, fontSize: 12, marginTop: 1 }}>{note}</Text> : null}</View>
    {children ? <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</FocusGroup> : null}
  </View>
);
const Left = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>{children}</View>;

// Promjena teme ponovno iscrta ekran, pa pamtimo stranicu i gumb da se fokus vrati na isto mjesto.
let page = 'lists';
let last = '';
function Pick<K extends keyof Settings>({ k, options }: { k: K; options: [Settings[K], string][] }) {
  const v = useStore((s) => s.settings[k]);
  return <>{options.map(([o, label]) => <Button key={String(o)} small title={label} active={v === o} autoFocus={last === `${k}:${o}`} onPress={() => { last = `${k}:${o}`; setSetting({ [k]: o } as any); }} />)}</>;
}
const Toggle = ({ k, title, note }: { k: { [P in keyof Settings]: Settings[P] extends boolean ? P : never }[keyof Settings]; title: string; note?: string }) => {
  const v = useStore((s) => s.settings[k]);
  return <Item title={title} note={note}><Button small title={v ? 'Uključeno' : 'Isključeno'} active={v} onPress={() => setSetting({ [k]: !v })} /></Item>;
};
function Confirm({ title, icon, act }: { title: string; icon?: IconName; act: () => void }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t); }, [ask]);
  return <Button small icon={icon ?? 'delete-outline'} title={ask ? 'Sigurno?' : title} onPress={() => { if (ask) { setAsk(false); act(); } else setAsk(true); }} />;
}

function Reminders() {
  const list = useStore((s) => s.reminders);
  const p = Power?.status();
  return (
    <Section title="Podsjetnici">
      {list.map((r) => <Item key={r.id} title={r.title} pic={r.logo ?? ''} note={`${r.chName}, ${new Date(r.start).getDate()}. ${new Date(r.start).getMonth() + 1}. u ${time(r.start)}. ${r.mode === 'switch' ? 'Sam se prebacuje na kanal' : 'Samo podsjetnik'}`}><Button small icon="close" title="Makni" onPress={() => dropReminder(r.id)} /></Item>)}
      {!list.length ? <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginBottom: 10 }}>Još nemaš podsjetnika. U popisu kanala pritisni desno na kanalu, otvori njegov raspored i odaberi emisiju.</Text> : null}
      {Power ? <Item title="Prebacivanje iz drugih aplikacija" note={p?.overlay ? 'Dopušteno. TV mora biti upaljen.' : 'Bez dozvole radi samo dok je otvoren Danny TV. TV mora biti upaljen.'}><Button small icon={p?.overlay ? 'check' : 'open-in-new'} title={p?.overlay ? 'U redu' : 'Dopusti'} active={p?.overlay} onPress={() => { Power?.openOverlaySettings(); }} /></Item> : null}
    </Section>
  );
}

function About() {
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -14, marginTop: -14, marginBottom: 4 }}>
        <Image source={require('../../assets/logo.png')} style={{ width: 96, height: 96 }} />
        <View><Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>Danny TV</Text><Text style={{ color: C.dim, fontSize: 13 }}>{Power ? `Verzija ${Power.version()}, za` : 'Za'} privatnu upotrebu. Nije za prodaju ni preprodaju.</Text></View>
      </View>
      {/* odlomci primaju fokus da se tekst na TV-u može listati strelicama */}
      {FULL.map((x) => (
        <Press key={x.title} label={x.title} style={(f) => ({ padding: 12, borderRadius: 8, marginBottom: 6, backgroundColor: f ? C.raised : C.panel })}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{x.title}</Text>
          <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 3 }}>{x.text}</Text>
        </Press>
      ))}
    </>
  );
}

const PAGES: { id: string; title: string; icon: IconName; el: () => React.ReactElement }[] = [
  { id: 'lists', title: 'TV liste', icon: 'playlist-play', el: () => <Lists /> },
  { id: 'epg', title: 'EPG', icon: 'event-note', el: () => <Epg /> },
  { id: 'look', title: 'Izgled', icon: 'palette', el: () => <Look /> },
  { id: 'play', title: 'Reprodukcija', icon: 'play-circle-outline', el: () => <Playing /> },
  { id: 'power', title: 'Paljenje i gašenje', icon: 'power-settings-new', el: () => <PowerPage /> },
  { id: 'lock', title: 'Roditeljska zaštita', icon: 'lock-outline', el: () => <PinGate on title="Roditeljska zaštita"><Parental /></PinGate> },
  { id: 'remind', title: 'Podsjetnici', icon: 'notifications-none', el: () => <Reminders /> },
  { id: 'history', title: 'Povijest gledanja', icon: 'history', el: () => <History /> },
  ...(Power ? [{ id: 'rec', title: 'Snimke', icon: 'fiber-manual-record' as IconName, el: () => <RecordingList /> }] : []),
  { id: 'addons', title: 'Dodaci', icon: 'extension', el: () => <Addons /> },
  { id: 'debrid', title: 'AllDebrid', icon: 'cloud-queue', el: () => <DebridPage /> },
  ...(Power ? [
    { id: 'remote', title: 'Unos s mobitela', icon: 'phonelink' as IconName, el: () => <RemotePanel /> },
    { id: 'update', title: 'Ažuriranje', icon: 'system-update' as IconName, el: () => <UpdatePage /> },
  ] : []),
  { id: 'about', title: 'O aplikaciji', icon: 'info-outline', el: () => <About /> },
];
/** otvori Postavke na određenoj stranici */
export const openPage = (id: string) => { page = id; last = ''; };
export function SettingsScreen() {
  const on = useStore((s) => s.settings.lockSettings);
  return <PinGate on={on} title="Postavke su zaključane"><Pages /></PinGate>;
}
function Pages() {
  const { phone } = useLayout();
  const [p, setP] = useState(page);
  const [sel, setSel] = useState<any>(null);
  const go = (id: string) => { page = id; last = ''; setP(id); };
  const cur = PAGES.find((x) => x.id === p) ?? PAGES[0];
  const body = <ScrollView key={p} contentContainerStyle={{ padding: phone ? 14 : 20, paddingBottom: 60 }}>{cur.el()}</ScrollView>;
  if (phone) {
    return <View style={{ flex: 1 }}><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 12 }}>{PAGES.map((x) => <Button key={x.id} small title={x.title} active={x.id === p} onPress={() => go(x.id)} />)}</ScrollView>{body}</View>;
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <FocusGroup target={sel} style={{ width: 208, paddingHorizontal: 10, paddingTop: 20 }}>
        <ScrollView showsVerticalScrollIndicator={false}>
          {PAGES.map((x) => (
            <Press key={x.id} viewRef={x.id === p ? setSel : undefined} label={x.title} autoFocus={!last && x.id === p} onPress={() => go(x.id)} style={(f) => ({ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8, marginBottom: 2, backgroundColor: f ? C.focus : x.id === p ? C.raised : 'transparent' })}>
              {(f) => <><Icon name={x.icon} size={18} color={f ? C.onFocus : x.id === p ? C.ember : C.dim} /><Text numberOfLines={1} style={{ flex: 1, color: f ? C.onFocus : x.id === p ? C.text : C.dim, fontSize: 13, fontWeight: '600' }}>{x.title}</Text></>}
            </Press>
          ))}
        </ScrollView>
      </FocusGroup>
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  );
}

function Lists() {
  const nav = useNav();
  const lists = useStore((s) => s.lists);
  const active = useStore((s) => s.activeList) ?? lists[0]?.id;
  return (
    <Section title="TV liste">
      {lists.map((l) => (
        <Item key={l.id} title={l.name} note={KIND[l.kind]}>
          <Button small icon={l.id === active ? 'check' : undefined} title={l.id === active ? 'U upotrebi' : 'Koristi'} active={l.id === active} onPress={() => setState({ activeList: l.id })} />
          <Button small icon="info-outline" title="Detalji" onPress={() => nav.push({ name: 'account', listId: l.id })} />
          <Button small icon="playlist-add-check" title="Grupe" onPress={() => nav.push({ name: 'groups', listId: l.id })} />
          <Button small icon="edit" title="Uredi" onPress={() => nav.push({ name: 'addList', edit: l })} />
          <Button small icon="refresh" title="Osvježi" onPress={() => { dropProvider(l.id); clearEpg(); setState((s) => ({ lists: s.lists.map((x) => (x.id === l.id ? { ...x } : x)) })); }} />
          <Confirm title="Obriši" act={() => { dropProvider(l.id); removeList(l.id); }} />
        </Item>
      ))}
      {!lists.length ? <Text style={{ color: C.dim, marginBottom: 8, fontSize: 14 }}>Još nemaš nijednu listu.</Text> : null}
      <Left><Button icon="add" title="Dodaj listu" onPress={() => nav.push({ name: 'addList' })} />{Power ? <Button icon="phonelink" title="Unesi s mobitela" onPress={() => nav.push({ name: 'remote' })} /> : null}</Left>
    </Section>
  );
}

const hours = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(Math.abs(n)).replace('.', ',')} h`;
function Epg() {
  const nav = useNav();
  const lists = useStore((s) => s.lists);
  const off = useStore((s) => s.settings.epgOffset);
  const [msg, setMsg] = useState('');
  const set = (d: number) => setSetting({ epgOffset: Math.max(-12, Math.min(12, off + d)) });
  return (
    <>
      <Section title="EPG">
        <Item title={`Pomak vremena: ${hours(off)}`} note="Ako raspored kasni ili žuri u odnosu na program"><Button small title="−1 h" onPress={() => set(-1)} /><Button small title="−30 min" onPress={() => set(-0.5)} /><Button small title="+30 min" onPress={() => set(0.5)} /><Button small title="+1 h" onPress={() => set(1)} />{off ? <Button small title="Poništi" onPress={() => setSetting({ epgOffset: 0 })} /> : null}</Item>
        <Item title="Prikazano sati u vodiču"><Pick k="guideHours" options={[[2, '2 h'], [3, '3 h'], [4, '4 h']]} /></Item>
        <Item title="Očisti i učitaj ponovno" note={msg || 'Ako je raspored prazan ili star'}><Button small icon="refresh" title="Osvježi EPG" onPress={() => { clearEpg(); setMsg('Očišćeno. Novi raspored se učitava kad otvoriš TV.'); }} /></Item>
      </Section>
      <Section title="EPG po listi">
        {lists.map((l) => <Item key={l.id} title={l.name} note={l.epgUrl ? `Vlastiti: ${l.epgUrl}` : 'Koristi EPG iz liste'}><Button small icon="edit" title={l.epgUrl ? 'Promijeni' : 'Dodaj vlastiti EPG'} onPress={() => nav.push({ name: 'addList', edit: l })} /></Item>)}
        <Text style={{ color: C.faint, fontSize: 12, lineHeight: 17 }}>Uz vlastiti EPG možeš na kanalu držati OK i odabrati Dodijeli EPG ako ga aplikacija nije sama prepoznala.</Text>
      </Section>
    </>
  );
}

function Look() {
  const hidden = useStore((s) => s.settings.hiddenTabs);
  const tabs = (Object.keys(TAB_NAMES) as Tab[]).filter((t) => t !== 'settings');
  const pairs = <V extends { name: string }>(r: Record<string, V>) => Object.entries(r).map(([k, v]) => [k, v.name] as [string, string]);
  return (
    <>
      <Section title="Boje i veličina">
        <Item title="Pozadina"><Pick k="theme" options={pairs(THEMES)} /></Item>
        <Item title="Boja isticanja"><Pick k="accent" options={pairs(ACCENTS)} /></Item>
        <Item title="Veličina slova"><Pick k="textScale" options={[[0.9, 'Manja'], [1, 'Normalna'], [1.15, 'Veća'], [1.3, 'Najveća']]} /></Item>
        <Item title="Visina redaka u vodiču"><Pick k="rowSize" options={[[34, 'Niska'], [42, 'Normalna'], [52, 'Visoka']]} /></Item>
        <Item title="Veličina omota"><Pick k="posterSize" options={[[82, 'Manji'], [98, 'Normalni'], [120, 'Veći']]} /></Item>
      </Section>
      <Section title="Popis kanala">
        <Item title="Redoslijed kanala"><Pick k="sort" options={[['list', 'Kao u listi'], ['number', 'Po broju'], ['name', 'Po abecedi']]} /></Item>
        <Toggle k="showNumbers" title="Brojevi kanala" />
        <Toggle k="showLogos" title="Logotipi" />
        <Toggle k="showPreview" title="Mali pregled kanala" note="Kad je isključen, OK odmah otvara cijeli ekran" />
        <Toggle k="showAll" title="Grupa Svi kanali" />
        <Toggle k="showRecent" title="Grupa Nedavno gledano" />
      </Section>
      <Section title="Izbornik">
        <Item title="Početna stranica"><Pick k="startTab" options={tabs.filter((t) => !hidden.includes(t)).map((t) => [t, TAB_NAMES[t]])} /></Item>
        <Item title="Prikazane stavke">{tabs.map((t) => <Button key={t} small title={TAB_NAMES[t]} icon={hidden.includes(t) ? 'visibility-off' : 'visibility'} active={!hidden.includes(t)} onPress={() => { const n = toggle(hidden, t); if (n.length < tabs.length) setSetting({ hiddenTabs: n, ...(n.includes(getState().settings.startTab) ? { startTab: tabs.find((x) => !n.includes(x))! } : {}) }); }} />)}</Item>
      </Section>
    </>
  );
}

function Playing() {
  return (
    <>
      <Section title="Player">
        {HAS_EXO ? <Item title="Player" note="Automatski počinje s ExoPlayerom, a VLC preuzima ako ne uspije. Player koji odabereš dok gledaš kanal pamti se samo za taj kanal"><Pick k="engine" options={[['auto', 'Automatski'], ['exo', 'ExoPlayer'], ['vlc', 'VLC']]} /></Item> : null}
        <Toggle k="heal" title="Samopopravak smrznute slike" note="Kad slika stane, sam se ponovno spoji, a ako ne pomogne, proba drugi player" />
        <Item title="Međuspremnik TV kanala" note="Dugačak pomaže kad kanali štekaju, ali se sporije otvaraju. Za pojedini kanal mijenja se u Zvuk i slika"><Pick k="buffer" options={[['short', 'Kratak'], ['normal', 'Normalan'], ['long', 'Dugačak']]} /></Item>
        {Power ? <Item title="Prilagodi osvježavanje TV-a" note="Glađi pokret na 24 i 50 sličica. TV pri prebacivanju nakratko zacrni sliku"><Pick k="rate" options={[['off', 'Isključeno'], ['movies', 'Samo filmovi'], ['all', 'Filmovi i TV']]} /></Item> : null}
        <Toggle k="showStats" title="Podaci o slici" note="Rezolucija, broj sličica i brzina veze u kutu ekrana" />
        <Item title="Koliko dugo stoji info traka"><Pick k="infoSecs" options={[[3, '3 s'], [5, '5 s'], [10, '10 s']]} /></Item>
        <Item title="Popis kanala: sam povećaj sliku" note="Kad kanal svira u malom prozoru, a ništa ne stisneš"><Pick k="autoFull" options={[[0, 'Isključeno'], [10, '10 s'], [15, '15 s'], [30, '30 s'], [60, '1 min']]} /></Item>
        <Item title="Tipka gore na kanalu" note="Dolje radi obrnuto, desno vraća na zadnje gledani kanal, lijevo otvara popis"><Pick k="zapUp" options={[[-1, 'Manji broj'], [1, 'Veći broj']]} /></Item>
      </Section>
      <Section title="Titlovi">
        <Toggle k="autoSubs" title="Titlovi sami" note="Uključi hrvatski titl čim ga neki dodatak pronađe" />
        <Item title="Veličina titla"><Pick k="subSize" options={[[0.8, 'Mala'], [1, 'Normalna'], [1.3, 'Velika'], [1.6, 'Najveća']]} /></Item>
      </Section>
      <Section title="Traileri">
        <Toggle k="trailers" title="Automatski trailer" note="Krene kad se zaustaviš na omotu" />
        <Toggle k="trailerSound" title="Zvuk trailera" />
        <Item title="Čekanje prije trailera"><Pick k="trailerDelay" options={[[1, '1 s'], [1.5, '1,5 s'], [3, '3 s'], [5, '5 s']]} /></Item>
      </Section>
    </>
  );
}

function PowerPage() {
  const st = useStore((s) => s.settings);
  const [, tick] = useState(0);
  useEffect(() => { const a = AppState.addEventListener('change', () => tick((x) => x + 1)); return () => a.remove(); }, []);
  const p = Power?.status();
  const auto = (boot: boolean, wake: boolean) => { Power?.setAutoStart(boot, wake); setSetting({ autoBoot: boot, autoWake: wake }); };
  return (
    <>
      <Section title="Paljenje">
        <Toggle k="startLast" title="Odmah pusti zadnji kanal" note="Preko cijelog ekrana čim se aplikacija otvori" />
        {Power ? (
          <>
            <Item title="Otvori kad se TV upali iz mirovanja" note="Svakodnevno paljenje daljinskim"><Button small title={st.autoWake ? 'Uključeno' : 'Isključeno'} active={st.autoWake} onPress={() => auto(st.autoBoot, !st.autoWake)} /></Item>
            <Item title="Otvori nakon restarta ili nestanka struje"><Button small title={st.autoBoot ? 'Uključeno' : 'Isključeno'} active={st.autoBoot} onPress={() => auto(!st.autoBoot, st.autoWake)} /></Item>
            {st.autoBoot || st.autoWake ? (
              <>
                <Item title="Dozvola: prikaz preko drugih aplikacija" note={p?.overlay ? 'Dozvola je dana' : 'Obavezna, bez nje se aplikacija ne može sama otvoriti'}><Button small icon={p?.overlay ? 'check' : 'open-in-new'} title={p?.overlay ? 'U redu' : 'Otvori postavke'} active={p?.overlay} onPress={() => { Power?.openOverlaySettings(); tick((x) => x + 1); }} /></Item>
                <Item title="Imaš TCL?" note="Otvori aplikaciju Safety Guard, zatim Permission shield i Auto launch permission, i tamo dopusti Danny TV. Bez toga TCL blokira samopokretanje." />
              </>
            ) : null}
          </>
        ) : null}
      </Section>
      <Section title="Sleep timer">
        <Item title="Gdje se uključuje" note="Dok gledaš, pritisni OK i odaberi ikonu mjeseca. Minutu prije gašenja pitat će te gledaš li još." />
        {Power && p ? (p.adminSupported || p.admin ? (
          <Item title="Dozvola za gašenje TV-a" note={p.admin ? 'Dana. Prije brisanja aplikacije s TV-a prvo je ukloni ovdje.' : 'Bez nje timer zaustavi sliku i zvuk, ali TV ostane upaljen dok ga ne ugase njegove postavke.'}>
            {p.admin ? <Button small icon="check" title="Ukloni dozvolu" active onPress={() => { Power?.removeAdmin(); setTimeout(() => tick((x) => x + 1), 300); }} /> : <Button small icon="open-in-new" title="Dopusti gašenje" onPress={() => { Power?.requestAdmin(); tick((x) => x + 1); }} />}
          </Item>
        ) : <Item title="Ovaj TV ne dopušta aplikacijama gašenje" note="Timer će zaustaviti sliku i zvuk i izaći iz aplikacije, a TV se zatim gasi prema svojim postavkama mirovanja." />) : null}
      </Section>
    </>
  );
}

function Parental() {
  const pin = useStore((s) => s.pin);
  const lists = useStore((s) => s.lists);
  const nav = useNav();
  const { lockedLists, lockedTabs, relock } = useStore((s) => s.settings);
  const [make, setMake] = useState(false);
  if (make) return <View style={{ minHeight: 420 }}><NewPin onDone={(x) => { setState({ pin: x }); unlock(relock); setMake(false); }} /></View>;
  if (!pin) {
    return (
      <Section title="Roditeljska zaštita">
        <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginBottom: 12 }}>S PIN-om zaključavaš cijele liste, pojedine grupe i kanale, dijelove izbornika i postavke. Zaključani sadržaj se ne vidi ni u pretrazi.</Text>
        <Left><Button primary icon="lock-outline" title="Postavi PIN" onPress={() => setMake(true)} /></Left>
      </Section>
    );
  }
  const tabs = (['tv', 'vod', 'discover', 'search'] as Tab[]);
  return (
    <>
      <Section title="Roditeljska zaštita">
        <Item title="PIN je postavljen" note="Trenutačno je otključano"><Button small icon="lock" title="Zaključaj odmah" onPress={lock} /><Button small title="Promijeni PIN" onPress={() => setMake(true)} /><Confirm title="Isključi zaštitu" icon="lock-open" act={() => setState({ pin: undefined })} /></Item>
        <Item title="Ponovno zaključaj" note="TV u mirovanju i izlazak iz aplikacije uvijek zaključavaju"><Pick k="relock" options={[[0, 'Kod gašenja'], [10, 'Nakon 10 min'], [30, 'Nakon 30 min'], [60, 'Nakon 1 h']]} /></Item>
        <Toggle k="lockSettings" title="Traži PIN za postavke" />
        <Toggle k="lockAdult" title="Sam zaključaj grupe za odrasle" note="Prepoznaje ih po nazivu (XXX, Adult, 18+), pa provjeri u popisu grupa" />
      </Section>
      <Section title="Zaključane liste">{lists.map((l) => <Item key={l.id} title={l.name}><Button small icon={lockedLists.includes(l.id) ? 'lock' : 'lock-open'} title={lockedLists.includes(l.id) ? 'Zaključana' : 'Otključana'} active={lockedLists.includes(l.id)} onPress={() => setSetting({ lockedLists: toggle(lockedLists, l.id) })} /><Button small icon="playlist-add-check" title="Zaključaj grupe" onPress={() => nav.push({ name: 'groups', listId: l.id })} /></Item>)}</Section>
      <Section title="Zaključani dijelovi izbornika"><Left>{tabs.map((t) => <Button key={t} small icon={lockedTabs.includes(t) ? 'lock' : 'lock-open'} title={TAB_NAMES[t]} active={lockedTabs.includes(t)} onPress={() => setSetting({ lockedTabs: toggle(lockedTabs, t) })} />)}</Left></Section>
    </>
  );
}

function History() {
  const progress = useStore((s) => s.progress);
  const recent = useStore((s) => s.recent);
  const n = Object.values(recent).reduce((a, l) => a + l.length, 0);
  return (
    <>
      <Section title="Povijest gledanja">
        <Toggle k="history" title="Pamti što gledam" note="Kad je isključeno, nema nedavno gledanih kanala ni nastavka filma od mjesta gdje si stao" />
        <Item title={`Kanali: ${n}`} note="Grupa Nedavno gledano">{n ? <Confirm title="Obriši" act={() => setState({ recent: {}, lastChannel: {} })} /> : null}</Item>
        <Item title={`Filmovi i serije: ${progress.length}`} note="Mjesta gdje si stao i red Nastavi gledati">{progress.length ? <Confirm title="Obriši" act={() => setState({ progress: [] })} /> : null}</Item>
        <Left><Confirm title="Obriši svu povijest" act={() => setState({ recent: {}, lastChannel: {}, progress: [] })} /></Left>
      </Section>
      {progress.length ? <Section title="Zadnje gledano">{progress.slice(0, 30).map((p) => <Item key={p.key} title={p.title} note={[p.subtitle, new Date(p.at).toLocaleDateString('hr-HR')].filter(Boolean).join(' · ')}><Button small icon="close" title="Makni" onPress={() => setState((s) => ({ progress: s.progress.filter((x) => x.key !== p.key) }))} /></Item>)}</Section> : null}
    </>
  );
}

function Addons() {
  const nav = useNav();
  const addons = useStore((s) => s.addons);
  const move = (i: number, d: number) => setState((s) => { const a = [...s.addons]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); return { addons: a }; });
  return (
    <Section title="Dodaci">
      {addons.map((a, i) => (
        <Item key={a.url} title={a.manifest.name} note={a.manifest.description} pic={a.manifest.logo ?? ''}>
          <Button small title={a.enabled ? 'Uključen' : 'Isključen'} active={a.enabled} onPress={() => setState((s) => ({ addons: s.addons.map((x) => (x.url === a.url ? { ...x, enabled: !x.enabled } : x)) }))} />
          {i > 0 ? <Button small icon="arrow-upward" onPress={() => move(i, -1)} /> : null}
          <Confirm title="" act={() => setState((s) => ({ addons: s.addons.filter((x) => x.url !== a.url) }))} />
        </Item>
      ))}
      <Left><Button icon="add" title="Dodaj dodatak" onPress={() => nav.push({ name: 'addAddon' })} />{Power ? <Button icon="phonelink" title="Unesi s mobitela" onPress={() => nav.push({ name: 'remote' })} /> : null}</Left>
    </Section>
  );
}
function DebridPage() {
  const nav = useNav();
  const key = useStore((s) => s.debridKey);
  return (
    <Section title="AllDebrid">
      <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19, marginBottom: 10 }}>Za filmove iz dodataka ovo ne trebaš, njihov link već sadrži tvoj AllDebrid. Povezivanje služi samo za ručno puštanje linkova i pregled spremljenih.</Text>
      {key ? <DebridInfo k={key} /> : null}
      <Left><Button icon={key ? 'cloud-queue' : 'link'} title={key ? 'Moji linkovi' : 'Poveži račun'} onPress={() => nav.push({ name: 'debrid' })} /></Left>
    </Section>
  );
}
function DebridInfo({ k }: { k: string }) {
  const q = useAsync(() => new AllDebrid(k).user(), [k]);
  const u = q.data;
  return <Item title={u?.username ?? 'AllDebrid'} note={q.error ?? (u ? (u.isPremium ? `Premium do ${new Date(u.premiumUntil * 1000).toLocaleDateString('hr-HR')}` : 'Bez premiuma') : 'Provjeravam…')}><Button small icon="logout" title="Odspoji" onPress={() => setState({ debridKey: undefined })} /></Item>;
}

/** Biranje grupa: što se vidi, kojim redom i što je zaključano */
export function GroupsScreen({ listId, fresh }: { listId: string; fresh?: boolean }) {
  return <PinGate on title="Uređivanje grupa"><Groups listId={listId} fresh={fresh} /></PinGate>;
}
function Groups({ listId, fresh }: { listId: string; fresh?: boolean }) {
  const nav = useNav();
  const { phone } = useLayout();
  const cfg = useStore((s) => s.lists.find((l) => l.id === listId))!;
  const prefs = useStore((s) => s.listPrefs[listId]);
  const pin = useStore((s) => s.pin);
  const adult = useStore((s) => s.settings.lockAdult);
  const [kind, setKind] = useState<Kind>('live');
  const [find, setFind] = useState('');
  const q = useAsync(async () => {
    const p = providerFor(cfg);
    await p.connect();
    return kind === 'live' ? p.liveCategories() : kind === 'vod' ? p.vodCategories() : p.seriesCategories();
  }, [listId, kind]);
  const all = useMemo(() => {
    // redoslijed kao u aplikaciji, ali uključujući i skrivene
    return arrange(q.data ?? [], { order: prefs?.order }, kind);
  }, [q.data, prefs?.order, kind]);
  const tags = useMemo(() => prefixes(q.data ?? []), [q.data]);
  const list = useMemo(() => (find.trim() ? all.filter((g) => fold(g.name).includes(fold(find.trim()))) : all), [all, find]);
  const on = (id: string) => isShown(prefs?.[kind], id);
  const show = (ids: string[], v: boolean) => setListPrefs(listId, (p) => ({ [kind]: setShown(p[kind], ids, v) }));
  const n = all.filter((g) => on(g.id)).length;
  const hiddenCh = prefs?.hiddenChannels?.length ?? 0;
  const controls = (
    <>
      <Text style={{ color: C.dim, fontSize: 13, lineHeight: 18, marginBottom: 10 }}>{fresh ? 'Lista je spojena. Odaberi što želiš vidjeti: najbrže je sakriti sve pa uključiti svoje zemlje.' : cfg.name}</Text>
      <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {([['live', 'TV'], ['vod', 'Filmovi'], ['series', 'Serije']] as [Kind, string][]).map(([k, t]) => <Button key={k} small title={t} active={k === kind} onPress={() => { setKind(k); setFind(''); }} />)}
      </FocusGroup>
      <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Button small autoFocus={isTV} icon="visibility-off" title="Sakrij sve" onPress={() => setListPrefs(listId, () => ({ [kind]: { mode: 'show', ids: [] } }))} />
        <Button small icon="visibility" title="Prikaži sve" onPress={() => setListPrefs(listId, () => ({ [kind]: { mode: 'hide', ids: [] } }))} />
        {hiddenCh && kind === 'live' ? <Button small title={`Vrati skrivene kanale (${hiddenCh})`} onPress={() => setListPrefs(listId, () => ({ hiddenChannels: [] }))} /> : null}
      </FocusGroup>
      {prefs?.[kind]?.mode === 'show' ? <Text style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>Nove grupe iz liste bit će skrivene.</Text> : null}
      {tags.length > 1 ? (
        <>
          <Text style={{ color: C.dim, fontSize: 12, marginTop: 12, marginBottom: 6 }}>Zemlje i oznake</Text>
          <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {tags.slice(0, 60).map((t) => { const a = t.ids.every(on); return <Button key={t.name} small title={`${t.name} ${t.ids.length}`} active={a} onPress={() => show(t.ids, !a)} />; })}
          </FocusGroup>
        </>
      ) : null}
    </>
  );
  const rows = q.loading ? <Loading text="Učitavam grupe…" /> : q.error ? <Empty icon="cloud-off" title="Ne mogu učitati grupe" text={q.error}><Button autoFocus title="Pokušaj ponovno" onPress={q.retry} /></Empty> : (
    <FocusGroup style={{ flex: 1 }}>
      <FlatList data={list} keyExtractor={(g) => g.id} initialNumToRender={14} contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={<Text style={{ color: C.dim, padding: 12 }}>Nema grupa.</Text>}
        renderItem={({ item: g }) => {
          const v = on(g.id);
          const k = `${kind}:${g.id}`;
          const auto = !!pin && adult && isAdult(g.name);
          const locked = auto || !!prefs?.lockedGroups?.includes(k);
          return (
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
              <Press label={g.name} onPress={() => show([g.id], !v)} style={(f) => ({ flex: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 7, backgroundColor: f ? C.focus : C.panel })}>
                {(f) => <><Icon name={v ? 'check-box' : 'check-box-outline-blank'} size={19} color={f ? C.onFocus : v ? C.ember : C.faint} /><Text numberOfLines={1} style={{ flex: 1, color: f ? C.onFocus : v ? C.text : C.faint, fontSize: 14 }}>{g.name}</Text></>}
              </Press>
              <Press label={`Na vrh: ${g.name}`} onPress={() => setListPrefs(listId, (p) => ({ order: [k, ...(p.order ?? []).filter((x) => x !== k)] }))} style={(f) => ({ width: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: f ? C.focus : C.panel })}>{(f) => <Icon name="vertical-align-top" size={17} color={f ? C.onFocus : C.dim} />}</Press>
              {pin ? <Press label={`Zaključaj: ${g.name}`} disabled={auto} onPress={() => setListPrefs(listId, (p) => ({ lockedGroups: toggle(p.lockedGroups, k) }))} style={(f) => ({ width: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: f ? C.focus : C.panel })}>{(f) => <Icon name={locked ? 'lock' : 'lock-open'} size={17} color={f ? C.onFocus : locked ? C.ember : C.faint} />}</Press> : null}
            </View>
          );
        }} />
    </FocusGroup>
  );
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10 }}>
      <View style={{ flex: 1 }}><H1>Biranje grupa</H1><Text style={{ color: C.dim, fontSize: 13 }}>Prikazano {n} od {all.length}</Text></View>
      <Button primary icon="check" title="Gotovo" onPress={nav.back} />
    </View>
  );
  const search = <Field label="Traži grupu" value={find} onChangeText={setFind} />;
  if (phone) return <View style={{ flex: 1, backgroundColor: C.bg, padding: 14, paddingTop: 54 }}>{head}<ScrollView style={{ maxHeight: 230, flexGrow: 0, marginBottom: 10 }}>{controls}</ScrollView>{search}{rows}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, paddingBottom: 0 }}>
      {head}
      <View style={{ flex: 1, flexDirection: 'row', gap: 22 }}>
        <ScrollView style={{ width: 330, flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 30 }}>{controls}<View style={{ height: 14 }} />{search}</ScrollView>
        <View style={{ flex: 1 }}>{rows}</View>
      </View>
    </View>
  );
}

/** Ručno povezivanje kanala s rasporedom iz vlastitog EPG-a */
export function EpgPickScreen({ ch, listId, provider }: { ch: Channel; listId: string; provider: TvProvider }) {
  const nav = useNav();
  const cur = useStore((s) => s.listPrefs[listId]?.epgMap?.[ch.id]);
  const q = useAsync<GuideChannel[]>(async () => (await provider.guide?.channels()) ?? [], [listId]);
  const [find, setFind] = useState(ch.name.replace(/^.*[|:\]]\s*/, '').split(' ')[0]);
  const list = useMemo(() => (q.data ?? []).filter((c) => fold(`${c.name} ${c.id}`).includes(fold(find.trim()))).slice(0, 200), [q.data, find]);
  const pick = (id?: string) => {
    setListPrefs(listId, (p) => { const m = { ...p.epgMap }; if (id) m[ch.id] = id; else delete m[ch.id]; return { epgMap: m }; });
    clearEpg();
    nav.back();
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, paddingBottom: 0 }}>
      <H1>EPG za {ch.name}</H1>
      <View style={{ maxWidth: 460, marginTop: 10 }}><Field label="Traži u EPG-u" value={find} onChangeText={setFind} /></View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}><Button small autoFocus title="Prepoznaj automatski" active={!cur} onPress={() => pick()} /><Button small title="Odustani" onPress={nav.back} /></View>
      {q.loading ? <Loading text="Učitavam EPG…" /> : q.error ? <ErrorText>{q.error}</ErrorText> : (
        <FlatList data={list} keyExtractor={(c, i) => c.id + i} ListEmptyComponent={<Text style={{ color: C.dim }}>Nema takvog kanala u EPG-u.</Text>} renderItem={({ item }) => (
          <Press label={item.name} onPress={() => pick(item.id)} style={(f) => ({ minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 7, marginBottom: 4, backgroundColor: f ? C.focus : C.panel })}>
            {(f) => <><Text style={{ flex: 1, color: f ? C.onFocus : C.text, fontSize: 14 }}>{item.name}</Text><Text style={{ color: f ? C.onFocus : C.faint, fontSize: 12 }}>{item.id}</Text></>}
          </Press>
        )} />
      )}
    </View>
  );
}

export function AddListScreen({ edit }: { edit?: ListConfig }) {
  const nav = useNav();
  const [kind, setKind] = useState<ListConfig['kind']>(edit?.kind ?? 'xtream');
  const [v, setV] = useState<Partial<ListConfig>>(edit ?? { mac: '00:1A:79:' });
  const [st, set] = useState<{ busy?: boolean; err?: string }>({});
  const f = (k: keyof ListConfig) => ({ value: (v[k] as string) ?? '', onChangeText: (t: string) => setV((x) => ({ ...x, [k]: t })) });
  const save = async () => {
    set({ busy: true });
    try {
      const cfg = await connectList({ ...v, kind }, edit?.id);
      if (edit) return nav.back();
      nav.goTab('tv');
      nav.replace({ name: 'groups', listId: cfg.id, fresh: true });
    } catch (e: any) { set({ err: e.message }); }
  };
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 28, maxWidth: 620 }} keyboardShouldPersistTaps="handled">
      <H1>{edit ? 'Uredi listu' : 'Nova TV lista'}</H1>
      <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 14 }}>
        <Button autoFocus title="Xtream" active={kind === 'xtream'} onPress={() => setKind('xtream')} />
        <Button title="MAG / Stalker" active={kind === 'stalker'} onPress={() => setKind('stalker')} />
        <Button title="M3U link" active={kind === 'm3u'} onPress={() => setKind('m3u')} />
      </FocusGroup>
      <Field label="Naziv (po želji)" {...f('name')} />
      <Field label={kind === 'stalker' ? 'Adresa portala' : kind === 'm3u' ? 'Link liste' : 'Adresa servera'} placeholder={kind === 'stalker' ? 'http://portal.primjer.com/c/' : kind === 'm3u' ? 'http://primjer.com/lista.m3u' : 'http://primjer.com:8080'} keyboardType="url" {...f('url')} />
      {kind === 'stalker' ? <Field label="MAC adresa" hint="Ona koju je pružatelj usluge upisao za tebe" {...f('mac')} /> : null}
      {kind !== 'm3u' ? <><Field label={kind === 'stalker' ? 'Korisničko ime (samo ako portal traži)' : 'Korisničko ime'} {...f('username')} /><Field label="Lozinka" secureTextEntry {...f('password')} /></> : null}
      {kind === 'stalker' ? <><Field label="Serijski broj (po želji)" {...f('serial')} /><Field label="Device ID (po želji)" {...f('deviceId')} /></> : null}
      <Field label="Vlastiti EPG link (po želji)" hint="XMLTV, može i .gz. Ako ostaviš prazno, uzima se EPG iz liste." {...f('epgUrl')} />
      {kind === 'xtream' ? <Field label="Naziv playera, User-Agent (po želji)" hint="Ostavi prazno osim ako pružatelj traži određeni naziv" {...f('agent')} /> : null}
      <ErrorText>{st.err}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10 }}><Button primary icon="login" title={st.busy ? 'Spajam…' : edit ? 'Spremi' : 'Prijavi se'} disabled={st.busy} onPress={save} /><Button title="Odustani" onPress={nav.back} /></View>
    </ScrollView>
  );
}

export function AddAddonScreen() {
  const nav = useNav();
  const addons = useStore((s) => s.addons);
  const [url, setUrl] = useState('');
  const [st, set] = useState<{ busy?: boolean; err?: string; ok?: string }>({});
  const add = async (u: string) => {
    set({ busy: true });
    try {
      const got = await installAddons(u);
      setUrl('');
      set({ ok: `Dodano: ${got.join(', ')}` });
    } catch (e: any) { set({ err: e.message }); }
  };
  const known = [{ n: 'Cinemeta', d: 'popis filmova i serija s opisima i trailerima', u: CINEMETA }, { n: 'OpenSubtitles', d: 'titlovi', u: OPENSUBTITLES }].filter((k) => !addons.some((a) => a.url === k.u));
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 28, maxWidth: 680 }} keyboardShouldPersistTaps="handled">
      <H1>Dodaj dodatak</H1>
      <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginVertical: 10 }}>Radi s istim linkovima kao Stremio. Ako ih imaš puno, stavi ih u jednu tekstualnu datoteku na internetu, po jedan u svaki redak, i ovdje upiši samo link te datoteke.</Text>
      <Field label="Link dodatka" placeholder="https://…/manifest.json" keyboardType="url" value={url} onChangeText={setUrl} />
      <ErrorText>{st.err}</ErrorText>
      {st.ok ? <Text style={{ color: C.good, marginBottom: 8 }}>{st.ok}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}><Button primary autoFocus={isTV} icon="add" title={st.busy ? 'Dodajem…' : 'Dodaj'} disabled={st.busy || !url.trim()} onPress={() => add(url)} /><Button title="Gotovo" onPress={nav.back} /></View>
      {known.length ? <View style={{ marginTop: 24 }}><Text style={{ color: C.dim, fontSize: 13, marginBottom: 8 }}>Za početak</Text>{known.map((k) => <Item key={k.u} title={k.n} note={k.d}><Button small icon="add" title="Dodaj" disabled={st.busy} onPress={() => add(k.u)} /></Item>)}</View> : null}
    </ScrollView>
  );
}
