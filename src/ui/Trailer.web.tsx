import React from 'react';
import { Text, View } from 'react-native';
export const Trailer = ({ id, style }: { id: string; muted: boolean; interactive?: boolean; style: any; onEnd?: () => void }) => (
  <View style={[style, { backgroundColor: '#23303f', alignItems: 'center', justifyContent: 'center' }]} testID="trailer"><Text style={{ color: '#fff' }}>▶ trailer {id}</Text></View>
);
