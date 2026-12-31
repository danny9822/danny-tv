/** Stranica koju mobitel ili laptop dobije od TV-a. Sve je u jednoj datoteci jer TV nema odakle poslužiti drugo. */
export const REMOTE_PAGE = `<!doctype html><html lang="hr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Danny TV</title><style>
*{box-sizing:border-box}body{margin:0;background:#0c0e12;color:#eceef2;font:16px/1.45 system-ui,sans-serif}main{max-width:560px;margin:0 auto;padding:20px 16px 60px}h1{font-size:24px;margin:0 0 14px}
nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:18px}button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:10px 14px;background:#1d2129;color:#eceef2;cursor:pointer}button.on{background:#5a3218}button.go{background:#ff8a3c;color:#14161a;width:100%;margin-top:6px}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #f4f1ea;outline-offset:1px}
label{display:block;color:#a0a7b4;font-size:14px;margin-bottom:12px}input,textarea,select{display:block;width:100%;font:inherit;margin-top:4px;color:#eceef2;background:#14171d;border:2px solid #2a2f39;border-radius:8px;padding:10px}textarea{min-height:130px;overflow-wrap:anywhere}
p{color:#a0a7b4;font-size:14px;margin:0 0 12px}#msg{margin-top:14px;padding:12px;border-radius:8px;background:#14171d;white-space:pre-wrap;overflow-wrap:anywhere}#msg:empty{display:none}.bad{color:#ff6b6b}.good{color:#6fd08c}[hidden]{display:none!important}
</style></head><body><main><h1>Danny TV</h1>
<form id="login"><label>Kod s TV-a<input id="code" inputmode="numeric" autocomplete="off" maxlength="6"></label><button class="go">Spoji se</button></form>
<div id="app" hidden><nav id="tabs"><button data-t="addon">Dodaci</button><button data-t="list">TV lista</button><button data-t="radio">Radio</button><button data-t="play">Pusti link</button><button data-t="copy">Sigurnosna kopija</button></nav>
<form data-p="addon"><label>Linkovi dodataka, svaki u svoj redak<textarea name="urls" spellcheck="false" autocapitalize="off" placeholder="https://.../manifest.json"></textarea></label><button class="go">Dodaj na TV</button></form>
<form data-p="list" hidden autocomplete="off"><label>Vrsta<select name="kind"><option value="xtream">Xtream</option><option value="stalker">MAG / Stalker</option><option value="m3u">M3U link</option></select></label>
<label>Naziv (po želji)<input name="name"></label><label>Adresa ili link<input name="url" autocapitalize="off" spellcheck="false" placeholder="http://"></label>
<label data-k="stalker">MAC adresa<input name="mac" autocapitalize="off" value="00:1A:79:"></label><label data-k="xtream stalker">Korisničko ime<input name="username" autocapitalize="off" spellcheck="false"></label><label data-k="xtream stalker">Lozinka<input name="password" autocapitalize="off" spellcheck="false"></label>
<label>Vlastiti EPG link (po želji)<input name="epgUrl" autocapitalize="off" spellcheck="false"></label><button class="go">Dodaj na TV</button></form>
<form data-p="radio" hidden><label>Naziv stanice<input name="name"></label><label>Link stanice<input name="url" autocapitalize="off" spellcheck="false" placeholder="https://"></label><button class="go">Dodaj na TV</button></form>
<form data-p="play" hidden><p>Izravan link videa ili link koji otključava tvoj AllDebrid.</p><label>Link<input name="url" autocapitalize="off" spellcheck="false" placeholder="https://"></label><button class="go">Pusti na TV-u</button></form>
<form data-p="copy" hidden><p>Kopija sadrži liste, dodatke, favorite i postavke, zajedno s lozinkama. Čuvaj je samo za sebe.</p><button type="button" class="go" id="save">Preuzmi kopiju s TV-a</button><p style="margin-top:20px">Vraćanje kopije zamjenjuje ono što je sada na TV-u.</p><label>Datoteka<input type="file" name="file" accept=".json,application/json"></label><button class="go">Vrati na TV</button></form>
<div id="msg" role="status"></div></div>
<script>
var $=function(s){return document.querySelector(s)},all=function(s){return [].slice.call(document.querySelectorAll(s))},key='',msg=$('#msg');
function say(t,c){msg.textContent=t;msg.className=c||''}
function call(path,body){return fetch(path,{method:body?'POST':'GET',headers:{'X-Key':key},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json()},function(){throw Error('TV ne odgovara. Provjeri je li ekran Unos s mobitela još otvoren.')}).then(function(j){if(j.error)throw Error(j.error);return j})}
function enter(k){key=k;return call('/ok').then(function(){$('#login').hidden=true;$('#app').hidden=false;tab('addon')})}
function tab(t){all('#tabs button').forEach(function(b){b.className=b.dataset.t===t?'on':''});all('form[data-p]').forEach(function(f){f.hidden=f.dataset.p!==t});say('')}
all('#tabs button').forEach(function(b){b.onclick=function(){tab(b.dataset.t)}});
$('#login').onsubmit=function(e){e.preventDefault();enter($('#code').value.trim()).catch(function(x){alert(x.message)})};
var kind=$('select[name=kind]');function kinds(){all('[data-k]').forEach(function(l){l.hidden=l.dataset.k.split(' ').indexOf(kind.value)<0})}kind.onchange=kinds;kinds();
function busy(on){all('#app button.go').forEach(function(b){b.disabled=on})}
function send(b){busy(true);say('Šaljem na TV…');return call('/send',b).then(function(j){say(j.ok||'Gotovo',j.warn?'':'good');return j}).catch(function(x){say(x.message,'bad')}).then(function(j){busy(false);return j})}
all('form[data-p]').forEach(function(f){f.onsubmit=function(e){e.preventDefault();var p=f.dataset.p,d={type:p};
if(p==='copy'){var file=f.file.files[0];if(!file)return say('Odaberi datoteku.','bad');var r=new FileReader();r.onload=function(){try{send({type:'restore',backup:JSON.parse(r.result)})}catch(x){say('Datoteka nije ispravna.','bad')}};r.readAsText(file);return}
all('form[data-p='+p+'] [name]').forEach(function(i){d[i.name]=i.value});send(d).then(function(j){if(j&&j.ok&&!j.warn&&p!=='list')f.reset()})}});
$('#save').onclick=function(){send({type:'backup'}).then(function(j){if(!j||!j.backup)return;var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j.backup],{type:'application/json'}));a.download='danny-tv-kopija.json';a.click()})};
var m=/k=(\\d+)/.exec(location.hash);if(m){history.replaceState(null,'','/');enter(m[1]).catch(function(x){alert(x.message)})}
</script></main></body></html>`;
