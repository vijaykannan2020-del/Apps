// Learning is counting, not guessing: the same thing at about the same time, again and again, becomes a habit.
// Samples: key -> [{d:'2026-12-16', m: minutes after midnight}]. Old ones fade after 30 days, so new patterns take over.
import { median, clock, rid, clip } from './util.mjs';
const KEEP = 30, PLACE = { home: 'home', office: 'the office', school: 'school' };
const DAYS = { wk: 'on weekdays', we: 'on weekends', Mon: 'on Mondays', Tue: 'on Tuesdays', Wed: 'on Wednesdays', Thu: 'on Thursdays', Fri: 'on Fridays', Sat: 'on Saturdays', Sun: 'on Sundays' };

export function addSample(db, key, d, m) {
  if (!/^[\w:.-]{3,80}$/.test(key) || !/^\d{4}-\d\d-\d\d$/.test(d) || !(m >= 0 && m < 1440)) return;
  const a = (db.samples[key] ||= []); if (a.some(x => x.d === d && Math.abs(x.m - m) < 20)) return;
  a.push({ d, m: Math.round(m) }); a.sort((x, y) => (x.d < y.d ? -1 : 1)); if (a.length > 60) a.splice(0, a.length - 60);
}
export function habitOf(samples, today) {
  const cut = new Date(Date.parse(today) - KEEP * 864e5).toISOString().slice(0, 10);
  const a = samples.filter(x => x.d >= cut), days = new Set(a.map(x => x.d)).size; if (days < 2) return null;
  const mid = median(a.map(x => x.m)), near = a.filter(x => Math.abs(x.m - mid) <= 25), n = new Set(near.map(x => x.d)).size, steady = n / days;
  const last = a[a.length - 1].d, age = (Date.parse(today) - Date.parse(last)) / 864e5;
  if (age > 14 || steady < 0.6) return null;
  return { at: mid, count: n, level: n >= 5 ? 'habit' : 'guess' };
}
/** "leave:home:wk" -> a sentence. Phone names for places the person labelled come as leave:place.Name:wk */
export function say(key, at) {
  const [act, p, day] = key.split(':'); const place = PLACE[p] || (p || '').replace(/^place\./, '').replace(/_/g, ' '); const when = DAYS[day] || '';
  if (act === 'leave') return `You leave ${place} around ${clock(at)} ${when}`.trim();
  if (act === 'arrive') return `You reach ${place} around ${clock(at)} ${when}`.trim();
  return null;
}
export function learn(db, today) {
  for (const [key, a] of Object.entries(db.samples)) {
    const h = habitOf(a, today), old = db.facts.find(f => f.key === key);
    if (old?.status === 'forgotten' || old?.status === 'fixed') continue;
    if (!h) { if (old) db.facts = db.facts.filter(f => f !== old); continue; }
    const text = say(key, h.at); if (!text) continue;
    const v = { text, count: h.count, level: h.level, at: h.at, evidence: `Seen on ${h.count} days` };
    old ? Object.assign(old, v) : db.facts.push({ id: rid(), key, status: 'on', ...v });
  }
}
/** Something Claude or the app noticed more than once (writing style, movie taste). */
export function note(db, key, text, evidence) {
  const f = db.facts.find(x => x.key === key); if (f) { if (f.status !== 'on') return f; f.count++; f.text = clip(text, 120); f.evidence = clip(evidence, 80) || f.evidence; f.level = f.count >= 4 ? 'habit' : 'guess'; return f; }
  const n = { id: rid(), key, status: 'on', text: clip(text, 120), count: 1, level: 'guess', evidence: clip(evidence, 80) }; db.facts.push(n); return n;
}
export const known = db => db.facts.filter(f => f.status === 'on' || f.status === 'fixed').map(f => `- ${f.text}${f.level === 'guess' && f.status !== 'fixed' ? ' (not sure yet)' : ''}`).join('\n');
