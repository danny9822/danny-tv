"""Prolazi aplikaciju samo tipkama daljinskog na Android TV emulatoru."""
import json, os, re, subprocess, sys, time, urllib.request

OUT = 'tv-out'
os.makedirs(OUT, exist_ok=True)
PKG = 'hr.dannytv.app'
fails, shots = [], 0

def adb(*a, **k):
    return subprocess.run(['adb', *a], capture_output=True, timeout=60, **k).stdout
def sh(c): return adb('shell', c).decode(errors='replace')
def key(*names, wait=1.3):
    for n in names:
        sh(f'input keyevent KEYCODE_{n}'); time.sleep(wait)
def shot(n):
    global shots
    shots += 1
    open(f'{OUT}/{shots:02d}_{n}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
def focus():
    return urllib.request.urlopen('http://127.0.0.1:9911/fokus').read().decode()
def rows(name, n, direction, screen=540):
    """svaki red u koji dođemo mora biti cijeli na ekranu"""
    out = []
    for _ in range(n):
        key(direction, wait=2.2)
        y, h = map(int, urllib.request.urlopen('http://127.0.0.1:9911/mjesto').read().decode().split())
        out.append((focus(), y, y + h))
    check(name, all(a >= 0 and b <= screen for _, a, b in out), out); shot(name)
def alive(): return bool(sh(f'pidof {PKG}').strip())
def check(name, ok, info=''):
    print(('OK   ' if ok else 'PAD  ') + name, info, flush=True)
    if not ok: fails.append(name); shot('PAD_' + re.sub(r'\W+', '_', name))
def go(direction, want, steps=12):
    """pritišće strelicu dok fokus ne dođe na traženo"""
    path = []
    for _ in range(steps):
        path.append(focus())
        if re.fullmatch(want, path[-1]): return True
        key(direction)
    print('     put:', ' > '.join(path + [focus()]))
    return bool(re.fullmatch(want, focus()))
def texts():
    sh('uiautomator dump /sdcard/u.xml'); return adb('exec-out', 'cat', '/sdcard/u.xml').decode(errors='replace')

mock = subprocess.Popen(['npx', 'tsx', 'tests/mock.ts', '/tmp/v.mp4', '/tmp/v.ts'], start_new_session=True)
time.sleep(4)
try:
    print(adb('install', '-r', 'android/app/build/outputs/apk/release/app-release.apk'))
    adb('logcat', '-c')
    sh(f'monkey -p {PKG} -c android.intent.category.LEANBACK_LAUNCHER 1')
    time.sleep(15); shot('start')
    check('aplikacija radi', alive())
    check('uvjeti pri prvom pokretanju', focus() == 'Razumijem i prihvaćam', focus()); key('DPAD_CENTER', wait=3)
    if os.environ.get('SAMO') == 'radio':
        # pravi katalog i prave stanice preko interneta
        def media(): return sh('dumpsys media_session | grep -A12 DannyRadio')
        def playing(): return bool(re.search(r'state=(PLAYING|3)', media()))
        key('DPAD_LEFT', 'DPAD_LEFT'); go('DPAD_DOWN', 'Radio', 6); check('izbornik: Radio', focus() == 'Radio', focus()); key('DPAD_CENTER', wait=8); shot('radio')
        if focus() == 'Radio': key('DPAD_RIGHT')
        print('grupa', focus()); key('DPAD_RIGHT', wait=2); a = focus(); check('stanica u popisu', a not in ('', 'Radio', 'Hrvatska'), a)
        key('DPAD_CENTER', wait=12); shot('radio_svira'); print(media()[:900]); check('radio svira', playing())
        key('DPAD_CENTER', wait=4); shot('radio_veliko'); check('veliki prikaz: Pauza', focus() == 'Pauza', focus())
        key('DPAD_CENTER', wait=2); check('pauza', not playing()); key('DPAD_CENTER', wait=9); check('nastavak', playing(), focus())
        for n in range(5):
            key('DPAD_RIGHT'); key('DPAD_CENTER', wait=10); shot(f'radio_iduca{n}'); check(f'iduća {n}', playing(), media()[-300:]); key('DPAD_LEFT')
        check('do Ugasi sliku', go('DPAD_RIGHT', 'Ugasi sliku', 6), focus()); key('DPAD_CENTER', wait=3); shot('radio_mrak'); check('mrak: svira', playing() and focus() == 'Upali sliku', focus())
        key('DPAD_DOWN', wait=2); check('tipka pali sliku', focus() == 'Pauza', focus())
        key('HOME', wait=20); check('svira u pozadini', playing()); shot('radio_home')
        sh(f'am start -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER -n {PKG}/.MainActivity'); time.sleep(5); check('povratak: i dalje svira', playing(), focus()); shot('radio_povratak')
        key('BACK', wait=3); shot('radio_popis'); check('natrag na popis', focus() == a, f'{a} / {focus()}')
        for _ in range(4): key('DPAD_DOWN', wait=1.5)
        shot('radio_dolje')
        sh('input keyevent --longpress KEYCODE_DPAD_CENTER'); time.sleep(2); shot('radio_izbornik'); check('drži OK: favorit', focus() == 'U favorite', focus()); key('DPAD_CENTER', wait=2)
        key('POWER', wait=5); check('gašenje TV-a gasi radio', not media().strip()); key('POWER', wait=4)
        check('na kraju još radi', alive()); raise SystemExit(1 if fails else 0)
    check('fokus na Dodaj listu', focus() == 'Dodaj listu', focus())
    key('DPAD_RIGHT'); check('desno na Unesi s mobitela', focus() == 'Unesi s mobitela', focus())
    key('DPAD_LEFT', 'DPAD_LEFT'); check('lijevo u izbornik', focus() in ('TV', 'Videoteka', 'Filmovi', 'Traži', 'Postavke'), focus())
    go('DPAD_DOWN', 'Postavke'); check('dolje do Postavki', focus() == 'Postavke', focus())
    key('DPAD_CENTER'); time.sleep(1.5)
    if focus() == 'Postavke': key('DPAD_RIGHT')
    check('desno u postavke', focus() == 'TV liste', focus())
    check('dolje do Izgleda', go('DPAD_DOWN', 'Izgled'), focus()); key('DPAD_CENTER', 'DPAD_RIGHT')
    check('u izbor teme', focus() not in ('Izgled', ''), focus()); shot('izgled')
    key('DPAD_DOWN'); a = focus(); key('DPAD_RIGHT'); check('kretanje po bojama', focus() != a and a != '', f'{a} -> {focus()}')
    key('DPAD_LEFT', 'DPAD_LEFT', 'DPAD_LEFT', 'DPAD_LEFT'); check('natrag u popis postavki', focus() in ('Izgled', 'Postavke'), focus())
    # unos s mobitela preko prave mreže
    key('BACK'); time.sleep(1)
    if True: go('DPAD_LEFT', 'TV|Videoteka|Filmovi|Traži|Postavke', 3); go('DPAD_UP', 'TV'); key('DPAD_CENTER'); time.sleep(1.5)
    check('do Unesi s mobitela', go('DPAD_RIGHT', 'Unesi s mobitela', 3), focus()); key('DPAD_CENTER'); time.sleep(2); shot('unos')
    code = re.findall(r'text="(\d{6})"', texts())
    check('kod na ekranu', bool(code))
    adb('forward', 'tcp:18089', 'tcp:8089')
    def send(o):
        r = urllib.request.Request('http://127.0.0.1:18089/send', json.dumps(o).encode(), {'X-Key': code[0]})
        return json.load(urllib.request.urlopen(r, timeout=60))
    if code:
        page = urllib.request.urlopen('http://127.0.0.1:18089/').read().decode()
        check('stranica za mobitel', 'Danny TV' in page)
        r = send({'type': 'list', 'kind': 'xtream', 'name': 'Proba', 'url': 'http://10.0.2.2:9911', 'username': 'ana', 'password': 'tajna'}); check('lista spojena', 'ok' in r, r)
        r = send({'type': 'addon', 'urls': 'http://10.0.2.2:9911/dodatak/abc/manifest.json'}); check('dodatak dodan', 'ok' in r, r)
    time.sleep(1); shot('unos_gotov')
    check('do Odaberi grupe', go('DPAD_LEFT', 'Odaberi grupe', 2) or go('DPAD_DOWN', 'Odaberi grupe', 3), focus()); key('DPAD_CENTER'); time.sleep(2)
    check('grupe: Sakrij sve', focus() == 'Sakrij sve', focus())
    check('grupe: do HR', go('DPAD_DOWN', 'HR 3', 3), focus())
    go('DPAD_RIGHT', r'\w+\| .*', 9); check('grupe: u popis', '|' in focus(), focus())
    check('grupe: do Gotovo', go('DPAD_UP', 'Gotovo', 9), focus()); key('DPAD_CENTER'); time.sleep(4); shot('vodic')
    if os.environ.get('SAMO') == 'fokus': open(f'{OUT}/act.txt','w').write(sh(f'dumpsys activity top | grep -A900 "ACTIVITY {PKG}" | grep -E "^ *(com|android|View)" | cut -c1-150'))
    NAMES = ('Kanal', 'Sjever', 'Vijesti', 'Sport')
    check('vodič: fokus na kanalu', focus().startswith(NAMES), focus())
    if os.environ.get('SAMO') == 'fokus':
        key('DPAD_LEFT', 'DPAD_LEFT'); go('DPAD_DOWN', 'Filmovi', 5); key('DPAD_CENTER', wait=5)
        for n in range(7): key('DPAD_DOWN', wait=2); print('red', n, focus(), sh('curl -s http://10.0.2.2:9911/mjesto') if 0 else '')
        key('DPAD_RIGHT', 'DPAD_RIGHT', wait=2); shot('zadnji'); open(f'{OUT}/act.txt','w').write(sh(f'dumpsys activity top | grep -E "Scroll" | cut -c1-190'))
        for n in range(7): key('DPAD_UP', wait=1.5)
        shot('prvi'); go('DPAD_LEFT', 'TV|Videoteka|Filmovi|Traži|Postavke', 6); go('DPAD_DOWN', 'Traži', 5); key('DPAD_CENTER', wait=3); shot('trazi')
        ime = lambda: 'mInputShown=true' in sh('dumpsys input_method')
        check('traži: tipkovnica se otvori sama', ime())
        sh('input text most'); time.sleep(3); shot('trazi_upis'); sh('input keyevent 4'); time.sleep(2); shot('trazi_gotovo')
        check('traži: tipkovnica zatvorena', not ime()); check('traži: fokus na polju', focus().startswith('Traži kanale'), focus())
        key('DPAD_DOWN', wait=2); check('traži: na rezultat', 'most' in focus(), focus()); shot('trazi_rez')
        key('DPAD_UP', wait=1.5); check('traži: natrag na polje', focus().startswith('Traži kanale'), focus()); key('DPAD_CENTER', wait=2); check('traži: OK opet otvori', ime())
        sh('input text a'); time.sleep(1); sh('input keyevent 66'); time.sleep(2); check('traži: Enter zatvori', not ime()); check('traži: fokus nakon Entera', focus().startswith('Traži kanale'), focus()); shot('trazi_enter')
        raise SystemExit(1 if fails else 0)
        for _ in range(2):
            key('DPAD_LEFT', 'DPAD_LEFT'); go('DPAD_DOWN', 'Filmovi', 5); key('DPAD_CENTER', wait=5); shot('film'); key('DPAD_LEFT', 'DPAD_LEFT'); go('DPAD_UP', 'TV', 5); key('DPAD_CENTER', wait=3); check('povratak na TV', focus().startswith(NAMES + ('Svi',)), focus()); shot('tv')
        raise SystemExit(1 if fails else 0)
    a = focus(); key('DPAD_DOWN', 'DPAD_DOWN'); b = focus(); check('vodič: dolje', a != b, f'{a} -> {b}')
    key('DPAD_LEFT'); g = focus(); check('vodič: lijevo u grupe', g == 'Svi kanali', g)
    key('DPAD_RIGHT'); ch = focus(); check('vodič: desno u kanale', ch == b, ch)
    key('DPAD_CENTER'); time.sleep(6); shot('pregled'); check('pregled ne ruši', alive())
    def mock_says(p): return urllib.request.urlopen('http://127.0.0.1:9911/' + p).read().decode()
    def film(n, k):
        """snimi prijelaz da se vidi svaka sličica"""
        r = subprocess.Popen(['adb', 'shell', 'screenrecord', '--time-limit', '5', '--size', '960x540', f'/sdcard/{n}.mp4']); time.sleep(2)
        key(k, wait=5); r.wait(); adb('pull', f'/sdcard/{n}.mp4', f'{OUT}/{n}.mp4')
    n0 = mock_says('spojeva'); film('zoom_in', 'DPAD_CENTER'); shot('prijelaz'); time.sleep(6); check('puni ekran bez novog spajanja', mock_says('spojeva') == n0, f"{n0} -> {mock_says('spojeva')}"); shot('kanal'); check('cijeli ekran', focus() == 'Kanal', focus())
    def on_screen(): return urllib.request.urlopen('http://127.0.0.1:9911/zadnji').read().decode()
    x = on_screen(); key('DPAD_UP'); time.sleep(5); y = on_screen(); check('puni ekran: gore mijenja kanal', x != y, f'{x} -> {y}'); shot('zap')
    key('DPAD_DOWN'); time.sleep(5); check('puni ekran: dolje vraća kanal', on_screen() == x, on_screen())
    key('DPAD_RIGHT'); time.sleep(5); check('desno: zadnje gledani kanal', on_screen() == y, on_screen()); key('DPAD_RIGHT'); time.sleep(5); check('desno još jednom: natrag', on_screen() == x, on_screen())
    key('DPAD_CENTER'); check('izbornik kanala', focus() == 'Kanali', focus()); shot('izbornik')
    check('izbornik: do Zvuk i slika', go('DPAD_RIGHT', 'Zvuk i slika', 14), focus()); key('DPAD_CENTER'); time.sleep(1); shot('zvuk')
    check('player VLC', go('DPAD_DOWN', 'VLC', 9), focus()); key('DPAD_CENTER'); time.sleep(8); key('BACK'); time.sleep(2); shot('vlc'); check('VLC ne ruši', alive())
    e = mock_says('player'); check('VLC je na ovom kanalu', e == '3 vlc', e)
    key('DPAD_UP'); time.sleep(4); e = mock_says('player'); check('susjedni kanal ostaje na ExoPlayeru', e == '2 exo', e)
    key('DPAD_DOWN'); time.sleep(5); e = mock_says('player'); check('povratkom opet VLC', e == '3 vlc', e)
    key('DPAD_LEFT'); time.sleep(3); shot('popis'); a = focus(); key('DPAD_DOWN'); check('popis kanala', focus() != a and a != 'Kanal', f'{a} -> {focus()}')
    key('BACK'); time.sleep(1); check('natrag na kanal', focus() == 'Kanal', focus())
    n0 = mock_says('spojeva'); film('zoom_out', 'BACK'); shot('natrag_odmah'); time.sleep(4); check('mali pregled bez novog spajanja', mock_says('spojeva') == n0, f"{n0} -> {mock_says('spojeva')}"); shot('natrag'); check('natrag na isti kanal u vodiču', focus() == ch, f'{ch} / {focus()}')
    key('BACK'); time.sleep(1); check('natrag gasi pregled, ne izlazi', focus() == ch, focus()); shot('zaustavljeno')
    key('BACK'); time.sleep(1); check('pita za izlaz', focus() == 'Ostani', focus()); shot('izlaz'); key('DPAD_CENTER'); time.sleep(1); check('ostali smo', focus() == ch, focus())
    key('DPAD_CENTER'); time.sleep(3); key('DPAD_CENTER'); time.sleep(4); check('opet puni ekran', focus() == 'Kanal', focus())
    sh('input keyevent --longpress KEYCODE_BACK'); time.sleep(3); shot('dugi_natrag'); check('dugi Natrag vraća u vodič', focus() == ch, focus())
    key('DPAD_CENTER'); time.sleep(3); key('DPAD_CENTER'); time.sleep(3); key('DPAD_UP'); time.sleep(4); key('BACK'); time.sleep(3); check('nakon zapanja vodič stoji na novom kanalu', focus() == 'Kanal Dva', focus()); shot('nakon_zapanja')
    key('DPAD_DOWN'); key('DPAD_CENTER'); time.sleep(3); key('DPAD_CENTER'); time.sleep(5)
    sh(f'am force-stop {PKG}'); time.sleep(1); sh(f'monkey -p {PKG} -c android.intent.category.LEANBACK_LAUNCHER 1'); time.sleep(16); shot('ponovno')
    e = mock_says('player'); check('nakon paljenja zadnji kanal i dalje na VLC-u', e == '3 vlc', e)
    # ikona: aplikacija se mora otvoriti iz svakog stanja u kojem je ostavljena
    def reopen(name, leave):
        for n in range(2):
            p0 = sh(f'pidof {PKG}').strip()
            leave(); time.sleep(5); away = PKG not in sh('dumpsys activity activities | grep -m1 ResumedActivity')
            sh(f'am start -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER -n {PKG}/.MainActivity'); time.sleep(7)
            top = sh('dumpsys activity activities | grep -m1 ResumedActivity'); p1 = sh(f'pidof {PKG}').strip()
            a = focus(); key('DPAD_CENTER', wait=2); key('BACK', wait=3); b = focus()
            check(f'ikona {name} {n + 1}', away and PKG in top and p0 == p1, f'otišla {away}, gore {PKG in top}, proces {p0}->{p1}, fokus {a} -> {b}'); shot(f'ikona_{name}')
    def leave_exit():
        for _ in range(6):
            key('BACK', wait=2)
            if focus() == 'Ostani': break
        key('DPAD_RIGHT'); check('fokus na Izađi', focus() == 'Izađi', focus()); key('DPAD_CENTER')
    def home(): key('HOME')
    reopen('puni_ekran_VLC', home)
    reopen('Izadi', leave_exit)
    def full():
        if focus() != 'Kanal': key('DPAD_CENTER', wait=4)
        if focus() != 'Kanal': key('DPAD_CENTER', wait=5)
    def exo_home(): full(); key('DPAD_UP', wait=6); key('HOME')
    reopen('puni_ekran_Exo', exo_home)
    if os.environ.get('SAMO') == 'ikona': raise SystemExit(1 if fails else 0)
    full()
    while mock_says('zadnji') != '3': key('DPAD_DOWN', wait=4)
    # vanjski player: popis i otvaranje
    print('playeri na emulatoru:', sh("cmd package query-activities --brief -a android.intent.action.VIEW -d http://tv/a.mp4 -t 'video/*' | tail -4"))
    key('DPAD_CENTER', wait=2); key('DPAD_DOWN'); go('DPAD_LEFT', '(U favorite|Makni iz favorita)', 6); check('izbornik: do Vanjski player', go('DPAD_RIGHT', 'Vanjski player', 14), focus()); key('DPAD_CENTER', wait=2); shot('vanjski'); check('vanjski ne ruši', alive()); key('BACK', wait=2)
    # raspored i podsjetnik, preko alarma u drugoj aplikaciji
    key('BACK', wait=4); key('DPAD_RIGHT', wait=3); shot('raspored'); check('desno otvara raspored', focus() == 'Danas', focus())
    key('DPAD_RIGHT'); key('DPAD_DOWN'); key('DPAD_CENTER', wait=2); check('podsjeti me', focus() == 'Podsjeti me', focus()); key('DPAD_DOWN'); key('DPAD_CENTER', wait=2); shot('podsjetnik')
    al = sh(f'dumpsys alarm | grep -A3 {PKG} | head -8'); check('alarm je postavljen', PKG in al, al[:300])
    key('BACK', wait=3); check('natrag iz rasporeda', focus() == ch, focus())
    full()
    # pauza uživo
    n0 = int(mock_says('spojeva')); key('DPAD_CENTER'); check('izbornik: do Pauza', go('DPAD_RIGHT', 'Pauza', 3), focus()); key('DPAD_CENTER'); time.sleep(12); shot('pauza')
    n1 = int(mock_says('spojeva')); check('pauza sprema prijenos', n1 == n0 + 1, f'{n0} -> {n1}')
    key('DPAD_CENTER'); time.sleep(6); shot('nastavak'); key('DPAD_CENTER'); time.sleep(1); shot('nastavak_izbornik'); check('nastavak s diska', int(mock_says('spojeva')) == n1 and alive(), mock_says('spojeva'))
    check('izbornik: do Uživo', go('DPAD_RIGHT', 'Uživo', 5), focus()); key('DPAD_CENTER'); time.sleep(6); check('opet uživo', int(mock_says('spojeva')) == n1 + 1, mock_says('spojeva')); shot('uzivo')
    # podaci o slici i pomak zvuka
    key('DPAD_CENTER'); go('DPAD_RIGHT', 'Zvuk i slika', 14); key('DPAD_CENTER'); time.sleep(1); check('do Zvuk kasnije', go('DPAD_DOWN', 'Zvuk kasnije', 16), focus()); key('DPAD_CENTER', 'DPAD_CENTER')
    check('do Rezolucija', go('DPAD_DOWN', 'Rezolucija i brzina veze', 8), focus()); key('DPAD_CENTER'); time.sleep(1); shot('panel'); key('BACK'); time.sleep(9); shot('podaci_vlc')
    key('DPAD_UP'); time.sleep(10); shot('podaci_exo'); key('DPAD_DOWN'); time.sleep(4)
    # kanal 4 se smrzne nakon par sekundi
    key('DPAD_DOWN'); time.sleep(5); n0 = int(mock_says('spojeva')); time.sleep(24); n1 = int(mock_says('spojeva')); check('smrznut kanal se sam obnovi', n1 > n0 and on_screen() == '4', f'{n0} -> {n1}'); shot('obnovljen'); time.sleep(12); check('nakon obnove miruje', int(mock_says('spojeva')) == n1, mock_says('spojeva'))
    key('DPAD_UP'); time.sleep(5)
    key('BACK'); time.sleep(3); check('iz punog ekrana u vodič', focus() == ch, focus())
    print('gfx:', ' | '.join(x.strip() for x in sh(f'dumpsys gfxinfo {PKG}').splitlines() if re.search('Total frames|Janky|percentile', x))[:400])
    # filmovi iz dodataka
    go('DPAD_LEFT', 'TV|Videoteka|Filmovi|Traži|Postavke', 5); check('izbornik iz vodiča', focus() in ('TV', 'Videoteka', 'Filmovi', 'Traži', 'Postavke'), focus())
    go('DPAD_DOWN', 'Filmovi') or go('DPAD_UP', 'Filmovi'); key('DPAD_CENTER'); time.sleep(4)
    if focus() == 'Filmovi': key('DPAD_RIGHT')
    a = focus(); key('DPAD_RIGHT'); check('filmovi: desno', focus() != a, f'{a} -> {focus()}'); time.sleep(3); shot('filmovi')
    b = focus(); key('DPAD_DOWN'); check('filmovi: dolje u drugi red', focus() != b, focus()); key('DPAD_UP'); check('filmovi: gore pamti mjesto', focus() == b, focus())
    rows('redovi dolje', 5, 'DPAD_DOWN'); rows('redovi gore', 5, 'DPAD_UP'); check('redovi: natrag na prvi', focus() == b, focus())
    key('DPAD_CENTER'); time.sleep(3); shot('naslov'); check('naslov: Gledaj', focus().startswith('Gledaj'), focus())
    key('DPAD_CENTER'); time.sleep(3); shot('izvori'); key('DPAD_CENTER'); time.sleep(6); shot('film')
    key('DPAD_CENTER') if focus() == 'Prikaži kontrole' else None; time.sleep(1); check('player: pauza', focus() == 'Pauza', focus()); key('DPAD_UP'); check('player: traka', focus() == 'Traka vremena', focus()); key('DPAD_RIGHT', 'DPAD_RIGHT'); time.sleep(3); shot('premotano')
    
    for _ in range(3):
        if focus().startswith('Probni'): break
        key('BACK', wait=2)
    check('natrag na izvore', focus().startswith('Probni'), focus()); key('BACK', wait=1.5); check('natrag na naslov', focus().startswith(('Gledaj', 'Nastavi')), focus())
    key('BACK', wait=1.5); check('natrag na film', focus() == b, f'{b} / {focus()}')
    # videoteka
    go('DPAD_LEFT', 'TV|Videoteka|Filmovi|Traži|Postavke', 6); go('DPAD_UP', 'Videoteka'); key('DPAD_CENTER'); time.sleep(3); shot('videoteka')
    if focus() == 'Videoteka': key('DPAD_RIGHT')
    check('videoteka: tab Filmovi', focus() == 'Filmovi', focus()); key('DPAD_DOWN'); check('videoteka: grupe', focus() in ('Favoriti', 'Drama', 'Akcija'), focus())
    key('DPAD_RIGHT'); a = focus(); key('DPAD_DOWN'); check('videoteka: omoti', focus() != a, f'{a} -> {focus()}')
    rows('videoteka dolje', 4, 'DPAD_DOWN'); rows('videoteka gore', 3, 'DPAD_UP')
    check('na kraju još radi', alive())
finally:
    import signal; os.killpg(mock.pid, signal.SIGKILL)
    l = adb('logcat', '-d').decode(errors='replace')
    open(f'{OUT}/logcat.txt', 'w').write(l)
    for x in re.findall(r'.*(?:FATAL EXCEPTION|AndroidRuntime|ReactNativeJS: .*Error).*', l)[:25]: print(x)
print('PALO:', fails)
sys.exit(1 if fails else 0)
