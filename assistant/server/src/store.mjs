import fs from 'node:fs';
import path from 'node:path';
import { readJSON, writeJSON, rid, clip, parseWhen, hash } from './util.mjs';

export const AREAS = ['work', 'kids', 'home', 'movie', 'travel', 'other'];
export const KINDS = ['todo', 'reply', 'bill', 'idea'];
const FRESH = () => ({ v: 1, tasks: [], events: [], samples: {}, facts: [], suggestions: [], usage: { day: '', auto: 0, asked: 0 }, mail: { uid: 0, seen: [], lastRun: 0, error: '' }, ics: {}, feed: { topics: {}, tags: {}, hidden: [], opened: [] }, style: [],
  settings: { tz: 'America/Chicago', dailyAuto: 40, quickModel: 'haiku', writeModel: 'sonnet', maxSuggestions: 3, leaveAlerts: true, sees: { calendar: true, gmail: true, places: true, chats: false }, ics: [], feeds: [] } });

export class Store {
  constructor(dir) {
    this.dir = dir; fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'assistant.json'); this.sec = path.join(dir, 'secrets.json');
    const f = FRESH(), d = readJSON(this.file, null);
    if (!d && fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.damaged-' + Date.now()); // never overwrite data that can't be read
    this.db = d ? { ...f, ...d, settings: { ...f.settings, ...d.settings, sees: { ...f.settings.sees, ...d.settings?.sees } }, mail: { ...f.mail, ...d.mail }, feed: { ...f.feed, ...d.feed } } : f;
  }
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
    const key = hash([title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), due ? Math.floor(due / 864e5) : '', kind].join('|'));
    const dup = this.db.tasks.find(t => t.key === key && (t.status === 'open' || Date.now() - t.created < 14 * 864e5)); if (dup && kind !== 'reply') return dup;
    const t = { id: rid(), key, title, kind, area, due, allDay: !!due && typeof x.due === 'string' && !/[T ]\d\d:\d\d/.test(x.due), notes: clip(x.notes, 500), place: clip(x.place, 120), ask: clip(x.ask, 140), choices: (Array.isArray(x.choices) ? x.choices : []).slice(0, 4).map(c => clip(c, 40)).filter(Boolean),
      question: clip(x.question, 4000), draft: clip(x.draft, 4000), why: clip(x.why, 160), link: /^https:\/\//.test(x.link || '') ? x.link : '', source: { type: source.type, label: clip(source.label, 90) }, status: 'open', created: Date.now() };
    this.db.tasks.unshift(t);
    const old = this.db.tasks.filter(y => y.status !== 'open'); if (old.length > 300) { const drop = new Set(old.slice(300).map(y => y.id)); this.db.tasks = this.db.tasks.filter(y => !drop.has(y.id)); }
    this.save(); return t;
  }
}
