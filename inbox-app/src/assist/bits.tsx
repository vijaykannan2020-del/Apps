// Small shared pieces for the assistant's screens, in Inbox's own look.
import { ReactNode } from 'react';
import { View, Text, Pressable, StyleSheet, StyleProp, ViewStyle, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { S } from '@/lib/matrix';
import { useTheme, Theme, FONT_TITLE } from '@/lib/theme';
import { Glass, hasLiquidGlass } from '@/components/Glass';
import { openDetail, getRootTop, useStatusGutter } from '@/lib/layout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Area, Task, Topic } from './store';
import { ClockShade, Press } from './motion';
import type { SharedValue } from 'react-native-reanimated';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const AREA: Record<Area, { icon: IconName; label: string }> = { work: { icon: 'briefcase-outline', label: 'Work' }, kids: { icon: 'school-outline', label: 'Kids' }, home: { icon: 'home-outline', label: 'Home' }, movie: { icon: 'film-outline', label: 'Movies' }, travel: { icon: 'airplane-outline', label: 'Travel' }, other: { icon: 'ellipse-outline', label: 'Other' } };
export const areaColor = (a: Area, dark: boolean) => (dark ? { work: '#7DB8FF', kids: '#FFB3D1', home: '#8FE0C0', movie: '#FFB48A', travel: '#B9B4FF', other: '#A6A8AF' } : { work: '#0A5CC2', kids: '#A8326E', home: '#0B7553', movie: '#B04A12', travel: '#5147C9', other: '#62656C' })[a];
export const TOPIC: Record<Topic, string> = { immigration: 'Immigration', cricket: 'Cricket', movies: 'Movies', politics: 'Tamil Nadu' };
export const topicColor = (k: Topic, dark: boolean) => (dark ? { immigration: '#86A8FF', cricket: '#4FCB9D', movies: '#FF9E69', politics: '#FF8FC0' } : { immigration: '#2456D6', cricket: '#0B7553', movies: '#BF3F0B', politics: '#A3246B' })[k];

const time = (n: number) => new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const clockText = time;
export const dayStart = (n = Date.now()) => new Date(n).setHours(0, 0, 0, 0);
export const addDays = (n: number, k: number) => { const d = new Date(n); d.setDate(d.getDate() + k); return +d; };
export function dayName(n: number) { const a = dayStart(), b = dayStart(n); return b === a ? 'Today' : b === dayStart(addDays(a, 1)) ? 'Tomorrow' : b === dayStart(addDays(a, -1)) ? 'Yesterday' : new Date(n).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); }
export const whenText = (t: Pick<Task, 'due' | 'allDay'>) => (t.due ? (dayStart(t.due) === dayStart() && !t.allDay ? time(t.due) : dayName(t.due) + (t.allDay ? '' : ', ' + time(t.due))) : '');
export const isLate = (t: Task) => !!t.due && t.status === 'open' && (t.allDay ? dayStart(t.due) < dayStart() : t.due < Date.now() - 6e4);
export const ago = (n: number) => { const m = Math.max(1, Math.round((Date.now() - n) / 6e4)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };

export function Head({ title, sub }: { title: string; sub?: string }) {
  const t = useTheme(), ins = useSafeAreaInsets(), gut = useStatusGutter(); const top = getRootTop() >= 0 ? Math.min(ins.top, getRootTop()) : ins.top;
  return (
    <View style={[st.head, { paddingTop: top + 10, paddingRight: 2 + gut }]}>
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 34, letterSpacing: -0.5 }}>{title}</Text>
        {!!sub && <Text style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>{sub}</Text>}
      </View>
      <Me />
    </View>
  );
}
export function Me() {
  const t = useTheme();
  return (
    <Glass interactive style={{ borderRadius: 22 }}>
      <Pressable onPress={() => openDetail('/assistant')} accessibilityRole="button" accessibilityLabel="Assistant settings and what it knows about you" style={st.me}>
        <Text style={{ color: t.accent, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 17 }}>{(S.userId || 'V').replace(/^@/, '').slice(0, 1).toUpperCase()}</Text>
      </Pressable>
    </Glass>
  );
}
/** Keeps what scrolls under the clock readable. Comes after the scroll view, so iOS still finds that first (the tab bar follows it). */
export function TopFade({ y }: { y: SharedValue<number> }) { const ins = useSafeAreaInsets(); return <ClockShade y={y} height={getRootTop() >= 0 ? Math.min(ins.top, getRootTop()) : ins.top} />; }
/** A card that slides up over the screen; iOS moves its content clear of the keyboard. Swipe down or tap the cross to close. */
export function Page({ visible, onClose, label, children, foot }: { visible: boolean; onClose: () => void; label: string; children: ReactNode; foot?: ReactNode }) {
  const t = useTheme(), ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 14, paddingTop: 14, paddingBottom: 6 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 15 }}>{label}</Text>
          <Glass interactive style={{ borderRadius: 22 }}><Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={t.ink} /></Pressable></Glass>
        </View>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: ins.bottom + 24, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}>{children}</ScrollView>
        {foot}
      </View>
    </Modal>
  );
}
export const Title = ({ children, right }: { children: ReactNode; right?: ReactNode }) => { const t = useTheme(); return <View style={st.titleRow}><Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21, flex: 1 }}>{children}</Text>{right}</View>; };
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => { const t = useTheme(); return <View style={[{ backgroundColor: t.surface, borderRadius: 26, overflow: 'hidden' }, style]}>{children}</View>; };
export function Btn({ label, onPress, main, icon, busy, danger, style }: { label: string; onPress: () => void; main?: boolean; icon?: IconName; busy?: boolean; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme(), c = main ? t.accentInk : danger ? t.red : t.ink;
  const body = <>
      {busy ? <ActivityIndicator size="small" color={c} /> : icon ? <Ionicons name={icon} size={18} color={c} /> : null}
      <Text numberOfLines={1} style={{ color: c, fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{label}</Text>
  </>;
  if (hasLiquidGlass) return <Glass interactive tint={main ? t.accent : undefined} style={[{ borderRadius: 25 }, style]}><Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityState={{ busy: !!busy }} style={st.btn}>{body}</Pressable></Glass>;
  return <Press onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityState={{ busy: !!busy }} style={[st.btn, { backgroundColor: main ? t.accent : t.fill, opacity: busy ? 0.7 : 1 }, style]}>{body}</Press>;
}
export const Chip = ({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) => { const t = useTheme(); if (hasLiquidGlass) return <Glass interactive tint={on ? t.ink : undefined} style={{ borderRadius: 20 }}><Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={st.chip}><Text style={{ color: on ? t.bg : t.ink, fontWeight: '600', fontSize: 15 }}>{label}</Text></Pressable></Glass>; return <Press onPress={onPress} deep={0.94} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={[st.chip, { backgroundColor: on ? t.ink : t.fill }]}><Text style={{ color: on ? t.bg : t.ink, fontWeight: '600', fontSize: 14 }}>{label}</Text></Press>; };
export const Note = ({ text, t }: { text: string; t: Theme }) => <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingVertical: 14 }}>{text}</Text>;

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 2, paddingBottom: 8 },
  me: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 28, marginBottom: 10, marginLeft: 4, minHeight: 28 },
  btn: { minHeight: 50, borderRadius: 25, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
