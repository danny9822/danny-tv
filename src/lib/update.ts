import { getJson } from './http';

export type Release = { version: string; notes: string; url: string; size: number };
export const newer = (a: string, b: string) => {
  const p = (v: string) => v.replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export async function latestRelease(repo: string, api = 'https://api.github.com', host = 'https://github.com'): Promise<Release> {
  const r = await getJson(`${api}/repos/${repo}/releases/latest`, { Accept: 'application/vnd.github+json', 'User-Agent': 'DannyTV' }, 20000);
  const a = (r?.assets ?? []).find((x: any) => x.name === 'DannyTV.apk');
  const url = String(a?.browser_download_url ?? '');
  // prihvaćamo samo datoteku iz svog repozitorija
  if (!url.toLowerCase().startsWith(`${host}/${repo}/`.toLowerCase())) throw new Error('U zadnjem izdanju nema aplikacije.');
  return { version: String(r.tag_name).replace(/^v/, ''), notes: String(r.body ?? '').trim(), url, size: Number(a.size) || 0 };
}
