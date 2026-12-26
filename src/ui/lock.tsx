import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { getState, useStore } from '../lib/store';
import { unlock, useSession } from '../lib/session';
import { FocusGroup, isTV, useRemote } from '../platform/tv';
import { Button, Empty, Icon, Press } from './kit';
import { Text } from './Text';
import { C } from './theme';

let wrong = 0;
let waitUntil = 0;

/** Tipkovnica za PIN. check vraća true ako je PIN prihvaćen. */
export function PinPad({ title, note, check }: { title: string; note?: string; check: (pin: string) => boolean }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const cur = useRef('');
  const type = (d: string) => {
    if (Date.now() < waitUntil) { setErr(`Previše pokušaja. Pričekaj ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`); return; }
    setErr('');
    cur.current = d === '<' ? cur.current.slice(0, -1) : (cur.current + d).slice(0, 4);
    if (cur.current.length === 4) {
      const ok = check(cur.current);
      cur.current = '';
      if (ok) wrong = 0;
      else if (++wrong >= 5) { wrong = 0; waitUntil = Date.now() + 60e3; setErr('Previše pokušaja. Pričekaj minutu.'); }
      else setErr('Krivi PIN');
    }
    setV(cur.current);
  };
  useRemote((k, up) => { if (!up && /^\d$/.test(k)) type(k); });
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <Icon name="lock-outline" size={28} color={C.ember} />
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>{title}</Text>
      {note ? <Text style={{ color: C.dim, fontSize: 13, marginTop: 4, textAlign: 'center', maxWidth: 380 }}>{note}</Text> : null}
      <View accessibilityLabel="Uneseno" style={{ flexDirection: 'row', gap: 12, marginVertical: 12 }}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: C.ember, backgroundColor: i < v.length ? C.ember : 'transparent' }} />)}
      </View>
      <Text style={{ color: C.bad, fontSize: 13, height: 20 }}>{err}</Text>
      <FocusGroup style={{ width: 210, flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '<'].map((d, i) => d ? (
          <Press key={i} autoFocus={isTV && d === '5'} label={d === '<' ? 'Obriši znamenku' : d} onPress={() => type(d)} style={(f) => ({ width: 64, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: f ? C.focus : C.raised })}>
            {(f) => d === '<' ? <Icon name="backspace" size={18} color={f ? C.onFocus : C.text} /> : <Text style={{ color: f ? C.onFocus : C.text, fontSize: 19, fontWeight: '700' }}>{d}</Text>}
          </Press>
        ) : <View key={i} style={{ width: 64 }} />)}
      </FocusGroup>
    </View>
  );
}

export const checkPin = (p: string) => {
  const ok = p === getState().pin;
  if (ok) unlock(getState().settings.relock);
  return ok;
};

/** Pokaže sadržaj tek kad je zaštita otključana */
export function PinGate({ on, title, children }: { on: boolean; title: string; children: React.ReactNode }) {
  const pin = useStore((s) => s.pin);
  const open = useSession((s) => s.unlockedUntil > Date.now());
  if (!on || !pin || open) return <>{children}</>;
  return <PinPad title={title} note="Upiši PIN roditeljske zaštite" check={checkPin} />;
}

/** Bez otimanja fokusa: PIN se traži tek kad korisnik to pritisne */
export function LockedGroup() {
  const [ask, setAsk] = useState(false);
  if (ask) return <PinPad title="Zaključana grupa" note="Upiši PIN roditeljske zaštite" check={checkPin} />;
  return <Empty icon="lock-outline" title="Zaključana grupa"><Button title="Upiši PIN" onPress={() => setAsk(true)} /></Empty>;
}

export function NewPin({ onDone }: { onDone: (pin: string) => void }) {
  const [first, setFirst] = useState<string>();
  const [miss, setMiss] = useState(false);
  useEffect(() => { wrong = 0; waitUntil = 0; }, []);
  return <PinPad key={first ?? 'a'} title={first ? 'Ponovi PIN' : 'Smisli PIN'} note={miss ? 'PIN-ovi nisu bili isti, probaj ponovno.' : first ? undefined : 'Četiri znamenke. Zapiši ga, jer se ne može vratiti.'} check={(p) => {
    wrong = 0;
    if (!first) { setFirst(p); setMiss(false); } else if (first === p) onDone(p); else { setFirst(undefined); setMiss(true); }
    return true;
  }} />;
}
