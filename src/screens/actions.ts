import { loadAddons, type Addon } from '../lib/addons';
import { createProvider, upgradeM3u } from '../lib/provider';
import { setState } from '../lib/store';
import type { ListConfig } from '../lib/types';
import { clearEpg, dropProvider } from '../ui/hooks';

/** Provjeri prijavu i spremi listu */
export async function connectList(v: Partial<ListConfig> & { kind: ListConfig['kind'] }, editId?: string): Promise<ListConfig> {
  const t = (x?: string) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
  const url = t(v.url);
  if (!['xtream', 'stalker', 'm3u'].includes(v.kind)) throw new Error('Nepoznata vrsta liste.');
  if (!url) throw new Error('Upiši adresu.');
  if (v.kind === 'xtream' && !(t(v.username) && v.password)) throw new Error('Upiši korisničko ime i lozinku.');
  const cfg = upgradeM3u({
    id: editId ?? Date.now().toString(36), kind: v.kind, url,
    name: t(v.name) ?? url.replace(/^https?:\/\//, '').split(/[/:?]/)[0],
    username: t(v.username), password: v.password || undefined, mac: v.kind === 'stalker' ? t(v.mac) : undefined,
    serial: t(v.serial), deviceId: t(v.deviceId), epgUrl: t(v.epgUrl), format: v.format, agent: t(v.agent),
  });
  await createProvider(cfg).connect();
  dropProvider(cfg.id);
  clearEpg();
  setState((s) => (editId ? { lists: s.lists.map((l) => (l.id === editId ? cfg : l)) } : { lists: [...s.lists, cfg], activeList: cfg.id }));
  return cfg;
}

export async function installAddons(url: string): Promise<string[]> {
  const got = await loadAddons(url);
  setState((s) => {
    const next: Addon[] = [...s.addons];
    for (const a of got) {
      const i = next.findIndex((x) => x.url === a.url);
      if (i >= 0) next[i] = a; else next.push(a);
    }
    return { addons: next };
  });
  return got.map((a) => a.manifest.name);
}
