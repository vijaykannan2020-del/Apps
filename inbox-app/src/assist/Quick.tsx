// Quick actions: the one or two things you would most likely do with an entry, right on its row.
// Join a call, set a sound alert 5 minutes before, get directions, answer, open a link, move to tomorrow.
import { View, Text, Alert, Linking, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme';
import { openTask } from '@/lib/layout';
import { call, errText, refresh, Task } from './store';
import { Named } from './calendar';
import { setAlarm, useAlarms } from './alarms';
import { joinName } from './join';
import { Press } from './motion';
import { IconName, isLate, dayStart, addDays } from './bits';

export type Act = { key: string; label: string; icon: IconName; on?: boolean; main?: boolean; go: () => void | Promise<void> };
const online = (place: string) => /teams meeting|online|zoom|virtual|google meet|webex/i.test(place);
const ymd = (n: number) => { const d = new Date(n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const maps = (place: string) => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(place)).catch(() => {});
async function ring(key: string, title: string, start: number, set: number | undefined, place: string) {
  try { if (!(await setAlarm(key, title, start, set === undefined ? 5 : null, place)) && set === undefined) Alert.alert('Notifications are off', 'Allow them in iPhone Settings, Apps, Inbox, Notifications.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); }
  catch (e) { Alert.alert('That did not work', errText(e)); }
}
const bell = (key: string, title: string, start: number, set: number | undefined, place: string): Act => ({ key: 'ring', label: set === undefined ? 'Alert 5 min before' : `Alert set · ${set} min`, icon: set === undefined ? 'notifications-outline' : 'notifications', on: set !== undefined, go: () => ring(key, title, start, set, place) });

/** What you can do with entries, for the rows of a list. Call once per screen. */
export function useActs() {
  const alarms = useAlarms(), now = Date.now();
  const event = (ev: Named): Act[] => {
    const a: Act[] = [], key = `${ev.phone || ev.id}|${ev.start}`; if (ev.end < now) return a;
    if (ev.join && ev.start - now < 12 * 36e5) { const soon = ev.start - now < 10 * 6e4; a.push({ key: 'join', label: soon ? `Join ${joinName(ev.join)} now` : `Join ${joinName(ev.join)}`, icon: 'videocam', main: soon, go: () => Linking.openURL(ev.join!).catch(() => Alert.alert('That did not open', 'Open the meeting from Outlook or Teams.')) }); }
    if (!ev.allDay && (ev.start - 5 * 6e4 > now + 3e4 || alarms[key] !== undefined) && ev.start > now) a.push(bell(key, ev.title, ev.start, alarms[key], ev.place));
    if (ev.place && !ev.join && !online(ev.place) && ev.start - now < 24 * 36e5) a.push({ key: 'go', label: 'Directions', icon: 'navigate-outline', go: () => maps(ev.place) });
    return a;
  };
  const task = (x: Task): Act[] => {
    const a: Act[] = []; if (x.status !== 'open') return a; const key = `${x.id}|${x.due}`;
    if (x.kind === 'reply') a.push({ key: 'reply', label: 'Reply', icon: 'arrow-undo-outline', main: true, go: () => openTask(x.id) });
    if (x.link && /^https:\/\//.test(x.link)) a.push({ key: 'open', label: 'Open', icon: 'open-outline', go: () => Linking.openURL(x.link).catch(() => {}) });
    if (x.due && !x.allDay && x.due > now && (x.due - 5 * 6e4 > now + 3e4 || alarms[key] !== undefined) && x.due - now < 24 * 36e5) a.push(bell(key, x.title, x.due, alarms[key], x.place));
    if (x.place && !online(x.place) && x.due && dayStart(x.due) === dayStart()) a.push({ key: 'go', label: 'Directions', icon: 'navigate-outline', go: () => maps(x.place) });
    if (isLate(x) && !x.ask) a.push({ key: 'move', label: 'Tomorrow', icon: 'arrow-forward-outline', go: async () => { try { await call('/task/set', { id: x.id, due: ymd(addDays(dayStart(), 1)) }); await refresh(); } catch (e) { Alert.alert('That did not work', errText(e)); } } });
    return a.slice(0, 3);
  };
  return { event, task };
}

export function Acts({ acts, big, style, tint }: { acts: Act[]; big?: boolean; style?: StyleProp<ViewStyle>; tint?: boolean }) {
  const t = useTheme(); if (!acts.length) return null;
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, style]}>{acts.map(a => { const fg = a.main ? t.bg : a.on ? t.accent : t.ink; return (
      <Press key={a.key} deep={0.94} hitSlop={5} onPress={() => { Haptics.selectionAsync().catch(() => {}); a.go(); }} accessibilityRole="button" accessibilityState={a.on === undefined ? undefined : { selected: a.on }} accessibilityLabel={a.label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: big ? 44 : 36, paddingHorizontal: big ? 16 : 12, borderRadius: big ? 22 : 18, backgroundColor: a.main ? t.ink : tint ? (t.dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.75)') : t.fill, borderWidth: a.on ? 1.5 : 0, borderColor: t.accent }}>
        <Ionicons name={a.icon} size={big ? 18 : 16} color={fg} /><Text style={{ color: fg, fontSize: big ? 16 : 14, fontWeight: '600' }}>{a.label}</Text>
      </Press>); })}</View>
  );
}
