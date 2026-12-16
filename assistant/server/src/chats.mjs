// Chats you chose on your phone: what you promised, what someone needs from you, and plans with a time become tasks.
// The phone sends only new messages of those chats. They wait here until they are read once, and are then deleted; only a short quote stays with the task.
import { clip, local, httpErr } from './util.mjs';
import { think } from './claude.mjs';
import { context, change, THING, HOW, PLAN } from './brain.mjs';

/** Take in new messages from the phone. */
export function takeChats(store, list) {
  if (!Array.isArray(list)) throw httpErr(400, 'Bad request.'); const q = (store.db.chatq ||= []);
  for (const c of list.slice(0, 20)) {
    const lines = (Array.isArray(c?.lines) ? c.lines : []).slice(-70).map(l => ({ me: !!l.me, who: clip(l.who, 40), text: clip(l.text, 700), at: +l.at || Date.now(), old: !!l.old })).filter(l => l.text); if (!c?.room || !lines.some(l => !l.old)) continue;
    const had = q.find(x => x.room === c.room && !x.busy); if (had) { const seen = new Set(had.lines.map(l => l.at + l.text)); had.lines = had.lines.concat(lines.filter(l => !seen.has(l.at + l.text))).sort((a, b) => a.at - b.at).slice(-90); } else q.push({ room: String(c.room).slice(0, 200), name: clip(c.name, 60) || 'Chat', group: !!c.group, app: clip(c.app, 20), lines, tries: 0 });
  }
  store.db.chatq = q.slice(-30); store.save(); return { ok: true, waiting: store.db.chatq.length };
}
/** A chat is switched off: forget what is waiting and the open things that came from it. */
export function dropChat(store, room) {
  store.db.chatq = (store.db.chatq || []).filter(c => room && c.room !== room); store.db.tasks = store.db.tasks.filter(t => t.status !== 'open' || t.source.type !== 'chat' || (room && t.source.room !== room)); store.save();
}
export async function readChats(store) {
  const part = (store.db.chatq || []).filter(c => !c.busy).slice(0, 4); if (!part.length) return []; for (const c of part) { c.busy = true; c.tries++; }
  const at = n => { const l = local(n, store.tz); return `${l.wd} ${l.date} ${l.time}`; }, added = [];
  try {
    const r = await think(store, { auto: true, data: `${context(store, 21)}\n\n=====\n\n` + part.map((c, n) => `CHAT ${n}: ${c.group ? 'group' : 'with'} ${c.name}${c.app ? ` (${c.app})` : ''}\n${c.lines.map(l => `${l.old ? '(before) ' : ''}[${at(l.at)}] ${l.me ? 'READER' : l.who || c.name}: ${l.text}`).join('\n')}`).join('\n\n-----\n\n'),
      task: `You are reading new messages from chats that the reader chose to share, like a thoughtful human assistant who knows the family. Messages may be in English, Tamil or Tamil in English letters. Lines marked (before) were read earlier and only give the context.
Find only: 1. what READER promised or agreed to do; 2. what somebody clearly needs READER to do, bring, pay, send or answer; 3. a plan with a day or time that READER joins.
Leave out: small talk, jokes, greetings, forwarded messages, news, offers, what other people will do themselves, a request that READER already did, answered or declined later in the chat, anything over at the time "Now", and anything already in the open tasks or the calendar. In a group, a message to everybody counts only if it concerns READER or one of the children. When you are not sure that it is meant for READER, leave it out. Often the right answer is nothing.
If a message changes or finishes an open task, put it under "changed" and not under "items".
Answer {"items":[{"chat":number,"quote":"the words of the chat that this rests on, at most 25 words, with who said them","reply":"if somebody waits for the reader's answer: a short natural answer in the language and letters the reader uses in that chat, promising nothing that is not known; else null",...and the fields of ${THING}}],"changed":[{"title":"the exact title of the open task","finished":false,"change":{only the fields that change: "due","place","about","who"}}],"people":[{"name":"","role":"child|partner|family|friend|work","notes":["a lasting fact the chat shows clearly, at most 12 words"]}]}. At most 4 items. ${HOW}\n${PLAN}` });
    for (const x of (Array.isArray(r.items) ? r.items : []).slice(0, 4)) {
      const c = part[x.chat]; if (!c) continue; const last = c.lines[c.lines.length - 1].at;
      const t = store.addTask({ ...x, link: '', options: (Array.isArray(x.options) ? x.options : []).filter(o => o?.do !== 'link'), why: '', mail: { chat: true, from: c.name, subject: '', sent: at(last), at: last, text: clip(x.quote, 300) } }, { type: 'chat', label: `Chat: ${c.name}` }); if (t?.status === 'open' && t.source.type === 'chat') { t.source.room = c.room; t.draft = clip(x.reply, 600); added.push(t); }
    }
    for (const x of (Array.isArray(r.changed) ? r.changed : []).slice(0, 6)) { const t = store.db.tasks.find(t => t.status === 'open' && t.title.toLowerCase() === String(x?.title || '').toLowerCase()); if (!t) continue; if (x.finished === true) { t.status = 'done'; t.doneAt = Date.now(); } else if (x.change && typeof x.change === 'object') { const { due, place, about, who } = x.change; change(store, t, JSON.parse(JSON.stringify({ due, place, about, who }))); } }
    for (const p of (Array.isArray(r.people) ? r.people : []).slice(0, 4)) store.person(p.name, p.role, Array.isArray(p.notes) ? p.notes : []);
    store.db.chatq = store.db.chatq.filter(c => !part.includes(c));
  } catch (e) { for (const c of part) delete c.busy; store.db.chatq = store.db.chatq.filter(c => c.tries < 4 || e.status === 429); throw e; } finally { store.save(); }
  return added;
}
