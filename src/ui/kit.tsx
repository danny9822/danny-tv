import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Image, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewProps, type TextInputProps, type ViewStyle } from 'react-native';
import { Text } from './Text';
import build from '../build.json';
import { getState } from '../lib/store';
import { REMOTE_FOCUS } from '../platform/focusEvents';
import { anywhere, focusView, useFocusEvents, useFocusMemory } from '../platform/focus';
import { FocusGroup, isTV } from '../platform/tv';
import { useBack } from './back';
import { C } from './theme';

export type IconName = React.ComponentProps<typeof MaterialIcons>['name'];
export const Icon = ({ name, size = 18, color = C.text }: { name: IconName; size?: number; color?: string }) => <MaterialIcons name={name} size={size} color={color} />;

/** Redovi u ScrollViewu: na TV-u aplikacija sama dovede odabrani red na vidljivo mjesto */
const ScrollCtx = createContext<React.RefObject<any> | null>(null);
const RowCtx = createContext<(() => void) | null>(null);
export function RowScroll({ children, ...p }: ScrollViewProps) {
  const ref = useRef<any>(null);
  return <ScrollCtx.Provider value={ref}><ScrollView {...p} ref={ref} scrollEnabled={!isTV}>{children}</ScrollView></ScrollCtx.Provider>;
}
/** top: red pripada vrhu stranice */
export function RowBox({ top, children, style }: { top?: boolean; children: React.ReactNode; style?: ViewStyle }) {
  const sc = useContext(ScrollCtx);
  const y = useRef(0);
  const show = useCallback(() => { if (isTV) sc?.current?.scrollTo({ y: top ? 0 : Math.max(0, y.current - 16), animated: true }); }, [top]);
  return <View style={style} onLayout={(e) => { y.current = e.nativeEvent.layout.y; }}><RowCtx.Provider value={show}>{children}</RowCtx.Provider></View>;
}

type PressProps = {
  onPress?: () => void; onLongPress?: () => void; onFocus?: () => void; onBlur?: () => void; autoFocus?: boolean; disabled?: boolean; label?: string; viewRef?: (el: any) => void;
  style?: ViewStyle | ((focused: boolean) => any); children?: React.ReactNode | ((focused: boolean) => React.ReactNode);
};
export function Press({ onPress, onLongPress, onFocus, onBlur, autoFocus, disabled, label, viewRef, style, children }: PressProps) {
  const [f, setF] = useState(false);
  const mem = useFocusMemory();
  const showRow = useContext(RowCtx);
  const ref = useRef<any>(null);
  useEffect(() => { if (autoFocus) mem.preferred = ref; }, [autoFocus]);
  const attach = useCallback((el: any) => { ref.current = el; viewRef?.(el); if (el && autoFocus && !isNative) focusOnMount(el); }, [autoFocus, viewRef]);
  const change = (on: boolean) => {
    setF(on);
    if (!on) return onBlur?.();
    if ((build as any).debug) void fetch(`${(build as any).debug}/fokus?l=${encodeURIComponent(label ?? '')}&t=${Date.now()}`).catch(() => undefined);
    if ((build as any).debug) setTimeout(() => ref.current?.measureInWindow?.((_x: number, y: number, _w: number, h: number) => void fetch(`${(build as any).debug}/mjesto?y=${Math.round(y)}&h=${Math.round(h)}`).catch(() => undefined)), 750);
    mem.last = ref; anywhere.last = ref;
    showRow?.();
    onFocus?.();
  };
  useFocusEvents(ref, change);
  return (
    <Pressable
      ref={attach}
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      focusable={!disabled}
      {...({ hasTVPreferredFocus: autoFocus, ...(autoFocus && !isNative ? { autoFocus: true } : {}) } as any)}
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={REMOTE_FOCUS ? undefined : () => change(true)}
      onBlur={REMOTE_FOCUS ? undefined : () => change(false)}
      style={({ pressed }) => [{ outlineWidth: 0 } as any, typeof style === 'function' ? style(f && isTV) : style, pressed && { opacity: 0.75 }]}
    >
      {typeof children === 'function' ? children(f && isTV) : children}
    </Pressable>
  );
}
const isNative = typeof document === 'undefined';
const focused = new WeakSet<object>();
const focusOnMount = (el: any) => {
  if (el?.focus && !focused.has(el)) { focused.add(el); setTimeout(() => el.focus(), 30); }
};

export function Button({ title, icon, onPress, onLongPress, onFocus, autoFocus, primary, active, disabled, small }: {
  title?: string; icon?: IconName; onPress?: () => void; onLongPress?: () => void; onFocus?: () => void; autoFocus?: boolean; primary?: boolean; active?: boolean; disabled?: boolean; small?: boolean;
}) {
  return (
    <Press onPress={onPress} onLongPress={onLongPress} onFocus={onFocus} autoFocus={autoFocus} disabled={disabled} label={title || icon}
      style={(f) => [s.btn, small && s.btnSmall, primary && { backgroundColor: C.ember }, active && { backgroundColor: C.emberDim }, f && s.focused, disabled && { opacity: 0.4 }]}>
      {(f) => {
        const color = f || primary ? C.onFocus : C.text;
        return (
          <>
            {icon ? <Icon name={icon} size={small ? 15 : 18} color={color} /> : null}
            {title ? <Text numberOfLines={1} style={[s.btnText, small && { fontSize: 12 }, { color }]}>{title}</Text> : null}
          </>
        );
      }}
    </Press>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; open?: boolean };
/**
 * Android TV na polje za unos strelicama uopće ne dođe (React Native fokus prima samo iz koda), pa je na TV-u polje
 * obični gumb: OK otvori unos s tipkovnicom, a zatvaranje tipkovnice vrati fokus na gumb.
 */
function TvField({ label, hint, open, ...p }: FieldProps) {
  const [on, setOn] = useState(false);
  const live = useRef(false);
  const btn = useRef<any>(null);
  const hold = useCallback((el: any) => { btn.current = el; }, []);
  const input = useRef<TextInput>(null);
  const start = () => { live.current = true; setOn(true); };
  const close = useCallback(() => {
    if (!live.current) return;
    live.current = false;
    focusView(btn);
    setTimeout(() => { if (!live.current) setOn(false); }, 250);
  }, []);
  useEffect(() => { if (!open) return; const t = setTimeout(start, 350); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => input.current?.focus(), 80);
    const sub = Keyboard.addListener('keyboardDidHide', close);
    return () => { clearTimeout(t); sub.remove(); };
  }, [on]);
  useBack(() => { if (!live.current) return false; close(); return true; }, on);
  const text = p.secureTextEntry ? '•'.repeat(p.value?.length ?? 0) : p.value;
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: C.dim, fontSize: 12, marginBottom: 4 }}>{label}</Text>
      <View>
        <Press viewRef={hold} label={label} onPress={start} style={(f) => [s.input, { justifyContent: 'center' }, f && { borderColor: C.focus, backgroundColor: C.raised }]}>
          <Text numberOfLines={1} style={{ color: text ? C.text : C.faint, fontSize: 15 }}>{text || p.placeholder || 'Pritisni OK za unos'}</Text>
        </Press>
        {on ? <TextInput ref={input} {...p} accessibilityLabel={label} placeholderTextColor={C.faint} autoCapitalize="none" autoCorrect={false} spellCheck={false} blurOnSubmit={false}
          onSubmitEditing={(e) => { p.onSubmitEditing?.(e); close(); }}
          onBlur={() => { live.current = false; setOn(false); }}
          style={[s.input, StyleSheet.absoluteFill, { borderColor: C.focus, backgroundColor: C.raised }]} /> : null}
      </View>
      {hint ? <Text style={{ color: C.faint, fontSize: 11, marginTop: 3 }}>{hint}</Text> : null}
    </View>
  );
}
export const Field = (p: FieldProps) => (REMOTE_FOCUS ? <TvField {...p} /> : <PlainField {...p} />);
function PlainField({ label, hint, open, ...p }: FieldProps) {
  const [f, setF] = useState(false);
  const showRow = useContext(RowCtx);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: C.dim, fontSize: 12, marginBottom: 4 }}>{label}</Text>
      <TextInput
        {...p}
        autoFocus={open || p.autoFocus}
        accessibilityLabel={label}
        placeholderTextColor={C.faint}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        onFocus={() => { setF(true); showRow?.(); }}
        onBlur={() => setF(false)}
        style={[s.input, f && { borderColor: C.focus, backgroundColor: C.raised }]}
      />
      {hint ? <Text style={{ color: C.faint, fontSize: 11, marginTop: 3 }}>{hint}</Text> : null}
    </View>
  );
}

export const Loading = ({ text }: { text?: string }) => (
  <View style={s.center}>
    <ActivityIndicator color={C.ember} />
    {text ? <Text style={{ color: C.dim, marginTop: 10, fontSize: 13 }}>{text}</Text> : null}
  </View>
);
export const Empty = ({ icon = 'info-outline', title, text, children }: { icon?: IconName; title: string; text?: string; children?: React.ReactNode }) => (
  <View style={[s.center, { padding: 24 }]}>
    <Icon name={icon} size={34} color={C.faint} />
    <Text style={{ color: C.text, fontSize: 17, fontWeight: '600', marginTop: 10, textAlign: 'center' }}>{title}</Text>
    {text ? <Text style={{ color: C.dim, fontSize: 13, marginTop: 6, textAlign: 'center', maxWidth: 420, lineHeight: 19 }}>{text}</Text> : null}
    {children ? <View style={{ marginTop: 16, flexDirection: 'row', gap: 10 }}>{children}</View> : null}
  </View>
);

export function Pic({ uri, style, name, fit = 'cover' }: { uri?: string; style: any; name?: string; fit?: 'cover' | 'contain' }) {
  const [bad, setBad] = useState<string>();
  if (!uri || bad === uri) {
    return (
      <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: C.raised, padding: 4 }]}>
        <Text numberOfLines={3} style={{ color: C.dim, fontSize: 11, textAlign: 'center' }}>{name}</Text>
      </View>
    );
  }
  // resize: velika slika se odmah učita u veličini u kojoj se prikazuje, pa listanje ne zapinje
  return <Image source={{ uri }} onError={() => setBad(uri)} resizeMode={fit} resizeMethod="resize" fadeDuration={fit === 'contain' ? 0 : 180} style={style} />;
}

export function Poster({ name, uri, onPress, onLongPress, onFocus, onBlur, autoFocus, width = getState().settings.posterSize, wide, progress, badge }: {
  name: string; uri?: string; onPress: () => void; onLongPress?: () => void; onFocus?: () => void; onBlur?: () => void; autoFocus?: boolean; width?: number; wide?: boolean; progress?: number; badge?: string;
}) {
  const h = wide ? (width * 9) / 16 : width * 1.5;
  return (
    <Press onPress={onPress} onLongPress={onLongPress} onFocus={onFocus} onBlur={onBlur} autoFocus={autoFocus} label={name} style={{ width: width + 6 }}>
      {(f) => (
        <>
          <View style={{ borderWidth: 2, borderColor: f ? C.focus : 'transparent', borderRadius: 9, padding: 1 }}>
            <Pic uri={uri} name={name} style={{ width: width, height: h, borderRadius: 6 }} />
            {badge ? <Text style={s.badge}>{badge}</Text> : null}
            {progress ? <View style={s.track}><View style={{ height: 3, width: `${Math.min(100, progress * 100)}%`, backgroundColor: C.ember }} /></View> : null}
          </View>
          <Text numberOfLines={1} style={{ color: f ? C.text : C.dim, fontSize: 11, marginTop: 3, paddingHorizontal: 3 }}>{name}</Text>
        </>
      )}
    </Press>
  );
}

/** Blago pojavljivanje sadržaja; vrti ga grafika TV-a, pa teče i dok se ostatak slaže */
export function FadeIn({ children, style, ms = 200 }: { children: React.ReactNode; style?: any; ms?: number }) {
  const [o] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(o, { toValue: 1, duration: ms, useNativeDriver: isNative }).start(); }, []);
  return <Animated.View style={[{ flex: 1 }, style, { opacity: o }]}>{children}</Animated.View>;
}

export function HRow<T>({ title, data, render, keyOf, onEnd, itemWidth, pad = 24 }: {
  title: string; data: T[]; render: (item: T, i: number) => React.ReactElement; keyOf: (t: T) => string; onEnd?: () => void; itemWidth: number; pad?: number;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: C.text, fontSize: 14, fontWeight: '600', marginLeft: pad, marginBottom: 6 }}>{title}</Text>
      <FocusGroup>
        <FlatList
          horizontal
          data={data}
          keyExtractor={(t, i) => keyOf(t) + i}
          renderItem={({ item, index }) => render(item, index)}
          getItemLayout={(_, i) => ({ length: itemWidth, offset: pad + itemWidth * i, index: i })}
          initialNumToRender={9}
          maxToRenderPerBatch={4}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pad }}
          onEndReached={onEnd}
          onEndReachedThreshold={1}
        />
      </FocusGroup>
    </View>
  );
}

export const H1 = ({ children }: { children: React.ReactNode }) => <Text style={{ color: C.text, fontSize: 22, fontWeight: '700' }}>{children}</Text>;
export const ErrorText = ({ children }: { children?: React.ReactNode }) => (children ? <Text style={{ color: C.bad, fontSize: 13, marginVertical: 8, lineHeight: 18 }}>{children}</Text> : null);

const make = () => StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 38, paddingHorizontal: 14, borderRadius: 8, backgroundColor: C.raised },
  btnSmall: { minHeight: 32, paddingHorizontal: 11 },
  btnText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  focused: { backgroundColor: C.focus },
  input: { color: C.text, fontSize: 15, borderWidth: 2, borderColor: C.line, backgroundColor: C.panel, borderRadius: 8, paddingHorizontal: 12, minHeight: 42, outlineWidth: 0 } as any,
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.78)', color: C.text, fontSize: 10, fontWeight: '700', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  track: { position: 'absolute', left: 3, right: 3, bottom: 3, height: 3, backgroundColor: 'rgba(255,255,255,0.3)' },
});
let s = make();
/** poziva se kad se promijeni tema */
export const refreshKit = () => { s = make(); };
