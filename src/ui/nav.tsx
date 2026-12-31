import React, { createContext, useContext } from 'react';
import type { Meta } from '../lib/addons';
import type { Channel, ListConfig, Playable, TvProvider, VodItem } from '../lib/types';

export type PlayRequest = {
  title: string;
  subtitle?: string;
  poster?: string;
  /** ključ za nastavak gledanja */
  progressKey: string;
  load: () => Promise<Playable & { ytId?: string }>;
  meta?: { type: string; id: string; videoId?: string };
  subtitles?: () => Promise<import('../lib/addons').Subtitle[]>;
  next?: { title: string; go: () => void };
  /** gledanje unatrag: trajanje je poznato, a premotavanje traži novi link od zadane sekunde */
  archive?: { dur: number; loadAt?: (offset: number) => Promise<Playable> };
  /** snimka: bez povijesti */
  local?: boolean;
};
export type Route =
  | { name: 'play'; req: PlayRequest }
  | { name: 'live'; channels: Channel[]; index: number; provider: TvProvider; listId: string }
  | { name: 'vod'; item: VodItem; kind: 'movie' | 'series'; provider: TvProvider; listId: string }
  | { name: 'meta'; type: string; id: string; preview?: Meta }
  | { name: 'streams'; meta: Meta; videoId: string; title: string; like?: import('../lib/addons').Stream }
  | { name: 'catchup'; ch: Channel; provider: TvProvider; listId: string }
  | { name: 'schedule'; ch: Channel; provider: TvProvider; listId: string }
  | { name: 'multi'; ids: string[]; channels: Channel[]; provider: TvProvider; listId: string }
  | { name: 'recordings' }
  | { name: 'remote' }
  | { name: 'radio' }
  | { name: 'addRadio' }
  | { name: 'debrid' }
  | { name: 'addList'; edit?: ListConfig }
  | { name: 'account'; listId: string }
  | { name: 'groups'; listId: string; fresh?: boolean }
  | { name: 'epgPick'; ch: Channel; listId: string; provider: TvProvider }
  | { name: 'addAddon' };
export type Tab = 'tv' | 'vod' | 'discover' | 'radio' | 'search' | 'settings';

export type Nav = { push: (r: Route) => void; replace: (r: Route) => void; back: () => void; goTab: (t: Tab) => void };
export const TAB_NAMES: Record<Tab, string> = { tv: 'TV', vod: 'Videoteka', discover: 'Filmovi', radio: 'Radio', search: 'Traži', settings: 'Postavke' };
export const NavCtx = createContext<Nav>(null as any);
export const useNav = () => useContext(NavCtx);
