import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { dropReminder, reminderId, saveReminder } from '../lib/reminders';
import { useStore, type Reminder } from '../lib/store';
import type { Channel, Programme, TvProvider } from '../lib/types';
import { Power } from '../platform/power';
import { FocusGroup, isTV } from '../platform/tv';
import { useAsync, useNow } from '../ui/hooks';
import { Button, Empty, H1, Icon, Loading, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { SidePanel } from '../ui/playback';
import { Text } from '../ui/Text';
import { C, time, useLayout } from '../ui/theme';

const NAMES = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];
const midnight = (t: number, add = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + add); return d.getTime(); };
const date = (t: number) => { const d = new Date(t); return `${d.getDate()}. ${d.getMonth() + 1}.`; };

/** Što će biti na kanalu, s podsjetnicima */
export function ScheduleScreen({ ch, provider, listId }: { ch: Channel; provider: TvProvider; listId: string }) {
  const nav = useNav();
  const { phone } = useLayout();
  const now = useNow();
  const off = useStore((s) => s.settings.epgOffset) * 3600e3;
  const reminders = useStore((s) => s.reminders);
  const today = midnight(now);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => midnight(now, i)), [today]);
  const [day, setDay] = useState(today);
  const [pick, setPick] = useState<Programme>();
  const end = midnight(day, 1);
  const q = useAsync(async () => {
    // cijeli dan ako ga pružatelj ima, inače ono što zna o sljedećim satima
    let l = await provider.epgDay(ch, day - off, end - off).catch(() => []);
    if (!l.some((p) => p.stop + off > Date.now())) l = await provider.epg(ch);
    return l.map((p) => ({ ...p, start: p.start + off, stop: p.stop + off })).filter((p) => p.start < end && p.stop > day);
  }, [ch.id, day, off]);
  const list = (q.data ?? []).filter((p) => p.stop > now);
  const of = (p: Programme) => reminders.find((r) => r.id === reminderId(listId, ch.id, p.start));
  const set = (p: Programme, mode: Reminder['mode']) => { saveReminder({ id: reminderId(listId, ch.id, p.start), listId, chId: ch.id, chName: ch.name, logo: ch.logo, title: p.title || ch.name, start: p.start, stop: p.stop, mode }); setPick(undefined); };
  const label = (d: number, i: number) => (i === 0 ? 'Danas' : i === 1 ? 'Sutra' : `${NAMES[new Date(d).getDay()]} ${date(d)}`);
  const cur = pick && of(pick);
  const needs = reminders.some((r) => r.mode === 'switch') && Power && !Power.status().overlay;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: phone ? 14 : 24, paddingTop: phone ? 54 : 24, paddingBottom: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
        <View style={{ flex: 1 }}><H1>{ch.name}</H1><Text style={{ color: C.dim, fontSize: 13 }}>Raspored. Odaberi emisiju za podsjetnik ili prebacivanje.</Text></View>
        {!isTV ? <Button small icon="arrow-back" title="Natrag" onPress={nav.back} /> : null}
      </View>
      <View style={{ flex: 1, flexDirection: phone ? 'column' : 'row', gap: 18 }}>
        <FocusGroup style={phone ? { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } : { width: 180, gap: 6 }}>
          {days.map((d, i) => <Button key={d} small autoFocus={isTV && i === 0} title={label(d, i)} active={d === day} onPress={() => setDay(d)} />)}
          {ch.archiveDays ? <Button small icon="history" title="Gledaj unatrag" onPress={() => nav.replace({ name: 'catchup', ch, provider, listId })} /> : null}
        </FocusGroup>
        <View style={{ flex: 1 }}>
          {needs ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}><Text style={{ flex: 1, color: C.dim, fontSize: 12, lineHeight: 17 }}>Da te prebaci i kad gledaš nešto u drugoj aplikaciji, dopusti prikaz preko drugih aplikacija.</Text><Button small icon="open-in-new" title="Dopusti" onPress={() => Power!.openOverlaySettings()} /></View> : null}
          {q.loading ? <Loading /> : q.error ? <Empty icon="cloud-off" title="Ne mogu učitati raspored" text={q.error}><Button title="Pokušaj ponovno" onPress={q.retry} /></Empty> : !list.length ? <Empty icon="event-note" title="Za taj dan još nema rasporeda" /> : (
            <FocusGroup style={{ flex: 1 }}>
              <FlatList key={day} data={list} keyExtractor={(p) => String(p.start)} contentContainerStyle={{ paddingBottom: 30 }} renderItem={({ item: p }) => {
                const live = p.start <= now;
                const r = of(p);
                return (
                  <Press label={p.title} onPress={() => setPick(p)} style={(f) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, marginBottom: 4, borderRadius: 8, backgroundColor: f ? C.focus : C.panel })}>
                    {(f) => (
                      <>
                        <Text style={{ width: 48, color: f ? C.onFocus : C.ember, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{time(p.start)}</Text>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 14, fontWeight: '600' }}>{p.title || 'Bez naslova'}</Text>
                          {p.desc ? <Text numberOfLines={1} style={{ color: f ? '#4a4d54' : C.faint, fontSize: 12 }}>{p.desc}</Text> : null}
                        </View>
                        <Text style={{ color: f ? C.onFocus : C.dim, fontSize: 12 }}>{live ? 'upravo traje' : `${Math.round((p.stop - p.start) / 60e3)} min`}</Text>
                        {r ? <Icon name={r.mode === 'switch' ? 'swap-horiz' : 'notifications-active'} size={18} color={f ? C.onFocus : C.ember} /> : null}
                      </>
                    )}
                  </Press>
                );
              }} />
            </FocusGroup>
          )}
        </View>
      </View>
      {pick ? <SidePanel title={pick.title || ch.name} onClose={() => setPick(undefined)} groups={[
        { title: `${date(pick.start)} ${time(pick.start)}–${time(pick.stop)}`, items: [
          ...(pick.start <= now ? [{ key: 'w', label: 'Gledaj sada', icon: 'play-arrow' as const, act: () => { setPick(undefined); nav.replace({ name: 'live', channels: [ch], index: 0, provider, listId }); } }] : [
            { key: 'r', label: 'Podsjeti me', note: 'minutu prije', icon: 'notifications-none' as const, on: cur?.mode === 'remind', act: () => set(pick, 'remind') },
            { key: 's', label: 'Prebaci na kanal', note: 'kad počne', icon: 'swap-horiz' as const, on: cur?.mode === 'switch', act: () => set(pick, 'switch') },
            ...(cur ? [{ key: 'x', label: 'Makni podsjetnik', icon: 'close' as const, act: () => { dropReminder(cur.id); setPick(undefined); } }] : []),
          ]),
        ] },
        ...(pick.desc ? [{ title: pick.desc, items: [] }] : []),
      ]} /> : null}
    </View>
  );
}
