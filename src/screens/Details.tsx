import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { loadMeta, loadStreams, loadSubtitles, normalizeStream, type Meta, type MetaVideo, type Stream } from '../lib/addons';
import { setState, useStore } from '../lib/store';
import type { Episode, SeriesInfo, TvProvider, VodInfo, VodItem } from '../lib/types';
import { FocusGroup, isTV } from '../platform/tv';
import { useAsync } from '../ui/hooks';
import { Button, Empty, ErrorText, Loading, Pic, Press, RowBox, RowScroll } from '../ui/kit';
import { useNav, type PlayRequest } from '../ui/nav';
import { alpha, bytes, C, clock, useLayout } from '../ui/theme';
import { Trailer } from '../ui/Trailer';
import { useRadio } from '../ui/radio';

/** Pozadina s automatskim trailerom; koriste je i Filmovi i detalji naslova. */
export function Backdrop({ uri, trailer, active, height, mutedOverride }: { uri?: string; trailer?: string; active: boolean; height: number | '100%'; mutedOverride?: boolean }) {
  const { trailers, trailerDelay, trailerSound } = useStore((s) => s.settings);
  const radio = !!useRadio().on;
  const [show, setShow] = useState<string>();
  const [under, setUnder] = useState<string>();
  const swap = useRef<any>(undefined);
  useEffect(() => () => clearTimeout(swap.current), []);
  // preglednik za trailere je spor za otvoriti, pa se otvori jednom i ostaje
  const [ever, setEver] = useState(false);
  useEffect(() => { if (show) setEver(true); }, [show]);
  useEffect(() => {
    setShow(undefined);
    if (!trailer || !trailers || !active) return;
    const t = setTimeout(() => setShow(trailer), trailerDelay * 1000);
    return () => clearTimeout(t);
  }, [trailer, trailers, trailerDelay, active]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, height, aspectRatio: 16 / 9, maxWidth: '100%', backgroundColor: C.bg, overflow: 'hidden' }}>
      {under && under !== uri ? <Image source={{ uri: under }} fadeDuration={0} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {uri ? <Image key={uri} source={{ uri }} fadeDuration={220} onLoad={() => { clearTimeout(swap.current); swap.current = setTimeout(() => setUnder(uri), 260); }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {ever ? <Trailer id={show} muted={(mutedOverride ?? !trailerSound) || radio} style={StyleSheet.absoluteFill} onEnd={() => setShow(undefined)} /> : null}
      <LinearGradient colors={[C.bg, alpha(C.bg, 0.55), alpha(C.bg, 0)]} locations={[0, 0.25, 0.6]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[alpha(C.bg, 0), C.bg]} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

export const openTrailer = (id: string) => Linking.openURL(`https://www.youtube.com/watch?v=${id}`).catch(() => undefined);
export const facts = (l: (string | undefined | false)[]) => l.filter(Boolean).join(' · ');

type Ep = { id: string; season: number; episode: number; title: string; image?: string; plot?: string; soon?: boolean };
function Episodes({ eps, onPlay, current }: { eps: Ep[]; onPlay: (e: Ep) => void; current?: string }) {
  const progress = useStore((s) => s.progress);
  const seasons = useMemo(() => [...new Set(eps.map((e) => e.season))].sort((a, b) => (a || 999) - (b || 999)), [eps]);
  const [season, setSeason] = useState(() => eps.find((e) => e.id === current)?.season ?? seasons[0]);
  const list = eps.filter((e) => e.season === season);
  return (
    <View style={{ marginTop: 14 }}>
      {seasons.length > 1 ? (
        <FocusGroup>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 28, paddingBottom: 10 }}>
            {seasons.map((n) => <Button key={n} small title={n ? `${n}. sezona` : 'Posebno'} active={n === season} onPress={() => setSeason(n)} onFocus={() => setSeason(n)} />)}
          </ScrollView>
        </FocusGroup>
      ) : null}
      <FocusGroup>
        <FlatList horizontal key={season} data={list} keyExtractor={(e) => e.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 24 }} initialNumToRender={6}
          renderItem={({ item: e }) => {
            const p = progress.find((x) => x.key.endsWith(e.id));
            return (
              <Press onPress={() => onPlay(e)} label={e.title} style={{ width: 196, padding: 4 }}>
                {(f) => (
                  <>
                    <View style={{ borderWidth: 2, borderColor: f ? C.focus : 'transparent', borderRadius: 9, padding: 1 }}>
                      <Pic uri={e.image} name={`${e.episode}. epizoda`} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 6 }} />
                      {p ? <View style={{ position: 'absolute', left: 3, bottom: 3, height: 3, width: `${(p.pos / p.dur) * 96}%`, backgroundColor: C.ember }} /> : null}
                    </View>
                    <Text numberOfLines={1} style={{ color: e.soon ? C.faint : C.text, fontSize: 13, fontWeight: '600', marginTop: 4 }}>{e.episode ? `${e.episode}. ` : ''}{e.title}</Text>
                    <Text numberOfLines={2} style={{ color: C.dim, fontSize: 11, lineHeight: 15 }}>{e.soon ? 'Još nije izašlo' : e.plot ?? ''}</Text>
                  </>
                )}
              </Press>
            );
          }} />
      </FocusGroup>
    </View>
  );
}

function Page({ title, logo, line, plot, cast, backdrop, trailer, active, buttons, children }: {
  title: string; logo?: string; line: string; plot?: string; cast?: string; backdrop?: string; trailer?: string; active: boolean; buttons: React.ReactNode; children?: React.ReactNode;
}) {
  const { width, height, phone } = useLayout();
  const nav = useNav();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop uri={backdrop} trailer={trailer} active={active} height={phone ? (width * 9) / 16 : height * 0.86} />
      <RowScroll contentContainerStyle={{ paddingTop: phone ? (width * 9) / 16 - 30 : height * 0.17, paddingBottom: 30 }}>
        <RowBox top style={{ paddingHorizontal: 28, maxWidth: phone ? undefined : 500 }}>
          {logo ? <Image source={{ uri: logo }} resizeMode="contain" accessibilityLabel={title} style={{ width: 260, height: 82, alignSelf: 'flex-start' }} /> : <Text numberOfLines={2} style={{ color: C.text, fontSize: 30, lineHeight: 35, fontWeight: '800' }}>{title}</Text>}
          <Text style={{ color: C.dim, fontSize: 13, marginTop: 8 }}>{line}</Text>
          {plot ? <Text numberOfLines={5} style={{ color: C.text, fontSize: 14, lineHeight: 20, marginTop: 8 }}>{plot}</Text> : null}
          {cast ? <Text numberOfLines={1} style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>{cast}</Text> : null}
          <FocusGroup style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>{buttons}{!isTV ? <Button title="Natrag" icon="arrow-back" onPress={nav.back} /> : null}</FocusGroup>
        </RowBox>
        {children ? <RowBox>{children}</RowBox> : null}
      </RowScroll>
    </View>
  );
}

/** Naslov iz videoteke TV liste */
export function VodScreen({ item, kind, provider, listId, active }: { item: VodItem; kind: 'movie' | 'series'; provider: TvProvider; listId: string; active: boolean }) {
  const nav = useNav();
  const q = useAsync<VodInfo | SeriesInfo>(() => (kind === 'series' ? provider.seriesInfo(item) : provider.vodInfo(item)), [item.id]);
  const favs = useStore((s) => s.favVod[listId]);
  const progress = useStore((s) => s.progress);
  const fav = !!favs?.some((f) => f.id === item.id && f.kind === kind);
  const eps = (q.data as SeriesInfo)?.episodes ?? [];
  const key = (id: string) => `${listId}:${kind}:${item.id}:${id}`;
  const last = eps.find((e) => progress.some((p) => p.key === key(e.id)));
  const epReq = (e: Episode): PlayRequest => {
    const n = eps[eps.indexOf(e) + 1];
    return {
      title: item.name, subtitle: `${e.season}. sezona, ${e.episode}. epizoda   ${e.title}`, poster: item.poster, progressKey: key(e.id), load: () => provider.playEpisode(item, e),
      next: n ? { title: n.title, go: () => nav.replace({ name: 'play', req: epReq(n) }) } : undefined,
    };
  };
  const resume = progress.find((p) => p.key === key('film'));
  const i = q.data;
  return (
    <Page title={item.name} line={facts([i?.year ?? item.year, i?.rating && Number(i.rating) > 0 && `★ ${i.rating}`, i?.runtime, i?.genre])} plot={i?.plot ?? q.error} cast={i?.cast} backdrop={i?.backdrop ?? item.poster} trailer={i?.trailer} active={active}
      buttons={<>
        {kind === 'movie' ? <Button primary autoFocus icon="play-arrow" title={resume ? `Nastavi od ${clock(resume.pos)}` : 'Gledaj'} onPress={() => nav.push({ name: 'play', req: { title: item.name, subtitle: i?.year ?? item.year, poster: item.poster, progressKey: key('film'), load: () => provider.playVod(item) } })} />
          : eps.length ? <Button primary autoFocus icon="play-arrow" title={last ? `Nastavi S${last.season} E${last.episode}` : 'Gledaj od početka'} onPress={() => nav.push({ name: 'play', req: epReq(last ?? eps[0]) })} /> : null}
        <Button autoFocus={kind === 'series' && !eps.length} icon={fav ? 'star' : 'star-border'} title={fav ? 'U favoritima' : 'Favorit'} onPress={() => setState((s) => ({ favVod: { ...s.favVod, [listId]: fav ? s.favVod[listId].filter((f) => !(f.id === item.id && f.kind === kind)) : [{ ...item, kind }, ...(s.favVod[listId] ?? [])] } }))} />
        {i?.trailer ? <Button icon="movie" title="Trailer" onPress={() => openTrailer(i.trailer!)} /> : null}
      </>}>
      {kind === 'series' ? (q.loading ? <View style={{ height: 120 }}><Loading /></View> : eps.length ? <Episodes key={eps.length} eps={eps} current={last?.id} onPlay={(e) => nav.push({ name: 'play', req: epReq(eps.find((x) => x.id === e.id)!) })} /> : <Text style={{ color: C.dim, margin: 28 }}>Nema epizoda.</Text>) : null}
    </Page>
  );
}

/** Naslov iz dodataka */
export function MetaScreen({ type, id, preview, active }: { type: string; id: string; preview?: Meta; active: boolean }) {
  const nav = useNav();
  const addons = useStore((s) => s.addons);
  const library = useStore((s) => s.library);
  const progress = useStore((s) => s.progress);
  const q = useAsync(() => loadMeta(addons, type, id), [type, id]);
  const m = { ...preview, ...Object.fromEntries(Object.entries(q.data ?? {}).filter(([, v]) => v !== undefined)) } as Meta;
  const inLib = library.some((l) => l.id === id);
  const videos = m.videos ?? [];
  const isSeries = type === 'series' || (videos.length > 1);
  const eps: Ep[] = videos.map((v, n) => ({
    id: v.id, season: v.season ?? 1, episode: v.episode ?? (v.season === undefined ? 0 : n + 1), title: v.title, image: v.thumbnail, plot: v.overview,
    soon: !!v.released && Date.parse(v.released) > Date.now(),
  }));
  const last = progress.find((p) => p.meta?.id === id);
  const lastEp = last && eps.find((e) => e.id === last.meta?.videoId);
  const firstEp = eps.find((e) => e.season > 0 && !e.soon) ?? eps[0];
  const open = (e?: Ep) => nav.push({ name: 'streams', meta: { ...m, id, type }, videoId: e?.id ?? m.defaultVideoId ?? id, title: e ? (e.episode ? `${e.season}. sezona, ${e.episode}. epizoda   ${e.title}` : e.title) : '' });
  if (q.loading && !preview) return <Loading />;
  if (!m.name) return <Empty title="Nema podataka o naslovu" text="Nijedan dodatak ne zna detalje. Dodaj dodatak koji ima podatke o filmovima, npr. Cinemeta."><Button autoFocus title="Natrag" onPress={nav.back} /></Empty>;
  const target = isSeries ? lastEp ?? firstEp : undefined;
  return (
    <Page title={m.name} logo={m.logo} line={facts([m.releaseInfo, m.imdbRating && `IMDb ${m.imdbRating}`, m.runtime, m.genres?.slice(0, 3).join(', ')])} plot={m.description} cast={m.cast?.slice(0, 4).join(', ')} backdrop={m.background ?? m.poster} trailer={m.trailer} active={active}
      buttons={<>
        <Button primary autoFocus icon="play-arrow" title={last ? (lastEp ? `Nastavi S${lastEp.season} E${lastEp.episode}` : `Nastavi od ${clock(last.pos)}`) : target?.episode ? `Gledaj S${target.season} E${target.episode}` : 'Gledaj'} onPress={() => open(target)} />
        <Button icon={inLib ? 'check' : 'add'} title={inLib ? 'U biblioteci' : 'Biblioteka'} onPress={() => setState((s) => ({ library: inLib ? s.library.filter((l) => l.id !== id) : [{ id, type, name: m.name, poster: m.poster }, ...s.library] }))} />
        {m.trailer ? <Button icon="movie" title="Trailer" onPress={() => openTrailer(m.trailer!)} /> : null}
      </>}>
      {isSeries && eps.length ? <Episodes key={eps.length} eps={eps} current={lastEp?.id} onPlay={open} /> : null}
    </Page>
  );
}

/** Izbor izvora za film ili epizodu */
export function StreamsScreen({ meta, videoId, title, like }: { meta: Meta; videoId: string; title: string; like?: Stream }) {
  const nav = useNav();
  const addons = useStore((s) => s.addons);
  const { phone } = useLayout();
  const video: MetaVideo | undefined = meta.videos?.find((v) => v.id === videoId);
  const [streams, setStreams] = useState<Stream[]>(() => (video?.streams ?? []).map((s) => normalizeStream(s, 'Izvor')).filter(Boolean) as Stream[]);
  const [done, setDone] = useState<{ skipped: number; failed: string[] }>();
  const [filter, setFilter] = useState<string>();
  useEffect(() => {
    let on = true;
    void loadStreams(addons, meta.type, videoId, (part) => on && setStreams((s) => [...s, ...part])).then((d) => on && setDone(d));
    return () => { on = false; };
  }, [videoId]);
  const names = [...new Set(streams.map((s) => s.addon))];
  const list = filter ? streams.filter((s) => s.addon === filter) : streams;
  const idx = meta.videos?.findIndex((v) => v.id === videoId) ?? -1;
  const nv = idx >= 0 && meta.type === 'series' ? meta.videos![idx + 1] : undefined;
  const play = (s: Stream) => nav.push({
    name: 'play',
    req: {
      title: meta.name, subtitle: title || meta.releaseInfo, poster: meta.poster, progressKey: `meta:${meta.id}:${videoId}`, meta: { type: meta.type, id: meta.id, videoId },
      load: async () => ({ url: s.url ?? '', headers: s.headers, ytId: s.url ? undefined : s.ytId }),
      subtitles: () => loadSubtitles(addons, meta.type, videoId, s),
      next: nv ? { title: nv.title, go: () => { nav.back(); nav.replace({ name: 'streams', meta, videoId: nv.id, title: `${nv.season}. sezona, ${nv.episode}. epizoda   ${nv.title}`, like: s }); } } : undefined,
    },
  });
  // iz prethodne epizode nastavljamo na istom izvoru; ako ga nema, korisnik bira s popisa
  const went = useRef(false);
  useEffect(() => {
    if (!like || went.current) return;
    const same = streams.find((x) => x.url && x.addon === like.addon && like.bingeGroup && x.bingeGroup === like.bingeGroup) ?? streams.find((x) => x.url && x.addon === like.addon && x.name === like.name);
    if (same) { went.current = true; play(same); }
  }, [streams]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop uri={meta.background} active={false} height="100%" />
      <View style={{ flex: 1, flexDirection: phone ? 'column' : 'row', padding: phone ? 16 : 28, gap: phone ? 10 : 28 }}>
        <View style={{ width: phone ? undefined : 250 }}>
          <Text style={{ color: C.text, fontSize: 24, fontWeight: '800' }}>{meta.name}</Text>
          {title ? <Text style={{ color: C.dim, fontSize: 14, marginTop: 6 }}>{title}</Text> : null}
          <Text style={{ color: C.faint, fontSize: 12, marginTop: 10 }}>{done ? `Pronađeno izvora: ${streams.length}` : 'Tražim izvore…'}</Text>
          {done?.failed.length ? <ErrorText>Ne odgovara: {done.failed.join(', ')}</ErrorText> : null}
          {done?.skipped ? <Text style={{ color: C.faint, fontSize: 12, marginTop: 6, lineHeight: 17 }}>Preskočeno {done.skipped} izvora bez izravnog linka. U postavkama tog dodatka upiši svoj debrid račun da šalje izravne linkove.</Text> : null}
          {!isTV ? <View style={{ marginTop: 10, alignSelf: 'flex-start' }}><Button small icon="arrow-back" title="Natrag" onPress={nav.back} /></View> : null}
        </View>
        <View style={{ flex: 1 }}>
          {names.length > 1 ? (
            <FocusGroup>
              <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
                <Button small title="Svi" active={!filter} onPress={() => setFilter(undefined)} />
                {names.map((n) => <Button key={n} small title={n} active={filter === n} onPress={() => setFilter(n)} />)}
              </ScrollView>
            </FocusGroup>
          ) : null}
          {!streams.length ? (done ? <Empty icon="link-off" title="Nema izvora" text={addons.some((a) => a.enabled && a.manifest.resources?.some((r) => (typeof r === 'string' ? r : r.name) === 'stream')) ? 'Tvoji dodaci nemaju izvor za ovaj naslov.' : 'Nemaš nijedan dodatak s izvorima. Dodaj ga preko manifest.json linka.'}><Button autoFocus primary title="Dodaj dodatak" icon="add" onPress={() => nav.push({ name: 'addAddon' })} /></Empty> : <Loading />) : (
            <FocusGroup style={{ flex: 1 }}>
              <FlatList data={list} keyExtractor={(_, i) => String(i)} renderItem={({ item: s, index }) => (
                <Press autoFocus={index === 0} onPress={() => play(s)} label={s.name} style={(f) => ({ flexDirection: 'row', gap: 14, padding: 11, marginBottom: 6, borderRadius: 8, backgroundColor: f ? C.focus : alpha(C.raised, 0.92) })}>
                  {(f) => (
                    <>
                      <Text numberOfLines={3} style={{ width: 104, color: f ? C.onFocus : C.ember, fontSize: 13, fontWeight: '700' }}>{s.name}</Text>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={4} style={{ color: f ? C.onFocus : C.text, fontSize: 12, lineHeight: 17 }}>{s.description || s.filename || (s.ytId ? 'YouTube' : '')}</Text>
                        <Text style={{ color: f ? '#4a4d54' : C.faint, fontSize: 11, marginTop: 2 }}>{facts([s.addon, bytes(s.videoSize)])}</Text>
                      </View>
                    </>
                  )}
                </Press>
              )} />
            </FocusGroup>
          )}
        </View>
      </View>
    </View>
  );
}
