import { findNodeHandle, Platform, TVEventHandler, unstable_batchedUpdates } from 'react-native';

type Listener = (focused: boolean) => void;
/** Treba li pratiti događaje daljinskog umjesto onFocus/onBlur */
export const REMOTE_FOCUS = Platform.OS === 'android' && Platform.isTV;

const listeners = new Map<number, Listener>();
let current = -1;

function onEvent(e: any) {
  if (e?.eventType !== 'focus' || typeof e.tag !== 'number' || e.tag === current) return;
  const old = current;
  current = e.tag;
  // sve posljedice jednog pomaka crtaju se odjednom, a ne svaka posebno
  unstable_batchedUpdates(() => {
    listeners.get(old)?.(false);
    listeners.get(current)?.(true);
  });
}
if (REMOTE_FOCUS) (TVEventHandler as any).addListener(onEvent);

export function listenFocus(ref: { current: any }, cb: Listener): (() => void) | undefined {
  if (!REMOTE_FOCUS) return undefined;
  const tag = findNodeHandle(ref.current);
  if (tag == null) return undefined;
  listeners.set(tag, cb);
  if (tag === current) cb(true); // fokus je stigao prije nego se gumb prijavio
  return () => { if (listeners.get(tag) === cb) listeners.delete(tag); };
}
