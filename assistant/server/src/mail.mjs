// Gmail, read only. Ordinary code throws away most mail; Claude reads only short pieces of what is left.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { clip, httpErr, local } from './util.mjs';
import { think } from './claude.mjs';
import { plain } from './feed.mjs';
import { note } from './habits.mjs';

const YES = /\b(school|class(es)?|teacher|practice|lesson|homework|field trip|early (release|dismissal)|pta|campus|isd|daycare|swim|dance|karate|recital|ticket|booking|showtime|cinemark|amc|fandango|appointment|reservation|itinerary|flight|check-?in|invoice|payment due|amount due|bill is|statement is ready|renew(al)?|expires?|deadline|rsvp|registration|delivery|permission slip|conference)\b/i;
const NEVER = /verification code|one[- ]time (pass|code)|security code|\botp\b|password reset|reset your password|sign-?in (attempt|alert)|new device|two-factor|2-step/i;
export function worth(m) { // m: {from, subject, text, bulk}
  const s = m.subject + ' ' + m.text.slice(0, 600); if (NEVER.test(s)) return false;
  if (!YES.test(m.subject + ' ' + m.from) && !(YES.test(s) && !m.bulk)) return false;
  return !(m.bulk && /% off|sale\b|deal|save \$|shop now|last chance|offer/i.test(m.subject));
}
const client = c => new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: c.user, pass: c.pass }, logger: false, connectionTimeout: 20e3, greetingTimeout: 15e3, socketTimeout: 60e3 });
export async function testGmail(user, pass) {
  const c = client({ user, pass }); c.on('error', () => {});
  try { await c.connect(); const b = await c.mailboxOpen('INBOX', { readOnly: true }); const n = b.uidNext; await c.logout(); return n; }
  catch (e) { try { c.close(); } catch {} throw httpErr(400, e.authenticationFailed ? 'Gmail did not accept that app password.' : 'Could not reach Gmail. Try again.'); }
}
export async function fetchMail(store) {
  const g = store.secrets().gmail; if (!g) return [];
  const c = client(g), m = store.db.mail, out = []; c.on('error', () => {}); await c.connect();
  try {
    await c.mailboxOpen('INBOX', { readOnly: true }); // EXAMINE: nothing is marked as read, moved or deleted
    const since = new Date(Date.now() - (m.uid ? 4 : 21) * 864e5); const uids = ((await c.search({ since }, { uid: true })) || []).filter(u => u > m.uid).slice(-150);
    for await (const x of uids.length ? c.fetch(uids, { uid: true, envelope: true, source: { maxLength: 200e3 } }, { uid: true }) : []) {
      const p = await simpleParser(x.source, { skipImageLinks: true }).catch(() => null); if (!p) continue;
      out.push({ uid: x.uid, from: clip(p.from?.text, 120), subject: clip(p.subject, 200), at: +(p.date || x.envelope?.date || Date.now()), text: clip(p.text || plain(p.html || ''), 2500).replace(/\bhttps?:\/\/\S+/g, '[link]'), bulk: p.headers.has('list-unsubscribe') });
    }
    if (uids.length) m.next = uids[uids.length - 1];
  } finally { await c.logout().catch(() => c.close()); }
  return out;
}
export async function readMail(store, mails) {
  const good = mails.filter(worth), added = [], now = local(Date.now(), store.tz);
  for (let i = 0; i < Math.min(good.length, 24); i += 6) {
    const part = good.slice(i, i + 6);
    const r = await think(store, { kind: 'quick', auto: true, data: part.map((m, n) => `EMAIL ${n}\nFrom: ${m.from}\nSent: ${local(m.at, store.tz).date}\nSubject: ${m.subject}\n${m.text}`).join('\n\n-----\n\n'),
      task: `Today is ${now.wd} ${now.date}, ${store.tz}. These are the reader's personal emails. Find only what the reader has to do, attend, pay or know in time. Ignore adverts, newsletters without a date, and anything already over.
Answer {"items":[{"email":number,"title":"short, starts with the thing, at most 9 words","kind":"todo|bill","area":"work|kids|home|movie|travel|other","due":"YYYY-MM-DDTHH:MM or YYYY-MM-DD, exactly as the email says, else null","place":"or null","notes":"one short sentence with the useful detail, or null","sure":true|false}],"habits":[{"key":"movie.taste or kids.class or similar, one word after the dot","text":"a lasting fact about the reader, at most 12 words"}]}. habits only for a clear lasting fact, at most 2. Use empty lists when there is nothing.` });
    for (const x of (Array.isArray(r.items) ? r.items : []).slice(0, 12)) {
      const m = part[x.email]; if (!m) continue;
      const t = store.addTask({ ...x, why: x.sure === false ? 'From an email. Please check the date.' : 'From an email' }, { type: 'gmail', label: `${m.from.replace(/<[^>]*>|"/g, '').trim()} · ${m.subject}` });
      if (t && (!t.due || t.due > Date.now() - 36e5)) added.push(t); else if (t) t.status = 'done';
    }
    for (const h of (Array.isArray(r.habits) ? r.habits : []).slice(0, 2)) if (/^[a-z]+\.[a-z-]{2,30}$/.test(h.key || '') && h.text) note(store.db, 'mail:' + h.key, h.text, 'From your emails');
  }
  if (store.db.mail.next) { store.db.mail.uid = store.db.mail.next; delete store.db.mail.next; } store.save();
  return added;
}
