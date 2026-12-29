import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { getState } from '../lib/store';
import type { Channel, Programme, TvProvider } from '../lib/types';
import { Power } from '../platform/power';
import { isTV } from '../platform/tv';
import { useAccess } from '../ui/hooks';
import { Button, Empty, H1, Icon, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { SidePanel, type Option } from '../ui/playback';
import { Text } from '../ui/Text';
import { bytes, C, clock, time } from '../ui/theme';

export type Recording = { id: string; title: string; name: string; channel: string; start: number; stop?: number; endAt: number; uri: string; size: number; active: boolean; error?: string; guarded?: boolean };

function read(): { free: number; items: Recording[] } {
  try {
    const r = Power?.recordings();
    return { free: r?.free ?? 0, items: (r?.items ?? []).map((x) => JSON.parse(x) as Recording).sort((a, b) => b.start - a.start) };
  } catch {
    return { free: 0, items: [] };
  }
}
/** ms = 0: pročitaj samo jednom */
export function useRecordings(ms: number) {
  const [v, set] = useState(read);
  const access = useAccess();
  const reload = useCallback(() => set(read()), []);
  useEffect(() => { reload(); if (!ms) return; const i = setInterval(reload, ms); return () => clearInterval(i); }, [ms]);
  return { free: v.free, items: access.on ? v.items.filter((r) => !r.guarded) : v.items, reload };
}

export function RecordPanel({ ch, cur, provider, listId, now, onClose }: { ch: Channel; cur?: Programme; provider: TvProvider; listId: string; now?: Recording; onClose: () => void }) {
  const access = useAccess();
  const [msg, setMsg] = useState('');
  const [one, setOne] = useState(false);
  const free = read().free;
  useEffect(() => { provider.connect().then((i) => setOne(i.maxConnections === '1')).catch(() => undefined); }, []);
  const go = async (endAt: number) => {
    setMsg('Pokrećem…');
    try {
      const src = await provider.playChannel(ch, true);
      const title = cur && endAt <= cur.stop + 10 * 60e3 && cur.title ? cur.title : `${ch.name} ${time(Date.now())}`;
      const meta = { title, name: ch.name, channel: `${listId}:${ch.id}`, start: Date.now(), endAt, guarded: !!getState().pin && !access.on };
      Power?.startRecording(Date.now().toString(36), src.url, src.headers ?? {}, JSON.stringify(meta), endAt);
      onClose();
    } catch (e: any) { setMsg(e?.message ?? 'Snimanje nije uspjelo.'); }
  };
  const mins = (m: number, label: string): Option => ({ key: 'm' + m, label, icon: 'timer', act: () => void go(Date.now() + m * 60e3) });
  const items: Option[] = now
    ? [{ key: 'stop', label: 'Zaustavi snimanje', icon: 'stop', act: () => { Power?.stopRecording(now.id); setTimeout(onClose, 400); } }]
    : [...(cur ? [{ key: 'end', label: 'Do kraja emisije', note: time(cur.stop), icon: 'fiber-manual-record' as const, act: () => void go(cur.stop + 5 * 60e3) }] : []), mins(30, '30 minuta'), mins(60, '1 sat'), mins(120, '2 sata'), mins(180, '3 sata')];
  return (
    <SidePanel title="Snimanje" onClose={onClose} groups={[
      { title: msg || (now ? `Snima se do ${time(now.endAt)}` : 'Snimaj odmah'), items },
      { title: `Slobodno na TV-u: ${bytes(free)}. Sat HD programa uzme otprilike 2 do 4 GB.`, items: [] },
      { title: one ? 'Tvoja lista dopušta samo jednu vezu, pa se dok snima možda neće moći gledati nijedan kanal.' : 'TV mora ostati uključen dok snima.', items: [] },
    ]} />
  );
}

export function RecordingList() {
  const nav = useNav();
  const { items, free, reload } = useRecordings(3000);
  const [ask, setAsk] = useState('');
  if (!items.length) return <View style={{ minHeight: 260 }}><Empty icon="fiber-manual-record" title="Još nema snimki" text="Dok gledaš kanal, pritisni OK i odaberi Snimi." /></View>;
  return (
    <View>
      <Text style={{ color: C.dim, fontSize: 13, marginBottom: 10 }}>Slobodno na TV-u: {bytes(free)}</Text>
      {items.map((r, i) => (
        <View key={r.id} style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
          <Press autoFocus={isTV && i === 0} label={r.title} disabled={!r.size} onPress={() => nav.push({ name: 'play', req: { title: r.title, subtitle: r.name, progressKey: 'snimka:' + r.id, local: true, load: async () => ({ url: r.uri }) } })} style={(f) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 8, backgroundColor: f ? C.focus : C.panel })}>
            {(f) => (
              <>
                <Icon name={r.active ? 'fiber-manual-record' : 'play-circle-outline'} color={r.active ? C.bad : f ? C.onFocus : C.ember} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: f ? C.onFocus : C.text, fontSize: 14, fontWeight: '600' }}>{r.title}</Text>
                  <Text numberOfLines={1} style={{ color: f ? '#4a4d54' : C.faint, fontSize: 12 }}>{r.name} · {new Date(r.start).toLocaleDateString('hr-HR')} {time(r.start)} · {r.active ? `snima se do ${time(r.endAt)}` : r.stop ? clock((r.stop - r.start) / 1000) : 'prekinuto'} · {bytes(r.size) || '0 MB'}</Text>
                  {r.error ? <Text style={{ color: f ? '#8a1f1f' : C.bad, fontSize: 12 }}>{r.error}</Text> : null}
                </View>
              </>
            )}
          </Press>
          {r.active ? <Button small icon="stop" title="Zaustavi" onPress={() => { Power?.stopRecording(r.id); setTimeout(reload, 500); }} /> : <Button small icon="delete-outline" title={ask === r.id ? 'Sigurno?' : ''} onPress={() => { if (ask === r.id) { Power?.deleteRecording(r.id); setAsk(''); reload(); } else setAsk(r.id); }} />}
        </View>
      ))}
    </View>
  );
}
export function RecordingsScreen() {
  const nav = useNav();
  return <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 24 }}><View style={{ flexDirection: 'row', marginBottom: 12 }}><View style={{ flex: 1 }}><H1>Snimke</H1></View><Button small title="Natrag" icon="arrow-back" onPress={nav.back} /></View><RecordingList /></ScrollView>;
}
