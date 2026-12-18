// The assistant's data on the phone: a copy of what your server knows, plus the calls to change it.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, S } from '@/lib/matrix';

export type Area = 'work' | 'kids' | 'home' | 'movie' | 'travel' | 'other';
export type Task = { act?: number; actWhy?: string; id: string; title: string; kind: 'todo' | 'reply' | 'bill' | 'idea' | 'event'; area: Area; due: number | null; allDay: boolean; notes: string; place: string; ask: string; choices: string[]; question: string; draft: string; why: string; link: string; source: { type: string; label: string; room?: string; rec?: string }; status: 'open' | 'done' | 'no' | 'past'; doneAt?: number; created: number;
  need?: 'do' | 'attend' | 'know'; waiting?: boolean; auto?: string; who?: string; about?: string; options?: Option[]; remindAt?: number | null; plan?: { at: number | null; what: string; done: boolean }[]; talk?: { me?: boolean; text: string }[]; from?: { chat?: boolean; name: string; subject: string; sent: number } | null };
export type Option = { label: string; do: 'done' | 'remind' | 'ask' | 'link'; at?: number; text?: string; link?: string };
export type Person = { id?: string; name: string; role: string; notes: string[] };
export type Ev = { id: string; start: number; end: number; allDay: boolean; title: string; place: string; cal: string; busy: boolean; src: string; join?: string };
export type Suggestion = { id: string; text: string; why: string; area: Area; link: string };
export type Fact = { id: string; key?: string; text: string; level: 'habit' | 'guess'; status: string; evidence: string };
export type Settings = { tz: string; sees: Record<'calendar' | 'gmail' | 'places' | 'chats' | 'money', boolean>; maxSuggestions: number; dailyAuto: number; used: number; leaveAlerts: boolean; brief?: boolean; claude: { ok: boolean; from: string; error: string }; ownKey: boolean; gmail: { user: string; at: number; error: string } | null; gmails?: { user: string; at: number; error: string }[]; ics: { id: string; name: string; busy: boolean; ok?: boolean; error?: string }[]; feeds: { topic: string; name: string; url: string }[]; topics?: TopicInfo[]; sources: { topic: string; name: string; ok?: boolean; n?: number; error?: string }[] };
export type Data = { tasks: Task[]; events: Ev[]; suggestions: Suggestion[]; facts: Fact[]; people?: Person[]; settings: Settings; mix: Record<Topic, number>; now: number; orders?: Order[]; money?: Money | null };
export type Order = { id: string; store: string; what: string; status: string; eta?: number; link?: string; seen: number };
export type Spend = { id: string; who: string; amount: number; cur: string; type: string; area: string; due: number | null; autopay: boolean; paid?: boolean; at: number };
export type Money = { month: number; last: number; coming?: number; by: { area: string; amount: number; names?: string[] }[]; due: Spend[]; recent: Spend[] };
export type Topic = string;
export type TopicInfo = { id: string; name: string; on: boolean; own: boolean };
export type Story = { id: string; topic: Topic; source: string; title: string; sum: string; link: string; img: string; at: number; tags: string[]; more: number; opened: boolean; brief: { matters: number; means: string; date: string | null; act: string } | null };
export type HomeTab = 'today' | 'chats' | 'feed' | 'rec' | 'life';

// 'wait': the server part is not there yet (or no network). 'no': this login is not the owner, so only chats are shown.
let undo: { id: string; text: string } | null = null, undoT: ReturnType<typeof setTimeout> | undefined;
let data: Data | null = null, phase: 'load' | 'ok' | 'wait' | 'no' = 'load', tab: HomeTab = 'today', ver = 0;
const subs = new Set<() => void>(), emit = () => { ver++; subs.forEach(f => f()); };
export function useAssist() { useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver, () => ver); return { data, phase, tab, undo }; }
export const getData = () => data;
export const setHomeTab = (t: HomeTab) => { if (t !== tab) { tab = t; emit(); } };
export const poke = emit;

const P = '/assistant/api', KEY = 'assist.state.v1';
const isState = (x: any): x is Data => !!x && Array.isArray(x.tasks) && Array.isArray(x.events) && !!x.settings;
function take(x: any) { const s = isState(x) ? x : isState(x?.state) ? x.state : null; if (s) { data = s; phase = 'ok'; emit(); AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {}); AsyncStorage.setItem('assist.who', S.userId || '').catch(() => {}); } return x; }
export async function call<T = any>(path: string, body?: unknown): Promise<T> { return take(await api(body === undefined ? 'GET' : 'POST', P + path, body)); }
export async function refresh() {
  try { await Promise.race([call('/state'), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 15e3))]); }
  catch (e: any) { phase = e?.status === 403 ? 'no' : data ? 'ok' : phase === 'no' ? 'no' : 'wait'; if (phase === 'no') { data = null; AsyncStorage.multiRemove([KEY, 'assist.talk']).catch(() => {}); AsyncStorage.setItem('assist.not', S.userId || '').catch(() => {}); } emit(); }
  return phase;
}
let timer: ReturnType<typeof setInterval> | null = null;
export async function startAssist() {
  if (timer) return;
  timer = setInterval(() => { if (phase !== 'no') refresh(); }, 90e3);
  try { if (S.userId && (await AsyncStorage.getItem('assist.not')) === S.userId) { phase = 'no'; emit(); } } catch {}
  try { if ((await AsyncStorage.getItem('assist.who')) === S.userId) { const c = JSON.parse((await AsyncStorage.getItem(KEY)) || 'null'); if (!data && isState(c)) { data = c; phase = 'ok'; emit(); } } } catch {}
  await refresh();
}
export async function stopAssist() { if (timer) clearInterval(timer); timer = null; data = null; phase = 'load'; tab = 'today'; await AsyncStorage.multiRemove([KEY, 'assist.who', 'assist.talk', 'assist.rooms']).catch(() => {}); emit(); }
/** Change a task on screen at once, then on the server. */
export async function setTask(id: string, patch: Partial<Task> & { later?: number; step?: number; on?: boolean }) {
  const before = data; if (data) { data = { ...data, tasks: data.tasks.map(t => (t.id === id ? { ...t, ...patch, doneAt: patch.status && patch.status !== 'open' ? Date.now() : t.doneAt } : t)) }; emit(); }
  try { await call('/task/set', { id, ...patch }); } catch (e) { data = before; emit(); throw e; }
}
/** Tick something off (or say no to it). It stays in Done and History, and can be taken back for a few seconds. */
export async function finish(t: Task, status: 'done' | 'no' = 'done') {
  clearTimeout(undoT); undo = { id: t.id, text: `${status === 'done' ? 'Done' : 'Removed'}: ${t.title}` }; emit(); undoT = setTimeout(() => { undo = null; emit(); }, 7000);
  try { await setTask(t.id, { status }); } catch (e) { undo = null; emit(); throw e; }
}
export const dropUndo = () => { clearTimeout(undoT); undo = null; emit(); };
export const takeBack = () => { const id = undo?.id; clearTimeout(undoT); undo = null; emit(); return id ? setTask(id, { status: 'open' }) : undefined; };
export const errText = (e: any) => (e?.status === 502 || e?.status === 404 ? 'The assistant on your server is not answering yet.' : e?.status ? e.message : 'No connection. Try again.');
