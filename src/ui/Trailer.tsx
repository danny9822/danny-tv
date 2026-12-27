import React, { useEffect, useMemo, useRef } from 'react';
import { Animated } from 'react-native';
import { WebView } from 'react-native-webview';
import { FocusLayer } from '../platform/tv';
import { TRAILER_ORIGIN, trailerHtml } from './trailerHtml';

/** Bez id-a miruje sakriven. Sljedeći video pušta u istom pregledniku jer je njegovo otvaranje najsporiji dio. */
export function Trailer({ id, muted, interactive, style, onEnd }: { id?: string; muted: boolean; interactive?: boolean; style: any; onEnd?: () => void }) {
  const o = useRef(new Animated.Value(interactive ? 1 : 0)).current;
  const web = useRef<WebView>(null);
  const first = useRef(id).current ?? id ?? '';
  const now = useRef(id); now.current = id;
  const source = useMemo(() => ({ html: trailerHtml(first, muted, !!interactive), baseUrl: TRAILER_ORIGIN }), [muted, interactive]);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    o.setValue(0);
    web.current?.injectJavaScript(`window.show&&window.show(${JSON.stringify(id ?? '')});true`);
  }, [id]);
  return (
    <Animated.View style={[style, { opacity: o }]} pointerEvents={interactive ? 'auto' : 'none'}>
      <FocusLayer on={!!interactive} style={{ flex: 1 }}>
        <WebView
          ref={web}
          source={source}
          style={{ flex: 1, backgroundColor: '#000' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          focusable={!!interactive}
          onLoadEnd={() => { if (now.current !== first) web.current?.injectJavaScript(`window.show&&window.show(${JSON.stringify(now.current ?? '')});true`); }}
          onMessage={(e) => {
            const [m, which] = e.nativeEvent.data.split(' ');
            if (!interactive && which !== now.current) return; // zakašnjela poruka prethodnog videa
            if (m === 'playing') Animated.timing(o, { toValue: 1, duration: 500, useNativeDriver: true }).start();
            else { if (!interactive) o.setValue(0); onEnd?.(); }
          }}
        />
      </FocusLayer>
    </Animated.View>
  );
}
