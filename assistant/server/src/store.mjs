import fs from 'node:fs';
import path from 'node:path';
import { readJSON, writeJSON, rid, clip, parseWhen, hash, local } from './util.mjs';

export const AREAS = ['work', 'kids', 'home', 'movie', 'travel', 'other'];
export const NEEDS = ['do', 'attend', 'know'];
export const KINDS = ['todo', 'reply', 'bill', 'idea', 'event'];
const FRESH = () => ({ v: 9, tasks: [], people: [], letters: [], events: [], samples: {}, facts: [], suggestions: [], usage: { day: '', auto: 0, asked: 0 }, mail: { uid: 0, seen: [], lastRun: 0, error: '' }, mails: {}, chatq: [], orders: [], money: [], ics: {}, feed: { topics: {}, tags: {}, hidden: [], opened: [] }, style: [],
  settings: { tz: 'America/Chicago', dailyAuto: 80, quickModel: 'haiku', writeModel: 'sonnet', maxSuggestions: 3, leaveAlerts: true, sees: { calendar: true, gmail: true, places: true, chats: false, money: true }, ics: [], feeds: [] } });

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
    }
    if (d && (d.v || 1) < 7) { // version 7 reads whole conversations and tells apart what to do, attend and know: read the last three weeks again
      const touched = t => t.remindAt || t.talk?.length || t.waiting || (t.plan || []).some(p => p.done); this.db.mail.skip = [...new Set([...(this.db.mail.skip || []), ...this.db.tasks.filter(t => t.source?.type === 'gmail' && t.status !== 'open' && t.status !== 'past').map(t => t.source.label)])].slice(-600);
      this.db.tasks = this.db.tasks.filter(t => t.source?.type !== 'gmail' || t.status !== 'open' || touched(t)); for (const m of Object.values(this.db.mails)) { m.uid = 0; m.lastRun = 0; } for (const t of this.db.tasks) t.need ||= t.kind === 'event' ? 'attend' : 'do'; this.db.usage.auto = 0; this.db.settings.dailyAuto = Math.max(160, this.db.settings.dailyAuto);
    }
    if (d && (d.v || 1) < 9) { // version 9 reads every email of the last 30 days, not only the first sixty, and tells paid from upcoming: read again
      for (const m of Object.values(this.db.mails)) { m.uid = 0; m.lastRun = 0; } this.db.money = []; this.db.orders = []; this.db.usage.auto = 0; this.db.settings.dailyAuto = Math.max(300, this.db.settings.dailyAuto);
    } this.db.v = 9; for (const c of this.db.chatq) delete c.busy; this.flush();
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
  /** When you have to turn to a thing. Claude's own time if it gave one, else the next step of its plan, else a careful guess from its kind. */
  actAt(t) {
    if (t.act) return t.act; const step = (t.plan || []).filter(p => p.at && !p.done).map(p => p.at).sort((a, b) => a - b)[0]; if (step) return Math.min(step, t.due || step);
    if (!t.due) return t.created; const day = n => local(n, this.tz).date, at = (d, hm) => parseWhen(d + 'T' + hm, this.tz), before = (n, k) => day(n - k * 864e5);
    if (t.need === 'attend') return t.allDay ? at(day(t.due), '07:00') : t.due - 45 * 6e4;
    if (t.kind === 'bill') return Math.max(t.created, at(before(t.due, 2), '09:00'));
    if (t.allDay) return Math.max(t.created, at(before(t.due, 1), '18:00')); // a thing for a day: the evening before, when it can be prepared
    const hour = local(t.due, this.tz).min; return hour < 10 * 60 ? Math.max(t.created, at(before(t.due, 1), '18:00')) : Math.max(t.created, t.due - 2 * 36e5);
  }
  addTask(x, source) {
    const title = clip(x.title, 110); if (!title) return null;
    const due = typeof x.due === 'number' ? x.due : parseWhen(x.due, this.tz);
    const area = AREAS.includes(x.area) ? x.area : 'other', kind = KINDS.includes(x.kind) ? x.kind : 'todo', need = NEEDS.includes(x.need) ? x.need : kind === 'event' ? 'attend' : 'do';
    const until = typeof x.until === 'number' ? x.until : parseWhen(x.until, this.tz), who = clip(x.who, 60), remindAt = typeof x.remindAt === 'number' ? x.remindAt : parseWhen(x.remind, this.tz);
    const key = hash([title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), due ? Math.floor(due / 864e5) : '', kind, who.toLowerCase()].join('|'));
    const dup = this.db.tasks.find(t => t.key === key && (t.status === 'open' || Date.now() - t.created < 14 * 864e5)); if (dup && kind !== 'reply') return dup;
    const t = { id: rid(), key, title, kind, need, waiting: false, area, due, allDay: !!due && typeof x.due === 'string' && !/[T ]\d\d:\d\d/.test(x.due), notes: clip(x.notes, 500), place: clip(x.place, 120), ask: clip(x.ask, 140), choices: (Array.isArray(x.choices) ? x.choices : []).slice(0, 4).map(c => clip(c, 40)).filter(Boolean),
      question: clip(x.question, 4000), draft: clip(x.draft, 4000), why: clip(x.why, 160), link: /^https:\/\//.test(x.link || '') ? x.link : '', who, whoAsk: !!x.whoAsk, about: clip(x.about, 400), options: cleanOptions(x.options, this.tz), plan: cleanPlan(x.plan, this.tz), act: (a => (a && (!due || a <= due) ? a : null))(typeof x.act === 'number' ? x.act : parseWhen(x.act, this.tz)), actWhy: clip(x.actWhy, 60), thought: !!(x.about || x.options?.length), until: until && (!due || until >= due) ? until : null, remindAt: remindAt > Date.now() ? remindAt : null, talk: [], mail: x.mail || null, source: { type: source.type, label: clip(source.label, 90) }, status: 'open', created: Date.now() };
    this.db.tasks.unshift(t);
    const old = this.db.tasks.filter(y => y.status !== 'open'); if (old.length > 300) { const drop = new Set(old.slice(300).map(y => y.id)); this.db.tasks = this.db.tasks.filter(y => !drop.has(y.id)); }
    this.save(); return t;
  }
  /** When is this simply over? Bills and things you asked for yourself stay until you finish them. */
  overAt(t) {
    if (t.until) return t.until; if (t.need === 'know') return (t.due && t.due > t.created ? t.due : t.created) + 3 * 864e5; const day = d => parseWhen(local(d, this.tz).date + 'T23:59', this.tz);
    if (t.kind === 'event') return t.due ? (t.allDay ? day(t.due) : t.due + 3 * 36e5) : t.created + 14 * 864e5;
    if (t.kind === 'bill') return t.due ? t.due + 14 * 864e5 : t.created + 30 * 864e5;
    if (t.source.type === 'gmail' || t.source.type === 'chat' || t.source.type === 'desk') return t.due ? day(t.due) : (t.mail?.at || t.created) + 10 * 864e5; return Infinity;
  }
  /** Things whose time has passed leave Today by themselves and go to History. */
  tidy(now = Date.now()) { let n = 0; for (const t of this.db.tasks) if (t.status === 'open' && this.overAt(t) < now) { t.status = 'past'; t.doneAt = now; n++; } if (n) this.save(); return n; }
  /** Something bought that is on its way. The same order is one line that moves on. */
  order(o) {
    const store = clip(o.store, 40), what = clip(o.what, 80); if (!store || !what) return null; const st = ['ordered', 'shipped', 'out', 'pickup', 'delivered', 'delayed', 'cancelled', 'return', 'refunded'].includes(o.status) ? o.status : 'ordered', num = clip(o.number, 40);
    let x = this.db.orders.find(y => y.store.toLowerCase() === store.toLowerCase() && ((num && y.number === num) || (!num && !y.number && y.what.toLowerCase() === what.toLowerCase()))); if (!x) { x = { id: rid(), store, what, number: num, at: o.at || Date.now() }; this.db.orders.unshift(x); }
    if (!x.seen || (o.at || 0) >= x.seen) { x.status = st; x.seen = o.at || Date.now(); const eta = parseWhen(o.eta, this.tz); if (eta) x.eta = eta; if (/^https:\/\//.test(o.link || '')) x.link = o.link; if (what.length > x.what.length && !/^(your )?order$/i.test(what)) x.what = what; }
    this.db.orders = this.db.orders.filter(y => Date.now() - y.seen < (/delivered|refunded|cancelled/.test(y.status) ? 4 : 45) * 864e5).slice(0, 60); this.save(); return x;
  }
  /** An amount from a receipt or bill in your email. Only the shop, the amount and the kind are kept, never an account or card number. */
  spend(o) {
    const who = clip(o.who, 40), amount = Math.round(Math.abs(+o.amount) * 100) / 100; if (!who || !(amount > 0) || amount > 1e6) return null; const type = ['bill', 'purchase', 'refund', 'subscription', 'card'].includes(o.type) ? o.type : 'purchase', at = o.at || Date.now(), due = parseWhen(o.due, this.tz), paid = type === 'card' ? false : o.paid === true || (o.paid !== false && type !== 'bill' && !(due > at));
    const same = this.db.money.find(y => y.who.toLowerCase() === who.toLowerCase() && y.amount === amount && Math.abs(y.at - at) < 12 * 864e5); if (same) { if (paid && !same.paid && same.type !== 'card') { same.paid = true; same.at = at; this.save(); } return null; } // order, shipping note and receipt of one purchase: one line; a bill that was then paid becomes spending
    const key = hash([who.toLowerCase(), amount, type, at].join('|'));
    const x = { id: rid(), key, who, amount, cur: /^[A-Z]{3}$/.test(o.currency || '') ? o.currency : 'USD', type, area: ['groceries', 'food', 'shopping', 'travel', 'home', 'bills', 'tech', 'kids', 'health', 'fun', 'other'].includes(o.area) ? o.area : 'other', paid, due: paid ? null : due, autopay: !!o.autopay, at };
    this.db.money.unshift(x); this.db.money = this.db.money.filter(y => Date.now() - y.at < 100 * 864e5).slice(0, 500); this.save(); return x;
  }
  /** Bills ahead and what the emails show was spent, this month and last. */
  moneyView(now = Date.now()) {
    const ym = n => local(n, this.tz).date.slice(0, 7), cur = ym(now), d = new Date(now); d.setDate(0); const prev = ym(+d), by = {}, sum = { [cur]: 0, [prev]: 0 }, round = v => Math.round(v * 100) / 100;
    const spent = this.db.money.filter(x => x.paid && x.type !== 'card' && x.cur === 'USD'); // only what was really charged; what is still to come is listed apart
    for (const x of spent) { const m = ym(x.at), v = x.type === 'refund' ? -x.amount : x.amount; if (m in sum) sum[m] += v; if (m === cur) { const b = (by[x.area] ||= { area: x.area, amount: 0, who: {} }); b.amount += v; b.who[x.who] = (b.who[x.who] || 0) + v; } }
    const ahead = this.db.money.filter(x => !x.paid && (x.due ? x.due > now - 2 * 864e5 && x.due < now + 60 * 864e5 : now - x.at < 20 * 864e5)).sort((a, b) => (a.due || 9e15) - (b.due || 9e15)).slice(0, 12);
    return { month: round(sum[cur]), last: round(sum[prev]), by: Object.values(by).filter(b => b.amount > 0).sort((a, b) => b.amount - a.amount).map(b => ({ area: b.area, amount: round(b.amount), names: Object.entries(b.who).sort((x, y) => y[1] - x[1]).slice(0, 4).map(x => x[0]) })), due: ahead, coming: round(ahead.filter(x => x.type !== 'card' && x.cur === 'USD').reduce((a, x) => a + x.amount, 0)), recent: spent.slice().sort((a, b) => b.at - a.at).slice(0, 60), since: now - 30 * 864e5 };
  }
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
