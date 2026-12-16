// The main movement of the app: what you tap grows into its page, right from where it was, and shrinks back when you close
// it. The card is as tall as what is in it and changes size smoothly. Pull it in any direction and it follows your finger.
import { createContext, ReactNode, RefObject, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme';
import { useStatusGutter } from '@/lib/layout';

export type Rect = { x: number; y: number; w: number; h: number };
let from: { r: Rect; at: number } | null = null;
/** Call with the view that was tapped, just before opening a page. */
export function growFrom(v: { measureInWindow?: (f: (x: number, y: number, w: number, h: number) => void) => void } | null, then: () => void) {
  let done = false; const go = () => { if (!done) { done = true; then(); } };
  if (!v?.measureInWindow) return go(); v.measureInWindow((x, y, w, h) => { if (w > 0 && h > 0) from = { r: { x, y, w, h }, at: Date.now() }; go(); }); setTimeout(go, 60);
}
export const SPRING = { damping: 26, stiffness: 260, mass: 0.9 }, SOFT = { damping: 22, stiffness: 210, mass: 0.9 };
const ABlur = Animated.createAnimatedComponent(BlurView), Shut = createContext<() => void>(() => {});
/** Closes the page around this component, with the movement. */
export const useShut = () => useContext(Shut);
type Props = { onClose: () => void; label: string; children: ReactNode; closer?: RefObject<(() => void) | null>; full?: boolean; keepEnd?: boolean };

function Inner({ onClose, label, children, closer, full, keepEnd }: Props) {
  const t = useTheme(), ins = useSafeAreaInsets(), gut = useStatusGutter(), { width: W, height: HH } = useWindowDimensions(), still = useReducedMotion();
  const [start] = useState<Rect | null>(() => (from && Date.now() - from.at < 900 ? from.r : null)); const leaving = useRef(false), sc = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const left = ins.left + 8, right = Math.max(ins.right, gut) + 8, wide = Math.min(W - left - right, 620), x1 = left + (W - left - right - wide) / 2, top = Math.max(ins.top, 12) + 6, low = Math.max(ins.bottom, 10);
  const o = start || { x: x1 + wide * 0.06, y: HH * 0.32, w: wide * 0.88, h: 120 };
  const p = useSharedValue(0), dx = useSharedValue(0), dy = useSharedValue(0), kb = useSharedValue(0), tall = useSharedValue(full ? HH : Math.min(340, HH * 0.5));
  useEffect(() => { p.value = still ? withTiming(1, { duration: 160 }) : withSpring(1, SOFT); }, [p, still]);
  useEffect(() => { if (Platform.OS === 'web') return; const a = Keyboard.addListener('keyboardWillChangeFrame', e => { kb.value = withTiming(Math.max(0, HH - e.endCoordinates.screenY), { duration: e.duration || 250 }); }), c = Keyboard.addListener('keyboardDidShow', () => { if (keepEnd) sc.current?.scrollToEnd({ animated: true }); }), b = Keyboard.addListener('keyboardWillHide', e => { kb.value = withTiming(0, { duration: e.duration || 250 }); }); return () => { a.remove(); b.remove(); c.remove(); }; }, [HH, kb, keepEnd]);
  const shut = () => { if (leaving.current) return; leaving.current = true; Keyboard.dismiss(); dx.value = withSpring(0, SPRING); dy.value = withSpring(0, SPRING); p.value = withTiming(0, { duration: still ? 120 : 260 }, ok => { if (ok) scheduleOnRN(onClose); }); };
  useImperativeHandle(closer, () => shut);
  const box = useAnimatedStyle(() => {
    const room = HH - top - Math.max(low, kb.value + 8), h1 = Math.min(tall.value, room), y1 = full ? top : Math.max(top, Math.min(o.y - 12, top + room - h1)), pull = Math.max(0.86, 1 - (Math.abs(dy.value) + Math.abs(dx.value)) / 1500);
    return { left: interpolate(p.value, [0, 1], [o.x, x1]) + dx.value, top: interpolate(p.value, [0, 1], [o.y, y1]) + dy.value, width: interpolate(p.value, [0, 1], [o.w, wide]), height: Math.max(40, interpolate(p.value, [0, 1], [o.h, h1])), borderRadius: interpolate(p.value, [0, 1], [22, 32], 'clamp'), opacity: interpolate(p.value, [0, 0.12], [0, 1], 'clamp'), transform: [{ scale: pull }] };
  });
  const inside = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.25, 0.75], [0, 1], 'clamp') })), dim = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 1], [0, 1], 'clamp') * Math.max(0.35, 1 - Math.abs(dy.value) / 500) }));
  const blur = useAnimatedProps(() => ({ intensity: Math.max(0, Math.min(1, p.value)) * 26 * Math.max(0.2, 1 - Math.abs(dy.value) / 400) }));
  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  const drag = Gesture.Pan().onChange(e => { dx.value = e.translationX * 0.6; dy.value = e.translationY > 0 ? e.translationY : e.translationY * 0.35; }).onEnd(e => { if (e.translationY > 110 || e.velocityY > 900) { scheduleOnRN(tick); scheduleOnRN(shut); } else { dx.value = withSpring(0, SPRING); dy.value = withSpring(0, SPRING); } });
  return (
    <View style={{ flex: 1 }}>
      <ABlur animatedProps={blur} tint={t.dark ? 'dark' : 'light'} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.dark ? 'rgba(0,0,0,0.45)' : 'rgba(20,22,28,0.20)' }, dim]}><Pressable style={{ flex: 1 }} onPress={shut} accessibilityRole="button" accessibilityLabel="Close" /></Animated.View>
      <Animated.View accessibilityViewIsModal style={[{ position: 'absolute', backgroundColor: t.bg, borderWidth: t.dark ? 1 : 0, borderColor: t.line, overflow: 'hidden', borderCurve: 'continuous' }, box]}>
        <Animated.View style={[{ width: wide, flex: 1 }, inside]}>
          <GestureDetector gesture={drag}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 20, paddingTop: 12, paddingBottom: 4 }}>
              <Pressable onPress={shut} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={t.ink} /></Pressable>
              <Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 15 }}>{label}</Text>
              <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: t.fill }} />
            </View>
          </GestureDetector>
          <ScrollView ref={sc} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} onScrollEndDrag={e => { if (e.nativeEvent.contentOffset.y < -75) { tick(); shut(); } }}
            onContentSizeChange={(_, h) => { if (!full) tall.value = p.value < 0.2 ? h + 60 : withSpring(h + 60, SOFT); }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 22, gap: 16 }}><Shut.Provider value={shut}>{children}</Shut.Provider></ScrollView>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
export function Page({ visible, ...p }: Props & { visible: boolean }) {
  return <Modal visible={visible} transparent animationType="none" statusBarTranslucent supportedOrientations={['portrait', 'landscape', 'portrait-upside-down']} onRequestClose={p.onClose}><GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>{visible ? <Inner {...p} /> : null}</SafeAreaProvider></GestureHandlerRootView></Modal>;
}
