import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import type { EngineProps, EngineRef } from './engine.types';
export const HAS_EXO = true;
export const Engine = forwardRef<EngineRef, EngineProps>((p, ref) => {
  const v = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => ({ seek: (s) => { if (v.current) v.current.currentTime = s; } }));
  React.useEffect(() => { if (p.paused) v.current?.pause(); else void v.current?.play().catch(() => undefined); }, [p.paused, p.url]);
  const { position, ...st } = Array.isArray(p.style) ? Object.assign({}, ...p.style) : p.style ?? {};
  return (
    <video ref={v} src={p.url} muted autoPlay tabIndex={-1} style={{ ...st, position: position ?? 'relative', objectFit: p.fit ?? 'contain', background: '#000' }}
      onLoadedMetadata={() => { if (p.startAt) v.current!.currentTime = p.startAt; p.onReady?.({ duration: v.current!.duration, audio: [{ id: 0, name: 'Zapis 1' }], text: [] }); }}
      onTimeUpdate={() => p.onTime?.(v.current!.currentTime, v.current!.duration)} onWaiting={() => p.onBuffer?.(true)} onPlaying={() => p.onBuffer?.(false)}
      onError={() => p.onError?.('Greška u reprodukciji')} onEnded={p.onEnd} />
  );
});
