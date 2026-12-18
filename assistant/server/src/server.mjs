// Inbox assistant: the brain behind Today, Feed, Life and "Tell me anything".
// Runs beside My Inbox on your own server, in its own container: if it stops, your chats go on working.
// Reached at https://<inbox domain>/assistant/api/*. Sign-in = your My Inbox owner login.
import http from 'node:http';
import { Store, AREAS } from './store.mjs';
import { Feed, TOPICS, SOURCES } from './feed.mjs';
import { scores } from './scores.mjs';
import { credential } from './claude.mjs';
import { addSample, learn } from './habits.mjs';
import { ask, redraft, learnStyle, suggestReply, reflect, offer, talk, answerWho, understand } from './brain.mjs';
import { accounts, fetchMail, readMail, testGmail } from './mail.mjs';
import { getIcs, refreshIcs, single } from './ics.mjs';
import { story } from './story.mjs';
import { dropChat, readChats, takeChats } from './chats.mjs';
import { deskRaw, deskRoutes, readDesk } from './desk.mjs';
import { watchApi } from './watch.mjs';
import { clip, httpErr, hash, local, parseWhen, validTz, clock } from './util.mjs';

export const VERSION = 22;
const SYNAPSE = process.env.SYNAPSE_URL || 'http://synapse:8008', PUSH = process.env.PUSH_URL || 'http://pushgw:8081/alert';

const tokens = new Map();
export async function owner(req) {
  const tok = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]; if (!tok) throw httpErr(401, 'Sign in first.');
  const key = hash(tok), c = tokens.get(key); if (c && c.until > Date.now()) return c.user;
  const h = { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(10e3) };
  const w = await fetch(`${SYNAPSE}/_matrix/client/v3/account/whoami`, h); if (!w.ok) throw httpErr(401, 'Sign in first.');
  const { user_id } = await w.json(); const a = await fetch(`${SYNAPSE}/_synapse/admin/v2/users/${encodeURIComponent(user_id)}`, h);
  if (!a.ok) throw httpErr(403, 'The assistant belongs to the owner of this server.'); // family members keep their chats, and see nothing of this
  if (tokens.size > 200) tokens.clear(); tokens.set(key, { user: user_id, until: Date.now() + 10 * 6e4 }); return user_id;
}
async function body(req, max = 1e6) { let n = 0; const a = []; for await (const c of req) { n += c.length; if (n > max) throw httpErr(413, 'Too much at once.'); a.push(c); } try { return a.length ? JSON.parse(Buffer.concat(a)) : {}; } catch { throw httpErr(400, 'Bad request.'); } }

export function makeApp(store, feed, auth = owner) {
  const db = () => store.db, today = () => local(Date.now(), store.tz).date;
  const mails = () => accounts(store).map(g => { const m = store.box(g.user); return { user: g.user, at: m.lastRun, error: m.error || '' }; });
  const settings = () => { const s = db().settings, sec = store.secrets(), c = credential(store); return { tz: s.tz, sees: s.sees, maxSuggestions: s.maxSuggestions, leaveAlerts: s.leaveAlerts, brief: s.brief !== false, dailyAuto: s.dailyAuto, used: db().usage.day === new Date().toISOString().slice(0, 10) ? db().usage.auto + db().usage.asked : 0, claude: c ? { ok: !db().usage.error, from: c.from, error: db().usage.error?.m || '' } : { ok: false, from: '', error: 'Not connected' }, ownKey: !!sec.anthropicKey,
    gmail: mails()[0] || null, gmails: mails(), ics: s.ics, feeds: s.feeds, topics: feed.topicList(), sources: [...SOURCES.map(([t, n, u]) => ({ topic: t, name: n, ...(feed.health[u] || {}) }))] }; };
  const state = () => ({ version: VERSION, today: today(), now: Date.now(), tasks: (store.tidy(), db().tasks).filter(t => t.status === 'open' || (t.status !== 'past' && t.doneAt && local(t.doneAt, store.tz).date === today())).map(slim), people: db().people, events: db().settings.sees.calendar ? db().events.filter(e => e.end > Date.now() - 12 * 36e5 && e.start < Date.now() + 15 * 864e5) : [],
    suggestions: db().suggestions.filter(s => !s.answer && s.at > Date.now() - 36 * 36e5).slice(0, 3), facts: db().facts.filter(f => f.status !== 'forgotten'), settings: settings(), mix: feed.mix(), orders: db().settings.sees.gmail && db().settings.sees.money !== false ? db().orders : [], money: db().settings.sees.money !== false && db().settings.sees.gmail ? store.moneyView() : null });
  const slim = ({ mail, key, ...t }) => ({ options: [], talk: [], who: '', about: '', ...t, act: store.actAt(t), choices: t.whoAsk ? kids() : t.choices, plan: [], ...(t.plan ? { plan: t.plan } : {}), from: mail ? { chat: !!mail.chat, name: mail.from.replace(/<[^>]*>|"/g, '').trim(), subject: mail.subject, sent: mail.at } : null }); // the email text itself stays on the server
  const kids = () => { const k = db().people.filter(p => p.role === 'child').map(p => p.name); return k.length > 1 ? [...k, 'Both'] : k; };
  const find = id => { const t = db().tasks.find(x => x.id === id); if (!t) throw httpErr(404, 'That is already gone.'); return t; };
  const R = {
    'GET /state': () => state(),
    'POST /ask': async b => { const r = await ask(store, b.text, Array.isArray(b.history) ? b.history : []); return { ...r, state: state() }; },
    'POST /task/add': b => { const t = store.addTask(b, { type: 'you', label: 'You added this' }); if (!t) throw httpErr(400, 'Give it a name.'); return state(); },
    'POST /task/set': b => {
      const t = find(b.id);
      if (b.title != null) t.title = clip(b.title, 110) || t.title; if (b.notes != null) t.notes = clip(b.notes, 500); if (AREAS.includes(b.area)) t.area = b.area;
      if (b.due !== undefined) { t.due = b.due === null ? null : typeof b.due === 'number' ? b.due : parseWhen(b.due, store.tz); t.allDay = typeof b.due === 'string' && !/[T ]\d\d:\d\d/.test(b.due); delete t.alerted; delete t.act; delete t.actSaid; t.created = Math.min(t.created, Date.now() - 11 * 6e4); t.ask = ''; t.choices = []; }
      if (b.later) { t.due = Date.now() + Math.min(14 * 864e5, Math.max(3e5, +b.later)); t.allDay = false; delete t.alerted; t.act = t.due; delete t.actSaid; }
      if (typeof b.waiting === 'boolean') t.waiting = b.waiting; if (['do', 'attend', 'know'].includes(b.need)) t.need = b.need; if (Number.isInteger(b.step) && t.plan?.[b.step]) t.plan[b.step].done = !!b.on; if (b.remindAt !== undefined) t.remindAt = +b.remindAt > Date.now() ? +b.remindAt : null; if (b.status === 'open' && store.overAt(t) < Date.now()) t.until = Date.now() + 2 * 864e5; // opened again on purpose: keep it a while
      if (['open', 'done', 'no'].includes(b.status)) { t.status = b.status; t.waiting = false; delete t.auto; t.doneAt = b.status === 'open' ? 0 : Date.now(); }
      if (typeof b.draft === 'string') { const before = t.draft; t.draft = clip(b.draft, 4000); learnStyle(store, before, t.draft).catch(() => {}); }
      store.save(); return state();
    },
    'POST /task/answer': async b => {
      const t = find(b.id), text = clip(b.text, 200);
      if (t.whoAsk) { if (answerWho(store, t, text)) return state(); if (!db().people.some(p => p.role === 'child') || /^[\p{L}]+$/u.test(text)) { if (store.person(text, t.area === 'kids' ? 'child' : '') && answerWho(store, t, text)) return state(); } }
      await talk(store, t, `To your question "${t.ask}": ${text}`); if (t.ask) { t.ask = ''; t.choices = []; store.save(); } return state();
    },
    'POST /task/talk': async b => { const t = find(b.id), say = await talk(store, t, b.text); return { say, state: state() }; },
    // Nothing disappears: everything you finished, said no to, or that passed by itself, newest first.
    'GET /history': () => ({ items: (store.tidy(), db().tasks).filter(t => t.status !== 'open').sort((x, y) => (y.doneAt || y.created) - (x.doneAt || x.created)).slice(0, 200).map(slim) }),
    'POST /people': b => { const old = db().people; db().people = []; for (const p of (Array.isArray(b.people) ? b.people : []).slice(0, 20)) { const n = store.person(p.name, p.role, Array.isArray(p.notes) ? p.notes : String(p.notes || '').split('\n')); if (n) n.id = old.find(o => o.id === p.id)?.id || n.id; }
      for (const t of db().tasks) if (t.status === 'open' && t.whoAsk) { const k = kids(); t.choices = k; if (k.length === 1) answerWho(store, t, k[0]); else t.ask = `Is this for ${k.slice(0, -2).join(', ')}${k.length ? ' or ' + k[k.length - 2] : ''}?`; } store.save(); return state(); },
    'POST /task/redraft': async b => { await redraft(store, find(b.id), b.how || 'Better'); return state(); },
    'POST /suggest': async b => { const s = db().suggestions.find(x => x.id === b.id); if (!s) throw httpErr(404, 'That is already gone.'); s.answer = b.yes ? 'yes' : 'no'; if (b.yes) { const t = store.addTask({ area: s.area, why: s.why, ...(s.task?.title ? s.task : { title: s.text }) }, { type: 'pattern', label: 'You said yes to an idea' }); if (t && !t.thought) await understand(store, [t]).catch(() => {}); } store.save(); return state(); },
    'POST /fact': b => { const f = db().facts.find(x => x.id === b.id); if (!f) throw httpErr(404, 'That is already gone.'); if (b.forget) { f.status = 'forgotten'; f.text = ''; f.evidence = ''; if (f.key) delete db().samples[f.key]; if (f.key === 'style') db().style = []; } else if (clip(b.text, 120)) { f.text = clip(b.text, 120); f.status = 'fixed'; f.level = 'habit'; f.evidence = 'You corrected this'; } store.save(); return state(); },
    // Apple Calendar, read on the phone. Work calendars arrive as "Busy": the phone never sends their titles.
    'POST /calendar': b => { if (!Array.isArray(b.events)) throw httpErr(400, 'Bad request.'); db().events = db().events.filter(e => e.src !== 'phone').concat(b.events.slice(0, 800).filter(e => e && Number.isFinite(e.start) && Number.isFinite(e.end) && e.end >= e.start).map(e => ({ id: hash('p' + e.id + e.start), start: e.start, end: e.end, allDay: !!e.allDay, title: e.busy ? 'Busy' : clip(e.title, 120) || 'Event', place: e.busy ? '' : clip(e.place, 120), cal: clip(e.cal, 60), busy: !!e.busy, src: 'phone' }))); db().events = single(db().events).sort((x, y) => x.start - y.start); store.save(); return state(); },
    // Places are worked out on the phone. Only lines such as "left home at 8:10" arrive here, never a position.
    'POST /signals': b => { for (const s of (Array.isArray(b.samples) ? b.samples : []).slice(0, 200)) if (/^(leave|arrive):(home|office|school|place\.[\w-]{1,30}):(wk|we|Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(s.key)) addSample(db(), s.key, s.d, s.m); learn(db(), today()); store.save(); return { ok: true }; },
    'GET /feed': (b, q) => feed.list({ topic: feed.topics()[q.get('topic')] ? q.get('topic') : undefined, skip: Math.max(0, +q.get('skip') || 0), n: 20 }),
    'GET /feed/new': (b, q) => { if (Date.now() - (feed.last || 0) > 5 * 6e4) feed.refresh().catch(() => {}); return { n: feed.fresh(+q.get('since') || 0, feed.topics()[q.get('topic')] ? q.get('topic') : undefined), updated: feed.last || 0 }; },
    'GET /feed/scores': () => (feed.topics().cricket ? scores() : { at: 0, list: [] }),
    // Follow a match on the Lock Screen: the phone gives the Live Activity's push token, jobs.live sends each new score.
    'POST /feed/follow': b => { const id = clip(b.id, 40), token = String(b.token || ''); if (!id || !/^[0-9a-f]{32,200}$/i.test(token)) throw httpErr(400, 'Bad request.'); const f = (db().follow ||= {}); f[id] = { token, sandbox: !!b.sandbox, last: f[id]?.token === token ? f[id].last : '', seen: Date.now(), changed: Date.now() }; store.save(); setTimeout(() => jobs.live().catch(() => {}), 300); return { ok: true }; },
    'POST /feed/unfollow': b => { if (db().follow) delete db().follow[String(b.id || '')]; store.save(); return { ok: true }; },
    'GET /feed/story': (b, q) => story(store, feed, q.get('id')),
    'POST /feed/signal': b => { feed.signal(b.id, b.act); return { ok: true, mix: feed.mix() }; },
    'POST /feed/refresh': async () => { if (Date.now() - (feed.last || 0) > 6e4) await feed.refresh(); return feed.list({}); },
    'POST /reply': async b => { if (!db().settings.sees.chats) throw httpErr(403, 'Switch on reply ideas in Settings first.'); return { replies: await suggestReply(store, b.name, Array.isArray(b.lines) ? b.lines : []) }; },
    'POST /settings': b => { const s = db().settings; if (b.sees) for (const k of Object.keys(s.sees)) if (typeof b.sees[k] === 'boolean') s.sees[k] = b.sees[k]; if (b.tz && validTz(b.tz)) s.tz = b.tz; if (typeof b.leaveAlerts === 'boolean') s.leaveAlerts = b.leaveAlerts; if (typeof b.brief === 'boolean') s.brief = b.brief; if (b.maxSuggestions >= 0) s.maxSuggestions = Math.min(8, b.maxSuggestions | 0); if (b.dailyAuto >= 0) s.dailyAuto = Math.min(300, b.dailyAuto | 0);
      if (typeof b.anthropicKey === 'string') { if (b.anthropicKey && !/^sk-ant-[\w-]{20,}$/.test(b.anthropicKey.trim())) throw httpErr(400, 'That does not look like a Claude API key.'); store.setSecrets({ anthropicKey: b.anthropicKey.trim() }); delete db().usage.error; }
      if (b.sees?.calendar === false) db().events = []; if (b.sees?.money === false) db().money = []; if (b.sees?.places === false) { for (const k of Object.keys(db().samples)) delete db().samples[k]; db().facts = db().facts.filter(f => !/^(leave|arrive):/.test(f.key || '')); } store.save(); return state(); },
    'POST /connect/gmail': async b => { const user = clip(b.user, 120).toLowerCase(), pass = String(b.pass || '').replace(/\s/g, ''); if (!/^[^@\s]+@[^@\s]+$/.test(user)) throw httpErr(400, 'Type your Gmail address.'); if (!/^[a-z]{16}$/i.test(pass)) throw httpErr(400, 'An app password has 16 letters. Your normal password will not work here.'); const all = accounts(store); if (!all.some(g => g.user === user) && all.length >= 3) throw httpErr(400, 'Three addresses at most.'); await testGmail(user, pass); const old = all.some(g => g.user === user); store.setSecrets({ gmails: old ? all.map(g => (g.user === user ? { user, pass } : g)) : [...all, { user, pass }] }); const m = store.box(user); m.error = ''; m.lastRun = 0; if (!old) m.uid = 0; store.save(); setTimeout(() => jobs.mail(), 500); return state(); },
    'POST /disconnect/gmail': b => { const all = accounts(store), user = b.user || all[0]?.user; store.setSecrets({ gmails: all.filter(g => g.user !== user) }); delete db().mails[user]; if (all.length <= 1) { db().orders = []; db().money = []; } db().tasks = db().tasks.filter(t => t.status !== 'open' || t.source.type !== 'gmail' || t.mail?.acct !== user); store.save(); return state(); },
    // New messages of the chats you chose on the phone, and a chat that you switched off again ("all" = every one).
    'POST /order/hide': b => { db().orders = db().orders.filter(o => o.id !== b.id); store.save(); return state(); },
    'POST /chats': b => { const r = takeChats(store, b.chats); setTimeout(() => jobs.chats().catch(() => {}), 300); return r; },
    'POST /chats/off': b => { dropChat(store, b.all ? null : String(b.room || '')); return state(); },
    'POST /connect/ics': async b => { await getIcs(b.link); const id = hash(b.link), s = db().settings; if (s.ics.length >= 6 && !s.ics.some(c => c.id === id)) throw httpErr(400, 'Six calendar links at most.'); s.ics = s.ics.filter(c => c.id !== id).concat({ id, name: clip(b.name, 40) || 'Calendar', busy: b.busy !== false }); store.setSecrets({ ics: { ...(store.secrets().ics || {}), [id]: String(b.link).trim() } }); await refreshIcs(store); return state(); },
    'POST /ics/set': async b => { const c = db().settings.ics.find(c => c.id === b.id); if (!c) throw httpErr(404, 'No such calendar link.'); c.busy = b.busy !== false; store.save(); await refreshIcs(store); return state(); },
    'POST /disconnect/ics': b => { db().settings.ics = db().settings.ics.filter(c => c.id !== b.id); const l = { ...(store.secrets().ics || {}) }; delete l[b.id]; store.setSecrets({ ics: l }); db().events = db().events.filter(e => e.src !== 'ics:' + b.id); store.save(); return state(); },
    'POST /feeds': b => { const s = db().settings; s.feeds = (Array.isArray(b.feeds) ? b.feeds : []).slice(0, 12).filter(f => feed.topics()[f.topic] && /^https:\/\/[\w.-]+\.[a-z]{2,}(\/|$)/i.test(f.url || '')).map(f => ({ topic: f.topic, name: clip(f.name, 30) || new URL(f.url).hostname, url: clip(f.url, 300) })); store.save(); return state(); },
    'GET /export': () => { const { mail, mails, chatq, ...d } = db(); return d; },
    'POST /topics/add': b => { const s = db().settings, name = clip(String(b.name || '').replace(/[^\p{L}\p{N} .&'+-]/gu, ' ').replace(/\s+/g, ' ').trim(), 30); if (name.length < 2) throw httpErr(400, 'Type a topic, such as Formula 1.'); s.topics ||= []; const id = 't' + hash(name.toLowerCase()).slice(0, 8);
      if (feed.topicList().some(t => t.name.toLowerCase() === name.toLowerCase())) throw httpErr(400, 'You have this topic already.'); if (s.topics.length >= 8) throw httpErr(400, 'Eight topics of your own is the most. Remove one first.');
      s.topics.push({ id, name }); store.save(); feed.refresh().then(() => { feed.last = 0; return feed.refresh(); }).catch(() => {}); return state(); },
    'POST /topics/set': b => { const s = db().settings, id = String(b.id || ''); if (!feed.topicList().some(t => t.id === id)) throw httpErr(404, 'No such topic.'); const off = new Set(s.off || []); b.on === false ? off.add(id) : off.delete(id); if (feed.topicList().every(t => off.has(t.id))) throw httpErr(400, 'Keep at least one topic on.'); s.off = [...off]; store.save(); feed.pages = {}; if (b.on !== false) feed.refresh().catch(() => {}); return state(); },
    'POST /topics/remove': b => { const s = db().settings, id = String(b.id || ''); s.topics = (s.topics || []).filter(t => t.id !== id); s.off = (s.off || []).filter(x => x !== id); s.feeds = (s.feeds || []).filter(f => f.topic !== id); feed.items = feed.items.filter(i => i.topic !== id); delete db().feed.topics[id]; feed.pages = {}; feed.save(); store.save(); return state(); },
    // Desk recordings (watch or phone): the summary and what you must do land on Today.
    ...deskRoutes(store, () => setTimeout(() => jobs.desk().catch(() => {}), 300)),
    'POST /forget-all': () => { store.wipe(); store.setSecrets({ gmails: null, ics: null }); db().settings.ics = []; feed.briefs = {}; feed.digests = {}; feed.save(); return state(); },
  };
  let user = null; const jobs = {
    async mail() {
      if (!db().settings.sees.gmail || jobs.m) return; jobs.m = true; let again = false;
      try { for (const g of accounts(store)) { const m = store.box(g.user), first = !m.uid; try { const add = await readMail(store, await fetchMail(store, g, m), m); m.error = ''; m.lastRun = Date.now(); if (m.more) { again = true; delete m.more; } const soon = add.filter(t => t.due); if (add.length) await alert(first ? `I found ${add.length} things in your email` : add[0].title, first ? 'Open Today to check them.' : add[0].ask || `${soon[0] ? when(soon[0]) + ' · ' : ''}${add[0].about || 'From your email'}`); } catch (e) { m.error = clip(e.authenticationFailed ? 'Gmail needs a new app password.' : e.message, 120); } store.save(); } } finally { jobs.m = false; } if (again) setTimeout(() => jobs.mail().catch(() => {}), 4e3).unref?.(); // more is waiting: go on, a part at a time
    },
    async desk() { if (jobs.d) return; jobs.d = true; try { for (let i = 0; i < 5; i++) if (!(await readDesk(store, (t, x) => alert(t, x, true)))) break; } finally { jobs.d = false; } },
    async live() { // each followed match: send the score when it changes; end it when the match is gone or has stood still for 6 hours
      const f = db().follow || {}; if (!Object.keys(f).length || jobs.l) return; jobs.l = true;
      try {
        const { list } = await scores(), now = Date.now(), wk = s => +(String(s || '').split('&').pop().match(/\/(\d+)/)?.[1] || 0);
        for (const [id, x] of Object.entries(f)) {
          const m = list.find(y => y.id === id), state = m ? { aName: m.a.name, aScore: m.a.score, aBat: m.a.bat, bName: m.b.name, bScore: m.b.score, bBat: m.b.bat, live: m.live, note: '' } : null;
          if (m) x.seen = now; const gone = (!m && now - x.seen > 20 * 6e4) || now - x.changed > 6 * 36e5;
          const key = state ? JSON.stringify(state) : x.last; if (!gone && (!state || key === x.last)) continue;
          const last = x.last ? JSON.parse(x.last) : null, out = gone ? { ...(state || last || {}), live: false } : state, urgent = !!(state && last && (wk(state.aScore) > wk(last.aScore) || wk(state.bScore) > wk(last.bScore)));
          if (!out?.aName) { delete f[id]; continue; }
          const r = await fetch(PUSH.replace(/\/alert$/, '/live'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: x.token, sandbox: x.sandbox, state: out, end: gone, urgent }), signal: AbortSignal.timeout(1e4) }).then(r => r.json()).catch(() => ({}));
          if (gone || r.status === 410 || /BadDeviceToken|Unregistered|ExpiredToken/.test(r.reason || '')) delete f[id]; else { x.last = key; x.changed = now; }
        }
      } finally { jobs.l = false; store.save(); }
    },
    async chats() { if (jobs.c) return; jobs.c = true; try { for (let i = 0; i < 6 && db().chatq.length; i++) await readChats(store); } finally { jobs.c = false; } },
    async due() { const now = Date.now(); store.tidy(now);
      // the moment to turn to something has come: say so once. Not for what was already urgent when it arrived, and not on top of its own reminder, step or start
      for (const t of db().tasks) if (t.status === 'open' && t.need !== 'know' && !t.waiting && !t.actSaid) { const at = store.actAt(t); if (at > now || at - t.created < 10 * 6e4) continue; const h = local(now, store.tz).min; if ((h < 7 * 60 || h > 21 * 60 + 30) && !(t.due && t.due - now < 2 * 36e5)) continue; t.actSaid = now; store.save();
        const near = x => x && Math.abs(x - at) < 10 * 6e4; if (now - at > 12 * 36e5 || near(t.due) || near(t.remindAt) || (t.plan || []).some(p => near(p.at))) continue; await alert(t.title, [t.actWhy || 'Time to deal with this', t.due ? 'for ' + when(t) : ''].filter(Boolean).join(' · '), true); } for (const t of db().tasks) if (t.status === 'open' && t.remindAt && t.remindAt <= now) { const at = t.remindAt; t.remindAt = null; store.save(); if (now - at < 3 * 36e5) await alert(t.title, [t.about || t.notes, t.place].filter(Boolean).join(' · ') || 'You asked me to remind you', true); } for (const t of db().tasks) if (t.status === 'open' && t.need !== 'know' && !t.waiting && t.due && !t.alerted) { const at = t.allDay ? parseWhen(local(t.due, store.tz).date + 'T08:00', store.tz) : t.due; if (at <= now) { t.alerted = now; store.save(); if (now - at < 3 * 36e5) await alert(t.title, [t.allDay ? 'Today' : when(t), t.place].filter(Boolean).join(' · '), true); } } },
    async steps() { const now = Date.now(); for (const t of db().tasks) if (t.status === 'open' && !t.waiting) for (const p of t.plan || []) if (p.at && !p.done && !p.said && p.at <= now) { p.said = true; store.save(); if (now - p.at < 3 * 36e5) await alert(p.what, `For: ${t.title}`, true); } },
    // A word about what is open: in the morning what the day holds, in the evening only what is still open or late.
    async brief(evening) {
      if (db().settings.brief === false) return; const now = Date.now(), day = today(), act = db().tasks.filter(t => t.status === 'open' && t.need !== 'know' && !t.waiting), isToday = t => t.due && local(t.due, store.tz).date === day, late = act.filter(t => t.due && local(t.due, store.tz).date < day), due = act.filter(t => isToday(t) && (!evening || t.allDay || t.due < now + 4 * 36e5)), steps = act.flatMap(t => (t.plan || []).filter(p => p.at && !p.done && local(p.at, store.tz).date <= day && !isToday(t)).map(p => p.what));
      const names = [...late.map(t => t.title), ...steps, ...due.map(t => t.title)], n = names.length; if (!n) return;
      await alert(evening ? `${n} ${n === 1 ? 'thing is' : 'things are'} still open` : `${n} ${n === 1 ? 'thing needs' : 'things need'} you today`, clip((late.length ? `${late.length} late. ` : '') + names.slice(0, 3).join(' · '), 140), true);
    },
    async leave() { // a gentle word 10 minutes before you usually go, only for a proven habit, once a day for each place
      if (!db().settings.leaveAlerts || !db().settings.sees.places) return; const l = local(Date.now(), store.tz), part = /Sat|Sun/.test(l.wd) ? 'we' : 'wk', said = (db().left ||= {});
      for (const f of db().facts) { const m = /^leave:([\w.-]+):(wk|we)$/.exec(f.key || ''); if (!m || m[2] !== part || f.level !== 'habit' || f.status !== 'on' || said[f.key] === l.date) continue; const go = Math.round(f.at) - l.min; if (go > 10 || go < 5) continue; said[f.key] = l.date; store.save(); const p = { home: 'home', office: 'the office', school: 'school' }[m[1]] || m[1].replace(/^place\./, '').replace(/_/g, ' '); await alert(`Time to leave ${p} soon`, `You usually go around ${clock(f.at)}`, true); } },
    async news() { await feed.refresh(); const big = await feed.brief().catch(() => []); for (const i of big.slice(0, 1)) { const b = feed.briefs[i.id]; const s = offer(store, { key: 'rule:' + i.id, text: i.title, why: b.means, area: 'work', link: i.link, task: { title: clip(b.act || 'Read: ' + i.title, 100), area: 'work' } }); if (s) await alert('New for your work', i.title); } },
    async think() { if (jobs.t) return; jobs.t = true; try { await understand(store, db().tasks.filter(t => t.status === 'open' && !t.thought && t.kind !== 'reply')); } finally { jobs.t = false; } },
    async reflect() { await reflect(store, feed); },
  };
  const when = t => { const l = local(t.due, store.tz); return (l.date === today() ? 'Today' : l.wd + ' ' + l.date.slice(5).replace('-', '/')) + (t.allDay ? '' : ' ' + clock(l.min)); };
  const alert = async (title, text, timed) => { const h = local(Date.now(), store.tz).min; if (!timed && (h < 6 * 60 || h > 22 * 60 + 30)) return; /* quiet at night, except a time you set */ if (!db().owner) return; await fetch(PUSH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: db().owner, title: clip(title, 90), body: clip(text, 140), screen: 'today' }), signal: AbortSignal.timeout(8e3) }).catch(() => {}); };
  const server = http.createServer(async (req, res) => {
    const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    try {
      const u = new URL(req.url, 'http://x'); if (u.pathname === '/health' || u.pathname === '/assistant/api/health') return send(200, { ok: true, version: VERSION, whisper: await fetch((process.env.WHISPER_URL || 'http://whisper-asr:9000') + '/health', { signal: AbortSignal.timeout(2e3) }).then(r => r.json()).then(w => (w.loaded ? 'ready' : 'loading') + ' ' + w.model).catch(() => 'off') });
      const rp = u.pathname.replace(/^\/assistant\/api/, '');
      if (rp.startsWith('/desk/') && await deskRaw(store, req, res, rp, u.searchParams, async q => { const who = await auth(q); if (db().owner !== who) { db().owner = who; store.save(); } return who; }, () => setTimeout(() => jobs.desk().catch(() => {}), 300))) return;
      if (rp.startsWith('/watch/')) return send(200, await watchApi(store, req, rp, u.searchParams, req.method === 'POST' ? await body(req) : {}, auth));
      const r = R[`${req.method} ${rp}`]; if (!r) return send(404, { error: 'Not found' });
      user = await auth(req); if (db().owner !== user) { db().owner = user; store.save(); }
      send(200, await r(req.method === 'POST' ? await body(req) : {}, u.searchParams));
    } catch (e) { if (!e.status) console.error(req.method, req.url.split('?')[0], e.message); if (!res.headersSent) send(e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server. Try again.' }); }
  });
  return { server, jobs, state };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const store = new Store(process.env.DATA_DIR || '/app/data'), feed = new Feed(store), { server, jobs } = makeApp(store, feed);
  server.listen(+(process.env.PORT || 8793), () => console.log('Inbox assistant', VERSION, 'is ready'));
  const run = (n, f) => Promise.resolve().then(f).catch(e => console.error('job', n, clip(e.message, 200)));
  const every = (ms, n, f) => { setInterval(() => run(n, f), ms); };
  setTimeout(() => run('news', jobs.news), 3e3); setTimeout(() => run('mail', jobs.mail), 2e4); setTimeout(() => run('ics', () => refreshIcs(store)), 1e4);
  every(6e4, 'due', jobs.due); every(6e4, 'desk', jobs.desk); every(6e4, 'live', jobs.live); every(6e4, 'steps', jobs.steps); every(6e4, 'leave', jobs.leave); every(2 * 6e4, 'think', jobs.think); every(30 * 6e4, 'news', jobs.news); every(8 * 6e4, 'feeds', () => feed.refresh()); every(10 * 6e4, 'mail', jobs.mail); every(3 * 6e4, 'chats', jobs.chats); every(30 * 6e4, 'ics', () => refreshIcs(store));
  every(6e4, 'clock', async () => { const l = local(Date.now(), store.tz), d = store.db; if (d.fadeDay !== l.date) { d.fadeDay = l.date; feed.fade(); } for (const [k, at] of [['bm', 435], ['be', 1110]]) if (l.min >= at && l.min < at + 90 && d['r' + k] !== l.date) { d['r' + k] = l.date; store.save(); await jobs.brief(k === 'be'); } for (const [k, at] of [['am', 390], ['pm', 960]]) if (l.min >= at && l.min < at + 120 && d['r' + k] !== l.date) { d['r' + k] = l.date; store.save(); await jobs.reflect(); } });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { store.flush(); process.exit(0); });
  process.on('unhandledRejection', e => console.error('unhandled', clip(e?.message, 200)));
}
