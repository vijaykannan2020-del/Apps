import fs from 'node:fs';
import crypto from 'node:crypto';
export const rid = () => crypto.randomBytes(6).toString('hex');
export const clip = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
export function readJSON(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }
export function writeJSON(f, v) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v), { mode: 0o600 }); fs.renameSync(t, f); }
export const httpErr = (status, message) => Object.assign(new Error(message), { status });
export const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
/** "2026-12-16 Wed 14:05" in a time zone */
export function local(ts, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, wd: p.weekday, min: +p.hour * 60 + +p.minute };
}
/** Wall-clock time in a zone -> UTC ms. Accepts "2026-12-16", "2026-12-16T14:30" (local), or a full ISO time with a zone. */
export function parseWhen(s, tz) {
  if (!s || typeof s !== 'string') return null;
  if (/(Z|[+-]\d\d:?\d\d)$/.test(s) && s.includes('T')) { const t = Date.parse(s); return Number.isNaN(t) ? null : t; }
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/.exec(s); if (!m) return null;
  const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 9), +(m[5] ?? 0));
  if (new Date(want).getUTCDate() !== +m[3]) return null;
  let t = want;
  for (let i = 0; i < 3; i++) { const l = local(t, tz); const got = Date.parse(`${l.date}T${l.time}:00Z`); t += want - got; }
  return t;
}
export const validTz = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };
export const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };
export const clock = min => { min = Math.round(min); const h = Math.floor(min / 60) % 24, m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
