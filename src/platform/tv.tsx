import React, { createContext, useContext } from 'react';
import { Platform, TVFocusGuideView, useTVEventHandler, View, type ViewProps } from 'react-native';

export const isTV = Platform.isTV;

const InGuide = createContext(false);
const NONE: any[] = [];

/**
 * Skupina gumba koja pamti zadnji odabrani (daljinski se vraća na isto mjesto).
 * S target se uvijek ulazi na taj gumb, npr. na trenutačno odabranu grupu.
 * Na Androidu se takve skupine NE SMIJU gnijezditi: vanjska tada sakrije sve ostalo i strelice prestanu raditi.
 * Zato unutarnja skupina automatski postaje običan okvir, a za cijele ekrane služi FocusLayer.
 */
export function FocusGroup({ trap, target, ...props }: ViewProps & { trap?: boolean; target?: any }) {
  const nested = useContext(InGuide);
  if (!isTV) return <View {...props} />;
  if (trap) return <TVFocusGuideView {...props} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight />;
  if (nested) return <View {...props} />;
  return <InGuide.Provider value={true}><TVFocusGuideView {...props} autoFocus destinations={target ? [target] : NONE} /></InGuide.Provider>;
}

/**
 * Cijeli ekran ili sloj; kad nije aktivan, daljinski ne može ući u njega.
 * Namjerno nije TVFocusGuideView: on kod focusable={false} potajno uključi autoFocus, pa se pri vraćanju
 * na ekran bez odabranog elementa cijela aplikacija sruši (NullPointerException u getFirstFocusableView).
 */
export function FocusLayer({ on, ...props }: ViewProps & { on: boolean }) {
  if (!isTV) return <View {...props} />;
  return <View {...props} collapsable={false} {...({ tvFocusable: on } as any)} />;
}

/** Dok je preko svega otvoreno pitanje, ekrani ispod ne smiju reagirati na tipke */
export const remoteLock = { n: 0, get on() { return this.n > 0; } };
/** Za svaki prozorčić preko ekrana. Popusti malo kasnije, da tipka koja ga je zatvorila ne stigne do ekrana ispod */
export function useRemoteLock() {
  React.useEffect(() => { remoteLock.n++; return () => { setTimeout(() => { remoteLock.n--; }, 150); }; }, []);
}

/**
 * Tipke daljinskog. Android TV običnu tipku javi tek kad se pusti (action 1), a dugi pritisak
 * javi dvaput: na početku i na kraju. `up` je true samo za kraj dugog pritiska.
 */
export function useRemote(handler: (key: string, up: boolean) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  const stable = React.useCallback((e: { eventType: string; eventKeyAction?: number }) => {
    if (e.eventType === 'focus' || e.eventType === 'blur') return; // to nisu tipke
    const long = e.eventType.startsWith('long');
    if (!long && e.eventKeyAction === 0) return;
    if (remoteLock.on) return;
    ref.current(e.eventType, long && e.eventKeyAction === 1);
  }, []);
  useTVEventHandler(stable as any);
}
