import { requireOptionalNativeModule } from 'expo';

export type PowerStatus = { overlay: boolean; adminSupported: boolean; admin: boolean };
export type UpdateState = { state: 'idle' | 'download' | 'confirm' | 'error'; progress: number; error: string };
export type RadioEvent = { id?: string; state?: 'load' | 'play' | 'pause' | 'error' | 'off'; title?: string; error?: string; slept?: boolean; step?: number };
type Native = {
  radioPlay(id: string, name: string, urls: string[], hls: boolean, country: string): void;
  radioPause(pause: boolean): void;
  radioStop(): void;
  /** ms, 0 = bez timera */
  radioSleep(at: number): void;
  /** zatamni ekran koliko TV dopušta */
  dim(on: boolean): void;
  addListener(event: 'radio', cb: (e: RadioEvent) => void): { remove(): void };
  status(): PowerStatus;
  setAutoStart(boot: boolean, wake: boolean): void;
  openOverlaySettings(): boolean;
  requestAdmin(): boolean;
  removeAdmin(): void;
  addListener(event: 'longBack', cb: () => void): { remove(): void };
  sleepNow(): boolean;
  focusTag(tag: number): Promise<string>;
  players(): { id: string; label: string; icon: string }[];
  openPlayer(id: string, url: string, title: string, headers: Record<string, string>, positionMs: number): boolean;
  setAlarm(at: number, open: boolean, text: string): void;
  setAudioDelay(ms: number): void;
  matchRate(fps: number): number;
  resetRate(): void;
  screenRate(): number;
  rxBytes(): number;
  startShift(url: string, headers: Record<string, string>): string;
  shiftState(): { size: number; error: string };
  stopShift(): void;
  version(): string;
  canInstall(): boolean;
  openInstallSettings(): boolean;
  startUpdate(url: string): void;
  updateState(): UpdateState;
  startRemote(key: string, page: string): { port: number; addresses: string[] };
  takeRemote(): string[];
  replyRemote(id: string, json: string): void;
  stopRemote(): void;
  startRecording(id: string, url: string, headers: Record<string, string>, meta: string, endAt: number): void;
  stopRecording(id: string): void;
  deleteRecording(id: string): void;
  recordings(): { free: number; items: string[] };
};
/** Postoji samo na Androidu; iOS aplikaciji ne dopušta ni samopokretanje ni gašenje ekrana. */
export const Power = requireOptionalNativeModule<Native>('TvPower');
