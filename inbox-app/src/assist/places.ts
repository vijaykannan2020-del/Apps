// Places: the phone notices where you stop and when you leave. Positions stay on this phone (see placesCore.ts).
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { addPoint, emptyPlaces, guess, samples, PlaceData, Place } from './placesCore';
import { call, poke } from './store';

const TASK = 'inbox-places', KEY = 'assist.places.v1';
let mem: PlaceData | null = null, line: Promise<any> = Promise.resolve();
async function load(): Promise<PlaceData> { if (!mem) { try { mem = { ...emptyPlaces(), ...JSON.parse((await AsyncStorage.getItem(KEY)) || '{}') }; } catch { mem = emptyPlaces(); } } return mem!; }
const turn = <T,>(f: (d: PlaceData) => T | Promise<T>): Promise<T> => { const r = line.then(async () => { const d = await load(); const v = await f(d); await AsyncStorage.setItem(KEY, JSON.stringify(d)); return v; }); line = r.catch(() => {}); return r; };

if (Platform.OS === 'ios') TaskManager.defineTask(TASK, async ({ data, error }: any) => {
  if (error || !data?.locations) return;
  await turn(d => { for (const l of data.locations) addPoint(d, { lat: l.coords.latitude, lng: l.coords.longitude, at: l.timestamp, acc: l.coords.accuracy }); });
});
export const placesOn = async () => Platform.OS === 'ios' && Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
/** 'always' is needed to notice when you leave while the app is closed. */
export async function startPlaces(): Promise<'on' | 'denied' | 'while'> {
  if (Platform.OS !== 'ios') return 'denied';
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return 'denied';
  const bg = (await Location.requestBackgroundPermissionsAsync()).granted; if (!bg) return 'while';
  await Location.startLocationUpdatesAsync(TASK, { accuracy: Location.Accuracy.Balanced, distanceInterval: 150, activityType: Location.ActivityType.Other, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: false });
  poke(); return 'on';
}
export async function stopPlaces(forget = false) { if (await placesOn()) await Location.stopLocationUpdatesAsync(TASK).catch(() => {}); if (forget) await turn(d => { Object.assign(d, emptyPlaces()); }); poke(); }
export const placeGuess = async () => { const g = guess(await load()); if (g && !g.place.near) { try { const a = (await Location.reverseGeocodeAsync({ latitude: g.place.lat, longitude: g.place.lng }))[0]; g.place.near = [a?.street || a?.name, a?.city].filter(Boolean).join(', '); await turn(() => {}); } catch {} } return g; };
export const listPlaces = async (): Promise<Place[]> => (await load()).places.filter(p => !p.hide).sort((a, b) => Number(!!b.name) - Number(!!a.name) || b.n - a.n).slice(0, 12);
export async function namePlace(id: string, name: string | null) { await turn(d => { const p = d.places.find(x => x.id === id); if (!p) return; if (name) { if (['home', 'office', 'school'].includes(name)) for (const o of d.places) if (o.name === name) delete o.name; p.name = name; } else p.hide = true; d.sent = 0; }); await syncPlaces(); poke(); }
export async function syncPlaces() {
  const d = await load(), s = samples(d); const last = Math.max(0, ...d.stops.map(x => x.l)); if (!s.length) return;
  for (let i = 0; i < s.length; i += 200) await call('/signals', { samples: s.slice(i, i + 200) }); await turn(x => { x.sent = last; });
}
