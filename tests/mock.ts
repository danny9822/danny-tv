// Lažni Xtream, MAG, M3U, dodatak i AllDebrid za provjeru bez pravih računa. Sav sadržaj je izmišljen.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';

const G = ['HR| Hrvatska', 'HR| Sport', 'EX-YU| Dokumentarni', 'HR| Dječji', 'EX-YU| Glazba'];
const WORLD = ['DE', 'UK', 'FR', 'IT', 'TR', 'PL'].flatMap((c) => ['Sport', 'Kino', 'News', 'Kids'].map((x) => `${c}| ${x}`)).concat('XXX| Night');
const CH = ['Kanal Jedan', 'Kanal Dva', 'Sjever TV', 'Vijesti 24', 'Sport Arena', 'Sport Plus', 'Priroda HD', 'Povijest', 'Crtani Svijet', 'Mali Zmaj', 'Glazba Max', 'Retro Hit', 'Podravina TV', 'Regija', 'Motori'];
const SHOW = ['Jutarnji program', 'Vijesti', 'Zemlja i ljudi', 'Utakmica kola', 'Kuhanje s Ankom', 'Dokumentarac: Drava', 'Večernji film', 'Kviz', 'Vrijeme', 'Serija: Stara kovačnica'];
const MOV = ['Tihi otok', 'Zadnji vlak za sjever', 'Kovačev sin', 'Ispod leda', 'Noćna smjena', 'Plava soba', 'Trag u snijegu', 'Grad bez sna', 'Riječni kapetan', 'Orkanska bura', 'Kuća na rubu', 'Dvanaesti krug', 'Čuvar mosta', 'Žuti šešir'];
const h = (i: number) => (i * 47) % 360;
const svg = (t: string, w: number, hh: number, i: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${h(i)},45%,42%)"/><stop offset="1" stop-color="hsl(${h(i) + 40},50%,16%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.7}" cy="${hh * 0.35}" r="${w * 0.18}" fill="hsla(${h(i) + 60},70%,70%,.35)"/><text x="50%" y="82%" fill="#fff" font-family="sans-serif" font-weight="700" font-size="${w / 9}" text-anchor="middle">${t}</text></svg>`;
const b = (s: string) => Buffer.from(s).toString('base64');
export const log: string[] = [];
let lastLive = '';
let place = '';
let lives = 0;
let engine = '';
let focused = { t: 0, l: '' };

export function start(port: number, video?: string, ts?: string) {
  let frozen = false;
  let O = `http://localhost:${port}`;
  let tokens = 0;
  let pin = 0;
  const epg = (i: number) => {
    const t0 = Math.floor(Date.now() / 1800e3) * 1800 - 1800 * (i % 2);
    let t = t0;
    return Array.from({ length: 8 }, (_, n) => { const d = 1800 * (1 + ((i + n) % 3)); const s = t; t += d; return { s, e: t, name: SHOW[(i * 3 + n) % SHOW.length], d: 'Opis emisije: priča iz našeg kraja o ljudima, poslu i običajima.' }; });
  };
  const vod = (i: number) => ({ stream_id: 100 + i, name: MOV[i % MOV.length], stream_icon: `${O}/img/p/${i}/${encodeURIComponent(MOV[i % MOV.length])}`, category_id: String(1 + (i % 2)), rating: String(5 + (i % 5) * 0.9), year: String(2010 + i), container_extension: 'mp4' });
  const meta = (i: number, full = false) => ({
    id: `tt${1000 + i}`, type: i >= 100 ? 'series' : 'movie', name: MOV[i % MOV.length], poster: `${O}/img/p/${i}/${encodeURIComponent(MOV[i % MOV.length])}`, releaseInfo: String(2012 + (i % 12)), imdbRating: '7.4',
    ...(full ? { background: `${O}/img/b/${i}/`, description: 'Kad se stari kovač vrati u selo na Dravi, zatekne zaključanu radionicu i pismo koje nitko nije htio otvoriti.', runtime: '112 min', genres: ['Drama', 'Triler'], cast: ['Ana Primjer', 'Ivan Uzorak'], trailers: [{ source: 'abcdefghijk', type: 'Trailer' }],
      videos: i >= 100 ? [1, 2].flatMap((s) => [1, 2, 3, 4, 5].map((e) => ({ id: `tt${1000 + i}:${s}:${e}`, title: ['Povratak', 'Željezo', 'Sinovi', 'Voda', 'Žar'][e - 1], season: s, episode: e, released: '2020-01-01T00:00:00Z', thumbnail: `${O}/img/b/${i + e + s}/`, overview: 'Kratak opis epizode.' }))) : undefined } : {}),
  });
  const srv = http.createServer((req, res) => {
    if (req.headers.host) O = `http://${req.headers.host}`; // emulator dolazi preko 10.0.2.2
    const u = new URL(req.url!, O);
    const q = u.searchParams;
    const p = decodeURIComponent(u.pathname);
    log.push(`${req.method} ${p}?${q}`);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    const json = (o: any, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(o)); };
    const raw = (s: string | Buffer, type = 'text/plain') => { res.writeHead(200, { 'Content-Type': type, ...cors }); res.end(s); };
    if (req.method === 'OPTIONS') return raw('');
    let m;
    if (p === '/mjesto') { if (q.has('y')) place = `${q.get('y')} ${q.get('h')}`; return raw(place); }
    if (p === '/dnevnik') { console.log('DNEVNIK', new Date().toISOString().slice(17, 23), q.get('t')); return raw(''); }
    if (p === '/zadnji') return raw(lastLive);
    if ((m = /^\/live\/ana\/tajna\/(\d+)/.exec(p))) { lastLive = m[1]; lives++; }
    if (p === '/spojeva') return raw(String(lives));
    if (p === '/player') { if (q.has('k')) engine = q.get('k')!; return raw(engine); }
    if (p === '/fokus') { if (q.has('l') && +q.get('t')! >= focused.t) { focused = { t: +q.get('t')!, l: q.get('l')! }; console.log('FOKUS', new Date().toISOString().slice(17, 23), q.get('l')); } return raw(focused.l); }
    if ((m = /^\/img\/(p|b|l)\/(\d+)\/(.*)$/.exec(p))) return raw(svg(m[3], ...({ p: [200, 300], b: [1280, 720], l: [160, 90] }[m[1]] as [number, number]), +m[2]), 'image/svg+xml');
    if (ts && (m = /^\/live\/ana\/tajna\/(\d+)/.exec(p))) {
      // pravi TV uživo: podaci stižu brzinom gledanja, uz 4 sekunde zalihe; kanal 4 se prvi put smrzne
      const buf = fs.readFileSync(ts);
      const rate = Math.floor(buf.length / 120 / 188) * 188;
      const freeze = m[1] === '4' && !frozen;
      if (freeze) frozen = true;
      res.writeHead(200, { 'Content-Type': 'video/mp2t', ...cors });
      let at = rate * 4;
      res.write(buf.subarray(0, at));
      const t = setInterval(() => { if (freeze && at > rate * 6) return; res.write(buf.subarray(at, at + rate)); at += rate; if (at >= buf.length) at = 0; }, 1000);
      return void res.on('close', () => clearInterval(t));
    }
    if (/^\/(live|movie|series|timeshift)\/ana\/tajna\//.test(p) || p === '/video.mp4') {
      if (!video) return raw('VIDEO');
      const buf = fs.readFileSync(video);
      const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      const a = r ? +r[1] : 0; const z = r?.[2] ? +r[2] : buf.length - 1;
      res.writeHead(r ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': z - a + 1, ...(r ? { 'Content-Range': `bytes ${a}-${z}/${buf.length}` } : {}), ...cors });
      return res.end(buf.subarray(a, z + 1));
    }
    // --- Xtream ---
    if (p === '/player_api.php') {
      if (q.get('username') !== 'ana' || q.get('password') !== 'tajna') return json({ user_info: { auth: 0 } });
      switch (q.get('action')) {
        case null: return json({ user_info: { auth: 1, status: 'Active', exp_date: '1900000000', max_connections: '2', active_cons: '1', created_at: '1700000000', is_trial: '0', allowed_output_formats: ['m3u8', 'ts'] }, server_info: { timezone: 'Europe/Zagreb', timestamp_now: Math.floor(Date.now() / 1000), time_now: new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 19).replace('T', ' ') } });
        case 'get_live_categories': return json([...WORLD, ...G].map((g, i) => ({ category_id: String(i < WORLD.length ? 100 + i : i - WORLD.length + 1), category_name: g })));
        case 'get_live_streams': return json(CH.map((c, i) => ({ num: i + 1, name: c, stream_id: i + 1, stream_icon: `${O}/img/l/${i}/${encodeURIComponent(c.slice(0, 7))}`, category_id: String((i % 5) + 1), tv_archive: i < 6 ? 1 : 0, tv_archive_duration: i < 6 ? '5' : 0 })).concat(WORLD.map((w, i) => ({ num: 100 + i, name: w.replace('| ', ' ') + ' 1', stream_id: 100 + i, stream_icon: `${O}/img/l/${i}/${w.slice(0, 2)}`, category_id: String(100 + i) }))));
        case 'get_vod_categories': return json([{ category_id: '1', category_name: 'Drama' }, { category_id: '2', category_name: 'Akcija' }]);
        case 'get_vod_streams': return json(Array.from({ length: 300 }, (_, i) => vod(i)).filter((v) => !q.get('category_id') || v.category_id === q.get('category_id')));
        case 'get_vod_info': return json({ info: { plot: 'Mirni otok krije tajnu staru trideset godina.', genre: 'Drama', releasedate: '2019-05-01', rating: '7.1', duration: '01:44:00', backdrop_path: [`${O}/img/b/3/`], youtube_trailer: 'abcdefghijk' } });
        case 'get_series_categories': return json([{ category_id: '9', category_name: 'Domaće serije' }]);
        case 'get_series': return json([{ series_id: 7, name: 'Stara kovačnica', cover: `${O}/img/p/7/Kovačnica`, category_id: '9', releaseDate: '2021-01-01' }]);
        case 'get_series_info': return json({ info: { plot: 'Tri generacije kovača.', backdrop_path: [`${O}/img/b/5/`] }, episodes: { 1: [{ id: '71', episode_num: 1, title: 'Početak', container_extension: 'mkv', season: 1, info: {} }, { id: '72', episode_num: 2, title: 'Vatra', container_extension: 'mkv', season: 1, info: [] }], 2: [{ id: '73', episode_num: 1, title: 'Povratak', container_extension: 'mkv', season: 2 }] } });
        case 'get_simple_data_table': {
          if (q.get('stream_id') === '2') return json({ epg_listings: [] });
          const t0 = Math.floor(Date.now() / 3600e3) * 3600 - 4 * 86400;
          return json({ epg_listings: Array.from({ length: 120 }, (_, i) => ({ title: b(SHOW[i % SHOW.length]), description: b('Opis emisije'), start_timestamp: t0 + i * 3600, stop_timestamp: t0 + (i + 1) * 3600 })) });
        }
        case 'get_short_epg': return json({ epg_listings: epg(+q.get('stream_id')!).map((e) => ({ title: b(e.name), description: b(e.d), start_timestamp: String(e.s), stop_timestamp: String(e.e) })) });
      }
    }
    // --- MAG portal: stroga provjera kolačića i tokena ---
    if (p === '/stalker_portal/server/load.php') {
      const js = (o: any) => json({ js: o });
      const okMac = (req.headers.cookie ?? '').includes('mac=00%3A1A%3A79%3AAA%3ABB%3ACC');
      const a = q.get('action');
      if (!okMac) return json({ js: { token: '' } });
      if (a === 'handshake') return js({ token: 'T' + ++tokens });
      if (req.headers.authorization !== 'Bearer T' + tokens) return raw('Authorization failed.');
      if (a === 'do_auth') return js(q.get('login') === 'ana' && q.get('password') === 'tajna');
      if (a === 'get_profile') return js({ id: 1, blocked: '0', expire_billing_date: '2027-06-01 00:00:00' });
      if (a === 'get_genres') return js([{ id: '*', title: 'All' }, ...G.map((g, i) => ({ id: String(i), title: g }))]);
      if (a === 'get_all_channels') return js({ data: CH.map((c, i) => ({ id: String(i + 1), number: String(i + 1), name: c, cmd: `ffmpeg http://localhost/ch/${i + 1}_`, enable_tv_archive: i ? 0 : 1, tv_archive_duration: 72, tv_genre_id: String(i % 5), logo: 'x.png' })) });
      if (a === 'get_categories') return js([{ id: '*', title: 'All' }, { id: '1', title: 'Drama' }]);
      if (a === 'get_ordered_list') {
        if (q.get('type') === 'series') return js(q.get('movie_id') ? { data: [{ id: '5:1', name: 'Season 1', series: [1, 2, 3], cmd: 'abc1' }], total_items: 1, max_page_items: 14 } : { data: [{ id: '5:5', name: 'Stara kovačnica' }], total_items: 1, max_page_items: 14 });
        const pg = +(q.get('p') ?? 1) - 1;
        return js({ data: Array.from({ length: 30 }, (_, i) => ({ id: String(i), name: MOV[i % 14], cmd: 'vod' + i, screenshot_uri: '/shots/1.jpg' })).slice(pg * 14, pg * 14 + 14), total_items: '30', max_page_items: 14 });
      }
      if (a === 'get_simple_data_table') { const t = Date.parse(q.get('date') + 'T12:00:00Z') / 1000; const pg = +(q.get('p') ?? 1) - 1; return js({ total_items: 14, max_page_items: 10, data: Array.from({ length: 14 }, (_, i) => ({ id: 900 + i, name: 'E' + i, start_timestamp: t + i * 600, stop_timestamp: t + i * 600 + 600 })).slice(pg * 10, pg * 10 + 10) }); }
      if (a === 'create_link') return js({ cmd: `ffmpeg ${O}/play/${q.get('cmd')!.replace(/\W+/g, '-')}${q.get('series') ? '-e' + q.get('series') : ''}?t=1` });
      if (a === 'get_short_epg') return js(epg(+q.get('ch_id')!).map((e) => ({ name: e.name, start_timestamp: e.s, stop_timestamp: e.e, descr: e.d })));
      if (a === 'expire') { tokens++; return js(true); }
    }
    if (p === '/lista.m3u') return raw(fs.readFileSync(new URL('./lista.m3u', import.meta.url), 'utf8').replaceAll('{O}', O));
    if (p === '/epg.xml.gz') {
      const f = (d: number) => new Date(Date.now() + d).toISOString().replace(/\D/g, '').slice(0, 14) + ' +0000';
      return raw(zlib.gzipSync(`<tv><channel id="k1.hr"><display-name>HR: Kanal Jedan FHD</display-name></channel><channel id="k9.hr"><display-name>Drugi kanal</display-name></channel><programme start="${f(-1800e3)}" stop="${f(3600e3)}" channel="k1.hr"><title>Moj raspored</title></programme></tv>`), 'application/gzip');
    }
    // --- dodatak ---
    const A = '/dodatak/abc';
    if (p === A + '/manifest.json') return json({ id: 'test.dodatak', name: 'Probni dodatak', version: '1.0.0', description: 'Izmišljeni naslovi za probu', types: ['movie', 'series'], idPrefixes: ['tt'], resources: ['catalog', 'meta', 'stream', { name: 'subtitles', types: ['movie', 'series'], idPrefixes: ['tt'] }], catalogs: [{ type: 'movie', id: 'top', name: 'Popularno', extra: [{ name: 'skip' }, { name: 'search' }] }, { type: 'series', id: 'topS', name: 'Popularno' }, ...['Novo', 'Akcija', 'Komedije', 'Drama', 'Krimi'].map((name, i) => ({ type: 'movie', id: 'red' + i, name })), { type: 'movie', id: 'trazi', name: 'X', extra: [{ name: 'search', isRequired: true }] }] });
    if (p === '/treba/manifest.json') return json({ id: 'x', name: 'X', resources: ['stream'], behaviorHints: { configurationRequired: true } });
    if (p === '/popis.txt') return raw(`${O}${A}/manifest.json\nhttp://localhost:${port}/nema/manifest.json\n`);
    if ((m = new RegExp(`^${A}/catalog/(movie|series)/(\\w+)(?:/(.*))?\\.json$`).exec(p))) {
      const ex = new URLSearchParams(m[3] ?? '');
      const base = m[1] === 'series' ? 100 : m[2].startsWith('red') ? 200 + 100 * +m[2].slice(3) : 0;
      const all = Array.from({ length: 60 }, (_, i) => meta(base + i));
      const s = ex.get('search');
      return json({ metas: (s ? all.filter((x) => x.name.toLowerCase().includes(s.toLowerCase())) : all).slice(+(ex.get('skip') ?? 0)).slice(0, 25) });
    }
    if ((m = new RegExp(`^${A}/meta/\\w+/tt(\\d+)\\.json$`).exec(p))) return json({ meta: meta(+m[1] - 1000, true) });
    if (p.startsWith(A + '/stream/')) return json({ streams: [{ name: 'Probni\n1080p', description: 'Tihi.otok.2019.1080p.mkv\nZvuk: hrvatski, engleski', url: `${O}/video.mp4`, behaviorHints: { filename: 'a.mkv', videoSize: 8123456789, proxyHeaders: { request: { Referer: 'http://a' } } } }, { name: 'Probni\n720p', title: 'Manja datoteka', url: `${O}/video.mp4` }, { name: 'YouTube', ytId: 'abcdefghijk' }, { name: 'Samo hash', infoHash: 'ffff' }] });
    if (p.startsWith(A + '/subtitles/')) return json({ subtitles: [{ id: '1', lang: 'eng', url: `${O}/en.srt` }, { id: '2', lang: 'hrv', url: `${O}/hr.srt` }] });
    if (p === '/hr.srt') return raw(Buffer.from('1\r\n00:00:00,500 --> 00:00:20,000\r\n\xC8a\x9Aa vode, mo\x9Ee?\r\n<i>Do\xF0i sutra, \xE6a\xE6a.</i>\r\n\r\n2\r\n00:00:21,000 --> 00:00:59,000\r\nKraj\r\n', 'latin1'));
    if (p === '/en.srt') return raw('1\n00:00:01,000 --> 00:00:02,000\nHello\n');
    if (p === '/repos/ana/danny-tv/releases/latest') return json({ tag_name: 'v1.0.12', body: 'Popravci', assets: [{ name: 'DannyTV.apk', size: 9e7, browser_download_url: 'https://github.com/ana/danny-tv/releases/download/v1.0.12/DannyTV.apk' }] });
    if (p === '/repos/ana/lazni/releases/latest') return json({ tag_name: 'v9', assets: [{ name: 'DannyTV.apk', browser_download_url: 'https://zlo.example/DannyTV.apk' }] });
    // --- AllDebrid ---
    const ok = (data: any) => json({ status: 'success', data });
    if (p === '/v4.1/pin/get') return ok({ pin: 'K7QX', check: 'c1', expires_in: 600, user_url: 'https://alldebrid.com/pin/?pin=K7QX', base_url: 'https://alldebrid.com/pin/' });
    if (p.startsWith('/v4/')) {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        const f = new URLSearchParams(body);
        if (p === '/v4/pin/check') return ok(++pin > 1 ? { activated: true, apikey: 'KLJUC' } : { activated: false });
        if (req.headers.authorization !== 'Bearer KLJUC') return json({ status: 'error', error: { code: 'AUTH_BAD_APIKEY', message: 'x' } });
        if (p === '/v4/user') return ok({ user: { username: 'ana', isPremium: true, premiumUntil: 1900000000 } });
        if (p === '/v4/user/links' || p === '/v4/user/history') return ok({ links: [{ link: 'https://host.example/a', filename: 'Snimka s mora.mkv', size: 2.4e9, date: 1, host: 'host' }, { link: 'https://host.example/b', filename: 'Slike.zip', size: 3e7, date: 1, host: 'host' }] });
        if (p === '/v4/link/unlock') return f.get('link')!.endsWith('/spor') ? ok({ delayed: 5, id: 'z', filename: 'spor.mkv' }) : f.get('link')!.endsWith('/lose') ? json({ status: 'error', error: { code: 'LINK_DOWN' } }) : ok({ link: `${O}/video.mp4`, filename: 'a.mkv' });
        if (p === '/v4/link/delayed') return ok({ status: 2, link: `${O}/video.mp4` });
        json({}, 404);
      });
      return;
    }
    json({ error: 'nema' }, 404);
  });
  return new Promise<http.Server>((r) => srv.listen(port, () => r(srv)));
}
if (process.argv[1]?.endsWith('mock.ts')) void start(9911, process.argv[2], process.argv[3]);
