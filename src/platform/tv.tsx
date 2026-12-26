import React from 'react';
import { Platform, TVFocusGuideView, useTVEventHandler, View, type ViewProps } from 'react-native';

export const isTV = Platform.isTV;

/** Grupa koja pamti zadnji fokusirani element (daljinski se vraća na isto mjesto). */
export function FocusGroup({ blocked, trap, ...props }: ViewProps & { blocked?: boolean; trap?: boolean }) {
  if (!isTV) return <View {...props} />;
  return (
    <TVFocusGuideView
      {...props}
      autoFocus={!blocked}
      focusable={!blocked}
      trapFocusUp={trap} trapFocusDown={trap} trapFocusLeft={trap} trapFocusRight={trap}
    />
  );
}

/** Tipke daljinskog. `up` je true kad je tipka otpuštena (Android šalje i pritisak i otpuštanje). */
export function useRemote(handler: (key: string, up: boolean) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  const stable = React.useCallback((e: { eventType: string; eventKeyAction?: number }) => {
    ref.current(e.eventType, e.eventKeyAction === 1);
  }, []);
  useTVEventHandler(stable as any);
}
