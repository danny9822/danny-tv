import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { addSleep, session, setAsleep, setSleep, useSession, type Sleep } from '../lib/session';
import { useReturnFocus } from '../platform/focus';
import { FocusGroup, useRemoteLock } from '../platform/tv';
import { Power } from '../platform/power';
import { useBack } from './back';
import { Button, Icon, Press } from './kit';
import type { Option } from './playback';
import { stopRadio } from './radio';
import { Text } from './Text';
import { C, clock, time } from './theme';

export function goToSleep() {
  setAsleep(true);
  stopRadio();
  // kratka stanka da se slika i zvuk stignu ugasiti prije mirovanja
  setTimeout(() => Power?.sleepNow(), 800);
}
export const sleepLabel = (s?: Sleep) => (!s ? undefined : 'at' in s ? `gasi se u ${time(s.at)}` : 'gasi se na kraju');

/** Grupe za bočni izbornik */
export function sleepGroups(s: Sleep | undefined, end?: { label: string; value: Sleep }): { title?: string; items: Option[] }[] {
  const at = s && 'at' in s ? s.at : 0;
  const mins = (m: number, label: string): Option => ({ key: 'm' + m, label, act: () => setSleep({ at: Date.now() + m * 60e3 }) });
  return [
    { title: s ? `Uključen, ${sleepLabel(s)}` : undefined, items: [{ key: 'off', label: 'Isključeno', on: !s, act: () => setSleep(undefined) }] },
    { title: 'Ugasi za', items: [mins(30, '30 minuta'), mins(60, '1 sat'), mins(90, '1,5 sat'), mins(120, '2 sata'), mins(180, '3 sata'), ...(end ? [{ key: 'end', label: end.label, on: !!s && (('end' in s && 'end' in end.value) || ('at' in s && 'at' in end.value && s.at === end.value.at)), act: () => setSleep(end.value) }] : [])] },
    { title: 'Točno vrijeme po želji', items: [
      { key: '+15', label: 'Dodaj 15 minuta', icon: 'add', note: at ? `u ${time(at)}` : undefined, act: () => addSleep(15) },
      { key: '+5', label: 'Dodaj 5 minuta', icon: 'add', act: () => addSleep(5) },
      { key: '-5', label: 'Oduzmi 5 minuta', icon: 'remove', act: () => at && addSleep(-5) },
    ] },
  ];
}

/** Odbrojavanje u zadnjoj minuti, preko svega */
export function SleepWatch() {
  const s = useSession((x) => x.sleep);
  const [left, setLeft] = useState(Infinity);
  const at = s && 'at' in s ? s.at : 0;
  useEffect(() => {
    if (!at) { setLeft(Infinity); return; }
    const f = () => {
      const l = Math.ceil((at - Date.now()) / 1000);
      setLeft(l);
      if (l <= 0) goToSleep();
    };
    f();
    const i = setInterval(f, 1000);
    return () => clearInterval(i);
  }, [at]);
  if (left > 60 || left <= 0) return null;
  return <Countdown left={left} />;
}
function Countdown({ left }: { left: number }) {
  useReturnFocus();
  useRemoteLock();
  useBack(() => { setSleep(undefined); return true; });
  return (
    <FocusGroup trap style={{ position: 'absolute', right: 24, top: 24, width: 330, maxWidth: '90%', padding: 16, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>TV se gasi za {left} s</Text>
      <Text style={{ color: C.dim, fontSize: 13, marginTop: 3, marginBottom: 12 }}>Još gledaš?</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button autoFocus primary title="Produži 30 min" onPress={() => setSleep({ at: Date.now() + 30 * 60e3 })} />
        <Button title="Isključi timer" onPress={() => setSleep(undefined)} />
      </View>
    </FocusGroup>
  );
}

/** Crni ekran nakon isteka: ako TV ne dopusti gašenje, barem ništa ne svijetli i ne svira. */
export function Asleep() {
  useBack(() => { setAsleep(false); return true; });
  return (
    <Press autoFocus label="Nastavi" onPress={() => setAsleep(false)} style={{ ...StyleSheet.absoluteFillObject, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' } as any}>
      <Icon name="bedtime" size={26} color="#3a3d44" />
      <Text style={{ color: '#4a4d54', fontSize: 14, marginTop: 8 }}>Laku noć. Pritisni OK za nastavak.</Text>
    </Press>
  );
}
export const endsWithVideo = () => { const s = session().sleep; return !!s && 'end' in s; };
export { clock };
