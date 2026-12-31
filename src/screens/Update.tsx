import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import build from '../build.json';
import { setState, useStore } from '../lib/store';
import { latestRelease, newer, type Release } from '../lib/update';
import { Power, type UpdateState } from '../platform/power';
import { anywhere, focusView } from '../platform/focus';
import { FocusGroup, isTV, useRemoteLock } from '../platform/tv';
import { useBack } from '../ui/back';
import { Button, ErrorText } from '../ui/kit';
import { useNav } from '../ui/nav';
import { Text } from '../ui/Text';
import { bytes, C } from '../ui/theme';
import { openPage } from './Settings';

type S = { next?: Release; at?: number; busy?: boolean; error?: string; later?: string };
let s: S = { next: { version: '9.9.9', notes: 'Proba', url: 'https://github.com/x', size: 1 } };
const subs = new Set<() => void>();
const set = (p: Partial<S>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
export const useUpdate = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => s, () => s);
export const current = () => Power?.version() ?? '';

export async function checkUpdate(force = false) {
  if (!Power || !build.repo || s.busy || (!force && s.at && Date.now() - s.at < 6 * 3600e3)) return;
  set({ busy: true, error: undefined });
  try {
    const r = await latestRelease(build.repo);
    if (s.next) return set({ at: Date.now(), busy: false });
    set({ next: newer(r.version, current()) ? r : undefined, at: Date.now(), busy: false });
  } catch (e: any) {
    set({ error: e.message, busy: false, at: force ? s.at : Date.now() });
  }
}

/** Obavijest na početnom ekranu; tijekom gledanja ne smeta */
export function UpdateCard() {
  const u = useUpdate();
  return u.next && u.later !== u.next.version ? <Ask version={u.next.version} /> : null;
}
function Ask({ version }: { version: string }) {
  const nav = useNav();
  const before = useRef(anywhere.last).current;
  useRemoteLock();
  const hide = () => set({ later: version });
  const later = () => { hide(); setTimeout(() => focusView(before), 80); };
  useBack(() => { later(); return true; });
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }]}>
      <FocusGroup trap style={{ padding: 22, borderRadius: 12, backgroundColor: C.raised, alignItems: 'center' }}>
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 14 }}>Stigla je verzija {version}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button primary autoFocus title="Pogledaj" onPress={() => { hide(); openPage('update'); nav.goTab('settings'); }} />
          <Button title="Kasnije" onPress={later} />
        </View>
      </FocusGroup>
    </View>
  );
}

export function UpdatePage() {
  const u = useUpdate();
  const auto = useStore((x) => x.settings.autoUpdate);
  const [st, setSt] = useState<UpdateState>(() => Power!.updateState());
  const [allowed, setAllowed] = useState(() => Power!.canInstall());
  useEffect(() => {
    void checkUpdate(true);
    const i = setInterval(() => setSt(Power!.updateState()), 500);
    const a = AppState.addEventListener('change', () => setAllowed(Power!.canInstall()));
    return () => { clearInterval(i); a.remove(); };
  }, []);
  const busy = st.state === 'download';
  return (
    <View style={{ maxWidth: 560 }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>Ažuriranje</Text>
      <Text style={{ color: C.dim, fontSize: 14, marginTop: 4 }}>Na TV-u je verzija {current()}</Text>
      <View style={{ backgroundColor: C.panel, borderRadius: 10, padding: 16, marginTop: 14 }}>
        {!build.repo ? <Text style={{ color: C.dim, fontSize: 14 }}>Ova probna verzija nije složena na GitHubu, pa ne zna gdje tražiti novu.</Text>
          : u.next ? (
            <>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>Nova verzija {u.next.version}{u.next.size ? `  (${bytes(u.next.size)})` : ''}</Text>
              {u.next.notes ? <Text numberOfLines={8} style={{ color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 6 }}>{u.next.notes}</Text> : null}
              {busy ? (
                <View style={{ marginTop: 14 }}>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: C.line }}><View style={{ height: 6, borderRadius: 3, width: `${st.progress * 100}%`, backgroundColor: C.ember }} /></View>
                  <Text style={{ color: C.dim, fontSize: 13, marginTop: 6 }}>Preuzimam… {Math.round(st.progress * 100)} %</Text>
                </View>
              ) : st.state === 'confirm' ? <Text style={{ color: C.text, fontSize: 14, marginTop: 12 }}>TV će pitati za potvrdu. Odaberi Ažuriraj, pa ponovno otvori aplikaciju.</Text> : null}
              {st.state === 'error' ? <ErrorText>{st.error}</ErrorText> : null}
              {!busy ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                  {allowed ? <Button primary autoFocus={isTV} icon="system-update" title={st.state === 'confirm' ? 'Pokušaj ponovno' : 'Ažuriraj'} onPress={() => { Power!.startUpdate(u.next!.url); setSt(Power!.updateState()); }} />
                    : <Button primary icon="open-in-new" title="Dopusti instalaciju" onPress={() => { Power!.openInstallSettings(); setAllowed(Power!.canInstall()); }} />}
                </View>
              ) : null}
              {!allowed ? <Text style={{ color: C.faint, fontSize: 12, marginTop: 8 }}>Samo prvi put: TV traži da dopustiš Danny TV-u instaliranje aplikacija.</Text> : null}
            </>
          ) : u.error ? <ErrorText>{u.error}</ErrorText> : <Text style={{ color: C.text, fontSize: 14 }}>{u.busy ? 'Provjeravam…' : 'Imaš najnoviju verziju.'}</Text>}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Button small icon="refresh" title="Provjeri sada" disabled={u.busy} onPress={() => checkUpdate(true)} />
        <Button small title={auto ? 'Provjerava sam: uključeno' : 'Provjerava sam: isključeno'} active={auto} onPress={() => setState((x) => ({ settings: { ...x.settings, autoUpdate: !auto } }))} />
      </View>
      <Text style={{ color: C.faint, fontSize: 12, lineHeight: 17, marginTop: 14 }}>Nova verzija ide preko stare. Liste, dodaci, favoriti i postavke ostaju.</Text>
    </View>
  );
}
