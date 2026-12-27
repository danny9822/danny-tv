export type PowerStatus = { overlay: boolean; adminSupported: boolean; admin: boolean };
const rec = new Map<string, any>();
export type UpdateState = { state: 'idle' | 'download' | 'confirm' | 'error'; progress: number; error: string };
let up: UpdateState = { state: 'idle', progress: 0, error: '' };
let canInstall = false;
let overlay = false;
let admin = false;
export const Power = {
  status: (): PowerStatus => ({ overlay, adminSupported: true, admin }),
  setAutoStart: (_b: boolean, _w: boolean) => undefined,
  openOverlaySettings: () => (overlay = true),
  requestAdmin: () => (admin = true),
  removeAdmin: () => { admin = false; },
  startRecording: (id: string, url: string, _h: Record<string, string>, meta: string, endAt: number) => { rec.set(id, { ...JSON.parse(meta), id, uri: url, size: 2.4e8, active: true, endAt }); },
  stopRecording: (id: string) => { const r = rec.get(id); if (r) { r.active = false; r.stop = Date.now(); } },
  deleteRecording: (id: string) => { rec.delete(id); },
  recordings: () => ({ free: 9.6e9, items: [...rec.values()].map((r) => JSON.stringify(r)) }),
  players: () => [{ id: 'a/b', label: 'VLC', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="orange"/></svg>' }, { id: 'c/d', label: 'Just Player', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="teal"/></svg>' }],
  openPlayer: (id: string, url: string, title: string, _h: Record<string, string>, pos: number) => { (window as any).__ext = { id, url, title, pos }; return true; },
  setAlarm: (at: number, open: boolean, text: string) => { (window as any).__alarm = { at, open, text }; },
  setAudioDelay: (ms: number) => { (window as any).__delay = ms; },
  matchRate: (fps: number) => { (window as any).__rate = fps; return fps; },
  resetRate: () => { (window as any).__rate = 0; },
  screenRate: () => 60,
  rxBytes: () => performance.now() * 1000,
  startShift: (url: string, _h: Record<string, string>) => { (window as any).__shift = true; return url + '?pauza'; },
  shiftState: () => ({ size: 1e6, error: '' }),
  stopShift: () => { (window as any).__shift = false; },
  version: () => '1.0.3',
  canInstall: () => canInstall,
  openInstallSettings: () => (canInstall = true),
  startUpdate: (_u: string) => { up = { state: 'download', progress: 0.42, error: '' }; },
  updateState: () => up,
  startRemote: (_k: string, page: string) => { (window as any).__page = page; return { port: 8089, addresses: ['192.168.1.23'] }; },
  takeRemote: (): string[] => ((window as any).__inbox ?? []).splice(0),
  replyRemote: (id: string, json: string) => { ((window as any).__replies ??= {})[id] = json; },
  stopRemote: () => undefined,
  addListener: (_e: string, cb: () => void) => { const f = (e: KeyboardEvent) => { if (e.key === 'F9') cb(); }; window.addEventListener('keydown', f); return { remove: () => window.removeEventListener('keydown', f) }; },
  sleepNow: () => { (window as any).__slept = true; return admin; },
};
