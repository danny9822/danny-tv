import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { setState, useStore } from '../lib/store';
import type { ListConfig } from '../lib/types';
import { providerFor, useAsync } from '../ui/hooks';
import { Button, ErrorText, H1 } from '../ui/kit';
import { useNav } from '../ui/nav';
import { Text } from '../ui/Text';
import { C } from '../ui/theme';

const STATUS: Record<string, string> = { Active: 'Aktivna', Trial: 'Probna', Expired: 'Istekla', Banned: 'Blokirana', Disabled: 'Isključena' };
const day = (t: number) => { const d = new Date(t); return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}.`; };

function Row({ name, value, warn }: { name: string; value?: string; warn?: boolean }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.panel }}>
      <Text style={{ width: 190, color: C.dim, fontSize: 14 }}>{name}</Text>
      <Text style={{ flex: 1, color: warn ? C.bad : C.text, fontSize: 14, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

/** Podaci o pretplati koje pošalje server: istek, broj veza, prijava */
export function AccountScreen({ listId }: { listId: string }) {
  const l = useStore((s) => s.lists.find((x) => x.id === listId));
  return l ? <Account l={l} /> : null;
}

function Account({ l }: { l: ListConfig }) {
  const nav = useNav();
  const [show, setShow] = useState(false);
  const [n, setN] = useState(0);
  const q = useAsync(() => providerFor(l).connect(), [l, n]);
  const a = q.data;
  const left = a?.expires ? Math.ceil((a.expires - Date.now()) / 86400e3) : undefined;
  const used = Number(a?.activeConnections);
  const max = Number(a?.maxConnections);
  const format = (f: 'ts' | 'm3u8') => setState((s) => ({ lists: s.lists.map((x) => (x.id === l.id ? { ...x, format: f } : x)) }));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 28, maxWidth: 700 }}>
      <H1>{l.name}</H1>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
        <Button small autoFocus icon="refresh" title={q.loading ? 'Provjeravam…' : 'Provjeri ponovno'} onPress={() => { if (!q.loading) setN(n + 1); }} />
        {l.password ? <Button small icon={show ? 'visibility-off' : 'visibility'} title={show ? 'Sakrij lozinku' : 'Prikaži lozinku'} onPress={() => setShow(!show)} /> : null}
        <Button small icon="edit" title="Uredi" onPress={() => nav.push({ name: 'addList', edit: l })} />
      </View>
      <ErrorText>{q.error}</ErrorText>
      <Row name="Stanje" value={a && l.kind !== 'm3u' ? (a.trial ? 'Probna' : STATUS[a.status] ?? a.status) : undefined} />
      <Row name="Vrijedi do" value={a?.expires ? `${day(a.expires)} (${left! > 0 ? `još ${left} ${left! % 10 === 1 && left! % 100 !== 11 ? 'dan' : 'dana'}` : 'isteklo'})` : a && l.kind === 'xtream' ? 'Bez roka' : undefined} warn={left !== undefined && left <= 7} />
      <Row name="Istovremene veze" value={max ? `${Number.isFinite(used) ? `koristi se ${used} od ` : 'najviše '}${max}` : undefined} warn={!!max && used > max} />
      <Row name="Korisničko ime" value={l.username} />
      <Row name="Lozinka" value={l.password ? (show ? l.password : '••••••••') : undefined} />
      <Row name="MAC adresa" value={l.kind === 'stalker' ? l.mac : undefined} />
      <Row name="Server" value={l.kind === 'm3u' ? undefined : l.url.replace(/^(https?:\/\/)?([^/?]+).*$/i, '$2')} />
      <Row name="Vrsta prijave" value={{ xtream: 'Korisničko ime i lozinka (Xtream)', stalker: 'MAG portal', m3u: 'M3U link' }[l.kind]} />
      <Row name="Otvorena" value={a?.created ? day(a.created) : undefined} />
      <Row name="Vremenska zona servera" value={a?.timezone} />
      {l.kind === 'xtream' ? (
        <View style={{ marginTop: 18 }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>Način slanja slike</Text>
          <Text style={{ color: C.dim, fontSize: 13, marginTop: 3, marginBottom: 8 }}>Ako kanali trzaju, probaj drugi. Vrijedi od sljedećeg otvaranja kanala.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small title="TS (uobičajeno)" active={l.format !== 'm3u8'} onPress={() => format('ts')} />
            <Button small title="HLS" active={l.format === 'm3u8'} onPress={() => format('m3u8')} />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
