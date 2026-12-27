import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../ui/Text';
import { AllDebrid, isVideo, type DebridLink } from '../lib/alldebrid';
import { setState, useStore } from '../lib/store';
import { useAsync } from '../ui/hooks';
import { Button, ErrorText, Field, H1, Icon, Loading, Press } from '../ui/kit';
import { useNav } from '../ui/nav';
import { bytes, C } from '../ui/theme';

export function DebridScreen() {
  const key = useStore((s) => s.debridKey);
  return <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">{key ? <Links apiKey={key} /> : <Connect />}</ScrollView>;
}

export function Connect() {
  const [st, set] = useState<{ pin?: string; url?: string; err?: string; busy?: boolean }>({});
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!n) return;
    let on = true;
    const ad = new AllDebrid();
    void (async () => {
      set({ busy: true });
      try {
        const p = await ad.startPin();
        if (!on) return;
        set({ pin: p.pin, url: p.base_url ?? 'alldebrid.com/pin' });
        const until = Date.now() + p.expires_in * 1000;
        while (on && Date.now() < until) {
          await new Promise((r) => setTimeout(r, 5000));
          if (!on) return;
          const k = await ad.checkPin(p.pin, p.check);
          if (k) return setState({ debridKey: k });
        }
        if (on) set({ err: 'Kod je istekao. Zatraži novi.' });
      } catch (e: any) { if (on) set({ err: e.message }); }
    })();
    return () => { on = false; };
  }, [n]);
  return (
    <View style={{ maxWidth: 520 }}>
      <H1>Poveži AllDebrid</H1>
      <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginVertical: 10 }}>Lozinku ne upisuješ ovdje. Dobit ćeš kod koji potvrdiš na mobitelu ili računalu, gdje si prijavljen na AllDebrid.</Text>
      <ErrorText>{st.err}</ErrorText>
      {st.pin ? (
        <View style={{ backgroundColor: C.panel, borderRadius: 10, padding: 20, marginTop: 6 }}>
          <Text style={{ color: C.dim, fontSize: 14 }}>Otvori <Text style={{ color: C.text, fontWeight: '700' }}>{st.url?.replace(/^https?:\/\//, '')}</Text> i upiši kod:</Text>
          <Text style={{ color: C.ember, fontSize: 44, fontWeight: '800', letterSpacing: 8, marginVertical: 8 }}>{st.pin}</Text>
          <Text style={{ color: C.faint, fontSize: 13 }}>Čekam potvrdu, ovo se samo nastavi.</Text>
        </View>
      ) : <View style={{ alignSelf: 'flex-start' }}><Button primary autoFocus icon="link" title="Zatraži kod" disabled={st.busy} onPress={() => setN(n + 1)} /></View>}
    </View>
  );
}

function Links({ apiKey }: { apiKey: string }) {
  const nav = useNav();
  const ad = useMemo(() => new AllDebrid(apiKey), [apiKey]);
  const [tab, setTab] = useState<'saved' | 'history'>('saved');
  const [link, setLink] = useState('');
  const [msg, setMsg] = useState<{ bad?: boolean; t: string }>();
  const q = useAsync(() => (tab === 'saved' ? ad.saved() : ad.history()), [ad, tab]);
  const play = (url: string, name: string) => nav.push({ name: 'play', req: { title: name, progressKey: 'ad:' + url, load: async () => ({ url: (await ad.unlock(url)).url }) } });
  const valid = /^https?:\/\/\S+$/i.test(link.trim());
  return (
    <>
      <H1>AllDebrid</H1>
      <View style={{ maxWidth: 620, marginTop: 12 }}>
        <Field label="Zalijepi ili upiši link" placeholder="https://" value={link} onChangeText={(t) => { setLink(t); setMsg(undefined); }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button primary icon="play-arrow" title="Pusti" disabled={!valid} onPress={() => play(link.trim(), link.trim().split('/').pop() || 'Video')} />
          <Button icon="bookmark-border" title="Spremi link" disabled={!valid} onPress={() => ad.save(link.trim()).then(() => { setMsg({ t: 'Link je spremljen.' }); setLink(''); q.retry(); }, (e) => setMsg({ bad: true, t: e.message }))} />
        </View>
        {msg ? <Text style={{ color: msg.bad ? C.bad : C.good, marginTop: 8 }}>{msg.t}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 20, marginBottom: 10 }}>
        <Button small autoFocus title="Spremljeni linkovi" active={tab === 'saved'} onPress={() => setTab('saved')} />
        <Button small title="Povijest" active={tab === 'history'} onPress={() => setTab('history')} />
      </View>
      {q.loading ? <View style={{ height: 80 }}><Loading /></View> : null}
      <ErrorText>{q.error}</ErrorText>
      {q.data && !q.data.length ? <Text style={{ color: C.dim }}>{tab === 'saved' ? 'Nemaš spremljenih linkova.' : 'Povijest je prazna. AllDebrid je čuva samo 3 dana i treba biti uključena u postavkama računa.'}</Text> : null}
      {q.data?.map((l, i) => <LinkRow key={l.link + i} l={l} onPress={() => play(l.link, l.filename)} />)}
    </>
  );
}
const LinkRow = ({ l, onPress }: { l: DebridLink; onPress: () => void }) => {
  const ok = isVideo(l.filename);
  return (
    <Press onPress={onPress} disabled={!ok} label={l.filename} style={(f) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 11, marginBottom: 6, borderRadius: 8, backgroundColor: f ? C.focus : C.panel, opacity: ok ? 1 : 0.45 })}>
      {(f) => <><Icon name={ok ? 'play-circle-outline' : 'insert-drive-file'} color={f ? C.onFocus : C.ember} /><Text numberOfLines={1} style={{ flex: 1, color: f ? C.onFocus : C.text, fontSize: 13 }}>{l.filename}</Text><Text style={{ color: f ? C.onFocus : C.faint, fontSize: 12 }}>{l.host}   {bytes(l.size)}</Text></>}
    </Press>
  );
};
