import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { Store } from '../src/store.mjs'; import { Feed, SOURCES, parseFeed, plain, topicOf } from '../src/feed.mjs'; import { makeApp, owner } from '../src/server.mjs'; import { single, joinLink } from '../src/ics.mjs'; import { parseScores } from '../src/scores.mjs';
import { parseWhen, local, clock } from '../src/util.mjs'; import { addSample, learn, habitOf } from '../src/habits.mjs'; import { expand, getIcs } from '../src/ics.mjs'; import { worth, readMail } from '../src/mail.mjs'; import { clashes, offer } from '../src/brain.mjs'; import { parseObject } from '../src/claude.mjs';
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'as-')); const tz = 'America/Chicago';
const up = async (auth = async () => '@me:x') => { const s = new Store(dir()), f = new Feed(s), a = makeApp(s, f, auth); await new Promise(r => a.server.listen(0, r)); const b = `http://127.0.0.1:${a.server.address().port}/assistant/api`;
  const call = async (m, p, body) => { const r = await fetch(b + p, { method: m, headers: { Authorization: 'Bearer t' }, body: body ? JSON.stringify(body) : undefined }); return { c: r.status, j: await r.json() }; }; return { s, f, a, call, end: () => { s.flush(); a.server.close(); a.server.closeAllConnections(); } }; };

test('times: winter, summer and clock change days', () => {
  assert.equal(new Date(parseWhen('2026-12-18T14:35', tz)).toISOString(), '2026-12-18T20:35:00.000Z');
  assert.equal(new Date(parseWhen('2026-07-01T09:00', tz)).toISOString(), '2026-07-01T14:00:00.000Z');
  assert.equal(new Date(parseWhen('2027-03-14T08:00', tz)).toISOString(), '2027-03-14T13:00:00.000Z');
  assert.equal(parseWhen('2026-02-31', tz), null); assert.equal(parseWhen('soon', tz), null); assert.equal(clock(755), '12:35 PM'); assert.equal(clock(0), '12:00 AM'); assert.equal(local(Date.parse('2026-12-17T05:30:00Z'), tz).date, '2026-12-16');
});
test('habits: steady becomes a habit, twice is a guess, noise is nothing, old fades', () => {
  const db = { samples: {}, facts: [] }; for (const [d, m] of [['07', 485], ['08', 490], ['09', 488], ['10', 492], ['11', 486], ['14', 487]]) addSample(db, 'leave:home:wk', '2026-12-' + d, m);
  addSample(db, 'arrive:office:wk', '2026-12-10', 540); addSample(db, 'arrive:office:wk', '2026-12-11', 545); for (const [d, m] of [['07', 60], ['08', 500], ['09', 1000]]) addSample(db, 'leave:school:wk', '2026-12-' + d, m);
  learn(db, '2026-12-15'); const f = k => db.facts.find(x => x.key === k); assert.equal(f('leave:home:wk').level, 'habit'); assert.match(f('leave:home:wk').text, /You leave home around 8:0\d AM on weekdays/); assert.equal(f('arrive:office:wk').level, 'guess'); assert.equal(f('leave:school:wk'), undefined);
  f('arrive:office:wk').status = 'forgotten'; learn(db, '2026-12-15'); assert.equal(f('arrive:office:wk').status, 'forgotten'); assert.equal(habitOf(db.samples['leave:home:wk'], '2027-01-25'), null); learn(db, '2027-01-25'); assert.equal(f('leave:home:wk'), undefined);
});
test('tasks: same thing twice is one task, bad fields are cleaned, data survives a restart', () => {
  const s = new Store(dir()); const a = s.addTask({ title: 'Swim class', due: '2026-12-19T10:00', area: 'kids', link: 'javascript:x' }, { type: 'you', label: 'x' }), b = s.addTask({ title: 'swim  class!', due: '2026-12-19T10:00', area: 'zzz' }, { type: 'gmail', label: 'y' });
  assert.equal(a.id, b.id); assert.equal(a.link, ''); assert.equal(s.addTask({ title: ' ' }, { type: 'you' }), null); s.flush(); assert.equal(new Store(s.dir).db.tasks.length, 1);
  fs.writeFileSync(s.file, '{broken'); new Store(s.dir); assert.ok(fs.readdirSync(s.dir).some(f => f.includes('damaged')));
});
test('calendar link: repeats, skipped days, moved ones, clock change, and work shown only as busy', () => {
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTIMEZONE\r\nTZID:America/Chicago\r\nBEGIN:STANDARD\r\nDTSTART:20071104T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0600\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:20070311T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nTZOFFSETFROM:-0600\r\nTZOFFSETTO:-0500\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:a1\r\nDTSTART;TZID=America/Chicago:20261005T100000\r\nDTEND;TZID=America/Chicago:20261005T103000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\nEXDATE;TZID=America/Chicago:20261216T100000\r\nSUMMARY:Review with Priya about case 123\r\nLOCATION:Room 4\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:a1\r\nRECURRENCE-ID;TZID=America/Chicago:20261221T100000\r\nDTSTART;TZID=America/Chicago:20261221T150000\r\nDTEND;TZID=America/Chicago:20261221T153000\r\nSUMMARY:Review moved\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:b\r\nDTSTART:20261218T010000Z\r\nDTEND:20261218T033000Z\r\nSUMMARY:Film\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  const from = Date.parse('2026-12-14T06:00:00Z'), to = Date.parse('2026-12-26T06:00:00Z'); const w = expand(ics, { id: 'w', name: 'Work', busy: true }, from, to);
  assert.deepEqual(w.map(e => new Date(e.start).toISOString().slice(0, 16)), ['2026-12-14T16:00', '2026-12-18T01:00', '2026-12-21T21:00', '2026-12-23T16:00']); assert.ok(!JSON.stringify(w).match(/Priya|case|Room|Film/)); assert.ok(w.every(e => e.title === 'Busy'));
  assert.ok(expand(ics, { id: 'h', name: 'Home', busy: false }, from, to).some(e => e.title === 'Film'));
});
test('calendar link: private addresses and plain http are refused', async () => { for (const u of ['http://x.com/a.ics', 'https://127.0.0.1/a', 'https://localhost/a', 'https://169.254.169.254/']) await assert.rejects(getIcs(u)); });
test('feed: reads items, pictures and odd letters; keeps politics about politics', () => {
  const x = `<rss xmlns:media="m"><channel><item><title><![CDATA[CM opens &apos;new&apos; bridge]]></title><link>https://a.com/tamil-nadu/x</link><pubDate>Wed, 16 Dec 2026 05:00:00 +0530</pubDate><media:content url="https://a.com/p.jpg?a=1&amp;b=2" width="900"/><description>&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;</description></item><item><title>No date</title><link>https://a.com/y</link></item><item><title>Star film</title><link>https://a.com/cinema/z</link><pubDate>Wed, 16 Dec 2026 05:00:00 +0530</pubDate></item></channel></rss>`;
  const l = parseFeed(x, 'politics', 'A'); assert.equal(l.length, 2); assert.equal(l[0].title, "CM opens 'new' bridge"); assert.equal(l[0].img, 'https://a.com/p.jpg?a=1&b=2'); assert.equal(l[0].sum, 'Hi & bye'); assert.equal(l[1].topic, 'movies'); assert.equal(topicOf('politics', 'https://a/astrology/1', ''), null); assert.equal(plain('<script>x</script><b>ok</b>'), 'ok');
});
test('feed: mixes topics, learns from opens, hides, pages without repeats', async () => {
  const s = new Store(dir()), f = new Feed(s); const rss = t => `<rss><channel>${Array.from({ length: 30 }, (_, i) => `<item><title>${t} story unique${t}${i * 7919} word${i * 104729}</title><link>https://${t}.com/${i}</link><pubDate>${new Date(Date.now() - i * 18e5).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
  await f.refresh(async u => ({ ok: !u.includes('vikatan'), status: 500, text: async () => { const k = SOURCES.find(x => x[2] === u)[0]; return rss({ immigration: 'visa', cricket: 'cri', movies: 'mov', politics: 'pol', ai: 'chatgpt', tech: 'phone' }[k]); } }));
  assert.equal(f.items.length, 180); s.db.settings.off = ['ai', 'tech']; assert.equal(f.list({ n: 500 }).total, 120); const a = f.list({ n: 20 }), b = f.list({ skip: 20, n: 20 }); assert.equal(new Set([...a.items, ...b.items].map(i => i.id)).size, 40); assert.equal(new Set(a.items.map(i => i.topic)).size, 4); for (let i = 2; i < 20; i++) assert.ok(!(a.items[i].topic === a.items[i - 1].topic && a.items[i].topic === a.items[i - 2].topic));
  const m = f.mix().cricket, c = f.list({ topic: 'cricket' }).items; f.signal(c[0].id, 'more'); f.signal(c[0].id, 'read'); assert.ok(f.mix().cricket > m); f.signal(c[1].id, 'less'); assert.ok(!f.list({ topic: 'cricket', n: 99 }).items.some(i => i.id === c[1].id)); assert.equal(Object.values(f.health).filter(h => !h.ok).length, 1);
});
test('email: codes and adverts never reach Claude; what Claude finds is checked', async () => {
  const m = (subject, text = '', bulk = false, from = 'a@b.c') => ({ subject, text, bulk, from, at: Date.now() }); assert.ok(worth(m('Early release on Friday', '', true, 'School ISD'))); assert.ok(!worth(m('Your verification code', 'school'))); assert.ok(!worth(m('50% off flight deals', '', true))); assert.ok(worth(m('hello', 'how are you'))); assert.ok(!worth(m('hello', 'how are you', true)));
  const s = new Store(dir()); let saw = ''; globalThis.__fakeClaude = async x => { saw = x.data; return { items: [{ email: 0, title: 'Early release at school', area: 'kids', due: '2099-12-18T12:30' }, { email: 9, title: 'Ghost' }, { email: 0, title: 'Old', due: '2020-01-01' }], habits: [{ key: 'bad key', text: 'x' }, { key: 'kids.class', text: 'The kids have swimming' }] }; };
  const a = await readMail(s, [m('Early release on Friday'), m('Your verification code 1234', 'ticket')]); delete globalThis.__fakeClaude; assert.equal(a.length, 1); assert.ok(!saw.includes('1234')); assert.equal(s.db.facts.length, 1); assert.equal(s.db.tasks.filter(t => t.status === 'open').length, 1);
});
test('suggestions: overlaps are found, at most 3 a day, and ignored kinds stop', () => {
  const s = new Store(dir()), t = Date.now() + 864e5; s.db.events = [{ id: 'a', start: t, end: t + 36e5, title: 'Swim', busy: false }, { id: 'b', start: t + 18e5, end: t + 72e5, title: 'Busy', busy: true }]; const c = clashes(s); assert.equal(c.length, 1); assert.match(c[0].text, /Swim/); assert.ok(offer(s, c[0])); assert.equal(offer(s, c[0]), null); offer(s, { key: 'x:1', text: 'a', why: 'b' }); offer(s, { key: 'x:2', text: 'a', why: 'b' }); assert.equal(offer(s, { key: 'x:3', text: 'a', why: 'b' }), null);
  const q = new Store(dir()); for (let i = 0; i < 3; i++) q.db.suggestions.push({ key: 'film:' + i, day: 'old', answer: 'no' }); assert.equal(offer(q, { key: 'film:9', text: 'a', why: 'b' }), null); assert.ok(offer(q, { key: 'other:9', text: 'a', why: 'b' }));
});
test('answers from Claude that are not JSON are refused kindly', () => { assert.deepEqual(parseObject('ok ```json\n{"a":1}\n```'), { a: 1 }); assert.throws(() => parseObject('no'), /could not read/); assert.throws(() => parseObject('[1]')); });
test('the whole service: ask, question about a missing time, drafts, facts, settings, secrets', async () => {
  const x = await up(); globalThis.__fakeClaude = async ({ task, data }) => /Rewrite the draft/.test(task) ? { draft: 'Short one.' } : /THE THING WE TALK ABOUT/.test(data) ? { say: 'ok', change: { due: '2099-12-19T09:30', ask: null, options: [{ label: 'Packed', do: 'done' }, { label: 'Pay now', do: 'pay' }, { label: 'Late', do: 'remind', when: '2020-01-01T10:00' }] }, people: [{ name: 'Asha', role: 'child', notes: ['Is in Ms Lee’s class'] }] } : { say: 'Done.', tasks: [{ title: 'Kids swimming', due: '2099-12-19', area: 'kids', ask: 'What time?', choices: ['Morning'] }], reply: { title: 'Travel question', question: 'Can I travel?', draft: 'Please wait.' }, fact: 'Likes tea' };
  let r = await x.call('POST', '/ask', { text: 'kids swim Saturday' }); assert.equal(r.c, 200); assert.equal(r.j.made.length, 2); const swim = r.j.state.tasks.find(t => t.ask), rep = r.j.state.tasks.find(t => t.kind === 'reply'); assert.equal(swim.allDay, true);
  r = await x.call('POST', '/task/answer', { id: swim.id, text: '9:30' }); const s2 = r.j.tasks.filter(t => /swimming/.test(t.title)); assert.equal(s2.length, 1); assert.equal(s2[0].allDay, false); assert.equal(s2[0].ask, ''); assert.deepEqual(s2[0].options, [{ label: 'Packed', do: 'done' }]); assert.equal(r.j.people[0].name, 'Asha');
  r = await x.call('POST', '/task/redraft', { id: rep.id, how: 'Shorter' }); assert.equal(r.j.tasks.find(t => t.id === rep.id).draft, 'Short one.'); r = await x.call('POST', '/task/set', { id: rep.id, status: 'done' }); assert.equal(r.j.tasks.find(t => t.id === rep.id).status, 'done');
  const f = r.j.facts[0]; assert.equal(f.text, 'Likes tea'); r = await x.call('POST', '/fact', { id: f.id, text: 'Likes coffee' }); assert.equal(r.j.facts[0].status, 'fixed'); r = await x.call('POST', '/fact', { id: f.id, forget: true }); assert.equal(r.j.facts.length, 0);
  r = await x.call('POST', '/calendar', { events: [{ id: '1', start: Date.now() + 1e6, end: Date.now() + 2e6, title: 'Secret case', place: 'HQ', busy: true, cal: 'Work' }] }); assert.ok(!JSON.stringify(x.s.db).includes('Secret case')); assert.equal(r.j.events.length, 1);
  await x.call('POST', '/signals', { samples: [{ key: 'leave:home:wk', d: '2026-12-15', m: 490 }, { key: 'evil', d: 'x', m: 1 }] }); assert.deepEqual(Object.keys(x.s.db.samples), ['leave:home:wk']);
  assert.equal((await x.call('POST', '/settings', { anthropicKey: 'nope' })).c, 400); r = await x.call('POST', '/settings', { anthropicKey: 'sk-ant-' + 'a'.repeat(30), sees: { calendar: false } }); assert.equal(r.j.events.length, 0); assert.ok(!JSON.stringify(r.j).includes('sk-ant')); assert.ok(!JSON.stringify((await x.call('GET', '/export')).j).includes('sk-ant'));
  assert.equal((await x.call('POST', '/reply', { name: 'a', lines: [] })).c, 403); assert.equal((await x.call('POST', '/connect/gmail', { user: 'a@gmail.com', pass: 'myrealpassword1' })).c, 400); assert.equal((await x.call('GET', '/nothing')).c, 404); assert.equal((await x.call('POST', '/task/set', { id: 'zz' })).c, 404);
  r = await x.call('POST', '/forget-all'); assert.equal(r.j.tasks.length, 0); delete globalThis.__fakeClaude; x.end();
});
test('only the owner may use it', async () => {
  const x = await up(owner); const syn = http.createServer((q, r) => { const a = q.headers.authorization; if (q.url.includes('whoami')) { r.writeHead(a === 'Bearer t' ? 200 : 401); return r.end('{"user_id":"@wife:x"}'); } r.writeHead(403); r.end('{}'); }); void syn; assert.notEqual((await x.call('GET', '/state').catch(() => ({ c: 500 }))).c, 200); x.end();
});
test('alerts: a due task rings once, through the push service', async () => {
  const got = []; const p = http.createServer((q, r) => { let b = ''; q.on('data', d => (b += d)); q.on('end', () => { got.push(JSON.parse(b)); r.end('{}'); }); }); await new Promise(r => p.listen(8081, r)); const old = globalThis.fetch; globalThis.fetch = (u, o) => old(String(u).replace('pushgw', '127.0.0.1'), o);
  const x = await up(); x.s.db.owner = '@me:x'; x.s.addTask({ title: 'Call him back', due: Date.now() - 1000 }, { type: 'you', label: '' }); await x.a.jobs.due(); await x.a.jobs.due(); const l = local(Date.now(), tz); x.s.db.facts.push({ id: 'f', key: `leave:home:${/Sat|Sun/.test(l.wd) ? 'we' : 'wk'}`, status: 'on', level: 'habit', at: l.min + 8, text: 'x' }, { id: 'g', key: `leave:office:${/Sat|Sun/.test(l.wd) ? 'we' : 'wk'}`, status: 'on', level: 'guess', at: l.min + 8, text: 'x' }); await x.a.jobs.leave(); await x.a.jobs.leave(); globalThis.fetch = old; assert.equal(got.length, 2); assert.equal(got[1].title, 'Time to leave home soon'); assert.equal(got[0].title, 'Call him back'); x.end(); p.close(); p.closeAllConnections();
});

test('email: the right child, the right time, and nothing that is over', async () => {
  const x = await up(), s = x.s, now = Date.now(), d = n => local(now + n * 864e5, tz).date; s.person('Asha', 'child'); s.person('Mina', 'child', ['Is in the red group']);
  const m = (uid, subject, from = 'Ms Lee <lee@school.org>') => ({ uid, subject, text: 'Please bring [L1]', bulk: false, from, at: now - 36e5, links: ['https://school.org/form'] }); let saw = '';
  globalThis.__fakeClaude = async q => { saw = q.task + q.data; return { items: [{ email: 0, title: 'Bring a stuffed toy to school', kind: 'todo', area: 'kids', due: d(1), who: null, who_unclear: true, ask: 'Is this for Asha or Mina?', clue: 'Room 12', about: 'Pajama day. Each child brings one soft toy.', options: [{ label: 'Packed', do: 'done' }, { label: 'Open the form', do: 'link', link: 'L1' }, { label: 'Remind me', do: 'remind', when: d(1) + 'T07:15' }] }, { email: 1, title: 'A film', kind: 'event', area: 'movie', due: d(-4) + 'T18:00' }], letters: [{ email: 0, line: 'Ms Lee: pajama day' }] }; };
  const add = await readMail(s, [m(5, 'Pajama day'), m(6, 'Your tickets', 'Cinema <c@c.com>')]); assert.equal(add.length, 1); assert.match(saw, /Mina \(child\): Is in the red group/); assert.match(saw, /"Both"/); assert.equal(s.db.mail.uid, 6); assert.equal(s.db.letters.length, 1);
  let r = await x.call('GET', '/state'), t = r.j.tasks[0]; assert.equal(r.j.tasks.length, 1); assert.deepEqual(t.choices, ['Asha', 'Mina', 'Both']); assert.equal(t.options.length, 3); assert.equal(t.options[1].link, 'https://school.org/form'); assert.equal(t.mail, undefined); assert.equal(t.from.name, 'Ms Lee');
  delete globalThis.__fakeClaude; r = await x.call('POST', '/task/answer', { id: t.id, text: 'Mina' }); t = r.j.tasks[0]; assert.equal(t.who, 'Mina'); assert.equal(t.ask, ''); assert.match(t.title, /^Mina: bring/); assert.match(r.j.people[1].notes.join(), /Ms Lee are about Mina/);
  r = await x.call('GET', '/history'); assert.equal(r.j.items[0].status, 'past'); await x.call('POST', '/task/set', { id: t.id, status: 'done' }); r = await x.call('GET', '/history'); assert.equal(r.j.items.length, 2); r = await x.call('POST', '/task/set', { id: r.j.items.find(i => i.status === 'past').id, status: 'open' }); assert.equal(r.j.tasks.filter(i => i.status === 'open').length, 1); x.end();
});
test('version 1 data: emails are read again, what was ticked off stays off', () => {
  const s = new Store(dir()); s.addTask({ title: 'Old guess' }, { type: 'gmail', label: 'A · b' }); const t = s.addTask({ title: 'Ticked' }, { type: 'gmail', label: 'C · d' }); t.status = 'done'; t.doneAt = 1; s.addTask({ title: 'Mine' }, { type: 'you', label: '' }); s.db.v = 1; s.db.mail.uid = 99; s.flush();
  const n = new Store(s.dir).db; assert.deepEqual(n.tasks.map(t => t.title).sort(), ['Mine', 'Ticked']); assert.equal(n.mail.uid, 0); assert.deepEqual(n.mail.skip, ['C · d']);
});
test('feed: a new start shows what you have not seen', async () => {
  const s = new Store(dir()), f = new Feed(s); f.items = Array.from({ length: 60 }, (_, i) => ({ id: 'i' + i, topic: 'cricket', source: 's' + i % 5, title: 't' + i, sum: '', link: 'https://a.b', img: '', at: Date.now() - i * 6e4, tags: [], more: 0 })); const a = f.list({}).items.map(i => i.id), b = f.list({ skip: 20 }).items.map(i => i.id), c = f.list({}).items.map(i => i.id); assert.ok(!a.some(i => b.includes(i))); assert.ok(!a.some(i => c.includes(i)));
});

test('forwarded letters count as from the first writer; your own letters are left alone', async () => {
  const { unwrap, learnFamily } = await import('../src/mail.mjs');
  const m = { uid: 1, from: 'Me <me@x.com>', subject: 'Fw: Winter party', at: Date.parse('2026-12-11T12:00:00Z'), own: true, bulk: false, links: [], text: 'Thanks Me\n\nFrom: Ms Reed <reed@school.org>\nSent: Wednesday, 09 December 2026 13:55:45\nTo: Me <me@x.com>\nSubject: Winter party\n\nPlease bring plates.' };
  const u = unwrap(m); assert.equal(u.from, 'Ms Reed <reed@school.org>'); assert.equal(u.subject, 'Winter party'); assert.equal(u.text, 'Please bring plates.'); assert.equal(new Date(u.at).getDate(), 9);
  assert.equal(unwrap({ ...m, subject: 'Lunch?' }), null); assert.equal(unwrap({ ...m, own: false, subject: 'Hi' }).subject, 'Hi');
  const s = new Store(dir()); s.person('Asha', 'child'); globalThis.__fakeClaude = async () => ({ people: [{ name: 'Asha Rose', role: 'child', notes: ['Third grade', 'Teacher: Ms Reed'] }, { name: 'Mina', role: 'child', notes: ['Pre-K'] }], school: ['Oak School'] }); await learnFamily(s, [u]); delete globalThis.__fakeClaude;
  assert.deepEqual(s.db.people.map(p => p.name), ['Asha', 'Mina']); assert.ok(s.db.people[0].notes.includes('Teacher: Ms Reed') && s.db.people[1].notes.includes('Oak School'));
});
test('a bare idea is thought through: topic, steps and buttons', async () => {
  const x = await up(), o = { key: 'trip:a', text: 'Plan the 23rd', why: 'Pickup and check-in meet', area: 'other' }; const { offer } = await import('../src/brain.mjs'); const v = offer(x.s, o);
  globalThis.__fakeClaude = async q => (/THINGS TO WORK OUT/.test(q.data) ? { things: [{ n: 0, title: 'Plan the 23rd', area: 'travel', about: 'Pickup and check-in collide.', plan: [{ when: '2099-12-23T11:30', what: 'Pick up the children early' }], options: [{ label: 'Plan is fine', do: 'done' }] }] } : {});
  const r = await x.call('POST', '/suggest', { id: v.id, yes: true }); delete globalThis.__fakeClaude; const t = r.j.tasks.find(i => i.title === 'Plan the 23rd'); assert.equal(t.area, 'travel'); assert.equal(t.plan.length, 1); assert.equal(t.options[0].label, 'Plan is fine'); x.end();
});

test('only what an email shows is read, and a thing built on an unseen line is thought through again', async () => {
  const { visible } = await import('../src/visible.mjs'), { mend } = await import('../src/mail.mjs');
  const h = '<html><head><title>x</title><style>.gone{display:none} @media (max-width:600px){.wide{display:none}}</style></head><body><!-- issue --><div style="display:none">We are sorry, there is an issue with your account</div><p class="gone">old offer</p><p class="wide">YOUR RESERVATION IS <b>CONFIRMED</b></p><table><tr><td>Pick-up</td><td>Tue&nbsp;5&#58;00 PM</td></tr></table><a href="https://a.example/x">Check in</a></body></html>';
  const t = visible(h); assert.match(t, /YOUR RESERVATION IS CONFIRMED/); assert.match(t, /Pick-up Tue 5:00 PM/); assert.match(t, /Check in https:\/\/a\.example\/x/); assert.ok(!/issue|old offer/.test(t));
  const k = { thought: true, talk: [{ text: 'a' }], mail: { subject: 'Modified:\n Car', text: 'We are sorry, there is an issue with your account\nYOUR RESERVATION IS CONFIRMED' } }; assert.equal(mend(k, t), true); assert.equal(k.thought, false); assert.equal(k.talk.length, 0); assert.equal(k.mail.subject, 'Modified: Car');
  const g = { thought: true, talk: [{ text: 'a' }], mail: { subject: 'S', text: 'YOUR RESERVATION IS CONFIRMED' } }; assert.equal(mend(g, t), false); assert.equal(g.thought, true); assert.equal(g.talk.length, 1);
});

test('a story becomes a short card: article words without adverts, kept once, and a closed site is left alone', async () => {
  const { article, story } = await import('../src/story.mjs'); const long = 'The agency published a new edition of the form and will accept the old one until the end of January. ';
  const h = `<html><body><nav><p>${'Menu '.repeat(20)}</p></nav><article><p>${long}</p><div class="advert-box"><p>Buy our shoes now, today only, at a very special price</p></div><p>${long.repeat(3)}x</p></article><p>Elsewhere: another story that is not this one at all, really</p></body></html>`;
  const a = article(h); assert.match(a, /new edition/); assert.ok(!/shoes|Menu|Elsewhere/.test(a)); assert.match(article(`<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","articleBody":"${long.repeat(6)}"}]}</script>`), /new edition/);
  const s = new Store(dir()), f = new Feed(s); f.items = ['a', 'b'].map(id => ({ id, topic: 'immigration', source: 'S', title: 'New form', sum: 'The agency has a new form edition and the old one ends in January.', link: 'https://1.1.1.1/' + id, at: Date.now(), tags: [] })); let n = 0, saw = '';
  globalThis.__fakeClaude = async q => { n++; saw = q.data; return { status: 'A new form edition is out.', points: ['Old one ends in January.'], means: 'Switch forms.' }; };
  const ok = async () => new Response(h, { headers: { 'content-type': 'text/html' } }), no = async () => new Response('no', { status: 403 });
  const [x, y] = await Promise.all([story(s, f, 'a', ok), story(s, f, 'a', ok)]); assert.equal(n, 1); assert.equal(x, y); assert.equal(x.full, true); assert.ok(!/shoes/.test(saw)); await story(s, f, 'a', no); assert.equal(n, 1);
  const z = await story(s, f, 'b', no); assert.equal(z.full, false); assert.match(saw, /old one ends/); delete globalThis.__fakeClaude; await assert.rejects(story(s, f, 'zz'));
});

test('chats: a promise becomes a task, the messages are deleted, switching the chat off removes its open things', async () => {
  const x = await up(), now = Date.now(); let saw = ''; globalThis.__fakeClaude = async q => { saw = q.data + q.task; return /CHAT 0/.test(q.data) ? { items: [{ chat: 0, quote: 'READER: I will bring the cake', title: 'Bring the cake on Saturday', kind: 'todo', area: 'home', about: 'You told Priya.' }], changed: [{ title: 'Old thing', finished: true }], people: [] } : {}; };
  x.s.addTask({ title: 'Old thing', about: 'a' }, { type: 'you', label: '' }); const { readChats } = await import('../src/chats.mjs');
  let r = await x.call('POST', '/chats', { chats: [{ room: '!a:x', name: 'Priya', app: 'WhatsApp', lines: [{ who: 'Priya', text: 'Can you bring the cake?', at: now - 9e4, old: true }, { me: true, text: 'I will bring the cake', at: now }] }, { room: '!b:x', name: 'Nothing new', lines: [{ text: 'old', at: 1, old: true }] }] }); assert.equal(r.j.waiting, 1);
  await new Promise(f => setTimeout(f, 700)); delete globalThis.__fakeClaude; assert.match(saw, /READER: I will bring the cake/); assert.match(saw, /\(before\)/); assert.equal(x.s.db.chatq.length, 0);
  r = await x.call('GET', '/state'); const t = r.j.tasks.find(i => /cake/.test(i.title)); assert.equal(t.source.room, '!a:x'); assert.equal(t.from.chat, true); assert.equal(r.j.tasks.find(i => i.title === 'Old thing').status, 'done'); assert.ok(!JSON.stringify(x.s.db).includes('Can you bring'));
  r = await x.call('POST', '/chats/off', { room: '!a:x' }); assert.ok(!r.j.tasks.some(i => /cake/.test(i.title)));
  x.s.db.chatq = [{ room: '!c', name: 'C', lines: [{ text: 'a', at: 1 }], tries: 3 }]; globalThis.__fakeClaude = async () => { throw new Error('x'); }; await assert.rejects(readChats(x.s)); delete globalThis.__fakeClaude; assert.equal(x.s.db.chatq.length, 0); x.end();
});
test('two Gmail addresses: the old one moves over, each has its own place, one can be taken away', async () => {
  const s = new Store(dir()); s.setSecrets({ gmail: { user: 'a@x.com', pass: 'p' } }); s.db.mail.uid = 77; s.addTask({ title: 'From a', mail: { from: 'Z', subject: 'S', text: 't', at: Date.now() } }, { type: 'gmail', label: 'l' }); s.flush();
  const n = new Store(s.dir); assert.deepEqual(n.secrets().gmails.map(g => g.user), ['a@x.com']); assert.equal(n.secrets().gmail, undefined); assert.equal(n.box('a@x.com').uid, 77); assert.equal(n.box('b@x.com').uid, 0); assert.equal(n.db.tasks[0].mail.acct, 'a@x.com');
  n.setSecrets({ gmails: [...n.secrets().gmails, { user: 'b@x.com', pass: 'q' }] }); n.flush(); const { makeApp } = await import('../src/server.mjs'); const app = makeApp(n, new Feed(n), async () => '@me:x'); assert.deepEqual(app.state().settings.gmails.map(g => g.user), ['a@x.com', 'b@x.com']); assert.equal(app.state().settings.gmail.user, 'a@x.com');
  const m = n.box('b@x.com'); globalThis.__fakeClaude = async () => ({ items: [{ email: 0, title: 'From b', about: 'x' }] }); await readMail(n, [{ uid: 5, from: 'Ms Lee <l@s.org>', subject: 'Field trip', text: 'Please sign', at: Date.now(), links: [] }], m); delete globalThis.__fakeClaude; assert.equal(m.uid, 5); assert.equal(n.box('a@x.com').uid, 77); assert.equal(n.db.tasks.find(t => t.title === 'From b').mail.acct, 'b@x.com');
});

test('whole conversations: an answered email makes nothing, your answer closes its task, things to know stay apart, orders and money are kept', async () => {
  const s = new Store(dir()), now = Date.now(), m = (uid, o) => ({ uid, from: 'Shop <a@shop.com>', subject: 'S' + uid, text: 'Please sign the form', at: now - 5e5, links: ['https://shop.com/track'], thread: 't' + uid, ...o });
  const old = s.addTask({ title: 'Answer the coach', about: 'x', mail: { from: 'Coach', subject: 'Camp', text: 'Joining?', at: now - 9e6, thread: 't9' } }, { type: 'gmail', label: 'Coach · Camp' }); let saw = '';
  globalThis.__fakeClaude = async q => { saw += q.data + q.task; return { items: [{ email: 0, need: 'know', title: 'Valet trash: two bags', about: 'A rule.' }, { email: 1, need: 'attend', title: 'Winter party', due: '2099-12-18T12:30', plan: [{ when: '2099-12-16', what: 'Buy plates' }] }], changed: [{ title: 'Answer the coach', finished: true }],
    orders: [{ email: 0, store: 'Shop', what: 'Blue shoes', status: 'shipped', eta: '2099-12-20', number: 'A1', link: 'L1' }, { email: 0, store: 'Shop', what: 'Blue shoes', status: 'delivered', number: 'A1' }], money: [{ email: 0, who: 'Shop', amount: 42.5, type: 'purchase', area: 'shopping' }, { email: 0, who: 'Shop', amount: 42.5, type: 'purchase', area: 'shopping' }, { email: 1, who: 'Power Co', amount: 120, type: 'bill', due: new Date(now + 5 * 864e5).toISOString().slice(0, 10) }] }; };
  const add = await readMail(s, [m(1, {}), m(2, { subject: 'Winter party' }), m(3, { mine: true, thread: 't1', text: 'Signed and sent', at: now }), m(4, { mine: true, thread: 't9', text: 'Yes she joins', at: now })], s.box('a@x.com')); delete globalThis.__fakeClaude;
  assert.match(saw, /THE READER ALREADY ANSWERED this email[^\n]*Signed and sent/); assert.match(saw, /READER'S OWN ANSWER[\s\S]*Answer the coach[\s\S]*Yes she joins/); assert.equal(add.length, 1); assert.equal(add[0].need, 'attend'); assert.equal(add[0].plan[0].what, 'Buy plates'); assert.equal(add[0].mail.thread, 't2');
  assert.equal(old.status, 'done'); assert.equal(old.auto, 'You answered this'); const k = s.db.tasks.find(t => t.need === 'know'); assert.ok(s.overAt(k) < now + 4 * 864e5);
  assert.equal(s.db.orders.length, 1); assert.equal(s.db.orders[0].status, 'delivered'); assert.equal(s.db.orders[0].link, 'https://shop.com/track'); assert.equal(s.db.money.length, 2); const v = s.moneyView(); assert.equal(v.month, 42.5); assert.equal(v.by[0].area, 'shopping'); assert.deepEqual(v.by[0].names, ['Shop']); assert.equal(v.due[0].who, 'Power Co'); assert.equal(v.coming, 120); assert.equal(v.recent.length, 1);
  s.spend({ who: 'Chase', amount: 900, type: 'card', due: '2099-12-20' }); s.spend({ who: 'Rental', amount: 660, type: 'purchase', paid: false, due: '2099-12-22' }); assert.equal(s.moneyView().month, 42.5); s.spend({ who: 'Power Co', amount: 120, type: 'bill', paid: true, at: now + 1000 }); assert.equal(s.moneyView().month, 162.5); assert.equal(s.db.money.filter(x => x.who === 'Power Co').length, 1); assert.equal(s.box('a@x.com').uid, 4);
});
test('version 6 data: untouched email tasks are read again with the new reader, what you touched stays', () => {
  const s = new Store(dir()); s.addTask({ title: 'Guess' }, { type: 'gmail', label: 'A · b' }); const t = s.addTask({ title: 'Mine now' }, { type: 'gmail', label: 'C · d' }); t.waiting = true; s.addTask({ title: 'Typed', kind: 'event' }, { type: 'you', label: '' }); s.box('a@x.com').uid = 50; s.db.v = 6; s.flush();
  const n = new Store(s.dir).db; assert.deepEqual(n.tasks.map(t => t.title).sort(), ['Mine now', 'Typed']); assert.equal(n.mails['a@x.com'].uid, 0); assert.equal(n.tasks.find(t => t.title === 'Typed').need, 'attend'); assert.equal(n.v, 9);
});

test('a word about what is open: late things and steps of today are named, things to know and waiting ones are not', async () => {
  const got = [], old = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).includes('pushgw')) { got.push(JSON.parse(o.body)); return new Response('{}'); } return old(u, o); };
  const x = await up(), now = Date.now(); x.s.db.owner = '@me:x'; x.s.addTask({ title: 'Pay rent', due: now - 3 * 864e5 }, { type: 'you', label: '' }); x.s.addTask({ title: 'A rule', need: 'know' }, { type: 'you', label: '' }); const w = x.s.addTask({ title: 'Waits', due: now - 3 * 864e5 }, { type: 'you', label: '' }); w.waiting = true;
  x.s.addTask({ title: 'Party', need: 'attend', due: now + 3 * 864e5, plan: [{ when: new Date(now - 26 * 36e5).toISOString(), what: 'Buy plates' }] }, { type: 'you', label: '' });
  try { await x.a.jobs.brief(false); assert.equal(got.length, 1); assert.match(got[0].title, /2 things need you today/); assert.match(got[0].body, /1 late\. Pay rent · Buy plates/); x.s.db.settings.brief = false; await x.a.jobs.brief(true); assert.equal(got.length, 1); } finally { globalThis.fetch = old; x.end(); }
});

test('feed: AI and Tech, topics of your own, on and off', async () => {
  const x = await up(); try {
    const bing = `<rss xmlns:News="x"><channel><item><title>Race won in the rain</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fpaper.example%2frace-1&amp;c=1</link><description>Wet race</description><pubDate>${new Date().toUTCString()}</pubDate><News:Source>The Paper</News:Source><News:Image>http://www.bing.com/th?id=A&amp;pid=News</News:Image></item></channel></rss>`;
    const l = parseFeed(bing, 'tabc', 'News'); assert.equal(l[0].link, 'https://paper.example/race-1'); assert.equal(l[0].source, 'The Paper'); assert.ok(l[0].img.startsWith('https://www.bing.com/th?id=A&pid=News&w=800')); assert.equal(l[0].topic, 'tabc');
    assert.equal(topicOf('tech', 'https://a.com/1', 'OpenAI ships a new model'), 'ai'); assert.equal(topicOf('tech', 'https://a.com/1', 'New phone is thinner'), 'tech'); assert.equal(topicOf('tech', 'https://a.com/1', 'Best deals on laptops'), null);
    const real = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('http://127.0.0.1') ? real(u, o) : { ok: String(u).includes('bing.com'), status: 500, text: async () => bing });
    try {
      const post = async (u, b) => (await x.call('POST', u, b)).j, get = async u => (await x.call('GET', u)).j;
      let s = await post('/topics/add', { name: 'Formula 1' }); const t = s.settings.topics.find(k => k.own); assert.equal(t.name, 'Formula 1'); assert.ok(s.settings.topics.some(k => k.id === 'ai' && k.on)); assert.equal((await x.call('POST', '/topics/add', { name: 'formula 1' })).c, 400);
      await x.f.busy; x.f.last = 0; await x.f.refresh(); assert.equal((await get('/feed?topic=' + t.id)).items[0].title, 'Race won in the rain');
      s = await post('/topics/set', { id: t.id, on: false }); assert.equal(s.settings.topics.find(k => k.id === t.id).on, false); assert.equal((await get('/feed')).items.length, 0);
      s = await post('/topics/remove', { id: t.id }); assert.ok(!s.settings.topics.some(k => k.own)); assert.equal(x.f.items.length, 0);
    } finally { globalThis.fetch = real; }
  } finally { x.end(); }
});

test('calendar: the same calendar on the phone and as a link shows each entry once', () => {
  const e = (src, title, start, more = {}) => ({ id: src + title + start, src, title, start, end: start + 36e5, ...more });
  const l = single([e('phone', 'Team sync', 1000), e('ics:a', 'Team Sync ', 1000), e('phone', 'Busy', 5000), e('ics:a', 'Review', 5000), e('phone', 'Dentist', 9000), e('ics:a', 'Other thing', 9000), e('phone', 'Holiday', 0, { allDay: true }), e('ics:a', 'Holiday', 6 * 36e5, { allDay: true }), e('phone', 'Swim', 20000)]);
  assert.deepEqual(l.filter(x => x.src === 'phone').map(x => x.title), ['Dentist', 'Swim']); assert.equal(l.length, 6); assert.equal(single([e('phone', 'A', 1)]).length, 1);
});

test('calendar link: finds the link to join, only when details are shared', () => {
  const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a1\r\nDTSTART:20261216T150000Z\r\nDTEND:20261216T153000Z\r\nSUMMARY:Review\r\nLOCATION:Microsoft Teams Meeting\r\nX-MICROSOFT-SKYPETEAMSMEETINGURL:https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=1\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:a2\r\nDTSTART:20261216T170000Z\r\nDTEND:20261216T173000Z\r\nSUMMARY:Call\r\nDESCRIPTION:Join here https://meet.google.com/abc-defg-hij now\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const from = Date.parse('2026-12-16T00:00:00Z'), to = from + 864e5, full = expand(ics, { id: 'w', name: 'Work', busy: false }, from, to);
  assert.equal(full[0].join, 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=1'); assert.equal(full[1].join, 'https://meet.google.com/abc-defg-hij'); assert.ok(expand(ics, { id: 'w', name: 'Work', busy: true }, from, to).every(e => !e.join && e.title === 'Busy')); assert.equal(joinLink({ description: 'see https://example.com' }), '');
});

test('when to act: a class today is near its start, a thing for tomorrow comes up the evening before, a bill next week waits', () => {
  const s = new Store(dir()); s.db.settings.tz = 'America/Chicago'; const now = Date.now(), d = n => new Date(now + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const cls = s.addTask({ title: 'Swimming class', need: 'attend', kind: 'event', due: d(1) + 'T17:30' }, { type: 'manual', label: 'x' }); assert.equal(s.actAt(cls), cls.due - 45 * 6e4);
  const toy = s.addTask({ title: 'Bring a toy to school', due: d(3) }, { type: 'manual', label: 'x' }); assert.equal(local(s.actAt(toy), s.tz).date, d(2)); assert.equal(local(s.actAt(toy), s.tz).min, 18 * 60);
  const bill = s.addTask({ title: 'Pay the power bill', kind: 'bill', due: d(8) }, { type: 'manual', label: 'x' }); assert.equal(local(s.actAt(bill), s.tz).date, d(6));
  const own = s.addTask({ title: 'Book the hall', due: d(9), act: d(4) + 'T10:00', actWhy: 'Halls fill up early' }, { type: 'manual', label: 'x' }); assert.equal(local(s.actAt(own), s.tz).date, d(4)); assert.equal(own.actWhy, 'Halls fill up early');
  const note = s.addTask({ title: 'Call the office' }, { type: 'manual', label: 'x' }); assert.equal(s.actAt(note), note.created);
});

test('scores: big matches only, who bats, the live one first', () => {
  const x = '<rss><channel><item><title>Town Club 19/1 * v Other Club</title><guid>http://www.cricinfo.com/ci/engine/match/1.html</guid></item><item><title>South Africa v England</title><guid>http://www.cricinfo.com/ci/engine/match/2.html</guid></item><item><title>Australia 310 &amp; 45/2 * v India 280</title><guid>http://www.cricinfo.com/ci/engine/match/3.html</guid></item></channel></rss>';
  const l = parseScores(x); assert.equal(l.length, 2); assert.deepEqual(l[0].a, { name: 'Australia', score: '310 & 45/2', bat: true }); assert.deepEqual(l[0].b, { name: 'India', score: '280', bat: false }); assert.equal(l[0].live, true); assert.equal(l[0].link, 'https://www.espncricinfo.com/ci/engine/match/3.html'); assert.equal(l[1].live, false);
});
