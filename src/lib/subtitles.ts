import pako from 'pako';
import { getBytes } from './http';

export type Cue = { start: number; end: number; text: string };

const CP1250_HI =
  '€\u0081‚\u0083„…†‡\u0088‰Š‹ŚŤŽŹ\u0090‘’“”•–—\u0098™š›śťžź\u00a0ˇ˘Ł¤Ą¦§¨©Ş«¬\u00ad®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙';

/** Hrvatski titlovi su često u staroj windows-1250 kodnoj stranici pa bi č, ć, š, ž, đ inače bili krivi. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = pako.ungzip(bytes);
  if (isUtf8(bytes)) return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i] < 0x80 ? String.fromCharCode(bytes[i]) : CP1250_HI[bytes[i] - 0x80]);
  return out.join('');
}

function isUtf8(b: Uint8Array): boolean {
  for (let i = 0; i < b.length; ) {
    const c = b[i];
    const n = c < 0x80 ? 0 : c >= 0xc2 && c < 0xe0 ? 1 : c >= 0xe0 && c < 0xf0 ? 2 : c >= 0xf0 && c < 0xf5 ? 3 : -1;
    if (n < 0) return false;
    for (let k = 1; k <= n; k++) if ((b[i + k] & 0xc0) !== 0x80) return false;
    i += n + 1;
  }
  return true;
}

const time = (s: string) => {
  const p = s.replace(',', '.').split(':').map(Number);
  return p.reduce((a, v) => a * 60 + v, 0);
};
const clean = (s: string) =>
  s.replace(/\{\\[^}]*\}/g, '').replace(/<[^>]+>/g, '').replace(/\\N/gi, '\n').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();

export function parseSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  if (/^\s*\[Script Info\]/i.test(text)) {
    for (const l of text.split(/\r?\n/)) {
      if (!l.startsWith('Dialogue:')) continue;
      const f = l.slice(9).split(',');
      cues.push({ start: time(f[1].trim()), end: time(f[2].trim()), text: clean(f.slice(9).join(',')) });
    }
  } else {
    const lines = text.split(/\r\n|\r|\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = /((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/.exec(lines[i]);
      if (!m) continue;
      const body: string[] = [];
      while (++i < lines.length && lines[i].trim() !== '') body.push(lines[i]);
      cues.push({ start: time(m[1]), end: time(m[2]), text: clean(body.join('\n')) });
    }
  }
  return cues.filter((c) => c.text && c.end > c.start).sort((a, b) => a.start - b.start);
}

export const loadCues = async (url: string) => {
  const cues = parseSubtitles(decodeText(await getBytes(url)));
  if (!cues.length) throw new Error('Titl je prazan ili u nepodržanom formatu.');
  return cues;
};

export function cueAt(cues: Cue[], t: number): string {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start > t) hi = mid - 1;
    else lo = mid + 1;
  }
  const out: string[] = [];
  for (let i = hi; i >= 0 && i > hi - 3; i--) if (cues[i].end >= t) out.unshift(cues[i].text);
  return out.join('\n');
}

const LANG: Record<string, string> = {
  hrv: 'Hrvatski', hr: 'Hrvatski', srp: 'Srpski', sr: 'Srpski', scc: 'Srpski', bos: 'Bosanski', bs: 'Bosanski', slv: 'Slovenski', sl: 'Slovenski',
  eng: 'Engleski', en: 'Engleski', ger: 'Njemački', deu: 'Njemački', de: 'Njemački', ita: 'Talijanski', it: 'Talijanski', fre: 'Francuski', fra: 'Francuski',
  spa: 'Španjolski', es: 'Španjolski', hun: 'Mađarski', mac: 'Makedonski', mkd: 'Makedonski',
};
const ORDER = ['Hrvatski', 'Bosanski', 'Srpski', 'Slovenski', 'Engleski'];
export const langName = (l: string) => LANG[l.toLowerCase().split(/[-_]/)[0]] ?? (l || 'Nepoznato');
export const langRank = (l: string) => {
  const i = ORDER.indexOf(langName(l));
  return i < 0 ? 99 : i;
};
