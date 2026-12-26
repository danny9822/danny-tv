import React from 'react';
import { StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { T } from './theme';

/** Tekst koji poštuje veličinu slova iz postavki */
export function Text({ style, ...p }: TextProps) {
  const st = StyleSheet.flatten(style);
  if (T.scale === 1 || !st?.fontSize) return <RNText {...p} style={st} />;
  return <RNText {...p} style={{ ...st, fontSize: st.fontSize * T.scale, ...(st.lineHeight ? { lineHeight: st.lineHeight * T.scale } : {}) }} />;
}
