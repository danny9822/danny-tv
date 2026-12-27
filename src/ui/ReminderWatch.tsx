import React, { useEffect, useState } from 'react';
import { AppState, Image, View } from 'react-native';
import { arm, dropReminder, takeDue } from '../lib/reminders';
import { useSession } from '../lib/session';
import type { Reminder } from '../lib/store';
import { useReturnFocus } from '../platform/focus';
import { FocusGroup, remoteLock } from '../platform/tv';
import { useBack } from './back';
import { useNow } from './hooks';
import { Button } from './kit';
import { Text } from './Text';
import { C, time } from './theme';

/** Prati podsjetnike dok je aplikacija otvorena */
export function ReminderWatch({ onSwitch }: { onSwitch: (r: Reminder) => void }) {
  const [r, setR] = useState<Reminder>();
  const asleep = useSession((s) => s.asleep);
  useEffect(() => {
    if (r) return;
    const look = () => { const d = takeDue(); if (d) { dropReminder(d.id); if (!asleep) setR(d); } };
    look();
    const i = setInterval(look, 5000);
    const a = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    return () => { clearInterval(i); a.remove(); };
  }, [r, asleep]);
  useEffect(() => arm(), []);
  if (!r || asleep) return null;
  return <Card key={r.id} r={r} go={() => { setR(undefined); onSwitch(r); }} close={() => setR(undefined)} />;
}

function Card({ r, go, close }: { r: Reminder; go: () => void; close: () => void }) {
  useReturnFocus();
  useBack(() => { close(); return true; });
  const now = useNow(1000);
  const [until] = useState(() => Math.max(r.start, Date.now() + 10e3)); // i kad kasnimo, ostavi vremena za odustajanje
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => { remoteLock.on = true; return () => { remoteLock.on = false; }; }, []);
  useEffect(() => { if (r.mode === 'switch') { if (now >= until) go(); } else if (now > until + 60e3) close(); }, [now]);
  return (
    <FocusGroup trap style={{ position: 'absolute', right: 24, top: 24, width: 380, maxWidth: '92%', padding: 16, borderRadius: 14, backgroundColor: C.raised, borderWidth: 1, borderColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {r.logo ? <Image source={{ uri: r.logo }} resizeMode="contain" style={{ width: 54, height: 38 }} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.ember, fontSize: 13, fontWeight: '700' }}>{r.start > now ? `Počinje u ${time(r.start)}` : `Počelo je u ${time(r.start)}`}   {r.chName}</Text>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: 17, fontWeight: '700', marginTop: 2 }}>{r.title}</Text>
        </View>
      </View>
      {r.mode === 'switch' ? <Text style={{ color: C.dim, fontSize: 13, marginTop: 8, fontVariant: ['tabular-nums'] }}>Prebacujem za {left} s</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Button small primary autoFocus title="Gledaj" icon="play-arrow" onPress={go} />
        <Button small title={r.mode === 'switch' ? 'Odustani' : 'Zatvori'} onPress={close} />
      </View>
    </FocusGroup>
  );
}
