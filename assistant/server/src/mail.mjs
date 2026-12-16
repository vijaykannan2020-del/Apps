// Gmail, read only. Ordinary code throws away most mail; Claude reads only short pieces of what is left.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { clip, httpErr, local } from './util.mjs';
import { think } from './claude.mjs';
import { visible } from './visible.mjs';
import { note } from './habits.mjs';
import { context, change, THING, HOW, PLAN } from './brain.mjs';

const YES = /\b(order(ed)?|pick(ed)? ?up|purchase|cancell?ed|bill|invoice|shipp(ed|ing)|deliver(ed|y)|tracking|out for delivery|receipt|refund|return|statement|subscription|payment|autopay|charged|school|class(es)?|teacher|practice|lesson|homework|field trip|early (release|dismissal)|pta|campus|isd|daycare|swim|dance|karate|recital|ticket|booking|showtime|cinemark|amc|fandango|appointment|reservation|itinerary|flight|check-?in|invoice|payment due|amount due|bill is|statement is ready|renew(al)?|expires?|deadline|rsvp|registration|delivery|permission slip|conference|parentsquare|classdojo|seesaw|brightwheel|remind|kindergarten|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)[- ]grade|bring|wear|pajama|spirit (day|week)|volunteer|order (confirmed|confirmation)|seats?|movie|theat(er|re)|doctor|dentist|clinic|pharmacy|insurance|lease|rent|warranty|visa|passport)\b/i;
const NEVER = /verification code|one[- ]time (pass|code)|security code|\botp\b|password reset|reset your password|sign-?in (attempt|alert)|new device|two-factor|2-step/i;
export function worth(m) { // m: {from, subject, text, bulk}
  const s = m.subject + ' ' + m.text.slice(0, 600); if (NEVER.test(s)) return false;
  if (m.school) return !/% off|order your|prices increase/i.test(m.subject);
  if (m.bulk && !YES.test(m.subject + ' ' + m.from + ' ' + m.text.slice(0, 250))) return false; // a person wrote it: always read. A mailing list: only if it looks useful
  return !(m.bulk && /% off|sale\b|deal|save \$|shop now|last chance|offer/i.test(m.subject));
}
/** Your Gmail addresses, with their app passwords. */
export const accounts = store => store.secrets().gmails || [];
const client = c => new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: c.user, pass: c.pass }, logger: false, connectionTimeout: 20e3, greetingTimeout: 15e3, socketTimeout: 60e3 });
export async function testGmail(user, pass) {
  const c = client({ user, pass }); c.on('error', () => {});
  try { await c.connect(); const b = await c.mailboxOpen('INBOX', { readOnly: true }); const n = b.uidNext; await c.logout(); return n; }
  catch (e) { try { c.close(); } catch {} throw httpErr(400, e.authenticationFailed ? 'Gmail did not accept that app password.' : 'Could not reach Gmail. Try again.'); }
}
const SCHOOL = /\b(isd|school|elementary|kindergarten|pre-?k|teacher|class(room)?|grade|pta|seesaw|parentsquare|classdojo|brightwheel|daycare|academy)\b/i;
/** "Fw: Winter party" that you sent on: what counts is who wrote it first, and when. */
export function unwrap(m) {
  if (!/^\s*(fwd?|fw)\s*:/i.test(m.subject)) return m.own ? null : m; // your own letters are not read, only what you passed on
  const h = /(?:^|\n)[>\s*]*From:\**\s*([^\n]+)\n[\s\S]{0,400}?(?:Sent|Date):\**\s*([^\n]+)\n[\s\S]{0,900}?Subject:\**\s*([^\n]+)\n+/i.exec(m.text) || /(?:^|\n)[>\s*]*From:\**\s*([^\n]+?)\s+(?:Sent|Date):\**\s*(.+?)\s+To:[\s\S]{0,600}?Subject:\**\s*([^\n]+)\n*/i.exec(m.text); if (!h) return m.own ? null : m;
  const at = Date.parse(h[2].replace(/\s+at\s+/i, ' ').replace(/\s*\(.*$/, '')), text = m.text.slice(h.index + h[0].length).trim();
  return { ...m, from: clip(h[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>'), 120), subject: clip(h[3], 200), at: at > 0 && at <= m.at + 864e5 ? at : m.at, text: text || m.text, via: 'forwarded' };
}
async function open(c) { const all = (await c.list().catch(() => [])).find(b => b.specialUse === '\\All'); await c.mailboxOpen(all ? all.path : 'INBOX', { readOnly: true }); return !!all; } // "All Mail": inbox, archive and what you forwarded; never spam or trash. EXAMINE: nothing is marked as read, moved or deleted
/** `own`: your addresses, one or several. */
async function pull(c, uids, own, max) {
  const out = []; for await (const x of uids.length ? c.fetch(uids, { uid: true, envelope: true, labels: true, threadId: true, source: { maxLength: 400e3 } }, { uid: true }) : []) {
    if (x.labels?.has?.('\\Draft') || x.labels?.has?.('\\Drafts')) continue; const p = await simpleParser(x.source, { skipImageLinks: true }).catch(() => null); if (!p) continue;
    const tidyText = (s, links) => s.replace(/[\u034f\u200b-\u200f\u00ad\ufeff]/g, '').replace(/\bhttps?:\/\/[^\s<>()"']+/g, u => { if (links.length > 15 || u.length > 600 || /unsubscribe|optout|privacy|\.(png|gif|jpe?g)\b/i.test(u) || !u.startsWith('https')) return ''; links.push(u); return `[L${links.length}]`; }).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
    const shown = p.html ? visible(p.html) : ''; // what the reader sees; the plain copy only when there is nothing else
    const from = clip(p.from?.text, 120), me = x.labels?.has?.('\\Sent') || [].concat(own).some(o => from.toLowerCase().includes(o.toLowerCase()));
    const one = s => { const links = []; return unwrap({ uid: x.uid, from, subject: clip(String(p.subject || '').replace(/\s+/g, ' '), 200), at: +(p.date || x.envelope?.date || Date.now()), text: tidyText(s, links), links, own: me, bulk: p.headers.has('list-unsubscribe') }); };
    const thread = String(x.threadId || ''), m = (shown.length > 40 && one(shown)) || one(p.text || shown);
    if (!m) { if (me && thread) out.push({ uid: x.uid, mine: true, thread, from, subject: clip(String(p.subject || '').replace(/\s+/g, ' '), 200), at: +(p.date || x.envelope?.date || Date.now()), text: clip(tidyText(p.text || shown, []).split(/\nOn [^\n]{5,90}wrote:|\n>|\nFrom: /)[0], 600), links: [] }); continue; } // your own answer: kept short, to know what is settled
    m.thread = thread;
    m.school = SCHOOL.test(m.from + ' ' + m.subject + ' ' + m.text.slice(0, 600)); m.text = clip(m.text, max || (m.school ? 9000 : 3000)); out.push(m);
  } return out;
}
/** New mail of one address. `m` keeps how far it was read. */
export async function fetchMail(store, g, m) {
  const own = accounts(store).map(x => x.user), c = client(g); c.on('error', () => {}); await c.connect();
  try {
    await open(c); if (!m.family || Date.now() - m.family > 7 * 864e5) await family(store, c, own, m);
    if (m.reread) { await reread(store, c, own); delete m.reread; store.save(); }
    // oldest first, a part at a time, so that nothing of the last 30 days is skipped
    const left = ((await c.search({ since: new Date(Date.now() - 30 * 864e5) }, { uid: true })) || []).filter(u => u > m.uid).sort((a, b) => a - b), uids = left.slice(0, 120), out = await pull(c, uids, own);
    if (uids.length) m.next = uids[uids.length - 1]; m.more = left.length > uids.length; return out;
  } finally { await c.logout().catch(() => c.close()); }
}
const bare = s => String(s || '').toLowerCase().replace(/\[l\d+\]/g, '').replace(/&\w+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** Open things that came from an email: compare with what the email really shows. A thing that rested on an unseen line is thought through again. */
export function mend(t, now) {
  const seen = bare(now), odd = String(t.mail.text || '').slice(0, 3400).split('\n').some(l => bare(l).length > 24 && !seen.includes(bare(l))); t.mail.text = clip(now, 3500); t.mail.subject = t.mail.subject.replace(/\s+/g, ' ');
  if (odd) { t.thought = false; t.talk = []; } return odd;
}
async function reread(store, c, own) {
  for (const t of store.db.tasks.filter(t => t.status === 'open' && t.mail?.text && !t.mail.chat).slice(0, 60)) {
    const s = t.mail.subject.replace(/\s+/g, ' ').trim(), word = s.split(' ').sort((a, b) => b.length - a.length)[0]; if (!word) continue;
    const uids = (await c.search({ subject: word, since: new Date(t.mail.at - 2 * 864e5) }, { uid: true }).catch(() => [])) || [], hit = (await pull(c, uids.slice(-25), own)).find(m => !m.mine && bare(m.subject) === bare(s) && m.from === t.mail.from && Math.abs(m.at - t.mail.at) < 36e5); if (hit) mend(t, hit.text);
  }
}
/** Who is in the family? Looks back half a year at letters from schools, teachers, doctors and classes, once a week. This makes every later email easier to understand. */
export async function family(store, c, own, m) {
  const uids = (await c.search({ gmraw: 'newer_than:180d -category:promotions -category:social {teacher grade kindergarten "pre-k" seesaw classdojo parentsquare pediatric "your child" "parent/guardian" journal homework "report card"}' }, { uid: true }).catch(() => [])) || [];
  const all = (await pull(c, uids.slice(-140), own, 420)).filter(x => !x.mine), one = new Map(); for (const x of all.reverse()) { const k = name(x) + '|' + x.subject.replace(/[\d,]+/g, '').slice(0, 30); if (!one.has(k)) one.set(k, x); } await learnFamily(store, [...one.values()].slice(0, 70)); m.family = Date.now(); store.save();
}
export async function learnFamily(store, mails) {
  if (!mails.length) return; const had = store.db.people.map(p => `${p.name} (${p.role || '?'}): ${p.notes.join('; ')}`).join('\n') || 'nobody yet';
  const r = await think(store, { auto: true, data: `Known so far:\n${had}\n\nLETTERS, newest first (often cut short)\n${mails.map(m => `- ${m.from} | ${m.subject} | ${m.text.replace(/\s+/g, ' ').slice(0, 380)}`).join('\n')}`,
    task: `From these letters, work out the reader's own close family, above all every child. Join the clues: a name in a school app, library receipt or doctor's letter, a teacher who writes about that child, the grade or class of that teacher. Two children often have different teachers. Answer {"people":[{"name":"first name","role":"child|partner|family","notes":["grade or class","Teacher: name","Emails from <sender> are about <name>","school, activity or doctor"]}],"school":["facts true for all the children, such as the school's name"]}. Only people whom the letters clearly show as the reader's family. At most 7 short notes each, only what the letters show. Leave out health details, scores and grades.` });
  for (const p of (Array.isArray(r.people) ? r.people : []).slice(0, 8)) { const have = store.person(p.name, p.role, [...(Array.isArray(p.notes) ? p.notes : []), ...(p.role === 'child' && Array.isArray(r.school) ? r.school.slice(0, 2) : [])]); if (have) have.seen = true; }
}
const name = m => m.from.replace(/<[^>]*>|"/g, '').trim();
export async function readMail(store, mails, at = store.db.mail) {
  const began = Date.now(), skip = new Set(store.db.mail.skip || []), label = m => clip(`${name(m)} · ${m.subject}`, 90), added = [], sent = m => { const l = local(m.at, store.tz); return `${l.wd} ${l.date} ${l.time}`; };
  // A conversation is read as one: your own answers tell what is already settled.
  const mine = mails.filter(m => m.mine), inc = mails.filter(m => !m.mine), answer = m => mine.filter(x => m.thread && x.thread === m.thread && x.at > m.at).sort((a, b) => b.at - a.at)[0];
  const openBy = new Map(store.db.tasks.filter(t => t.status === 'open' && t.mail?.thread).map(t => [t.mail.thread, t])), late = mine.filter(x => openBy.has(x.thread) && !inc.some(m => m.thread === x.thread));
  const good = [...inc.filter(m => worth(m) && !skip.has(label(m))), ...late].sort((a, b) => a.uid - b.uid).slice(0, 80), rest = inc.filter(m => worth(m) && !skip.has(label(m))).length + late.length > good.length, money = store.db.settings.sees.money !== false;
  for (let i = 0; i < good.length; i += 4) {
    const part = good.slice(i, i + 4), kids = store.db.people.filter(p => p.role === 'child').map(p => p.name);
    const show = (m, n) => { const a = !m.mine && answer(m), old = !m.mine && openBy.get(m.thread); return m.mine ? `EMAIL ${n}\nThis is the READER'S OWN ANSWER in a conversation. The open task from that conversation: "${openBy.get(m.thread).title}"\nSent: ${sent(m)}\n${m.text}` : `EMAIL ${n}\nFrom: ${m.from}\nSent: ${sent(m)}\nSubject: ${m.subject}${old ? `\nAn open task from this same conversation: "${old.title}"` : ''}\n${m.text}${a ? `\n\nTHE READER ALREADY ANSWERED this email on ${sent(a)}: ${a.text}` : ''}`; };
    const r = await think(store, { auto: true, data: `${context(store, 21)}\n\nEarlier emails, one line each:\n${store.db.letters.slice(-40).join('\n') || 'none'}\n\n=====\n\n` + part.map(show).join('\n\n-----\n\n'),
      task: `You are reading new personal emails for the reader, a parent of two, like a thoughtful human assistant who knows the family. First understand each email: who wrote it, about which person, what is really required of the reader, by when, and whether it is already settled or over at the time "Now". Then give only what helps.
Every item has a "need":
- "do": the reader must act: pay, sign, answer, bring, book, buy, call. Only when the email truly requires it.
- "attend": something on a day or time that the reader or a child goes to. If it needs preparing (things to buy, bring, wear, sign), put that in "plan" as steps with the day on which each should be done, some days before; the reader then sees each step on its day.
- "know": worth knowing but nothing to do: rules, notices, a newsletter fact, a security notice about the reader's own action. One short line. Most notices are not even worth that: leave them out. A school date with nothing to do or bring (no school, a break starts, the last school day, picture day) is "know" with that date as "due": it then shows in the calendar on its day, with no box to tick.
"ask" is only for something the reader must decide or tell you so that the thing can be done, such as which child. Never ask how you should treat, handle or plan something: decide it yourself.
When in doubt between "do" and "know", it is "know". Never make a "do" item that only says read, check, note or be aware.
Settled things: if THE READER ALREADY ANSWERED and nothing more is required, make no item. If an email is the reader's own answer, or a new email in a conversation with an open task, decide what it means for that task and put it under "changed": finished, or its new date or facts.
A school or teacher newsletter matters: take from it each coming date or request that concerns one of the children, going by their grade, class and teacher; a line for other grades does not concern them. Something for the whole school concerns all the children at that school.
Leave out: adverts, anything already over (a film last Saturday, a past school day), and anything that is in the calendar or open tasks already. Two emails about the same thing are one item. Several things to bring or do for the same day and person are one item.
Who: use the people and the notes about them (class, teacher, school, activity) and what earlier emails show. If it is for a child and you cannot tell which one, set "who" to null, "who_unclear" to true, "ask" to ${kids.length > 1 ? `"Is this for ${kids.slice(0, -1).join(', ')} or ${kids[kids.length - 1]}?" and "choices" to ${JSON.stringify([...kids, 'Both'].slice(0, 4))}` : '"Which child is this for?" and "choices" to []'}. Never guess.
Orders: for an email about something bought that is on its way or to be picked up (ordered, shipped, out for delivery, ready for pickup, delivered or picked up, delayed, cancelled, return or refund started), from any shop, give one line under "orders". "what" names the thing itself, never "your order". An order needs an item only if the reader must act (a problem, a return that ends soon, a pickup).
${money ? 'Money: for a receipt, a charge, a bill or a refund that states an amount, give one line under "money". "paid" is true only when the email says the money was charged, paid or taken; a bill that is ready, a payment that is scheduled, a reservation or an estimate is "paid": false with the day it will be taken as "due". A payment to a credit card is type "card": it is never spending, because the things bought with the card are counted already. Give no line for bank or investment statements, balances, tax notices, payment plans being approved, or offers. One purchase told by several emails (order, shipping, receipt) is one line. Choose the area that fits; "other" only when truly none does. A bill that the reader must still pay by hand is also a "do" item with its due date; one that is paid by itself is not.' : 'Give no "money" lines.'}
Links appear as [L1], [L2]: in an option or "link" write that email's "L1".
Answer {"items":[{"email":number,"who_unclear":false,"clue":"the class, teacher, team or group named in the email, or null","link":"L1 or null",...and the fields of ${THING}}],"changed":[{"title":"the exact title of the open task","finished":false,"change":{only the fields that change: "due","place","about","who"}}],"orders":[{"email":number,"store":"","what":"what was bought, at most 8 words","status":"ordered|shipped|out|pickup|delivered|delayed|cancelled|return|refunded","eta":"YYYY-MM-DD or null","number":"order number or null","link":"L1 of the tracking or order page, or null"}],"money":[{"email":number,"who":"shop or biller","amount":number,"currency":"USD","type":"bill|purchase|refund|subscription|card","area":"groceries|food|shopping|travel|home|bills|tech|kids|health|fun|other","paid":true,"due":"YYYY-MM-DD when it will be taken if not paid yet, else null","autopay":false}],"letters":[{"email":number,"line":"who, about whom, what, in at most 14 words"}],"people":[{"name":"","role":"child|partner|family","notes":["a lasting fact an email shows clearly, such as a child's class, teacher or activity, at most 12 words"]}],"habits":[{"key":"movie.taste","text":"a lasting fact about the reader, at most 12 words"}]}. people: only family members that an email clearly names as such. habits: at most 2, key like area.word. Empty lists when there is nothing. ${HOW}\n${PLAN}` });
    for (const x of (Array.isArray(r.changed) ? r.changed : []).slice(0, 6)) { const t = store.db.tasks.find(t => t.status === 'open' && t.title.toLowerCase() === String(x?.title || '').toLowerCase()); if (!t) continue; if (x.finished === true) { t.status = 'done'; t.doneAt = Date.now(); t.auto = 'You answered this'; } else if (x.change && typeof x.change === 'object') { const { due, place, about, who } = x.change; change(store, t, JSON.parse(JSON.stringify({ due, place, about, who }))); t.waiting = false; } }
    for (const o of (Array.isArray(r.orders) ? r.orders : []).slice(0, 8)) { const m = part[o.email]; if (m && !m.mine) store.order({ ...o, link: m.links?.[+/^\[?L(\d+)\]?$/.exec(o.link || '')?.[1] - 1] || '', at: m.at }); }
    if (money) for (const o of (Array.isArray(r.money) ? r.money : []).slice(0, 8)) { const m = part[o.email]; if (m && !m.mine) store.spend({ ...o, at: m.at }); }
    for (const x of (Array.isArray(r.items) ? r.items : []).slice(0, 12)) {
      const m = part[x.email]; if (!m || m.mine) continue; const url = l => m.links?.[+/^\[?L(\d+)\]?$/.exec(l || '')?.[1] - 1] || '';
      const t = store.addTask({ ...x, link: url(x.link), whoAsk: x.who_unclear === true, options: (Array.isArray(x.options) ? x.options : []).map(o => (o?.do === 'link' ? { ...o, link: url(o.link) } : o)), why: '', mail: { acct: at.user || '', thread: m.thread || '', from: m.from, subject: m.subject, sent: sent(m), at: m.at, text: clip(m.text, 3500), clue: clip(x.clue, 60) } }, { type: 'gmail', label: label(m) });
      if (t?.status === 'open' && t.need !== 'know' && t.created >= began) added.push(t);
    }
    for (const l of (Array.isArray(r.letters) ? r.letters : []).slice(0, 5)) if (part[l.email] && l.line) store.db.letters.push(`${sent(part[l.email]).slice(0, 14)}: ${clip(l.line, 130)}`); store.db.letters = store.db.letters.slice(-80);
    for (const p of (Array.isArray(r.people) ? r.people : []).slice(0, 4)) store.person(p.name, p.role, Array.isArray(p.notes) ? p.notes : []);
    if (part[part.length - 1].uid > at.uid) at.uid = part[part.length - 1].uid; store.save(); // if the next part fails, this one is not read twice
    for (const h of (Array.isArray(r.habits) ? r.habits : []).slice(0, 2)) if (/^[a-z]+\.[a-z-]{2,30}$/.test(h.key || '') && h.text) note(store.db, 'mail:' + h.key, h.text, 'From your emails');
  }
  if (rest) at.more = true; else if (at.next) at.uid = Math.max(at.uid, at.next); delete at.next; store.tidy(); store.save();
  return added.filter(t => t.status === 'open');
}
