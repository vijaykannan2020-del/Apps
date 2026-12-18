// The Apple Watch part of Inbox: Today (just today), chats (read and reply) and smart replies.
// The watch signs in with your Inbox sign-in (handed over by the iPhone), so chat calls go to Synapse as you.
import { clip, httpErr, local } from './util.mjs';
import { think } from './claude.mjs';

const SYNAPSE = process.env.SYNAPSE_URL || 'http://synapse:8008';
const cache = new Map(); // token hash -> { at, list } for the chat list (a full sync is heavy)
const bearer = req => /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';

async function mx(tok, path, opts = {}) {
  const r = await fetch(SYNAPSE + path, { ...opts, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(20e3) });
  if (!r.ok) throw httpErr(r.status === 401 ? 401 : 502, r.status === 401 ? 'Sign in again on your iPhone.' : 'Your chat server did not answer.');
  return r.json();
}
const text = c => {
  if (!c || typeof c !== 'object') return '';
  if (c.msgtype === 'm.audio') return '🎤 Voice message';
  if (c.msgtype === 'm.image') return '📷 Photo';
  if (c.msgtype === 'm.video') return '🎬 Video';
  if (c.msgtype === 'm.file') return '📎 ' + clip(c.body || 'File', 60);
  if (c.msgtype === 'm.location') return '📍 Location';
  return clip(String(c.body || '').replace(/^> .*\n\n/s, ''), 500);
};

/** Today only: what is due today (or overdue) and still open, earliest first. */
export function watchToday(store) {
  const today = local(Date.now(), store.tz).date;
  const items = store.db.tasks.filter(t => t.status === 'open' && t.need !== 'know' && t.due && local(t.due, store.tz).date <= today)
    .sort((a, b) => a.due - b.due).slice(0, 40)
    .map(t => ({ id: t.id, title: t.title, area: t.area, at: t.due, allDay: !!t.allDay, late: local(t.due, store.tz).date < today || (!t.allDay && t.due < Date.now()), notes: clip(t.notes, 300), from: t.source?.label || '' }));
  return { day: today, count: items.length, items };
}

async function chats(tok) {
  const key = tok.slice(-24), c = cache.get(key); if (c && Date.now() - c.at < 30e3) return c.list;
  const filter = { presence: { not_types: ['*'] }, account_data: { not_types: ['*'] },
    room: { timeline: { limit: 1, types: ['m.room.message'] }, state: { types: ['m.room.name', 'm.room.member'], lazy_load_members: true }, ephemeral: { not_types: ['*'] }, account_data: { not_types: ['*'] } } };
  const s = await mx(tok, `/_matrix/client/v3/sync?timeout=0&filter=${encodeURIComponent(JSON.stringify(filter))}`);
  const list = [];
  for (const [id, r] of Object.entries(s.rooms?.join || {})) {
    const last = r.timeline?.events?.at(-1); if (!last) continue;
    const ev = [...(r.state?.events || []), ...(r.timeline?.events || [])];
    const named = ev.filter(e => e.type === 'm.room.name').at(-1)?.content?.name;
    const heroes = (r.summary?.['m.heroes'] || []).map(h => ev.find(e => e.type === 'm.room.member' && e.state_key === h)?.content?.displayname || h.replace(/^@|:.*$/g, ''));
    const name = clip(named || heroes.join(', ') || 'Chat', 40);
    if (/bridge bot|^whatsapp$|^instagram$|^meta$/i.test(name)) continue;
    list.push({ id, name, last: text(last.content), at: last.origin_server_ts || 0, unread: r.unread_notifications?.notification_count || 0 });
  }
  list.sort((a, b) => b.at - a.at);
  const out = list.slice(0, 40); cache.set(key, { at: Date.now(), list: out }); if (cache.size > 20) cache.delete(cache.keys().next().value);
  return out;
}

async function chat(tok, id) {
  if (!/^![\w.:-]+$/.test(id)) throw httpErr(400, 'Bad chat.');
  const me = (await mx(tok, '/_matrix/client/v3/account/whoami')).user_id;
  const f = encodeURIComponent(JSON.stringify({ types: ['m.room.message'], lazy_load_members: true }));
  const r = await mx(tok, `/_matrix/client/v3/rooms/${encodeURIComponent(id)}/messages?dir=b&limit=25&filter=${f}`);
  const names = new Map((r.state || []).filter(e => e.type === 'm.room.member').map(e => [e.state_key, e.content?.displayname || '']));
  return (r.chunk || []).reverse().map(e => ({ id: e.event_id, me: e.sender === me, who: e.sender === me ? 'You' : clip(names.get(e.sender) || e.sender.replace(/^@|:.*$/g, ''), 30), text: text(e.content), at: e.origin_server_ts || 0 }))
    .filter(m => m.text);
}

/** Calls from the watch. Returns null for paths that are not the watch's. */
export async function watchApi(store, req, path, q, body, owner) {
  if (!path.startsWith('/watch/')) return null;
  await owner(req); const tok = bearer(req);
  if (req.method === 'GET' && path === '/watch/today') return watchToday(store);
  if (req.method === 'GET' && path === '/watch/chats') return { chats: await chats(tok) };
  if (req.method === 'GET' && path === '/watch/chat') return { messages: await chat(tok, q.get('id') || '') };
  if (req.method === 'POST' && path === '/watch/send') {
    const id = String(body.id || ''), t = clip(body.text, 2000); if (!/^![\w.:-]+$/.test(id) || !t) throw httpErr(400, 'Nothing to send.');
    await mx(tok, `/_matrix/client/v3/rooms/${encodeURIComponent(id)}/send/m.room.message/w${Date.now()}${Math.random().toString(36).slice(2, 6)}`, { method: 'PUT', body: JSON.stringify({ msgtype: 'm.text', body: t }) });
    cache.clear(); return { ok: true };
  }
  if (req.method === 'POST' && path === '/watch/replies') {
    const msgs = (await chat(tok, String(body.id || ''))).slice(-12); if (!msgs.length) return { replies: [] };
    const style = (store.db.style || []).slice(-6).map(s => `- ${clip(s, 120)}`).join('\n');
    const x = await think(store, { kind: 'quick', data: `CHAT (oldest first):\n${msgs.map(m => `${m.who}: ${m.text}`).join('\n')}${style ? `\n\nHOW THE READER WRITES:\n${style}` : ''}`,
      task: `Suggest 3 short replies the reader ("You") could send next, each at most 8 words, in the language mix the chat uses (English, Tamil written in English letters, or both). Different in meaning: e.g. yes / later / ask. Answer {"replies":["…","…","…"]}.` });
    return { replies: (Array.isArray(x.replies) ? x.replies : []).map(r => clip(r, 80)).filter(Boolean).slice(0, 3) };
  }
  throw httpErr(404, 'Not found');
}
