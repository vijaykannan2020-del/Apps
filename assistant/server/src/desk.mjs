// Desk recordings: from a watch or recorded in the app. Whisper on your own server turns English, Tamil or mixed speech
// into English text (the audio never leaves the server); then the assistant reads it like a chat: a summary card, and tasks for what you must do.
// The watch never signs in: it shows a code, you type it in the app, and it gets its own key that can only upload.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { clip, httpErr, local, rid } from './util.mjs';
import { think } from './claude.mjs';
import { context, THING, HOW, PLAN } from './brain.mjs';

const MAX = 400 * 1024 * 1024, sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const dirOf = store => { const d = path.join(store.dir, 'desk'); fs.mkdirSync(d, { recursive: true }); return d; };
const pairs = new Map(), SYNAPSE = process.env.SYNAPSE_URL || 'http://synapse:8008';
async function readBody(req) { let n = 0; const a = []; for await (const c of req) { n += c.length; if (n > 1e4) throw httpErr(413, 'Too much.'); a.push(c); } try { return a.length ? JSON.parse(Buffer.concat(a)) : {}; } catch { throw httpErr(400, 'Bad request.'); } }

export const deskView = store => ({ watches: (store.secrets().watches || []).map(w => ({ id: w.id, name: w.name, at: w.at })),
  recordings: (store.db.desk || []).slice(0, 100).map(r => ({ id: r.id, at: r.at, ms: r.ms, from: r.from, status: r.status, error: r.error || '', title: r.title || '', summary: r.summary || '', tasks: Array.isArray(r.tasks) ? r.tasks : [] })) });
/** One recording with what was said, for its page. */
export function deskOne(store, id) { const r = (store.db.desk || []).find(x => x.id === id); if (!r) throw httpErr(404, 'That is already gone.'); return { ...deskView(store).recordings.find(x => x.id === id), turns: (r.turns || []).map(t => ({ who: t.who, s: t.s, text: t.text })) }; }

/** Calls that are not the owner's JSON calls: the watch's pairing and uploads (watch key or your sign-in). Returns true when handled. */
export async function deskRaw(store, req, res, p, q, owner, done) {
  const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.method === 'POST' && p === '/desk/pair') {
    for (const [k, v] of pairs) if (v.until < Date.now()) pairs.delete(k);
    if (pairs.size > 20) throw httpErr(429, 'Too many codes. Try again in a few minutes.');
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), pair = crypto.randomBytes(16).toString('hex');
    pairs.set(pair, { code, until: Date.now() + 10 * 6e4, key: '', apple: q.get('kind') === 'apple' }); send(200, { pair, code }); return true;
  }
  if (req.method === 'GET' && p === '/desk/pair') {
    const v = pairs.get(q.get('pair') || ''); if (!v || v.until < Date.now()) throw httpErr(404, 'This code has expired.');
    if (!v.key) send(200, { waiting: true }); else { pairs.delete(q.get('pair')); send(200, { key: v.key }); } return true;
  }
  if (req.method === 'GET' && p === '/desk/audio') { // the app's player sends your sign-in in the header
    await owner(req); const r = (store.db.desk || []).find(x => x.id === q.get('id')); if (!r) throw httpErr(404, 'That is already gone.');
    const f = path.join(dirOf(store), r.id + '.m4a'), size = fs.statSync(f).size, m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) { const a = m[1] ? +m[1] : 0, z = m[2] ? Math.min(+m[2], size - 1) : size - 1; res.writeHead(206, { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${z}/${size}`, 'Content-Length': z - a + 1 }); fs.createReadStream(f, { start: a, end: z }).pipe(res); return true; }
    res.writeHead(200, { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size }); fs.createReadStream(f).pipe(res); return true;
  }
  // You type the watch's code in Inbox. A Galaxy Watch gets a key that can only upload; Inbox on Apple Watch gets its own
  // sign-in to your server (the one this Inbox uses), since it also shows Today and your chats.
  if (req.method === 'POST' && p === '/desk/claim') {
    await owner(req); const b = await readBody(req), code = String(b.code || '').replace(/\D/g, '');
    const v = [...pairs.values()].find(x => x.code === code && x.until > Date.now() && !x.key);
    if (!v) throw httpErr(404, 'That code is wrong or has expired. Look at the watch again.');
    let name = clip(b.name || 'Galaxy Watch', 40);
    if (v.apple) { // same sign-in as the Inbox that typed the code (Synapse does not let you make a second one for yourself)
      v.key = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || ''; name = 'Apple Watch';
      if (!v.key) throw httpErr(401, 'Sign in first.');
    } else v.key = crypto.randomBytes(24).toString('hex');
    store.setSecrets({ watches: [...(store.secrets().watches || []), { id: rid(), name, hash: sha(v.key), at: Date.now() }].slice(-4) });
    send(200, deskView(store)); return true;
  }
  if (req.method === 'POST' && p === '/desk/upload') {
    const tok = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
    const watch = (store.secrets().watches || []).find(w => w.hash === sha(tok)); if (!watch) await owner(req);
    const id = rid(), file = path.join(dirOf(store), id + '.m4a'), part = file + '.part'; let n = 0;
    const out = fs.createWriteStream(part, { mode: 0o600 });
    try { for await (const c of req) { n += c.length; if (n > MAX) throw httpErr(413, 'The recording is too large.'); if (!out.write(c)) await new Promise(r => out.once('drain', r)); } }
    catch (e) { out.destroy(); fs.rmSync(part, { force: true }); throw e; }
    await new Promise(r => out.end(r));
    if (n < 200) { fs.rmSync(part, { force: true }); throw httpErr(400, 'The recording is empty.'); }
    fs.renameSync(part, file);
    (store.db.desk ||= []).unshift({ id, at: +(req.headers['x-started-at'] || 0) || Date.now(), ms: +(req.headers['x-duration-ms'] || 0) || 0, from: watch ? 'watch' : 'phone', status: 'queued', tries: 0 });
    store.db.desk = store.db.desk.slice(0, 200); store.save(); done(); send(200, { id }); return true;
  }
  return false;
}

/** The owner's calls, added to the assistant's own list. */
export const deskRoutes = (store, kick) => ({
  'GET /desk': async () => ({ ...deskView(store), whisper: await fetch(WHISPER + '/health', { signal: AbortSignal.timeout(3e3) }).then(r => r.json()).catch(() => null) }),
  'GET /desk/one': (b, q) => deskOne(store, q.get('id')),
  'POST /desk/forget': b => { store.setSecrets({ watches: (store.secrets().watches || []).filter(w => w.id !== b.id) }); return deskView(store); },
  'POST /desk/retry': b => { const r = (store.db.desk || []).find(x => x.id === b.id); if (!r) throw httpErr(404, 'That is already gone.'); Object.assign(r, { status: 'queued', tries: 0, wait: 0, error: '' }); store.save(); kick(); return deskView(store); },
  'POST /desk/delete': b => { const r = (store.db.desk || []).find(x => x.id === b.id); if (r) { fs.rmSync(path.join(dirOf(store), r.id + '.m4a'), { force: true }); store.db.desk = store.db.desk.filter(x => x !== r); store.save(); } return deskView(store); },
});

const WHISPER = process.env.WHISPER_URL || 'http://whisper-asr:9000';
/** English text of the recording, from Whisper on your own server (any language in, English out). Exported so tests can stand in. */
export async function transcribe(file) {
  const r = await fetch(WHISPER + '/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/mp4' }, body: fs.readFileSync(file), signal: AbortSignal.timeout(4 * 3600e3) })
    .catch(() => { throw httpErr(503, 'Speech to text is starting on your server. It will try again shortly.'); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(clip(j.error || `Speech to text failed (${r.status})`, 200));
  return turnsFromWhisper(j);
}
/** Whisper gives short pieces: join them into paragraphs of about a minute. It does not tell speakers apart. */
export function turnsFromWhisper(j) {
  const turns = [];
  for (const s of j?.segments || []) {
    const text = String(s.text || '').trim(); if (!text) continue; const last = turns.at(-1);
    if (last && s.start - last.s < 60 && last.text.length < 700) last.text += ' ' + text; else turns.push({ who: 'Recording', s: +s.start || 0, text });
  }
  return turns;
}
/** Read waiting recordings: summary card + tasks. One at a time; a failure waits and tries again. */
export async function readDesk(store, alert = async () => {}, steps = { transcribe }) {
  const r = (store.db.desk || []).find(x => x.status === 'queued' && !(x.wait > Date.now())); if (!r) return null;
  const set = p => { Object.assign(r, p); store.save(); };
  try {
    if (!r.turns) {
      set({ status: 'reading' }); set({ turns: await steps.transcribe(path.join(dirOf(store), r.id + '.m4a')) });
    }
    if (!r.turns.length) { set({ status: 'done', title: 'Nothing heard', summary: 'No speech was picked up in this recording.' }); return r; }
    set({ status: 'reading' });
    const l = local(r.at, store.tz), when = `${l.wd} ${l.date} ${l.time}`;
    const x = await think(store, { auto: false, data: `${context(store, 21)}\n\n=====\n\nRECORDING made at the reader's desk, ${when}, ${Math.round(r.ms / 6e4) || 'under 1'} min. It does not say who is speaking; the reader is usually the one recording.\n${r.turns.map(t => `${t.who}: ${t.text}`).join('\n').slice(0, 300000)}`,
      task: `You are reading a recording from the reader's desk: their own spoken notes or a meeting. It was spoken in English, Tamil or both and is translated to English.
Write a short note of it, and find only what the reader must do, attend or remember: what they said they will do, what someone needs from them, and plans with a day or time. Work out relative words ("tomorrow", "Friday") from when it was recorded. Leave out what other people will do themselves and anything already in the open tasks or the calendar. Never invent names, dates or facts.
Answer {"title":"4 to 8 words","summary":"2 to 4 plain sentences: what it was about, what was decided","items":[{"quote":"the words this rests on, at most 25 words",...and the fields of ${THING}}]}. At most 5 items; often fewer. ${HOW}\n${PLAN}` });
    const title = clip(x.title || 'Desk recording', 80), summary = clip(x.summary, 1200), src = { type: 'desk', label: `Recording: ${title}` };
    const mail = q => ({ chat: false, from: r.from === 'watch' ? 'Desk recording (watch)' : 'Desk recording', subject: title, sent: when, at: r.at, text: clip(q || summary, 300) });
    const ids = [];
    for (const it of (Array.isArray(x.items) ? x.items : []).slice(0, 5)) {
      const t = store.addTask({ ...it, link: '', why: '', options: (Array.isArray(it.options) ? it.options : []).filter(o => o?.do !== 'link'), mail: mail(it.quote) }, src); if (t) { if (t.source.type === 'desk') t.source.rec = r.id; ids.push(t.id); }
    }
    const n = ids.length;
    set({ status: 'done', title, summary, error: '', tasks: ids });
    await alert(`Recording: ${title}`, n ? `${n} ${n === 1 ? 'thing' : 'things'} for you on Today` : clip(summary, 120));
  } catch (e) {
    const tries = (r.tries || 0) + (e.status === 503 ? 0 : 1), wait = e.status === 429 ? 30 * 6e4 : e.status === 503 ? 2 * 6e4 : tries * 5 * 6e4; // 503: Whisper still starting, keep waiting
    set({ tries, error: clip(e.message, 200), status: tries >= 4 ? 'failed' : 'queued', wait: Date.now() + wait });
  }
  return r;
}
