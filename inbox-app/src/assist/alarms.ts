// A sound alert a few minutes before a calendar entry you choose. It is set on this phone only, so it also works for work
// meetings whose names never leave the phone.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';

const KEY = 'assist.alarms'; type Set = Record<string, { id: string; min: number; at: number }>;
const all = async (): Promise<Set> => { try { const a: Set = JSON.parse((await AsyncStorage.getItem(KEY)) || '{}'); for (const k of Object.keys(a)) if (a[k].at < Date.now()) delete a[k]; return a; } catch { return {}; } };
let seen: Record<string, number> = {}, ver = 0; const subs = new Set<() => void>(), show = (a: Set) => { seen = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.min])); ver++; subs.forEach(f => f()); };
all().then(show).catch(() => {});
/** The alerts that are set, by entry: minutes before. Stays current on every screen. */
export function useAlarms() { useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver, () => ver); return seen; }
export const alarmFor = async (key: string) => (await all())[key]?.min ?? null;
/** min = null takes the alert away. Returns false when notifications are not allowed. */
export async function setAlarm(key: string, title: string, start: number, min: number | null, place = '') {
  if (Platform.OS !== 'ios') return false; const a = await all(); if (a[key]) { await Notifications.cancelScheduledNotificationAsync(a[key].id).catch(() => {}); delete a[key]; }
  if (min !== null) {
    let p = await Notifications.getPermissionsAsync(); if (!p.granted) p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } }); if (!p.granted) return false;
    const at = start - min * 6e4; if (at < Date.now() + 5e3) return false;
    const id = await Notifications.scheduleNotificationAsync({ content: { title, subtitle: '⏰ Reminder', body: `Starts in ${min} minutes${place ? ' · ' + place : ''}`, sound: 'default', categoryIdentifier: 'reminder', data: { alarm: true, body: { screen: 'today' } } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) } });
    a[key] = { id, min, at };
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(a)); show(a); return true;
}
