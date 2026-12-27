import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import Video, { SelectedTrackType, type VideoRef } from 'react-native-video';
// @ts-ignore izravno player, bez starih ikona i kontrola koje paket nudi uz njega
import VLCPlayer from 'react-native-vlc-media-player/VLCPlayer';
import type { EngineProps, EngineRef, Track, VideoStats } from './engine.types';

export const HAS_EXO = Platform.OS === 'android';

const stats = (d: any): VideoStats | undefined => (d.vw > 0 || d.vframes > 0 ? { w: d.vw ?? 0, h: d.vh ?? 0, fps: d.vfps > 0 ? d.vfps : 0, codec: d.vcodec ?? '', frames: d.vframes ?? 0 } : undefined);
const EXO_LIVE = {
  short: { minBufferMs: 3000, maxBufferMs: 15000, bufferForPlaybackMs: 500, bufferForPlaybackAfterRebufferMs: 1500 },
  normal: { minBufferMs: 8000, maxBufferMs: 30000, bufferForPlaybackMs: 1200, bufferForPlaybackAfterRebufferMs: 3000 },
  long: { minBufferMs: 25000, maxBufferMs: 60000, bufferForPlaybackMs: 5000, bufferForPlaybackAfterRebufferMs: 8000 },
};
const VLC_LIVE = { short: 600, normal: 1500, long: 5000 };

export const Engine = forwardRef<EngineRef, EngineProps>((p, ref) =>
  HAS_EXO && p.kind === 'exo' ? <Exo {...p} ref={ref} /> : <Vlc {...p} ref={ref} />);

const Exo = forwardRef<EngineRef, EngineProps>((p, ref) => {
  const v = useRef<VideoRef>(null);
  useImperativeHandle(ref, () => ({ seek: (s) => v.current?.seek(s) }));
  const hdr = JSON.stringify(p.headers ?? {});
  const source = useMemo(() => ({
    uri: p.url,
    headers: JSON.parse(hdr),
    ...(p.startAt ? { startPosition: Math.floor(p.startAt * 1000) } : {}),
    ...(/\.m3u8(\?|$)/i.test(p.url) ? { type: 'm3u8' } : /\.mpd(\?|$)/i.test(p.url) ? { type: 'mpd' } : {}),
    bufferConfig: p.live
      ? EXO_LIVE[p.buffer ?? 'normal']
      : { minBufferMs: 20000, maxBufferMs: 60000, bufferForPlaybackMs: 2000, bufferForPlaybackAfterRebufferMs: 4000 },
  }), [p.url, hdr, p.live, p.buffer]);
  const dur = useRef(0);
  const name = (t: any, i: number) => [t.language && t.language !== 'und' ? t.language : '', t.title].filter(Boolean).join(' · ') || `Zapis ${i + 1}`;
  const audio = useRef<Track[]>([]);
  const text = useRef<Track[]>([]);
  const report = () => p.onReady?.({ duration: dur.current, audio: audio.current, text: text.current });
  return (
    <Video
      ref={v}
      source={source}
      style={p.style}
      paused={p.paused}
      muted={p.muted}
      resizeMode={p.fit === 'fill' ? 'stretch' : p.fit ?? 'contain'}
      controls={false}
      disableFocus={!!p.shared}
      focusable={false}
      progressUpdateInterval={500}
      selectedAudioTrack={p.audioTrack === undefined ? undefined : { type: SelectedTrackType.INDEX, value: p.audioTrack }}
      selectedTextTrack={p.textTrack === undefined || p.textTrack < 0 ? { type: SelectedTrackType.DISABLED } : { type: SelectedTrackType.INDEX, value: p.textTrack }}
      onLoad={(d) => {
        dur.current = Number.isFinite(d.duration) ? d.duration : 0;
        audio.current = (d.audioTracks ?? []).map((t, i) => ({ id: t.index ?? i, name: name(t, i) }));
        text.current = (d.textTracks ?? []).map((t, i) => ({ id: t.index ?? i, name: name(t, i) }));
        report();
      }}
      onAudioTracks={(d) => { audio.current = d.audioTracks.map((t, i) => ({ id: t.index ?? i, name: name(t, i) })); report(); }}
      onTextTracks={(d) => { text.current = d.textTracks.map((t, i) => ({ id: t.index ?? i, name: name(t, i) })); report(); }}
      onProgress={(d) => p.onTime?.(d.currentTime, dur.current, stats(d))}
      onBuffer={(d) => p.onBuffer?.(d.isBuffering)}
      onError={(e) => p.onError?.(e?.error?.errorString ?? 'Greška u reprodukciji')}
      onEnd={p.onEnd}
    />
  );
});

const Vlc = forwardRef<EngineRef, EngineProps>((p, ref) => {
  const v = useRef<any>(null);
  const dur = useRef(0);
  const started = useRef(false);
  useImperativeHandle(ref, () => ({
    seek: (s) => { if (dur.current > 0) v.current?.seek(Math.min(0.999, Math.max(0, s / dur.current))); },
  }));
  const hdr = JSON.stringify(p.headers ?? {});
  const source = useMemo(() => {
    const h = JSON.parse(hdr);
    const o = [`--network-caching=${p.live ? VLC_LIVE[p.buffer ?? 'normal'] : 3000}`];
    if (h['User-Agent']) o.push(`--http-user-agent=${h['User-Agent']}`);
    if (h.Referer) o.push(`--http-referrer=${h.Referer}`);
    // Paket na Androidu zbog buga preskače zadnju opciju, zato je zadnja ponovljena.
    o.push(o[0]);
    return { uri: p.url, initType: 2 as const, initOptions: o };
  }, [p.url, hdr, p.live]);
  return (
    <View style={[p.style, { overflow: 'hidden', backgroundColor: '#000' }]} pointerEvents="none">
      <VLCPlayer
        ref={v}
        key={p.url}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        source={source}
        paused={!!p.paused}
        muted={!!p.muted}
        autoplay
        autoAspectRatio={p.fit === 'fill'}
        resizeMode={p.fit ?? 'contain'}
        {...(p.audioTrack !== undefined ? { audioTrack: p.audioTrack } : {})}
        {...(p.textTrack !== undefined ? { textTrack: p.textTrack } : {})}
        onLoad={(d: any) => {
          if (d.duration > 0) dur.current = d.duration / 1000;
          const map = (l: any[]) => (l ?? []).filter((t) => t.id >= 0).map((t) => ({ id: t.id, name: t.name }));
          p.onReady?.({ duration: dur.current, audio: map(d.audioTracks), text: map(d.textTracks) });
        }}
        onProgress={(d: any) => {
          if (d.duration > 0) dur.current = d.duration / 1000;
          if (!started.current && dur.current > 0) {
            started.current = true;
            if (p.startAt) v.current?.seek(p.startAt / dur.current);
          }
          p.onBuffer?.(false);
          p.onTime?.(d.currentTime / 1000, dur.current, stats(d));
        }}
        onBuffering={() => p.onBuffer?.(true)}
        onPlaying={() => p.onBuffer?.(false)}
        onError={() => p.onError?.('VLC ne može otvoriti ovaj stream')}
        onEnd={p.onEnd}
      />
    </View>
  );
});
