// Desk recordings: from the Galaxy Watch on the desk, or recorded in the app. Sarvam turns English, Tamil or mixed speech
// into an English transcript with speakers; then the assistant reads it like a chat: a summary card, and tasks for what you must do.
// The watch never signs in: it shows a code, you type it in the app, and it gets its own key that can only upload.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { clip, httpErr, local, rid } from './util.mjs';
import { think } from './claude.mjs';
import { context, THING, HOW, PLAN } from './brain.mjs';

const MAX = 400 * 1024 * 1024, sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const dirOf = store => { const d = path.join(store.dir, 'desk'); fs.mkdirSync(d, { recursive: true }); return d; };
const pairs = new Map(), SYNAPSE = process.env.SYNAPSE_URL || 'http://synapse:8008';
async function readBody(req) { let n = 0; const a = []; for await (const c of req) { n += c.length; if (n > 1e4) throw httpErr(413, 'Too much.'); a.push(c); } try { return a.length ? JSON.parse(Buffer.concat(a)) : {}; } catch { throw httpErr(400, 'Bad request.'); } }

export const deskView = store => ({ sarvam: !!store.secrets().sarvamKey, watches: (store.secrets().watches || []).map(w => ({ id: w.id, name: w.name, at: w.at })),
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
  // sign-in to your server (a new device of your account, made with your sign-in), since it also shows Today and your chats.
  if (req.method === 'POST' && p === '/desk/claim') {
    const who = await owner(req), b = await readBody(req), code = String(b.code || '').replace(/\D/g, '');
    const v = [...pairs.values()].find(x => x.code === code && x.until > Date.now() && !x.key);
    if (!v) throw httpErr(404, 'That code is wrong or has expired. Look at the watch again.');
    let name = clip(b.name || 'Galaxy Watch', 40);
    if (v.apple) {
      const tok = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
      const r = await fetch(`${SYNAPSE}/_synapse/admin/v1/users/${encodeURIComponent(who)}/login`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15e3) });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw httpErr(502, 'Your server could not sign in the watch. Try again.');
      v.key = j.access_token; name = 'Apple Watch';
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
  'GET /desk': () => deskView(store),
  'GET /desk/one': (b, q) => deskOne(store, q.get('id')),
  'POST /desk/forget': b => { store.setSecrets({ watches: (store.secrets().watches || []).filter(w => w.id !== b.id) }); return deskView(store); },
  'POST /desk/key': b => {
    const k = String(b.key || '').trim(); if (k && !/^[\w-]{10,200}$/.test(k)) throw httpErr(400, 'That does not look like a Sarvam key.');
    store.setSecrets({ sarvamKey: k || null }); for (const r of store.db.desk || []) if (r.status === 'failed' && r.setup) Object.assign(r, { status: 'queued', tries: 0, setup: false, error: '' });
    store.save(); kick(); return deskView(store);
  },
  'POST /desk/retry': b => { const r = (store.db.desk || []).find(x => x.id === b.id); if (!r) throw httpErr(404, 'That is already gone.'); Object.assign(r, { status: 'queued', tries: 0, wait: 0, error: '' }); store.save(); kick(); return deskView(store); },
  'POST /desk/delete': b => { const r = (store.db.desk || []).find(x => x.id === b.id); if (r) { fs.rmSync(path.join(dirOf(store), r.id + '.m4a'), { force: true }); store.db.desk = store.db.desk.filter(x => x !== r); store.save(); } return deskView(store); },
});

function run(cmd, args, ms) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; const t = setTimeout(() => p.kill('SIGKILL'), ms);
    p.stderr.on('data', d => { if (e.length < 2000) e += d; }); p.on('error', x => { clearTimeout(t); rej(new Error(`${cmd}: ${x.code}`)); });
    p.on('close', c => { clearTimeout(t); c === 0 ? res() : rej(new Error(clip(e || `${cmd} failed`, 200))); });
  });
}
/** English turns with speakers. Exported so tests can stand in for Sarvam. */
export async function transcribe(file, key) {
  const { SarvamAIClient } = await import('sarvamai');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-')), wav = path.join(tmp, 'audio.wav'), out = path.join(tmp, 'out');
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '16000', wav], 10 * 6e4);
    const job = await new SarvamAIClient({ apiSubscriptionKey: key }).speechToTextJob.createJob({ model: 'saaras:v4', mode: 'translate', languageCode: 'unknown', withDiarization: true });
    await job.uploadFiles([wav], 600); await job.start(); await job.waitUntilComplete(5, 3 * 3600);
    const r = await job.getFileResults(); if (!r.successful?.length) throw new Error(r.failed?.[0]?.error_message || 'Sarvam could not read this recording.');
    fs.mkdirSync(out); await job.downloadOutputs(out);
    const f = fs.readdirSync(out).find(x => x.endsWith('.json')); if (!f) throw new Error('Sarvam sent no transcript.');
    return turnsFrom(JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
export function turnsFrom(data) {
  const names = new Map(), turns = [];
  for (const e of data?.diarized_transcript?.entries || []) {
    const text = String(e.transcript || '').trim(); if (!text) continue; const id = String(e.speaker_id ?? '?');
    if (!names.has(id)) names.set(id, `Speaker ${names.size + 1}`); const who = names.get(id), last = turns.at(-1);
    if (last && last.who === who) last.text += ' ' + text; else turns.push({ who, s: +e.start_time_seconds || 0, text });
  }
  if (!turns.length && String(data?.transcript || '').trim()) turns.push({ who: 'Speaker 1', s: 0, text: String(data.transcript).trim() });
  return turns;
}

/** Read waiting recordings: summary card + tasks. One at a time; a failure waits and tries again. */
export async function readDesk(store, alert = async () => {}, steps = { transcribe }) {
  const r = (store.db.desk || []).find(x => x.status === 'queued' && !(x.wait > Date.now())); if (!r) return null;
  const set = p => { Object.assign(r, p); store.save(); };
  try {
    if (!r.turns) {
      const key = store.secrets().sarvamKey; if (!key) { set({ status: 'failed', setup: true, error: 'Add your Sarvam key in Your assistant > Desk recorder.' }); return r; }
      set({ status: 'reading' }); set({ turns: await steps.transcribe(path.join(dirOf(store), r.id + '.m4a'), key) });
    }
    if (!r.turns.length) { set({ status: 'done', title: 'Nothing heard', summary: 'No speech was picked up in this recording.' }); return r; }
    set({ status: 'reading' });
    const l = local(r.at, store.tz), when = `${l.wd} ${l.date} ${l.time}`;
    const x = await think(store, { auto: false, data: `${context(store, 21)}\n\n=====\n\nRECORDING made at the reader's desk, ${when}, ${Math.round(r.ms / 6e4) || 'under 1'} min. Speaker labels are automatic; the reader is usually the one who speaks most or first.\n${r.turns.map(t => `${t.who}: ${t.text}`).join('\n').slice(0, 300000)}`,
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
    const tries = (r.tries || 0) + 1, wait = e.status === 429 ? 30 * 6e4 : tries * 5 * 6e4;
    set({ tries, error: clip(e.message, 200), status: tries >= 4 && e.status !== 429 ? 'failed' : 'queued', wait: Date.now() + wait });
  }
  return r;
}
