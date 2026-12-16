// Apple Calendar (with your work calendar inside it). Work calendars are sent to your server as "Busy" only: no titles, people or places.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { call, getData } from './store';

export type Share = 'full' | 'busy' | 'off';
export type Cal = { id: string; title: string; account: string; color: string; share: Share };
const KEY = 'assist.cals';
const works = (c: any) => /exchange/i.test(String(c.source?.type || c.type || '')) || /outlook|office|exchange|microsoft|hcl|work/i.test(`${c.source?.name || ''} ${c.title || ''}`);
export const calendarAllowed = async () => Platform.OS === 'ios' && (await Calendar.getCalendarPermissions().catch(() => null))?.granted === true;
export async function askCalendar() { if (Platform.OS !== 'ios') return false; const p = await Calendar.requestCalendarPermissions(); if (p.granted) await syncCalendar(true); return p.granted; }
const picks = async (): Promise<Record<string, Share>> => { try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '{}'); } catch { return {}; } };
export async function listCals(): Promise<Cal[]> {
  if (!(await calendarAllowed())) return [];
  const p = await picks(), all = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return all.map(c => ({ id: c.id, title: c.title, account: c.source?.name || '', color: c.color || '#888888', share: p[c.id] || (works(c) ? 'busy' : /birthday/i.test(c.title + c.type) ? 'off' : 'full') }));
}
export async function setShare(id: string, share: Share) { const p = await picks(); p[id] = share; await AsyncStorage.setItem(KEY, JSON.stringify(p)); await syncCalendar(true); }
let last = 0;
export async function syncCalendar(now = false) {
  if (!now && Date.now() - last < 4 * 60e3) return; const s = getData()?.settings; if (s && !s.sees.calendar) return;
  if (!(await calendarAllowed())) return; last = Date.now();
  const cals = (await listCals()).filter(c => c.share !== 'off'), by = new Map(cals.map(c => [c.id, c]));
  const list = cals.length ? await Calendar.listEvents(cals.map(c => c.id), new Date(Date.now() - 864e5), new Date(Date.now() + 21 * 864e5)) : [];
  const events = list.filter(e => e.status !== Calendar.EventStatus.CANCELED && e.availability !== Calendar.Availability.FREE).map(e => {
    const c = by.get(e.calendarId), busy = c?.share !== 'full';
    return { id: e.id, start: +new Date(e.startDate), end: +new Date(e.endDate), allDay: !!e.allDay, busy, title: busy ? undefined : e.title, place: busy ? undefined : e.location || undefined, cal: busy ? 'Work' : c?.title };
  });
  await call('/calendar', { events });
}
