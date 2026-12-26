import { Dimensions, useWindowDimensions } from 'react-native';
import { isTV } from '../platform/tv';

export const C = {
  bg: '#0C0E12',
  panel: '#14171D',
  raised: '#1D2129',
  line: '#2A2F39',
  text: '#ECEEF2',
  dim: '#A0A7B4',
  faint: '#757D8C',
  ember: '#FF8A3C',
  emberDim: '#5A3218',
  focus: '#F4F1EA',
  onFocus: '#14161A',
  bad: '#FF6B6B',
  good: '#6FD08C',
};
export const ACCENTS: Record<string, { name: string; c: string; d: string }> = {
  orange: { name: 'Narančasta', c: '#FF8A3C', d: '#5A3218' },
  blue: { name: 'Plava', c: '#5AA9FF', d: '#1C3A5C' },
  green: { name: 'Zelena', c: '#5FD08A', d: '#1C4A2F' },
  red: { name: 'Crvena', c: '#FF6B6B', d: '#5A2323' },
  yellow: { name: 'Žuta', c: '#F5C84B', d: '#51420F' },
  violet: { name: 'Ljubičasta', c: '#B493FF', d: '#3C2D63' },
};
export const THEMES: Record<string, { name: string; bg: string; panel: string; raised: string; line: string }> = {
  dark: { name: 'Tamna', bg: '#0C0E12', panel: '#14171D', raised: '#1D2129', line: '#2A2F39' },
  black: { name: 'Crna (OLED)', bg: '#000000', panel: '#0D0E10', raised: '#191B1F', line: '#2B2E33' },
  navy: { name: 'Tamnoplava', bg: '#0A1220', panel: '#101B2E', raised: '#19283F', line: '#263853' },
  grey: { name: 'Siva', bg: '#1B1D21', panel: '#25282D', raised: '#31353C', line: '#434851' },
};
export const T = { scale: 1 };
export function applyTheme(s: { accent: string; theme: string; textScale: number }) {
  const a = ACCENTS[s.accent] ?? ACCENTS.orange;
  const { name, ...t } = THEMES[s.theme] ?? THEMES.dark;
  Object.assign(C, t, { ember: a.c, emberDim: a.d });
  T.scale = s.textScale;
}
export const alpha = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
export const useLayout = () => {
  const { width, height } = useWindowDimensions();
  return { width, height, phone: !isTV && Math.min(width, height) < 600 && width < 700, touch: !isTV };
};
export const screen = () => Dimensions.get('window');
export const time = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const clock = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const ss = String(v % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
export const bytes = (n?: number) => (n ? (n > 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(n / 1e6)} MB`) : '');
