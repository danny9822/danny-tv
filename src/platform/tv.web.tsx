// Web verzija služi samo za razvoj i provjeru sučelja: strelice na tipkovnici glume daljinski.
import React from 'react';
import { View, type ViewProps } from 'react-native';

export const isTV = !/phone/.test(location.search);

const InGuide = React.createContext(false);
const data = (d: object) => ({ dataSet: d }) as any;
const targets = new WeakMap<Element, HTMLElement>();
export function FocusGroup({ trap, target, ...p }: ViewProps & { trap?: boolean; target?: any }) {
  const nested = React.useContext(InGuide);
  const own = React.useRef<any>(null);
  React.useEffect(() => { if (own.current) { if (target) targets.set(own.current, target); else targets.delete(own.current); } }, [target]);
  if (trap) return <View {...p} {...data({ trap: '1' })} />;
  if (nested) return <View {...p} />;
  return <InGuide.Provider value={true}><View ref={own} {...p} {...data({ guide: '1' })} /></InGuide.Provider>;
}
export const FocusLayer = ({ on, ...p }: ViewProps & { on: boolean }) => <View {...p} {...data(on ? {} : { blocked: '1' })} />;

/** Dok je preko svega otvoreno pitanje, ekrani ispod ne smiju reagirati na tipke */
export const remoteLock = { n: 0, get on() { return this.n > 0; } };
/** Za svaki prozorčić preko ekrana. Popusti malo kasnije, da tipka koja ga je zatvorila ne stigne do ekrana ispod */
export function useRemoteLock() {
  React.useEffect(() => { remoteLock.n++; return () => { setTimeout(() => { remoteLock.n--; }, 150); }; }, []);
}
const KEYS: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'select' };
const subs = new Set<(k: string, up: boolean) => void>();

const memory = new WeakMap<Element, HTMLElement>();
const usable = (e: Element) => (e.matches('[tabindex="0"],input')) && (e as HTMLElement).offsetWidth > 0 && !(e as any).disabled && e.getAttribute('aria-disabled') !== 'true';
const inside = (root: Element) => (Array.from(root.querySelectorAll('[tabindex="0"],input')) as HTMLElement[]).filter((e) => usable(e) && !e.closest('[data-blocked]'));

/** Isto pravilo kao ReactViewGroup.addFocusables na Androidu: skupina bez fokusa nudi samo sebe. */
function collect(node: Element, own: Element | null | undefined, out: HTMLElement[]) {
  if (node.matches('[data-blocked]')) return;
  if (node.matches('[data-guide]') && node !== own) { if (inside(node).length) out.push(node as HTMLElement); return; }
  if (usable(node)) out.push(node as HTMLElement);
  for (const c of Array.from(node.children)) collect(c, own, out);
}
function enter(e: HTMLElement) {
  if (!e.matches('[data-guide]')) return e.focus();
  const m = targets.get(e) ?? memory.get(e);
  (m?.isConnected && m.offsetWidth ? m : inside(e)[0])?.focus();
}
document.addEventListener('focusin', (e) => { const g = (e.target as HTMLElement).closest('[data-guide]'); if (g) memory.set(g, e.target as HTMLElement); });

function move(dir: string) {
  const cur = document.activeElement as HTMLElement | null;
  const trap = cur?.closest('[data-trap]');
  const all: HTMLElement[] = [];
  collect(trap ?? document.body, cur?.closest('[data-guide]'), all);
  if (!cur || cur === document.body) { if (all[0]) enter(all[0]); return; }
  const a = cur.getBoundingClientRect();
  const acx = a.left + a.width / 2;
  const acy = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const e of all) {
    if (e === cur || e.contains(cur)) continue;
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
  if (best) enter(best);
}
window.addEventListener('keydown', (e) => {
  const k = KEYS[e.key];
  if (!k) return;
  const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
  if (typing && (k === 'left' || k === 'right')) return;
  if (k !== 'select') { e.preventDefault(); move(k); } // kao na Androidu: prvo se pomakne fokus, pa stigne tipka
  if (!remoteLock.on) subs.forEach((f) => f(k, false));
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
