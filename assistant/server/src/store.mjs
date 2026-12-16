import fs from 'node:fs';
import path from 'node:path';
import { readJSON, writeJSON, rid, clip, parseWhen, hash, local } from './util.mjs';

export const AREAS = ['work', 'kids', 'home', 'movie', 'travel', 'other'];
export const KINDS = ['todo', 'reply', 'bill', 'idea', 'event'];
const FRESH = () => ({ v: 5, tasks: [], people: [], letters: [], events: [], samples: {}, facts: [], suggestions: [], usage: { day: '', auto: 0, asked: 0 }, mail: { uid: 0, seen: [], lastRun: 0, error: '' }, mails: {}, chatq: [], ics: {}, feed: { topics: {}, tags: {}, hidden: [], opened: [] }, style: [],
  settings: { tz: 'America/Chicago', dailyAuto: 80, quickModel: 'haiku', writeModel: 'sonnet', maxSuggestions: 3, leaveAlerts: true, sees: { calendar: true, gmail: true, places: true, chats: false }, ics: [], feeds: [] } });

export class Store {
  constructor(dir) {
    this.dir = dir; fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'assistant.json'); this.sec = path.join(dir, 'secrets.json');
    const f = FRESH(), d = readJSON(this.file, null);
    if (!d && fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.damaged-' + Date.now()); // never overwrite data that can't be read
    this.db = d ? { ...f, ...d, settings: { ...f.settings, ...d.settings, sees: { ...f.settings.sees, ...d.settings?.sees } }, mail: { ...f.mail, ...d.mail }, feed: { ...f.feed, ...d.feed } } : f;
    if (d && (d.v || 1) < 2) { // version 2 understands emails much better: read the last three weeks again, but leave alone what you already ticked off
      this.db.v = 2; this.db.settings.dailyAuto = Math.max(80, this.db.settings.dailyAuto); this.db.usage.auto = 0;
      this.db.mail.skip = this.db.tasks.filter(t => t.source?.type === 'gmail' && t.status !== 'open' && t.doneAt).map(t => t.source.label); this.db.tasks = this.db.tasks.filter(t => t.source?.type !== 'gmail' || t.doneAt); Object.assign(this.db.mail, { uid: 0, lastRun: 0 }); this.flush();
    }
    if (d && (d.v || 1) < 3) { // version 3 reads all mail (also what you forwarded), learns the family first, and thinks every open thing through
      this.db.v = 3; const m = this.db.mail; m.skip = [...new Set([...(m.skip || []), ...this.db.tasks.filter(t => t.source?.type === 'gmail' && t.status !== 'open' && t.status !== 'past').map(t => t.source.label)])];
      this.db.tasks = this.db.tasks.filter(t => t.source?.type !== 'gmail' || (t.status !== 'open' && t.status !== 'past') || t.remindAt || t.talk?.length || (t.who && !t.whoAsk)); Object.assign(m, { uid: 0, lastRun: 0, family: 0 }); this.db.letters = []; this.db.usage.auto = 0; this.db.settings.dailyAuto = Math.max(120, this.db.settings.dailyAuto); this.flush();
    }
    if (d && (d.v || 1) < 4) { this.db.v = 4; this.db.mail.reread = true; this.db.mail.lastRun = 0; this.flush(); } // version 4 reads what an email shows, not its hidden copy: check the open things again
    const sec = this.secrets(); if (sec.gmail) { // version 5: several Gmail addresses, each with its own place in the mailbox
      const u = sec.gmail.user; this.db.mails[u] = { ...this.db.mail, user: u }; for (const t of this.db.tasks) if (t.mail && !t.mail.acct) t.mail.acct = u; this.setSecrets({ gmails: [sec.gmail], gmail: null }); this.flush();
    } this.db.v = 5; for (const c of this.db.chatq) delete c.busy;
  }
  /** How far one address has been read. */
  box(user) { return (this.db.mails[user] ||= { user, uid: 0, lastRun: 0, error: '' }); }
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 300); }
  flush() { clearTimeout(this.t); writeJSON(this.file, this.db); }
  secrets() { return readJSON(this.sec, {}); }
  setSecrets(p) { const s = { ...this.secrets(), ...p }; for (const k of Object.keys(s)) if (s[k] == null || s[k] === '') delete s[k]; writeJSON(this.sec, s); }
  get tz() { return this.db.settings.tz; }
  wipe() { const s = this.db.settings; this.db = FRESH(); this.db.settings = { ...s, ics: s.ics }; this.flush(); }

  /** Add a task from a person, Claude, an email or a pattern. Cleans every field; the same thing twice is kept once. */
  addTask(x, source) {
    const title = clip(x.title, 110); if (!title) return null;
    const due = typeof x.due === 'number' ? x.due : parseWhen(x.due, this.tz);
    const area = AREAS.includes(x.area) ? x.area : 'other', kind = KINDS.includes(x.kind) ? x.kind : 'todo';
    const until = typeof x.until === 'number' ? x.until : parseWhen(x.until, this.tz), who = clip(x.who, 60), remindAt = typeof x.remindAt === 'number' ? x.remindAt : parseWhen(x.remind, this.tz);
    const key = hash([title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), due ? Math.floor(due / 864e5) : '', kind, who.toLowerCase()].join('|'));
    const dup = this.db.tasks.find(t => t.key === key && (t.status === 'open' || Date.now() - t.created < 14 * 864e5)); if (dup && kind !== 'reply') return dup;
    const t = { id: rid(), key, title, kind, area, due, allDay: !!due && typeof x.due === 'string' && !/[T ]\d\d:\d\d/.test(x.due), notes: clip(x.notes, 500), place: clip(x.place, 120), ask: clip(x.ask, 140), choices: (Array.isArray(x.choices) ? x.choices : []).slice(0, 4).map(c => clip(c, 40)).filter(Boolean),
      question: clip(x.question, 4000), draft: clip(x.draft, 4000), why: clip(x.why, 160), link: /^https:\/\//.test(x.link || '') ? x.link : '', who, whoAsk: !!x.whoAsk, about: clip(x.about, 400), options: cleanOptions(x.options, this.tz), plan: cleanPlan(x.plan, this.tz), thought: !!(x.about || x.options?.length), until: until && (!due || until >= due) ? until : null, remindAt: remindAt > Date.now() ? remindAt : null, talk: [], mail: x.mail || null, source: { type: source.type, label: clip(source.label, 90) }, status: 'open', created: Date.now() };
    this.db.tasks.unshift(t);
    const old = this.db.tasks.filter(y => y.status !== 'open'); if (old.length > 300) { const drop = new Set(old.slice(300).map(y => y.id)); this.db.tasks = this.db.tasks.filter(y => !drop.has(y.id)); }
    this.save(); return t;
  }
  /** When is this simply over? Bills and things you asked for yourself stay until you finish them. */
  overAt(t) {
    if (t.until) return t.until; const day = d => parseWhen(local(d, this.tz).date + 'T23:59', this.tz);
    if (t.kind === 'event') return t.due ? (t.allDay ? day(t.due) : t.due + 3 * 36e5) : t.created + 14 * 864e5;
    if (t.kind === 'bill') return t.due ? t.due + 14 * 864e5 : t.created + 30 * 864e5;
    if (t.source.type === 'gmail' || t.source.type === 'chat') return t.due ? day(t.due) : (t.mail?.at || t.created) + 10 * 864e5; return Infinity;
  }
  /** Things whose time has passed leave Today by themselves and go to History. */
  tidy(now = Date.now()) { let n = 0; for (const t of this.db.tasks) if (t.status === 'open' && this.overAt(t) < now) { t.status = 'past'; t.doneAt = now; n++; } if (n) this.save(); return n; }
  /** Someone in the family or close to you. What is learned about them helps to understand the next email. */
  person(name, role, notes = []) {
    name = clip(name, 40); if (!/^[\p{L}][\p{L}\p{M} .'’-]*$/u.test(name)) return null;
    const first = n => n.toLowerCase().split(/\s+/)[0]; let p = this.db.people.find(x => x.name.toLowerCase() === name.toLowerCase()) || this.db.people.find(x => first(x.name) === first(name) && (!role || !x.role || x.role === role)); /* a full name and a first name are the same person */ if (!p) { if (this.db.people.length >= 20) return null; p = { id: rid(), name, role: '', notes: [] }; this.db.people.push(p); }
    if (['child', 'partner', 'family', 'friend', 'work'].includes(role)) p.role = role;
    for (const n of notes.map(n => clip(n, 100)).filter(Boolean)) if (!p.notes.some(m => m.toLowerCase() === n.toLowerCase())) p.notes.push(n); p.notes = p.notes.slice(-16); this.save(); return p;
  }
}
export const cleanPlan = (a, tz) => (Array.isArray(a) ? a : []).slice(0, 6).map(p => ({ at: parseWhen(p?.when, tz), what: clip(p?.what, 110), done: !!p?.done })).filter(p => p.what);
/** The buttons of a task. Claude proposes them; only these few kinds exist, and none of them sends or pays anything. */
export function cleanOptions(a, tz) {
  const out = []; for (const o of Array.isArray(a) ? a : []) {
    const label = clip(o?.label, 32); if (!label || out.some(x => x.label === label)) continue;
    if (o.do === 'done') out.push({ label, do: 'done' });
    else if (o.do === 'remind') { const at = parseWhen(o.when, tz); if (at > Date.now() + 6e4) out.push({ label, do: 'remind', at }); }
    else if (o.do === 'link' && /^https:\/\/[^\s"'<>]+$/.test(o.link || '')) out.push({ label, do: 'link', link: o.link });
    else if (o.do === 'ask' && clip(o.text, 200)) out.push({ label, do: 'ask', text: clip(o.text, 200) });
  } return out.slice(0, 4);
}
