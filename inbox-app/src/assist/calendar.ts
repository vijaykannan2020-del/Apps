// Apple Calendar (with your work calendar inside it). Work calendars are sent to your server as "Busy" only: no titles, people or places.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { useSyncExternalStore } from 'react';
import { call, Ev, getData } from './store';
import { joinLink } from './join';

export type Share = 'full' | 'busy' | 'off';
export type Cal = { id: string; title: string; account: string; color: string; share: Share };
const KEY = 'assist.cals';
const works = (c: any) => /exchange/i.test(String(c.source?.type || c.type || '')) || /outlook|office|exchange|microsoft|hcl|work/i.test(`${c.source?.name || ''} ${c.title || ''}`);
// An Outlook calendar added by a link is just called "Calendar": its entries give it away (Outlook's own ids, Teams meetings).
const outlook = (e: any) => /040000008200E00074C5B7101A82E008/i.test(String(e.id || '')) || /microsoft teams/i.test(String(e.location || ''));
const gone = (e: any) => /^\s*cancell?ed\b/i.test(String(e.title || '')); // a canceled meeting that is still in the calendar
// What the entries are called stays on this phone. The screen shows it; your server only knows "Busy" for a work calendar.
type Name = { id: string; title: string; place: string; busy: boolean; join?: string };
let names: Record<string, Name[]> = {}, hidden: string[] = [], ver = 0; const subs = new Set<() => void>(), emit = () => { ver++; subs.forEach(f => f()); };
let apple = true; // off: Inbox does not look at the iPhone's calendars at all, only at the calendar links
AsyncStorage.multiGet(['assist.calnames', 'assist.calhide', 'assist.apple']).then(a => { try { apple = a[2][1] !== 'off'; if (!ver && apple) names = JSON.parse(a[0][1] || '{}'); hidden = JSON.parse(a[1][1] || '[]'); emit(); } catch {} }).catch(() => {});
export const appleOn = () => apple;
/** Use the iPhone's calendars, or not. Off takes their entries from your server at once; the calendar links stay. */
export async function setApple(on: boolean) { apple = on; await AsyncStorage.setItem('assist.apple', on ? 'on' : 'off'); if (on) await syncCalendar(true); else { names = {}; await AsyncStorage.removeItem('assist.calnames'); emit(); await call('/calendar', { events: [] }); } }
export type Named = Ev & { phone?: string; own?: boolean; join?: string };
/** The events with their names put back from this phone. `own`: the name is known only here, so it must not be sent anywhere. */
export function named(events: Ev[]): Named[] {
  const left = new Map(Object.entries(names).map(([k, v]) => [k, [...v]]));
  return events.map(e => { const a = left.get(`${e.start}|${e.end}`), i = a ? a.findIndex(n => (e.busy ? true : !n.busy && n.title === e.title)) : -1; if (i < 0) return e; const n = a!.splice(i, 1)[0]; // an entry that came as "Busy" (also from a calendar link) gets its name from this phone
    return e.busy ? { ...e, title: n.title, place: n.place, busy: false, cal: 'Work calendar', phone: n.id, own: true, join: n.join } : { ...e, phone: n.id, join: n.join }; });
}
export function useNamed(events: Ev[] | undefined) { useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver, () => ver); return named(events || []); }
/** Hide an entry, with its repeats, in Inbox only. The calendar is not changed. */
export async function hideEvent(id: string) { hidden = [...hidden, id].slice(-200); await AsyncStorage.setItem('assist.calhide', JSON.stringify(hidden)); await syncCalendar(true); }
export const calendarAllowed = async () => Platform.OS === 'ios' && (await Calendar.getCalendarPermissions().catch(() => null))?.granted === true;
export async function askCalendar() { if (Platform.OS !== 'ios') return false; const p = await Calendar.requestCalendarPermissions(); if (p.granted) await syncCalendar(true); return p.granted; }
const picks = async (): Promise<Record<string, Share>> => { try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '{}'); } catch { return {}; } };
export async function listCals(): Promise<Cal[]> {
  if (!(await calendarAllowed())) return [];
  const p = await picks(), all = await Calendar.getCalendars(Calendar.EntityTypes.EVENT), ask = all.filter(c => !p[c.id] && !works(c)).map(c => c.id);
  const seen = ask.length ? await Calendar.listEvents(ask, new Date(Date.now() - 14 * 864e5), new Date(Date.now() + 30 * 864e5)).catch(() => null) : [], n = new Map<string, number>();
  for (const e of seen || []) if (outlook(e)) n.set(e.calendarId, (n.get(e.calendarId) || 0) + 1);
  const work = (id: string) => !seen || (n.get(id) || 0) >= 2; // could not look: treat it as work, to be safe
  return all.map(c => ({ id: c.id, title: c.title, account: c.source?.name || '', color: c.color || '#888888', share: p[c.id] || (works(c) || (ask.includes(c.id) && !/birthday|holiday/i.test(c.title) && work(c.id)) ? 'busy' : /birthday/i.test(c.title + c.type) ? 'off' : 'full') }));
}
export async function setShare(id: string, share: Share) { const p = await picks(); p[id] = share; await AsyncStorage.setItem(KEY, JSON.stringify(p)); await syncCalendar(true); }
let last = 0;
export async function syncCalendar(now = false) {
  if (!apple) return; if (!now && Date.now() - last < 4 * 60e3) return; const s = getData()?.settings; if (s && !s.sees.calendar) return;
  if (!(await calendarAllowed())) return; last = Date.now();
  const cals = (await listCals()).filter(c => c.share !== 'off'), by = new Map(cals.map(c => [c.id, c]));
  const list = cals.length ? await Calendar.listEvents(cals.map(c => c.id), new Date(Date.now() - 864e5), new Date(Date.now() + 21 * 864e5)) : [];
  const events = list.filter(e => e.status !== Calendar.EventStatus.CANCELED && e.availability !== Calendar.Availability.FREE && !gone(e) && !hidden.includes(String(e.id))).map(e => {
    const c = by.get(e.calendarId), busy = c?.share !== 'full';
    return { id: e.id, start: +new Date(e.startDate), end: +new Date(e.endDate), allDay: !!e.allDay, busy, title: busy ? undefined : e.title, place: busy ? undefined : e.location || undefined, cal: busy ? 'Work' : c?.title };
  });
  const now2: Record<string, Name[]> = {}; list.forEach(e => { const x = events.find(v => v.id === e.id && v.start === +new Date(e.startDate)); if (x) (now2[`${x.start}|${x.end}`] ||= []).push({ id: String(e.id), title: e.title || 'Event', place: e.location || '', busy: x.busy, join: joinLink(e.url, e.location, e.notes) || undefined }); });
  names = now2; emit(); AsyncStorage.setItem('assist.calnames', JSON.stringify(names)).catch(() => {});
  await call('/calendar', { events });
}
