import React, { useEffect, useMemo, useRef } from 'react';
import { Animated } from 'react-native';
import { WebView } from 'react-native-webview';
import { FocusGroup } from '../platform/tv';
import { TRAILER_ORIGIN, trailerHtml } from './trailerHtml';

export function Trailer({ id, muted, interactive, style, onEnd }: { id: string; muted: boolean; interactive?: boolean; style: any; onEnd?: () => void }) {
  const o = useRef(new Animated.Value(interactive ? 1 : 0)).current;
  const source = useMemo(() => ({ html: trailerHtml(id, muted, !!interactive), baseUrl: TRAILER_ORIGIN }), [id, muted, interactive]);
  useEffect(() => { o.setValue(interactive ? 1 : 0); }, [id]);
  return (
    <Animated.View style={[style, { opacity: o }]} pointerEvents={interactive ? 'auto' : 'none'}>
      <FocusGroup blocked={!interactive} style={{ flex: 1 }}>
        <WebView
          source={source}
          style={{ flex: 1, backgroundColor: '#000' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          focusable={!!interactive}
          onMessage={(e) => {
            const m = e.nativeEvent.data;
            if (m === 'playing') Animated.timing(o, { toValue: 1, duration: 500, useNativeDriver: true }).start();
            else { if (!interactive) o.setValue(0); onEnd?.(); }
          }}
        />
      </FocusGroup>
    </Animated.View>
  );
}
