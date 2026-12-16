// Chats you switched on: this phone picks the new text messages of only those chats and hands them to your own server, which
// looks for promises and plans. No other chat is ever touched. The list of chosen chats stays on this phone.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, isArchived, isGroup, loadOlder, memberName, NETS, netOf, Room, roomName, S, visibleRooms } from '@/lib/matrix';
import { call, getData, refresh } from './store';

const KEY = 'assist.rooms', BACK = 3 * 864e5; // a newly chosen chat: the last three days
let on: Record<string, number> = {}, ver = 0, ready: Promise<void> | null = null, busy = false; const subs = new Set<() => void>(), emit = () => { ver++; subs.forEach(f => f()); };
const load = () => (ready ||= AsyncStorage.getItem(KEY).then(v => { try { on = JSON.parse(v || '{}') || {}; } catch {} emit(); }).catch(() => {}));
const keep = () => AsyncStorage.setItem(KEY, JSON.stringify(on));
export function useChosen() { useSyncExternalStore(f => { subs.add(f); load(); return () => { subs.delete(f); }; }, () => ver, () => ver); return on; }
export const chatsToPick = () => visibleRooms().filter(r => !isArchived(r) && !r.isSpace).sort((a, b) => b.lastTs - a.lastTs);
export async function choose(id: string, yes: boolean) {
  await load(); if (yes) { on = { ...on, [id]: Date.now() - BACK }; emit(); await keep(); syncChats(); return; }
  const { [id]: _, ...rest } = on; on = rest; emit(); await keep(); await call('/chats/off', { room: id });
}
export async function clearChosen() { on = {}; emit(); await AsyncStorage.removeItem(KEY).catch(() => {}); }
const words = (r: Room) => r.events.filter(e => e.type === 'm.room.message' && !e.redacted && !e.pending && !e.failed && e.content?.msgtype === 'm.text' && e.content.body).sort((a, b) => a.origin_server_ts - b.origin_server_ts);
export async function syncChats() {
  await load(); const ids = Object.keys(on); if (busy || !ids.length || !S.ready || !getData()) return; busy = true;
  try {
    const chats = [], upTo: Record<string, number> = {};
    for (const id of ids) {
      const r = S.rooms.get(id); if (!r) continue; const last = on[id]; if (r.lastTs <= last) continue;
      for (let i = 0; i < 4 && r.prevBatch && r.events.length && Math.min(...r.events.map(e => e.origin_server_ts)) > last; i++) await loadOlder(r); // you were away: fetch what is missing in between
      const all = words(r), fresh = all.filter(e => e.origin_server_ts > last).slice(-60); if (!fresh.length) continue;
      const before = all.filter(e => e.origin_server_ts <= last).slice(-8), n = netOf(r);
      chats.push({ room: id, name: roomName(r), group: isGroup(r), app: n ? NETS[n].label : 'Private chat', lines: [...before.map(e => ({ e, old: true })), ...fresh.map(e => ({ e, old: false }))].map(({ e, old }) => ({ me: e.sender === S.userId, who: e.sender === S.userId ? '' : memberName(r, e.sender), text: String(e.content.body).slice(0, 700), at: e.origin_server_ts, old })) });
      upTo[id] = fresh[fresh.length - 1].origin_server_ts;
    }
    for (let i = 0; i < chats.length; i += 10) { const part = chats.slice(i, i + 10); await api('POST', '/assistant/api/chats', { chats: part }); for (const c of part) if (c.room in on) on[c.room] = upTo[c.room]; await keep(); }
    if (chats.length) { setTimeout(refresh, 25e3); setTimeout(refresh, 60e3); }
  } catch {} finally { busy = false; } // sent again next time
}
