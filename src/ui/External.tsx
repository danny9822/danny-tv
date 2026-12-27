import React, { useMemo, useState } from 'react';
import type { Playable } from '../lib/types';
import { Power } from '../platform/power';
import { SidePanel } from './playback';

/** Popis svih playera instaliranih na TV-u; odabranom se preda link, naslov i mjesto do kojeg se došlo */
export function ExternalPanel({ title, load, pos = 0, onLeave, onClose }: { title: string; load: () => Promise<Playable>; pos?: number; onLeave?: () => void; onClose: () => void }) {
  const list = useMemo(() => Power?.players() ?? [], []);
  const [msg, setMsg] = useState<string>();
  const open = async (id: string, label: string) => {
    setMsg(`Otvaram ${label}…`);
    try {
      onLeave?.();
      const p = await load();
      if (!p.url) throw new Error('Ovaj sadržaj nema izravan link.');
      if (!Power!.openPlayer(id, p.url, title, p.headers ?? {}, Math.round(pos * 1000))) throw new Error(`${label} se nije otvorio.`);
      onClose();
    } catch (e: any) { setMsg(e?.message ?? 'Ne mogu dohvatiti link.'); }
  };
  return (
    <SidePanel title="Otvori u playeru" onClose={onClose} groups={[{
      title: msg ?? (list.length ? title : 'Na TV-u nema drugog playera. U trgovini potraži VLC, MX Player ili Just Player.'),
      items: list.length ? list.map((p) => ({ key: p.id, label: p.label, img: p.icon, act: () => void open(p.id, p.label) })) : [{ key: 'x', label: 'Zatvori', act: onClose }],
    }]} />
  );
}
