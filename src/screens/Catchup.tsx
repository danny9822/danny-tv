import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useStore } from '../lib/store';
import type { Channel, Programme, TvProvider } from '../lib/types';
import { FocusGroup, isTV } from '../platform/tv';
import { useAsync, useNow } from '../ui/hooks';
import { Button, Empty, H1, Icon, Loading, Press } from '../ui/kit';
import { useNav, type PlayRequest } from '../ui/nav';
import { Text } from '../ui/Text';
import { C, time, useLayout } from '../ui/theme';

const DAY = 24 * 3600e3;
const NAMES = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];
const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const date = (t: number) => { const d = new Date(t); return `${d.getDate()}. ${d.getMonth() + 1}.`; };

export function archiveReq(ch: Channel, p: Programme, provider: TvProvider, listId: string): PlayRequest {
  return {
    title: p.title || ch.name,
    subtitle: `${ch.name}   ${date(p.start)} ${time(p.start)}`,
    progressKey: `${listId}:arhiva:${ch.id}:${p.start}`,
    load: () => provider.playArchive(ch, p, 0),
    archive: { dur: (p.stop - p.start) / 1000, loadAt: provider.archiveSeek ? (o) => provider.playArchive(ch, p, o) : undefined },
  };
}

/** Kad nema rasporeda, nudimo sat po sat da se ipak može gledati unatrag. */
export function hourly(from: number, to: number): Programme[] {
  const out: Programme[] = [];
  for (let t = from; t < to; t += 3600e3) out.push({ start: t, stop: t + 3600e3, title: '' });
  return out;
}

export function CatchupScreen({ ch, provider, listId }: { ch: Channel; provider: TvProvider; listId: string }) {
  const nav = useNav();
  const { phone } = useLayout();
  const now = useNow();
  const off = useStore((s) => s.settings.epgOffset) * 3600e3;
  const progress = useStore((s) => s.progress);
  const limit = now - (ch.archiveDays ?? 1) * DAY;
  const days = useMemo(() => {
    const out: number[] = [];
    // preko podneva, da promjena sata ne preskoči dan
    for (let d = midnight(now); d + DAY > limit && out.length < 31; d = midnight(d - DAY / 2)) out.push(d);
    return out;
  }, [midnight(now), ch.archiveDays]);
  const [day, setDay] = useState(days[0]);
  const end = midnight(day + 1.5 * DAY);
  const q = useAsync(async () => {
    const l = (await provider.epgDay(ch, day - off, end - off)).map((p) => ({ ...p, start: p.start + off, stop: p.stop + off }));
    return { real: l.length > 0, list: l.length ? l.filter((p) => p.start >= day && p.start < end) : provider.archiveSeek ? hourly(day, end) : [] };
  }, [ch.id, day, off]);
  const list = (q.data?.list ?? []).filter((p) => p.start < now && p.start > limit).reverse();
  const title = (p: Programme) => p.title || `Od ${time(p.start)} do ${time(p.stop)}`;
  const label = (d: number, i: number) => (i === 0 ? 'Danas' : i === 1 ? 'Jučer' : `${NAMES[new Date(d).getDay()]} ${date(d)}`);
  const dayList = days.map((d, i) => <Button key={d} small autoFocus={isTV && i === 0} title={label(d, i)} active={d === day} onPress={() => setDay(d)} />);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: phone ? 14 : 24, paddingTop: phone ? 54 : 24, paddingBottom: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}><View style={{ flex: 1 }}><H1>{ch.name}</H1><Text style={{ color: C.dim, fontSize: 13 }}>Gledanje unatrag</Text></View>{!isTV ? <Button small icon="arrow-back" title="Natrag" onPress={nav.back} /> : null}</View>
      <View style={{ flex: 1, flexDirection: phone ? 'column' : 'row', gap: 18 }}>
        <FocusGroup style={phone ? { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } : { width: 180, gap: 6 }}>{dayList}</FocusGroup>
        <View style={{ flex: 1 }}>
          {q.loading ? <Loading /> : q.error ? <Empty icon="cloud-off" title="Ne mogu učitati raspored" text={q.error}><Button title="Pokušaj ponovno" onPress={q.retry} /></Empty> : !list.length ? <Empty icon="history" title="Za taj dan nema emisija" /> : (
            <FocusGroup style={{ flex: 1 }}>
              <FlatList key={day} data={list} keyExtractor={(p) => String(p.start)} contentContainerStyle={{ paddingBottom: 30 }}
                ListHeaderComponent={!q.data?.real ? <Text style={{ color: C.faint, fontSize: 12, marginBottom: 8 }}>Kanal nema raspored za taj dan, pa biraš po satima.</Text> : null}
                renderItem={({ item: p }) => {
                  const live = p.stop > now;
                  const seen = progress.find((x) => x.key === `${listId}:arhiva:${ch.id}:${p.start}`);
                  return (
                    <Press label={title(p)} onPress={() => nav.push({ name: 'play', req: archiveReq(ch, p, provider, listId) })} style={(f) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, marginBottom: 4, borderRadius: 8, backgroundColor: f ? C.focus : C.panel })}>
                      {(f) => (
                        <>
                          <Text style={{ width: 48, color: f ? C.onFocus : C.ember, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{time(p.start)}</Text>
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 14, fontWeight: '600' }}>{title(p)}</Text>
                            {p.desc ? <Text numberOfLines={1} style={{ color: f ? '#4a4d54' : C.faint, fontSize: 12 }}>{p.desc}</Text> : null}
                          </View>
                          <Text style={{ color: f ? C.onFocus : C.dim, fontSize: 12 }}>{live ? 'upravo traje' : seen ? `gledano ${Math.round((seen.pos / seen.dur) * 100)} %` : `${Math.round((p.stop - p.start) / 60e3)} min`}</Text>
                          <Icon name="play-arrow" size={18} color={f ? C.onFocus : C.dim} />
                        </>
                      )}
                    </Press>
                  );
                }} />
            </FocusGroup>
          )}
        </View>
      </View>
    </View>
  );
}
