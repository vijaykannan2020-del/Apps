// The app's movement, in one place. Quiet by default, a small reward when you finish something.
// Everything here follows the iPhone's "Reduce Motion" setting.
import { ReactNode, useEffect } from 'react';
import { Pressable, PressableProps, StyleProp, View, ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, interpolate, LinearTransition, SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';

const APress = Animated.createAnimatedComponent(Pressable);
/** Gives way a little under the finger. */
export function Press({ style, children, deep = 0.97, ...p }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode; deep?: number }) {
  const s = useSharedValue(1), a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <APress {...p} onPressIn={e => { s.value = withTiming(deep, { duration: 90 }); p.onPressIn?.(e); }} onPressOut={e => { s.value = withSpring(1, { damping: 14, stiffness: 260 }); p.onPressOut?.(e); }} style={[style, a]}>{children}</APress>;
}
/** Liquid Glass loses its effect while it is see-through, so glass only moves and never fades. */
export const rise = (delay = 0) => () => { 'worklet'; return { initialValues: { transform: [{ translateY: 22 }] }, animations: { transform: [{ translateY: withDelay(delay, withSpring(0, { damping: 17, stiffness: 190 })) }] } }; };
/** Rows and cards: come in one after the other, close the gap smoothly when one leaves. */
export const Flow = ({ i = 0, children, style, glass }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle>; glass?: boolean }) => <Animated.View entering={glass ? rise(Math.min(i, 8) * 30) : FadeInDown.delay(Math.min(i, 8) * 35).duration(320).easing(Easing.out(Easing.cubic))} exiting={glass ? undefined : FadeOut.duration(160)} layout={LinearTransition.duration(260).easing(Easing.inOut(Easing.cubic))} style={style}>{children}</Animated.View>;

/** The tick: the ring fills, the mark springs in, a ripple runs out. */
export function Tick({ on, icon = 'checkmark' }: { on: boolean; icon?: 'checkmark' | 'time' | 'remove' }) {
  const t = useTheme(), v = useSharedValue(on ? 1 : 0), w = useSharedValue(1), still = useReducedMotion();
  useEffect(() => { if (on && v.value < 0.5 && !still) { w.value = 0; w.value = withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }); } v.value = still ? (on ? 1 : 0) : on ? withSpring(1, { damping: 11, stiffness: 240 }) : withTiming(0, { duration: 140 }); }, [on, still, v, w]);
  const fill = useAnimatedStyle(() => ({ opacity: Math.min(1, v.value * 1.4), transform: [{ scale: interpolate(v.value, [0, 1], [0.4, 1]) }] })), wave = useAnimatedStyle(() => ({ opacity: (1 - w.value) * 0.5, transform: [{ scale: 1 + w.value * 1.1 }] }));
  const c = icon === 'checkmark' ? t.accent : t.soft, full = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, borderRadius: 13 };
  return (
    <View style={{ width: 26, height: 26 }}>
      <Animated.View style={[full, { backgroundColor: c }, wave]} />
      <View style={[full, { borderWidth: 2, borderColor: t.soft, opacity: 0.7 }]} />
      <Animated.View style={[full, { backgroundColor: c, alignItems: 'center', justifyContent: 'center' }, fill]}><Ionicons name={icon} size={17} color={icon === 'checkmark' ? t.accentInk : t.bg} /></Animated.View>
    </View>
  );
}

// The sky above Today: the colours of the hour you are in, melting into the page.
const SKY: [number, string[], string[]][] = [ // from hour, dark colours, light colours
  [0, ['#1B2350', '#141A38'], ['#C9D3F7', '#E3E8FB']], [5, ['#6A3E63', '#2B2A54'], ['#FFD3C2', '#E4E3FB']], [8, ['#2C5C9C', '#1B2F5C'], ['#A9D4FF', '#DCEBFF']],
  [16, ['#8C4A52', '#33305E'], ['#FFC9AE', '#EADFFA']], [19, ['#4A3170', '#1D2148'], ['#D9C8FA', '#E6E6FC']], [21, ['#1B2350', '#141A38'], ['#C9D3F7', '#E3E8FB']]];
export function skyOf(h: number, dark: boolean) { let s = SKY[0]; for (const x of SKY) if (h >= x[0]) s = x; return s[dark ? 1 : 2]; }
export function Sky({ height = 360 }: { height?: number }) {
  const t = useTheme(), [a, b] = skyOf(new Date().getHours(), t.dark);
  const g = `linear-gradient(to bottom, ${a} 0%, ${a} 45%, ${b} 72%, ${t.bg} 100%)`;
  return <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: -height, height: height * 2 }, { experimental_backgroundImage: g, backgroundImage: g } as any]} />; // starts above the page, so pulling down shows more sky
}
/** A soft sun that breathes while it waits and beats faster while it thinks. */
export function Sun({ size = 84, busy }: { size?: number; busy?: boolean }) {
  const t = useTheme(), v = useSharedValue(0), still = useReducedMotion();
  useEffect(() => { v.value = 0; if (!still) v.value = withRepeat(withTiming(1, { duration: busy ? 650 : 2600, easing: Easing.inOut(Easing.sin) }), -1, true); }, [busy, still, v]);
  const core = useAnimatedStyle(() => ({ transform: [{ scale: 1 + v.value * (busy ? 0.1 : 0.04) }] })), h1 = useAnimatedStyle(() => ({ opacity: 0.28 - v.value * 0.12, transform: [{ scale: 1.25 + v.value * 0.2 }] })), h2 = useAnimatedStyle(() => ({ opacity: 0.14 - v.value * 0.07, transform: [{ scale: 1.6 + v.value * 0.35 }] }));
  const c = { position: 'absolute' as const, width: size, height: size, borderRadius: size / 2, backgroundColor: t.accent };
  return <View accessible={false} style={{ width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={[c, h2]} /><Animated.View style={[c, h1]} /><Animated.View style={[c, core]} /></View>;
}
/** Where you are in the day. */
export function Now({ label }: { label: string }) {
  const t = useTheme(), v = useSharedValue(0), still = useReducedMotion();
  useEffect(() => { if (!still) v.value = withRepeat(withSequence(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), withDelay(500, withTiming(0, { duration: 0 }))), -1); }, [still, v]);
  const p = useAnimatedStyle(() => ({ opacity: (1 - v.value) * 0.5, transform: [{ scale: 1 + v.value * 1.8 }] })), dot = { position: 'absolute' as const, width: 10, height: 10, borderRadius: 5, backgroundColor: t.accent };
  return (
    <View accessibilityLabel={`Now, ${label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 26 }}>
      <View style={{ width: 22, height: 10, alignItems: 'center' }}><Animated.View style={[dot, p]} /><View style={dot} /></View>
      <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: t.accent }} /><Animated.Text style={{ color: t.accent, fontSize: 13, fontWeight: '700' }}>{label}</Animated.Text>
    </View>
  );
}
/** Three dots that take turns, for "thinking". */
function Dot({ i }: { i: number }) { const t = useTheme(), v = useSharedValue(0.3); useEffect(() => { v.value = withDelay(i * 150, withRepeat(withTiming(1, { duration: 450 }), -1, true)); }, [i, v]); const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: -3 * v.value }] })); return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }, a]} />; }
export const Dots = ({ label }: { label: string }) => <View accessibilityLabel={label} style={{ flexDirection: 'row', gap: 6, height: 24, alignItems: 'center' }}>{[0, 1, 2].map(i => <Dot key={i} i={i} />)}</View>;
/** Page colour behind the clock, only once something has scrolled under it. */
export function ClockShade({ y, height }: { y: SharedValue<number>; height: number }) { const t = useTheme(); const a = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [20, 90], [0, 0.94], 'clamp') })); return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height, backgroundColor: t.bg }, a]} />; }
