// Web verzija služi samo za razvoj i provjeru sučelja: strelice na tipkovnici glume daljinski.
import React from 'react';
import { View, type ViewProps } from 'react-native';

export const isTV = !/phone/.test(location.search);

export const FocusGroup = ({ blocked, trap, ...p }: ViewProps & { blocked?: boolean; trap?: boolean }) => (
  <View {...p} {...({ dataSet: { ...(blocked ? { blocked: '1' } : {}), ...(trap ? { trap: '1' } : {}) } } as any)} />
);

const KEYS: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'select' };
const subs = new Set<(k: string, up: boolean) => void>();

function move(dir: string) {
  const cur = document.activeElement as HTMLElement | null;
  const traps = document.querySelectorAll('[data-trap]');
  const root: ParentNode = traps.length ? traps[traps.length - 1] : document;
  const all = ((Array.from(root.querySelectorAll('[tabindex="0"],input')) as HTMLElement[])).filter((e) => e.offsetParent && !e.closest('[data-blocked]') && getComputedStyle(e).visibility !== 'hidden');
  if (!cur || cur === document.body || !all.includes(cur)) return all[0]?.focus();
  const a = cur.getBoundingClientRect();
  const acx = a.left + a.width / 2;
  const acy = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const e of all) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect();
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    const h = dir === 'left' || dir === 'right';
    const ahead = dir === 'left' ? a.left - b.right : dir === 'right' ? b.left - a.right : dir === 'up' ? a.top - b.bottom : b.top - a.bottom;
    if (ahead < -8) continue;
    const overlap = h ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const side = overlap > 0 ? 0 : h ? Math.abs(cy - acy) : Math.abs(cx - acx);
    const s = Math.max(ahead, 0) + side * 3 + (h ? Math.abs(cy - acy) : Math.abs(cx - acx)) * 0.05;
    if (s < score) { score = s; best = e; }
  }
  best?.focus();
}
window.addEventListener('keydown', (e) => {
  const k = KEYS[e.key];
  if (!k) return;
  const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
  if (typing && (k === 'left' || k === 'right')) return;
  subs.forEach((f) => f(k, false));
  if (k !== 'select') { e.preventDefault(); move(k); }
});
export function useRemote(handler: (key: string, up: boolean) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    const f = (k: string, up: boolean) => ref.current(k, up);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
}
