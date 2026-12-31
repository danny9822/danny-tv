import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { homeRows, loadAddons, loadCatalog, loadMeta, loadStreams, loadSubtitles, resourceUrl, searchAddons } from '../src/lib/addons';
import { archiveUrl } from '../src/lib/m3u';
import { AllDebrid } from '../src/lib/alldebrid';
import { nameKey, parseXmltv } from '../src/lib/guide';
import { createProvider, upgradeM3u } from '../src/lib/provider';
import { normalizeMac, portalEndpoints } from '../src/lib/stalker';
import { cueAt, loadCues, parseSubtitles } from '../src/lib/subtitles';
import { allowedChannels, arrange, groupLocked, isAdult, isShown, prefixes, setShown } from '../src/lib/visibility';
import { latestRelease, newer } from '../src/lib/update';
import { log, start } from './mock';

const O = 'http://localhost:9912';
let srv: any;
before(async () => { srv = await start(9912); });
after(() => { srv.close(); srv.closeAllConnections(); });
const now = Date.now();

test('Xtream: prijava, kanali, videoteka, EPG, linkovi', async () => {
  await assert.rejects(createProvider({ id: 'x', name: '', kind: 'xtream', url: O, username: 'ana', password: 'krivo' }).connect(), /korisničko ime/);
  const p = createProvider({ id: 'x', name: '', kind: 'xtream', url: 'localhost:9912/', username: 'ana', password: 'tajna' });
  const acc = await p.connect();
  assert.deepEqual([acc.maxConnections, acc.activeConnections, acc.timezone, acc.trial], ['2', '1', 'Europe/Zagreb', false]);
  const hls = createProvider({ id: 'x', name: '', kind: 'xtream', url: 'localhost:9912/', username: 'ana', password: 'tajna', format: 'm3u8', agent: 'Moj TV' });
  const hp = await hls.playChannel((await hls.channels())[0]);
  assert.match((await hls.playChannel((await hls.channels())[0], true)).url, /1\.ts$/);
  assert.match(hp.url, /\/live\/ana\/tajna\/1\.m3u8$/); assert.equal(hp.headers?.['User-Agent'], 'Moj TV');
  assert.equal((await p.connect()).expires, 1900000000000);
  const ch = await p.channels();
  assert.equal(ch.length, 40);
  assert.equal((await p.playChannel(ch[2])).url, `${O}/live/ana/tajna/3.ts`);
  const e = await p.epg(ch[0]);
  assert.ok(e[0].start <= now && e[0].title.length > 2 && e[0].desc!.includes('priča'));
  const a = await p.vod('1', 0);
  const b = await p.vod('1', 1);
  assert.deepEqual([a.items.length, a.more, b.items.length, b.more], [120, true, 30, false]);
  const i = await p.vodInfo(a.items[0]);
  assert.deepEqual([i.year, i.trailer], ['2019', 'abcdefghijk']);
  const s = (await p.series('9', 0)).items[0];
  const si = await p.seriesInfo(s);
  assert.deepEqual(si.episodes.map((x) => [x.season, x.episode]), [[1, 1], [1, 2], [2, 1]]);
  assert.equal((await p.playEpisode(s, si.episodes[1])).url, `${O}/series/ana/tajna/72.mkv`);
  assert.equal((await p.search('cuvar')).movies[0].name, 'Čuvar mosta');
});

test('MAG portal: pronalazak adrese, MAC, istekli token, serije', async () => {
  assert.equal(normalizeMac('001a79aabbcc'), '00:1A:79:AA:BB:CC');
  assert.throws(() => normalizeMac('00:1A'), /12 znakova/);
  assert.equal(portalEndpoints('http://a.hr/stalker_portal/c/')[0], 'http://a.hr/stalker_portal/server/load.php');
  assert.equal(portalEndpoints('a.hr:8080/c/')[0], 'http://a.hr:8080/portal.php');
  const cfg = { id: 's', name: '', kind: 'stalker' as const, url: `${O}/c/`, mac: '00:1a:79:aa:bb:cc', username: 'ana', password: 'tajna' };
  await assert.rejects(createProvider({ ...cfg, password: 'x' }).connect(), /lozinku/);
  await assert.rejects(createProvider({ ...cfg, mac: '00:1a:79:00:00:00' }).connect(), /nije prihvatio tu MAC/);
  await assert.rejects(createProvider({ ...cfg, url: 'http://localhost:1' }).connect(), /nije pronađen/);
  const p = createProvider(cfg);
  await p.connect();
  assert.equal((await p.liveCategories()).length, 5);
  const ch = await p.channels();
  assert.equal(ch.length, 15);
  await createProvider(cfg).connect(); // druga prijava poništi token prve
  const l = await p.playChannel(ch[0]);
  assert.match(l.url, /^http:\/\/localhost:9912\/play\/ffmpeg-http-localhost-ch-1_-?\?t=1$/);
  const v0 = await p.vod('1', 0);
  const v2 = await p.vod('1', 2);
  assert.deepEqual([v0.items.length, v0.more, v2.items.length, v2.more], [14, true, 2, false]);
  assert.equal(v0.items[0].poster, `${O}/shots/1.jpg`);
  const s = (await p.series('1', 0)).items[0];
  const eps = (await p.seriesInfo(s)).episodes;
  assert.equal(eps.length, 3);
  assert.match((await p.playEpisode(s, eps[2])).url, /abc1-e3/);
  assert.ok((await p.epg(ch[0])).length > 3);
});

test('M3U: kanali, filmovi i serije se razvrstaju, zaglavlja ostaju', async () => {
  const p = createProvider({ id: 'm', name: '', kind: 'm3u', url: `${O}/lista.m3u` });
  const ch = await p.channels();
  assert.deepEqual(ch.map((c) => c.name), ['Kanal Jedan, HD', 'Kanal Dva']);
  assert.equal((await p.playChannel(ch[0])).headers!['User-Agent'], 'Poseban/1');
  const d = await p.playChannel(ch[1]);
  assert.deepEqual([d.url, d.headers!.Referer], [`${O}/tv/2.ts`, 'http://a.hr']);
  assert.equal((await p.vod('Filmovi', 0)).items.length, 1);
  const s = (await p.series('Serije', 0)).items;
  assert.equal(s.length, 1);
  assert.deepEqual((await p.seriesInfo(s[0])).episodes.map((e) => e.title), ['Početak', 'Epizoda 2']);
  const up = upgradeM3u({ id: 'u', name: '', kind: 'm3u', url: 'http://a.hr:80/get.php?username=ana&password=t%40j&type=m3u_plus' });
  assert.deepEqual([up.kind, up.url, up.password], ['xtream', 'http://a.hr:80', 't@j']);
});

test('XMLTV: vremenska zona i filtriranje', async () => {
  const x = '<tv><channel id="a"><display-name>Kanal</display-name></channel><programme start="20260101200000 +0100" stop="20260101210000 +0100" channel="a"><title lang="hr">Vijesti &amp; sport</title><desc><![CDATA[Opis]]></desc></programme><programme start="20260101200000 +0100" stop="20260101210000 +0100" channel="b"><title>X</title></programme></tv>';
  const r = await parseXmltv(x, new Set(['a']), Date.UTC(2026, 0, 1, 19, 30));
  assert.deepEqual(r.programmes.get('a'), [{ start: Date.UTC(2026, 0, 1, 19), stop: Date.UTC(2026, 0, 1, 20), title: 'Vijesti & sport', desc: 'Opis' }]);
  assert.equal(r.programmes.size, 1);
});

test('Dodaci: manifest, popis, katalog, izvori, titlovi', async () => {
  const [a] = await loadAddons(`${O}/dodatak/abc/manifest.json`);
  assert.equal((await loadAddons(`${O}/popis.txt`)).length, 1);
  await assert.rejects(loadAddons(`${O}/treba/manifest.json`), /podesiti/);
  assert.equal(resourceUrl(a, 'stream', 'series', 'tt1:1:2'), `${O}/dodatak/abc/stream/series/tt1%3A1%3A2.json`);
  const rows = homeRows([a]);
  assert.equal(rows.length, 7);
  assert.notEqual((await loadCatalog(rows[0], { skip: 25 }))[0].id, (await loadCatalog(rows[0]))[0].id);
  assert.ok((await searchAddons([a], 'otok'))[0].items.length > 0);
  const m = await loadMeta([a], 'series', 'tt1100');
  assert.deepEqual([m!.trailer, m!.videos!.length], ['abcdefghijk', 10]);
  let got: any[] = [];
  const done = await loadStreams([a], 'movie', 'tt1000', (s) => (got = got.concat(s)));
  assert.deepEqual([got.length, done.skipped, got[0].headers.Referer], [3, 1, 'http://a']);
  assert.equal((await loadSubtitles([a], 'movie', 'tt1000', got[0])).length, 2);
  assert.ok(log.some((l) => l.includes('videoSize=8123456789')));
});

test('Titlovi: windows-1250 daje ispravna hrvatska slova', async () => {
  const c = await loadCues(`${O}/hr.srt`);
  assert.equal(c[0].text, 'Čaša vode, može?\nDođi sutra, ćaća.');
  assert.equal(cueAt(c, 20.5), '');
  assert.equal(cueAt(c, 30), 'Kraj');
  assert.equal(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000 align:start\nBok')[0].start, 1);
});

test('AllDebrid: PIN, otključavanje, odgođeni i mrtvi linkovi', async () => {
  const x = new AllDebrid(undefined, O);
  const p = await x.startPin();
  assert.equal(await x.checkPin(p.pin, p.check), null);
  const k = await x.checkPin(p.pin, p.check);
  const ad = new AllDebrid(k!, O, 10);
  assert.equal((await ad.user()).username, 'ana');
  assert.equal((await ad.saved()).length, 2);
  assert.equal((await ad.unlock('https://h/ok')).url, `${O}/video.mp4`);
  assert.equal((await ad.unlock('https://h/spor')).url, `${O}/video.mp4`);
  await assert.rejects(ad.unlock('https://h/lose'), /više ne postoji/);
  await assert.rejects(new AllDebrid('kriv', O).user(), /Poveži račun/);
});

test('Grupe: sakrij sve pa uključi zemlju, nove ostaju skrivene', () => {
  const g = ['HR| Sport', '|HR| Filmovi', '[DE] Kino', 'EX-YU | Glazba', 'DE - News', 'XXX | Night', 'Vijesti'].map((name, i) => ({ id: String(i), name }));
  const p = prefixes(g);
  assert.deepEqual(p.map((x) => [x.name, x.ids]), [['HR', ['0', '1']], ['EX-YU', ['3']], ['DE', ['2', '4']], ['XXX', ['5']]]);
  let f = setShown({ mode: 'show', ids: [] }, p[0].ids, true);
  assert.deepEqual(arrange(g, { live: f }, 'live').map((x) => x.id), ['0', '1']);
  assert.equal(isShown(f, 'nova'), false);
  f = setShown(f, ['0'], false);
  assert.deepEqual(arrange(g, { live: f }, 'live').map((x) => x.id), ['1']);
  const h = setShown(undefined, ['2'], false);
  assert.equal(isShown(h, 'nova'), true);
  assert.deepEqual(arrange(g, { live: h, order: ['live:6', 'live:3'] }, 'live').map((x) => x.id), ['6', '3', '0', '1', '4', '5']);
});

test('Roditeljska zaštita: zaključano se ne vidi nigdje', () => {
  assert.deepEqual(['XXX | Night', 'For Adults', 'Za odrasle', '18+ filmovi', 'Adulterer 2020', 'Sussex TV', 'Erotika'].map(isAdult), [true, true, true, true, false, false, true]);
  const g = [{ id: '1', name: 'Dječji' }, { id: '2', name: 'XXX' }, { id: '3', name: 'Akcija' }];
  const ch = g.map((x) => ({ id: 'k' + x.id, name: '', categoryId: x.id, ref: '' }));
  const p = { lockedGroups: ['live:3'], hiddenChannels: [], lockedChannels: [] };
  const ids = (on: boolean) => allowedChannels(ch, g, p, { on, adult: true }).map((c) => c.id);
  assert.deepEqual([ids(true), ids(false)], [['k1'], ['k1', 'k2', 'k3']]);
  assert.equal(groupLocked(p, 'vod', g[2], { on: true, adult: true }), false);
});

test('Vlastiti EPG: prepoznaje po nazivu, ručno dodijeljen ima prednost', async () => {
  assert.equal(nameKey('HR: Kanal Jedan FHD'), nameKey('kanal jedan'));
  const cfg = { id: 'x', name: '', kind: 'xtream' as const, url: O, username: 'ana', password: 'tajna', epgUrl: `${O}/epg.xml.gz` };
  const map: Record<string, string> = {};
  const p = createProvider(cfg, () => map);
  const ch = await p.channels();
  assert.equal((await p.epg(ch[0]))[0].title, 'Moj raspored');
  assert.notEqual((await p.epg(ch[1]))[0].title, 'Moj raspored');
  map[ch[1].id] = 'k1.hr';
  p.guide!.reload();
  assert.equal((await p.epg(ch[1]))[0].title, 'Moj raspored');
});

test('Gledanje unatrag: Xtream koristi vrijeme servera, MAG id emisije', async () => {
  const x = createProvider({ id: 'x', name: '', kind: 'xtream', url: O, username: 'ana', password: 'tajna' });
  const ch = await x.channels();
  assert.deepEqual([ch[0].archiveDays, ch[10].archiveDays], [5, undefined]);
  const from = now - 26 * 3600e3;
  const day = await x.epgDay(ch[0], from, from + 6 * 3600e3);
  assert.ok(day.length >= 6 && day.length <= 7);
  const start = Date.UTC(2026, 11, 26, 23, 30);
  const a = await x.playArchive(ch[0], { start, stop: start + 3600e3, title: '' }, 600);
  assert.equal(a.url, `${O}/timeshift/ana/tajna/51/2026-12-27:01-40/1.ts`); // server je 2 h ispred UTC-a
  const s = createProvider({ id: 's', name: '', kind: 'stalker', url: `${O}/c/`, mac: '00:1a:79:aa:bb:cc', username: 'ana', password: 'tajna' });
  const sc = await s.channels();
  assert.deepEqual([sc[0].archiveDays, sc[1].archiveDays], [3, undefined]);
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const d = await s.epgDay(sc[0], d0.getTime(), d0.getTime() + 24 * 3600e3);
  assert.ok(d.length >= 10);
  assert.match((await s.playArchive(sc[0], d[2], 0)).url, /auto-media-902-mpg/);
});

test('Gledanje unatrag: M3U predlošci', () => {
  const s = Date.UTC(2026, 0, 1, 12); const e = s + 1800e3; const n = s + 7200e3; const t = s / 1000;
  assert.equal(archiveUrl('http://a/1.ts', 'append', '?utc=${start}&d={duration}&o=${offset}', s, e, n), `http://a/1.ts?utc=${t}&d=1800&o=7200`);
  assert.equal(archiveUrl('http://a/1.ts', 'default', 'http://b/{utc}/{duration:60}/x.ts', s, e, n), `http://b/${t}/30/x.ts`);
  assert.equal(archiveUrl('http://a/1.ts?t=1', 'shift', undefined, s, e, n), `http://a/1.ts?t=1&utc=${t}&lutc=${t + 7200}`);
  assert.equal(archiveUrl('http://a/c/index.m3u8?t=1', 'flussonic', undefined, s, e, n), `http://a/c/index-${t}-1800.m3u8?t=1`);
  assert.equal(archiveUrl('http://a/c/mpegts', 'fs', undefined, s, e, n), `http://a/c/timeshift_abs-${t}.ts`);
});

test('Ažuriranje: uspoređuje verzije i prima samo svoj repozitorij', async () => {
  assert.deepEqual([newer('v1.0.12', '1.0.9'), newer('1.0.9', '1.0.9'), newer('1.0.8', '1.0.12'), newer('1.1.0', '1.0.99')], [true, false, false, true]);
  assert.equal((await latestRelease('ana/danny-tv', O)).version, '1.0.12');
  await assert.rejects(latestRelease('ana/lazni', O), /nema aplikacije/);
});

test('EPG: raspakiravanje u komadima daje isto', async () => {
  const { gunzip } = await import('../src/lib/guide');
  const zlib = await import('node:zlib');
  const text = Array.from({ length: 60000 }, (_, i) => `<programme id="${i}">Čaša ${i * 7919}</programme>`).join('');
  const out = await gunzip(new Uint8Array(zlib.gzipSync(Buffer.from(text))));
  assert.equal(new TextDecoder().decode(out), text);
});

test('Radio: pjesma, playliste i čišćenje kataloga', async () => {
  const { splitSong, firstLink, toStation, unique } = await import('../src/lib/radio');
  assert.deepEqual(splitSong('Ana  Primjer - Pjesma - uživo'), { artist: 'Ana Primjer', title: 'Pjesma - uživo' });
  assert.deepEqual([splitSong(' - '), splitSong('Radio X', 'radio x'), splitSong('Vijesti')], [{}, {}, { title: 'Vijesti' }]);
  assert.equal(firstLink('[playlist]\nFile1=http://a.hr:8000/live\nTitle1=A'), 'http://a.hr:8000/live');
  assert.equal(firstLink('#EXTM3U\n#EXTINF:-1,A\nhttps://a.hr/s.mp3\n'), 'https://a.hr/s.mp3');
  const r = (id: string, url: string) => toStation({ stationuuid: id, name: ' Radio  A ', url, url_resolved: url, favicon: 'null', codec: 'UNKNOWN', bitrate: 0, countrycode: 'HR', hls: 0 });
  assert.deepEqual(r('1', 'http://a/x'), { id: '1', name: 'Radio A', url: 'http://a/x', country: 'HR', tags: undefined, codec: undefined, bitrate: undefined });
  assert.deepEqual(unique([r('1', 'http://a/x'), r('2', 'https://A/x/'), r('3', 'http://a/y')]).map((s) => s.id), ['1', '3']);
});
