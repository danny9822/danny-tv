import type { Headers } from '../lib/http';
export type Track = { id: number; name: string };
export type EngineKind = 'exo' | 'vlc';
export type Fit = 'contain' | 'cover' | 'fill';
/** Podaci koje player šalje uz napredak; frames je broj prikazanih sličica */
export type VideoStats = { w: number; h: number; fps: number; codec: string; frames: number };
export type Buffer = 'short' | 'normal' | 'long';
export type EngineProps = {
  kind: EngineKind; url: string; headers?: Headers; paused?: boolean; muted?: boolean; fit?: Fit; startAt?: number; live?: boolean; shared?: boolean;
  audioTrack?: number; textTrack?: number;
  onReady?: (d: { duration: number; audio: Track[]; text: Track[] }) => void;
  buffer?: Buffer;
  onTime?: (pos: number, dur: number, stats?: VideoStats) => void;
  onBuffer?: (b: boolean) => void; onError?: (m: string) => void; onEnd?: () => void; style?: any;
};
export type EngineRef = { seek: (sec: number) => void };
