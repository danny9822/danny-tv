import qrcode from 'qrcode-generator';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AllDebrid } from '../lib/alldebrid';
import { REMOTE_PAGE } from '../lib/remotePage';
import { ownStation } from '../lib/radio';
import { addOwnRadio } from '../ui/radio';
import { getState, makeBackup, restoreBackup, useStore } from '../lib/store';
import { Power } from '../platform/power';
import { isTV } from '../platform/tv';
import { clearEpg } from '../ui/hooks';
import { Button, ErrorText, Icon } from '../ui/kit';
import { PinGate } from '../ui/lock';
import { useNav, type Nav } from '../ui/nav';
import { Text } from '../ui/Text';
import { C } from '../ui/theme';
import { connectList, installAddons } from './actions';

type Reply = { ok?: string; error?: string; warn?: boolean; backup?: string };
const lines = (t: unknown) => [...new Set(String(t ?? '').split(/\s+/).filter(Boolean))];

/** Obrada onoga što stigne s mobitela ili laptopa */
export async function handleRemote(m: any, nav: Nav): Promise<Reply> {
  switch (m?.type) {
    case 'addon': {
      const urls = lines(m.urls).slice(0, 60);
      if (!urls.length) throw new Error('Upiši barem jedan link.');
      const ok: string[] = [];
      const bad: string[] = [];
      for (const u of urls) {
        // bez cijelog linka u poruci jer se u njemu često krije ključ računa
        try { ok.push(...(await installAddons(u))); } catch (e: any) { bad.push(`${u.replace(/^\w+:\/\//, '').split('/')[0]}: ${e.message}`); }
      }
      if (!ok.length) throw new Error(bad.join('\n'));
      return { ok: `Dodano: ${ok.join(', ')}${bad.length ? `\nNije uspjelo:\n${bad.join('\n')}` : ''}`, warn: bad.length > 0 };
    }
    case 'list': {
      const cfg = await connectList(m);
      return { ok: `Lista ${cfg.name} je spojena.` };
    }
    case 'radio': {
      const st = await ownStation(String(m.name ?? ''), String(m.url ?? ''));
      addOwnRadio(st);
      return { ok: `Stanica ${st.name} je dodana u Radio, Moje stanice.` };
    }
    case 'play': {
      const url = String(m.url ?? '').trim();
      if (!/^https?:\/\/\S+$/i.test(url)) throw new Error('Upiši ispravan link.');
      const key = getState().debridKey;
      const direct = /\.(mp4|mkv|avi|mov|m4v|webm|ts|m3u8|mpd)(\?|$)/i.test(url);
      if (!direct && !key) throw new Error('Za taj link prvo poveži AllDebrid na TV-u.');
      const src = direct ? { url, filename: decodeURIComponent(url.split('?')[0].split('/').pop() || 'Video') } : await new AllDebrid(key).unlock(url);
      nav.push({ name: 'play', req: { title: src.filename, progressKey: 'ad:' + url, load: async () => ({ url: src.url }) } });
      return { ok: `Pušta se: ${src.filename}` };
    }
    case 'backup': return { ok: 'Kopija je spremna.', backup: makeBackup() };
    case 'restore': restoreBackup(m.backup); clearEpg(); return { ok: 'Kopija je vraćena na TV.' };
  }
  throw new Error('Nepoznata naredba');
}

function Qr({ text, size }: { text: string; size: number }) {
  const rows = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    // spojeni nizovi tamnih polja, da ne crtamo tisuću malih kvadrata
    return Array.from({ length: n }, (_, y) => {
      const runs: [number, number][] = [];
      for (let x = 0; x < n; x++) if (q.isDark(y, x)) { const l = runs[runs.length - 1]; if (l && l[0] + l[1] === x) l[1]++; else runs.push([x, 1]); }
      return runs;
    });
  }, [text]);
  const c = Math.floor(size / rows.length);
  return (
    <View accessibilityLabel="QR kod" style={{ padding: c * 4, backgroundColor: '#fff', borderRadius: 8, alignSelf: 'flex-start' }}>
      <View style={{ width: c * rows.length, height: c * rows.length }}>
        {rows.map((r, y) => r.map(([x, w]) => <View key={`${x}.${y}`} style={{ position: 'absolute', left: x * c, top: y * c, width: w * c, height: c, backgroundColor: '#000' }} />))}
      </View>
    </View>
  );
}

export function RemotePanel() {
  const nav = useNav();
  const navRef = useRef(nav);
  navRef.current = nav;
  const [n, setN] = useState(0);
  const key = useMemo(() => String(100000 + Math.floor(Math.random() * 900000)), [n]);
  const [srv, setSrv] = useState<{ port: number; addresses: string[] }>();
  const [err, setErr] = useState('');
  const [log, setLog] = useState<{ t: string; bad?: boolean }[]>([]);
  useEffect(() => {
    if (!Power) return;
    try { setSrv(Power.startRemote(key, REMOTE_PAGE)); setErr(''); } catch { setErr('Ne mogu otvoriti vezu na ovom TV-u.'); return; }
    const i = setInterval(() => {
      for (const raw of Power!.takeRemote()) {
        const cut = raw.indexOf('\n');
        const id = raw.slice(0, cut);
        void (async () => {
          let r: Reply;
          try { r = await handleRemote(JSON.parse(raw.slice(cut + 1)), navRef.current); } catch (e: any) { r = { error: e?.message ?? 'Greška' }; }
          Power!.replyRemote(id, JSON.stringify(r));
          setLog((l) => [{ t: r.error ?? r.ok ?? '', bad: !!r.error }, ...l].slice(0, 6));
        })();
      }
    }, 400);
    return () => { clearInterval(i); Power!.stopRemote(); };
  }, [key]);
  const ip = srv?.addresses[0];
  const url = ip ? `http://${ip}:${srv!.port}` : '';
  return (
    <View>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>Unos s mobitela ili laptopa</Text>
      <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 4, marginBottom: 14 }}>Mobitel ili laptop mora biti na istoj kućnoj mreži kao TV. Tamo zalijepiš linkove, a ovdje se odmah dodaju.</Text>
      <ErrorText>{err || (srv && !ip ? 'TV nije spojen na mrežu.' : '')}</ErrorText>
      {url ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
          <Qr text={`${url}/#k=${key}`} size={170} />
          <View style={{ flex: 1, minWidth: 220 }}>
            <Text style={{ color: C.dim, fontSize: 13 }}>Mobitel: skeniraj kod kamerom</Text>
            <Text style={{ color: C.dim, fontSize: 13, marginTop: 14 }}>Laptop: u preglednik upiši</Text>
            <Text selectable style={{ color: C.text, fontSize: 20, fontWeight: '700' }}>{url}</Text>
            <Text style={{ color: C.dim, fontSize: 13, marginTop: 10 }}>Kod</Text>
            <Text style={{ color: C.ember, fontSize: 32, fontWeight: '800', letterSpacing: 5 }}>{key}</Text>
          </View>
        </View>
      ) : null}
      <View style={{ marginTop: 14 }}>
        {log.map((l, i) => <View key={i} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}><Icon name={l.bad ? 'error-outline' : 'check'} size={17} color={l.bad ? C.bad : C.good} /><Text style={{ flex: 1, color: l.bad ? C.bad : C.text, fontSize: 13, lineHeight: 18 }}>{l.t}</Text></View>)}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 8 }}><Button small icon="refresh" title="Novi kod" onPress={() => setN(n + 1)} /></View>
      <Text style={{ color: C.faint, fontSize: 12, lineHeight: 17, marginTop: 10 }}>Veza radi samo dok je ovaj ekran otvoren. Podaci idu izravno na TV, ne preko interneta.</Text>
    </View>
  );
}
export function RemoteScreen() {
  const nav = useNav();
  const lock = useStore((s) => s.settings.lockSettings);
  const n = useStore((s) => s.lists.length);
  const fresh = useRef(getState().lists.length).current;
  const add = n > fresh ? getState().lists[n - 1] : undefined;
  return (
    <PinGate on={lock} title="Postavke su zaključane">
      <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 28 }}>
        <RemotePanel />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          {add ? <Button primary icon="playlist-add-check" title="Odaberi grupe" onPress={() => { nav.goTab('tv'); nav.replace({ name: 'groups', listId: add.id, fresh: true }); }} /> : null}
          <Button autoFocus={isTV} icon="check" title="Gotovo" onPress={nav.back} />
        </View>
      </ScrollView>
    </PinGate>
  );
}
