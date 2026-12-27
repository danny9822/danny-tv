import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createProvider } from '../lib/provider';
import type { Channel, ListConfig, Programme, TvProvider } from '../lib/types';
import { getState, useStore } from '../lib/store';
import { useSession } from '../lib/session';
import type { Access } from '../lib/visibility';
import { isTV } from '../platform/tv';

export function useAsync<T>(fn: () => Promise<T>, deps: any[]) {
  const [st, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    set({ loading: true });
    fn().then((data) => on && set({ data, loading: false }), (e) => on && set({ error: e?.message ?? String(e), loading: false }));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...st, retry: useCallback(() => setN((x) => x + 1), []) };
}

const providers = new Map<string, { cfg: ListConfig; p: TvProvider }>();
export function providerFor(cfg: ListConfig): TvProvider {
  const c = providers.get(cfg.id);
  if (c && c.cfg === cfg) return c.p;
  const p = createProvider(cfg, () => getState().listPrefs[cfg.id]?.epgMap ?? {});
  providers.set(cfg.id, { cfg, p });
  return p;
}
export const dropProvider = (id: string) => providers.delete(id);

export function useActiveList() {
  const lists = useStore((s) => s.lists);
  const active = useStore((s) => s.activeList);
  const cfg = lists.find((l) => l.id === active) ?? lists[0];
  return { cfg, provider: cfg ? providerFor(cfg) : undefined };
}

// EPG: dohvat samo za vidljive kanale, najviše 3 istovremeno, pamti se 10 minuta
type Entry = { at: number; data: Programme[] };
const cache = new Map<string, Entry>();
const queue: (() => Promise<void>)[] = [];
let running = 0;
function pump() {
  while (running < 3 && queue.length) {
    running++;
    queue.pop()!().finally(() => { running--; pump(); }); // zadnji zatraženi prvi
  }
}
export function useEpg(listId: string, provider: TvProvider, ch?: Channel): Programme[] | undefined {
  const key = ch ? `${listId}|${ch.id}` : '';
  const [, tick] = useState(0);
  const on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  useEffect(() => {
    if (!ch) return;
    const c = cache.get(key);
    if (c && Date.now() - c.at < 600e3) return;
    let live = true;
    const t = setTimeout(() => {
      if (queue.length > 40) queue.splice(0, queue.length - 40);
      queue.push(async () => {
        if (!live) return;
        const data = await provider.epg(ch).catch(() => []);
        if (cache.size > 3000) cache.clear();
        cache.set(key, { at: Date.now(), data });
        if (on.current) tick((x) => x + 1);
      });
      pump();
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [key]);
  const raw = cache.get(key)?.data;
  const off = useStore((s) => s.settings.epgOffset) * 3600e3;
  return useMemo(() => (raw && off ? raw.map((p) => ({ ...p, start: p.start + off, stop: p.stop + off })) : raw), [raw, off]);
}
export function clearEpg() {
  cache.clear();
  queue.length = 0;
  providers.forEach((x) => x.p.guide?.reload());
}

/** Je li roditeljska zaštita trenutačno na snazi */
export function useAccess(): Access {
  const pin = useStore((s) => !!s.pin);
  const adult = useStore((s) => s.settings.lockAdult);
  const open = useSession((s) => s.unlockedUntil > Date.now());
  return useMemo(() => ({ on: pin && !open, adult }), [pin, open, adult]);
}
export const nowPlaying = (p?: Programme[], t = Date.now()) => p?.find((x) => x.start <= t && x.stop > t);

export function useNow(ms = 30000) {
  const [t, set] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => set(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return t;
}

/**
 * Listanje redova na TV-u: odabrani red uvijek dođe na vrh popisa. Popis pomiče aplikacija, a ne Android,
 * jer on pomiče samo onoliko koliko misli da treba pa zna zakasniti za jedan red.
 */
export function useRowScroll() {
  const list = useRef<any>(null);
  const at = useRef(0);
  const toRow = useCallback((index: number) => {
    if (!isTV || at.current === index) return;
    at.current = index;
    list.current?.scrollToIndex({ index, animated: true, viewPosition: 0 });
  }, []);
  const again = useCallback((e: { index: number }) => {
    setTimeout(() => { if (at.current === e.index) list.current?.scrollToIndex({ index: e.index, animated: true }); }, 120);
  }, []);
  return { toRow, listProps: { ref: list, scrollEnabled: !isTV, onScrollToIndexFailed: again } };
}
