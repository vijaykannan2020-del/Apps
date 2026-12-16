// Two ways to finish something with your finger: a slider in the opened page, and a swipe on the row.
import { ReactNode, useState } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme';
import { SPRING } from './Grow';

const soft = () => { Haptics.selectionAsync().catch(() => {}); }, yes = () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
export function Slide({ label, onDone }: { label: string; onDone: () => void }) {
  const t = useTheme(); const [w, setW] = useState(0), [over, setOver] = useState(false); const H = 60, K = 52, end = Math.max(1, w - K - 8);
  const x = useSharedValue(0), from = useSharedValue(0), step = useSharedValue(0), shut = useSharedValue(0);
  const finish = () => { setOver(true); yes(); setTimeout(onDone, 420); };
  const pan = Gesture.Pan().enabled(!over).activeOffsetX([-6, 6]).failOffsetY([-14, 14]).onBegin(() => { from.value = x.value; }).onChange(e => { x.value = Math.max(0, Math.min(end, from.value + e.translationX)); const s = Math.floor((x.value / end) * 5); if (s !== step.value) { step.value = s; scheduleOnRN(soft); } })
    .onFinalize(e => { if (shut.value > 0) return; if (x.value > end * 0.72 || (e.velocityX > 900 && x.value > end * 0.3)) { x.value = withSpring(end, SPRING); shut.value = withTiming(1, { duration: 220 }); scheduleOnRN(finish); } else x.value = withSpring(0, SPRING); });
  const hint = Gesture.Tap().enabled(!over).onEnd(() => { x.value = withSequence(withTiming(end * 0.16, { duration: 140 }), withDelay(40, withSpring(0, { damping: 12, stiffness: 220 }))); });
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${interpolate(x.value, [0, end], [0, 360])}deg` }] })), fill = useAnimatedStyle(() => ({ width: x.value + K + 8, backgroundColor: interpolateColor(x.value / end, [0, 1], [t.fill, t.ink]) })), words = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, end * 0.55], [1, 0], 'clamp'), transform: [{ translateX: x.value * 0.25 }] })), okay = useAnimatedStyle(() => ({ opacity: shut.value }));
  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, hint)}>
      <View accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={finish} onAccessibilityTap={finish} onLayout={e => setW(e.nativeEvent.layout.width)} style={{ height: H, borderRadius: H / 2, backgroundColor: t.fill, overflow: 'hidden', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: H / 2 }, fill]} />
        <Animated.View style={[{ position: 'absolute', left: K + 12, right: 20 }, words]}><Text numberOfLines={1} style={{ color: t.ink, fontSize: 16, fontWeight: '600', textAlign: 'center' }}>{label}</Text></Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 0, right: K }, okay]}><Text style={{ color: t.bg, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>Done</Text></Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 4, width: K, height: K, borderRadius: K / 2, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }, knob]}><Ionicons name={over ? 'checkmark' : 'arrow-forward'} size={24} color={t.accentInk} /></Animated.View>
      </View>
    </GestureDetector>
  );
}
/** Pull a row to the right to finish it. The colour and the tick grow with your finger. */
export function Swipe({ on, onDone, children }: { on: boolean; onDone: () => void; children: ReactNode }) {
  const t = useTheme(), x = useSharedValue(0), armed = useSharedValue(false), LIMIT = 84;
  const pan = Gesture.Pan().enabled(on).activeOffsetX(16).failOffsetX(-12).failOffsetY([-12, 12]).onChange(e => { const d = Math.max(0, e.translationX); x.value = d < LIMIT ? d : LIMIT + (d - LIMIT) * 0.35; const a = d > LIMIT; if (a !== armed.value) { armed.value = a; scheduleOnRN(soft); } }).onFinalize(() => { if (armed.value) scheduleOnRN(onDone); armed.value = false; x.value = withSpring(0, SPRING); });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] })), back = useAnimatedStyle(() => ({ width: x.value, opacity: interpolate(x.value, [0, 24], [0, 1], 'clamp'), backgroundColor: interpolateColor(x.value, [LIMIT * 0.7, LIMIT], [t.fill, t.accent]) })), mark = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(x.value, [10, LIMIT], [0.4, 1.15], 'clamp') }] }));
  return <GestureDetector gesture={pan}><View><Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, back]}><Animated.View style={mark}><Ionicons name="checkmark" size={26} color={t.accentInk} /></Animated.View></Animated.View><Animated.View style={row}>{children}</Animated.View></View></GestureDetector>;
}
