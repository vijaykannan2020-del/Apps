// Quorum server: accounts, random rooms, questions, ranks and the pulse.
// Plain Node, no packages. Runs in Docker on the Oracle server next to My Inbox,
// reached through My Inbox's Caddy at https://<inbox domain>/quorum/ .
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Room, blankStats, applySummary, rand } from './core.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8792);
const DATA_DIR = process.env.DATA_DIR || path.join(DIR, '..', 'data');
const CONTENT_DIR = process.env.CONTENT_DIR || path.join(DIR, '..', 'content');
const ORIGINS = (process.env.APP_ORIGIN || 'https://vijaykannan2020-del.github.io').split(',').map(s => s.trim());
const PULSE_MIN = Number(process.env.PULSE_MIN || 20);     // real answers needed before a question shows in the pulse
const WEEK = 6048e5;
const isCountry = (c) => typeof c === 'string' && (c === 'W' || /^[A-Z]{2}$/.test(c));            // any country code, or W for no country
const isCommunity = (c) => typeof c === 'string' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(c);         // home state or region, e.g. IN-TN, US-TX

/* ---------- Content (questions, feed, names for hidden players) ---------- */
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const QUESTIONS = (readJson(path.join(CONTENT_DIR, 'questions.json'), { questions: [] }).questions || []).filter(q => q.id && q.q && q.a && q.b);
const FEED = readJson(path.join(CONTENT_DIR, 'feed.json'), { items: [] }).items || [];
const NAMES = readJson(path.join(CONTENT_DIR, 'names.json'), { IN: [], US: [], W: [] });
const TOPICS = [...new Set(QUESTIONS.map(q => q.topic))];

/* ---------- Saved data: one JSON file, written every 10 s when something changed ---------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'quorum.json');
const db = Object.assign({ users: {}, tokens: {}, tallies: {}, recent: [] }, readJson(DB_FILE, {}));
let dirty = false;
function flush() { if (!dirty) return; dirty = false; const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }
setInterval(flush, 10000).unref();
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { flush(); } finally { process.exit(0); } });

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const weekId = () => Math.floor(Date.now() / WEEK);
const cleanName = (n) => String(n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
function publicUser(u) { return { id: u.id, name: u.name, country: u.country, community: u.community || null, topics: u.topics || null, stats: u.stats, history: u.history || [], created: u.created }; }
function userFor(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
  const uid = m && db.tokens[sha(m[1])];
  return uid ? db.users[uid] : null;
}

/* ---------- Simple per-address limits ---------- */
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (!l.some(t => now - t < 36e5)) hits.delete(k); }, 6e5).unref();
const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

/* ---------- Rooms ---------- */
const rooms = new Map();          // id -> Room
const filling = new Map();        // circle -> Room still in its lobby
const where = new Map();          // uid -> { room, seat }
let roomSeq = 1;

function botNames(circle) {
  const mix = circle === 'IN' ? [['IN', 20], ['W', 3], ['US', 3]] : circle === 'US' ? [['US', 19], ['W', 4], ['IN', 4]] : [['W', 10], ['IN', 8], ['US', 8]];
  const out = [];
  for (const [k, n] of mix) out.push(...[...(NAMES[k] || [])].sort(() => Math.random() - .5).slice(0, n));
  return out;
}
/* Next question for a room: matches the room's circle (or World), is allowed by the players' topics,
   has not been seen by anyone in the room, and is the most divisive one left after a unanimous round. */
function pick(room) {
  const humans = room.humans.map(s => db.users[s.uid]).filter(Boolean);
  const seen = new Set(humans.flatMap(u => u.seen || []));
  const muted = new Set(humans.flatMap(u => (u.topics ? TOPICS.filter(t => !u.topics.includes(t)) : [])));
  // A community question (circle like IN-TN) is asked only when every real player in the room belongs to it.
  const fits = (c) => (c.includes('-') ? humans.length > 0 && humans.every(u => u.community === c) : c === 'W' || c === room.circle || room.circle === 'W');
  const inCircle = QUESTIONS.filter(q => q.circles.some(fits));
  let pool = inCircle.filter(q => !room.used.includes(q.id) && !seen.has(q.id) && !muted.has(q.topic));
  if (!pool.length) pool = inCircle.filter(q => !room.used.includes(q.id) && !muted.has(q.topic));
  if (!pool.length) pool = inCircle.filter(q => !room.used.includes(q.id));
  if (!pool.length) pool = inCircle.length ? inCircle : QUESTIONS;
  const live = (q) => { const t = db.tallies[q.id]; const n = t ? t.a + t.b : 0; return (q.p * 20 + (t ? t.a : 0)) / (20 + n); };   // real answers pull the estimate
  const q = room.div ? pool.slice().sort((x, y) => Math.abs(live(x) - .5) - Math.abs(live(y) - .5))[0] : pool[Math.floor(Math.random() * pool.length)];
  return { ...q, pLive: live(q) };
}
const hooks = {
  asked(seats, q) { for (const s of seats) { const u = db.users[s.uid]; if (!u) continue; (u.seen || (u.seen = [])).push(q.id); if (u.seen.length > Math.max(40, QUESTIONS.length - 12)) u.seen.splice(0, u.seen.length - 40); } dirty = true; },
  tally(q, choice) { const t = db.tallies[q.id] || (db.tallies[q.id] = { a: 0, b: 0 }); t[choice]++; t.ts = Date.now(); dirty = true; },
  done(seat, sum, room) {
    const u = db.users[seat.uid]; if (!u) return;
    applySummary(u.stats, sum);
    if (!u.week || u.week.id !== weekId()) u.week = { id: weekId(), games: 0, wwins: 0 };
    u.week.games++;
    // A win counts for more when more real people were in the room (stops farming quiet rooms).
    if (sum.won) u.week.wwins += 0.3 + 0.7 * Math.min(1, (sum.humans - 1) / 5);
    (u.history || (u.history = [])).unshift({ won: sum.won, round: sum.outRound, final: sum.final && !sum.won, size: sum.size, circle: room.circle, ts: Date.now() });
    u.history = u.history.slice(0, 12);
    dirty = true;
  },
};
function joinRoom(u, ip) {
  leaveRoom(u.id);
  const circle = isCountry(u.country) ? u.country : 'W';
  const now = Date.now();
  let room = filling.get(circle);
  // Random rooms only: people on the same connection are never seated together.
  if (!room || room.phase !== 'lobby' || room.seats.length >= room.size || room.phaseEnds - now < 800 || room.seats.some(s => s.ip && s.ip === ip)) {
    room = new Room({ id: 'r' + (roomSeq++), circle, size: Math.floor(rand(13, 26)), now, pick, hooks, botNames: botNames(circle) });
    rooms.set(room.id, room); filling.set(circle, room);
  }
  const seat = room.addHuman(u.id, u.name, now, { ip });
  if (!seat) return null;
  where.set(u.id, { room, seatRef: seat });
  return room;
}
const seatOf = (w) => (w.seatRef.human && w.seatRef.uid ? w.seatRef.id : -1);
function leaveRoom(uid) { const w = where.get(uid); if (!w) return; const id = seatOf(w); if (id >= 0) w.room.leave(id, Date.now()); where.delete(uid); wake(w.room); }

/* Long-poll: a waiting request is answered the moment its room changes, or after 15 s. */
const waiters = new Map();        // room id -> Set of {res, uid, since, timer}
function wake(room) {
  const set = waiters.get(room.id); if (!set) return;
  for (const w of [...set]) if (room.seq > w.since) { clearTimeout(w.timer); set.delete(w); sendView(w.res, room, w.uid); }
}
function sendView(res, room, uid) { const w = where.get(uid); json(res, 200, room.view(w && w.room === room ? seatOf(w) : -1, Date.now())); }
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const before = room.seq; room.tick(now); room._now = now;
    if (room.seq !== before) wake(room);
    if (room.dead || (now - room.lastSeen > 45000 && room.phase !== 'lobby')) {            // finished, or everyone real has gone
      for (const s of room.humans) { const w = where.get(s.uid); if (w && w.room === room) where.delete(s.uid); }
      rooms.delete(room.id); waiters.delete(room.id); if (filling.get(room.circle) === room) filling.delete(room.circle);
    }
  }
}, 200).unref();

/* ---------- Ranks and pulse ---------- */
function ranks(me) {
  const id = weekId();
  const score = (w) => (w.wwins + 1.2) / (w.games + 20);
  const rows = Object.values(db.users).filter(u => u.week && u.week.id === id && u.week.games >= 5).map(u => ({ id: u.id, name: u.name, games: u.week.games, wins: Math.round(u.week.wwins * 10) / 10, sc: score(u.week) })).sort((a, b) => b.sc - a.sc);
  const pos = rows.findIndex(r => r.id === me.id);
  const mine = me.week && me.week.id === id ? me.week : { games: 0, wwins: 0 };
  return { week: id, resetsAt: (id + 1) * WEEK, top: rows.slice(0, 50).map(({ sc, ...r }) => r), me: { name: me.name, games: mine.games, wins: Math.round(mine.wwins * 10) / 10, pos: pos < 0 ? null : pos + 1, need: Math.max(0, 5 - mine.games) }, total: rows.length };
}
function pulse(country) {
  return QUESTIONS.map(q => ({ q, t: db.tallies[q.id] })).filter(x => x.t && x.t.a + x.t.b >= PULSE_MIN && (x.q.circles.includes(country) || x.q.circles.includes('W')))
    .sort((x, y) => (y.t.ts || 0) - (x.t.ts || 0)).slice(0, 30).map(({ q, t }) => ({ id: q.id, q: q.q, a: q.a, b: q.b, topic: q.topic, ca: t.a, cb: t.b }));
}

/* ---------- HTTP ---------- */
function cors(req, res) {
  const o = req.headers.origin;
  if (o && (ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o))) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Max-Age', '86400');
}
function json(res, code, body) { if (res.writableEnded) return; res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
function body(req) {
  return new Promise((resolve) => { let s = ''; req.on('data', c => { s += c; if (s.length > 4096) req.destroy(); }); req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { resolve({}); } }); req.on('error', () => resolve({})); });
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://x'), p = url.pathname, ip = ipOf(req);
  try {
    if (p === '/api/health') return json(res, 200, { ok: true, questions: QUESTIONS.length, topics: TOPICS, rooms: rooms.size, players: Object.keys(db.users).length, version: 1 });

    if (p === '/api/auth/guest' && req.method === 'POST') {
      if (limited('guest:' + ip, 12, 36e5)) return json(res, 429, { error: 'Too many new accounts from this connection. Try again in an hour.' });
      const b = await body(req), token = crypto.randomBytes(32).toString('hex'), id = 'u_' + crypto.randomBytes(8).toString('hex');
      const u = { id, name: cleanName(b.name) || 'Guest ' + Math.floor(1000 + Math.random() * 9000), country: isCountry(b.country) ? b.country : 'W', community: isCommunity(b.community) ? b.community : null, stats: blankStats(), seen: [], history: [], created: Date.now() };
      if (Array.isArray(b.topics)) { const t = b.topics.filter(x => TOPICS.includes(x)); u.topics = t.length && t.length < TOPICS.length ? t : null; }
      db.users[id] = u; db.tokens[sha(token)] = id; dirty = true;
      return json(res, 200, { token, user: publicUser(u) });
    }

    const u = userFor(req);
    if (p.startsWith('/api/') && !u) return json(res, 401, { error: 'Sign in again.' });

    if (p === '/api/me' && req.method === 'GET') return json(res, 200, { user: publicUser(u), topics: TOPICS });
    if (p === '/api/me' && req.method === 'POST') {
      const b = await body(req);
      if (b.name !== undefined) { const n = cleanName(b.name); if (n) u.name = n; }
      if (isCountry(b.country)) u.country = b.country;
      if (b.community !== undefined) u.community = isCommunity(b.community) ? b.community : null;
      if (Array.isArray(b.topics)) { const t = b.topics.filter(x => TOPICS.includes(x)); u.topics = t.length && t.length < TOPICS.length ? t : null; }
      dirty = true; return json(res, 200, { user: publicUser(u), topics: TOPICS });
    }
    if (p === '/api/room/join' && req.method === 'POST') {
      if (limited('join:' + u.id, 40, 6e5)) return json(res, 429, { error: 'Slow down a little, then enter again.' });
      const room = joinRoom(u, ip);
      if (!room) return json(res, 503, { error: 'No room could be opened. Try again.' });
      return sendView(res, room, u.id);
    }
    if (p === '/api/room/state' && req.method === 'GET') {
      const w = where.get(u.id); if (!w) return json(res, 404, { error: 'You are not in a room.' });
      const room = w.room; room.lastSeen = Date.now();
      const since = Number(url.searchParams.get('since') || 0);
      if (room.seq > since) return sendView(res, room, u.id);
      const set = waiters.get(room.id) || (waiters.set(room.id, new Set()), waiters.get(room.id));
      const entry = { res, uid: u.id, since, timer: setTimeout(() => { set.delete(entry); sendView(res, room, u.id); }, 15000) };
      set.add(entry); req.on('close', () => { clearTimeout(entry.timer); set.delete(entry); });
      return;
    }
    if (p === '/api/room/answer' && req.method === 'POST') {
      const w = where.get(u.id); if (!w) return json(res, 404, { error: 'You are not in a room.' });
      const b = await body(req); w.room.lastSeen = Date.now();
      const ok = w.room.answer(seatOf(w), b.choice, Date.now());
      if (ok) wake(w.room);
      return json(res, ok ? 200 : 409, ok ? { ok: true } : { error: 'Too late for this question.' });
    }
    if (p === '/api/room/leave' && req.method === 'POST') { leaveRoom(u.id); return json(res, 200, { ok: true, user: publicUser(u) }); }
    if (p === '/api/ranks') return json(res, 200, ranks(u));
    if (p === '/api/pulse') return json(res, 200, { min: PULSE_MIN, items: pulse(u.country) });
    if (p === '/api/feed') return json(res, 200, { items: FEED.filter(f => f.circles.includes(u.country) || f.circles.includes('W') || u.country === 'W') });
    return json(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(new Date().toISOString(), p, e);
    return json(res, 500, { error: 'Something went wrong on the server.' });
  }
});
server.listen(PORT, () => console.log(`${new Date().toISOString()} quorum server on :${PORT} with ${QUESTIONS.length} questions`));
export { server, db, rooms };
