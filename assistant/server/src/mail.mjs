// Gmail, read only. Ordinary code throws away most mail; Claude reads only short pieces of what is left.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { clip, httpErr, local } from './util.mjs';
import { think } from './claude.mjs';
import { plain } from './feed.mjs';
import { note } from './habits.mjs';
import { context, THING, HOW } from './brain.mjs';

const YES = /\b(school|class(es)?|teacher|practice|lesson|homework|field trip|early (release|dismissal)|pta|campus|isd|daycare|swim|dance|karate|recital|ticket|booking|showtime|cinemark|amc|fandango|appointment|reservation|itinerary|flight|check-?in|invoice|payment due|amount due|bill is|statement is ready|renew(al)?|expires?|deadline|rsvp|registration|delivery|permission slip|conference|parentsquare|classdojo|seesaw|brightwheel|remind|kindergarten|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)[- ]grade|bring|wear|pajama|spirit (day|week)|volunteer|order (confirmed|confirmation)|seats?|movie|theat(er|re)|doctor|dentist|clinic|pharmacy|insurance|lease|rent|warranty|visa|passport)\b/i;
const NEVER = /verification code|one[- ]time (pass|code)|security code|\botp\b|password reset|reset your password|sign-?in (attempt|alert)|new device|two-factor|2-step/i;
export function worth(m) { // m: {from, subject, text, bulk}
  const s = m.subject + ' ' + m.text.slice(0, 600); if (NEVER.test(s)) return false;
  if (m.bulk && !YES.test(m.subject + ' ' + m.from + ' ' + m.text.slice(0, 250))) return false; // a person wrote it: always read. A mailing list: only if it looks useful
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
    const since = new Date(Date.now() - 21 * 864e5); const uids = ((await c.search({ since }, { uid: true })) || []).filter(u => u > m.uid).slice(-150);
    for await (const x of uids.length ? c.fetch(uids, { uid: true, envelope: true, source: { maxLength: 200e3 } }, { uid: true }) : []) {
      const p = await simpleParser(x.source, { skipImageLinks: true }).catch(() => null); if (!p) continue;
const links = [], text = clip((p.text || plain(p.html || '')).replace(/\bhttps?:\/\/[^\s<>()"']+/g, u => { if (links.length > 11 || u.length > 600 || /unsubscribe|optout|privacy|\.(png|gif|jpe?g)\b/i.test(u) || !u.startsWith('https')) return ''; links.push(u); return `[L${links.length}]`; }).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n'), 3000);
      out.push({ uid: x.uid, from: clip(p.from?.text, 120), subject: clip(p.subject, 200), at: +(p.date || x.envelope?.date || Date.now()), text, links, bulk: p.headers.has('list-unsubscribe') });
    }
    if (uids.length) m.next = uids[uids.length - 1];
  } finally { await c.logout().catch(() => c.close()); }
  return out;
}
const name = m => m.from.replace(/<[^>]*>|"/g, '').trim();
export async function readMail(store, mails) {
  const skip = new Set(store.db.mail.skip || []), label = m => clip(`${name(m)} · ${m.subject}`, 90), good = mails.filter(m => worth(m) && !skip.has(label(m))).slice(-40), added = [], sent = m => { const l = local(m.at, store.tz); return `${l.wd} ${l.date} ${l.time}`; };
  for (let i = 0; i < good.length; i += 5) {
    const part = good.slice(i, i + 5), kids = store.db.people.filter(p => p.role === 'child').map(p => p.name);
    const r = await think(store, { auto: true, data: `${context(store, 21)}\n\nEarlier emails, one line each:\n${store.db.letters.slice(-40).join('\n') || 'none'}\n\n=====\n\n` + part.map((m, n) => `EMAIL ${n}\nFrom: ${m.from}\nSent: ${sent(m)}\nSubject: ${m.subject}\n${m.text}`).join('\n\n-----\n\n'),
      task: `You are reading new personal emails for the reader, a parent of two, like a thoughtful human assistant who knows the family. First understand each email: who wrote it, about which person, what is really needed, by when, and whether it is already over at the time "Now". Then give only what the reader must do, attend, pay or know in time.
Leave out: adverts, newsletters, receipts with nothing to do, anything already over (a film last Saturday, a past school day), and anything that is in the calendar or open tasks already. Two emails about the same thing are one item. Several things to bring or do for the same day and person are one item.
Who: use the people and the notes about them (class, teacher, school, activity) and what earlier emails show. If it is for a child and you cannot tell which one, set "who" to null, "who_unclear" to true, "ask" to ${kids.length > 1 ? `"Is this for ${kids.slice(0, -1).join(', ')} or ${kids[kids.length - 1]}?" and "choices" to ${JSON.stringify([...kids, 'Both'].slice(0, 4))}` : '"Which child is this for?" and "choices" to []'}. Never guess.
Links appear as [L1], [L2]: in an option or "link" write that email's "L1".
Answer {"items":[{"email":number,"who_unclear":false,"clue":"the class, teacher, team or group named in the email, or null","link":"L1 or null",...and the fields of ${THING}}],"letters":[{"email":number,"line":"who, about whom, what, in at most 14 words"}],"people":[{"name":"","role":"child|partner|family","notes":["a lasting fact an email shows clearly, such as a child's class, teacher or activity, at most 12 words"]}],"habits":[{"key":"movie.taste","text":"a lasting fact about the reader, at most 12 words"}]}. people: only family members that an email clearly names as such. habits: at most 2, key like area.word. Empty lists when there is nothing. ${HOW}` });
    for (const x of (Array.isArray(r.items) ? r.items : []).slice(0, 12)) {
      const m = part[x.email]; if (!m) continue; const url = l => m.links?.[+/^\[?L(\d+)\]?$/.exec(l || '')?.[1] - 1] || '';
      const t = store.addTask({ ...x, link: url(x.link), whoAsk: x.who_unclear === true, options: (Array.isArray(x.options) ? x.options : []).map(o => (o?.do === 'link' ? { ...o, link: url(o.link) } : o)), why: '', mail: { from: m.from, subject: m.subject, sent: sent(m), at: m.at, text: clip(m.text, 1800), clue: clip(x.clue, 60) } }, { type: 'gmail', label: label(m) });
      if (t?.status === 'open') added.push(t);
    }
    for (const l of (Array.isArray(r.letters) ? r.letters : []).slice(0, 5)) if (part[l.email] && l.line) store.db.letters.push(`${sent(part[l.email]).slice(0, 14)}: ${clip(l.line, 130)}`); store.db.letters = store.db.letters.slice(-80);
    for (const p of (Array.isArray(r.people) ? r.people : []).slice(0, 4)) store.person(p.name, p.role, Array.isArray(p.notes) ? p.notes : []);
    if (part[part.length - 1].uid > store.db.mail.uid) store.db.mail.uid = part[part.length - 1].uid; store.save(); // if the next part fails, this one is not read twice
    for (const h of (Array.isArray(r.habits) ? r.habits : []).slice(0, 2)) if (/^[a-z]+\.[a-z-]{2,30}$/.test(h.key || '') && h.text) note(store.db, 'mail:' + h.key, h.text, 'From your emails');
  }
  if (store.db.mail.next) { store.db.mail.uid = store.db.mail.next; delete store.db.mail.next; } store.tidy(); store.save();
  return added.filter(t => t.status === 'open');
}
