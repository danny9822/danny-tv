import { XmlGuide } from './guide';
import { M3uProvider } from './m3u';
import { StalkerProvider } from './stalker';
import { XtreamProvider } from './xtream';
import type { ListConfig, TvProvider } from './types';

/** get.php link s korisničkim podacima je zapravo Xtream: tako dobijemo i videoteku i EPG. */
export function upgradeM3u(cfg: ListConfig): ListConfig {
  if (cfg.kind !== 'm3u') return cfg;
  const m = /^(https?:\/\/[^/]+(?:\/[^?]*)?)\/get\.php\?(.+)$/i.exec(cfg.url.trim());
  if (!m) return cfg;
  const q = Object.fromEntries(m[2].split('&').map((p) => p.split('=').map(decodeURIComponent) as [string, string]));
  return q.username && q.password ? { ...cfg, kind: 'xtream', url: m[1], username: q.username, password: q.password } : cfg;
}

export function createProvider(cfg: ListConfig, assigned: () => Record<string, string> = () => ({})): TvProvider {
  if (cfg.kind === 'm3u') return new M3uProvider(cfg, assigned);
  const p: TvProvider = cfg.kind === 'xtream' ? new XtreamProvider(cfg) : new StalkerProvider(cfg);
  if (cfg.epgUrl) {
    // vlastiti EPG ima prednost, a gdje nema kanala ostaje onaj od pružatelja
    const own = p.epg.bind(p);
    const guide = new XmlGuide(cfg.epgUrl, () => p.channels(), assigned);
    p.guide = guide;
    if (p.archiveSeek) {
      const ownDay = p.epgDay.bind(p);
      p.epgDay = async (ch, a, b) => { const g = await guide.day(ch, a, b).catch(() => []); return g.length ? g : ownDay(ch, a, b); };
    }
    p.epg = async (ch) => { const g = await guide.epg(ch).catch(() => []); return g.length ? g : own(ch); };
  }
  return p;
}
