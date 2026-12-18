import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { Feed } from '../src/feed.mjs';
import { makeApp } from '../src/server.mjs';
import { readDesk, turnsFrom } from '../src/desk.mjs';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'desk-'));
const auth = async req => { if (req.headers.authorization !== 'Bearer owner') throw Object.assign(new Error('Sign in first.'), { status: 401 }); return '@me:x'; };

test('watch pairs, uploads; the recording becomes a summary and tasks', async () => {
  const s = new Store(dir()), a = makeApp(s, new Feed(s), auth); await new Promise(r => a.server.listen(0, r));
  const b = `http://127.0.0.1:${a.server.address().port}/assistant/api`;
  const j = async (m, p, body, tok = 'owner', raw) => { const r = await fetch(b + p, { method: m, headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: raw || (body ? JSON.stringify(body) : undefined) }); return { c: r.status, j: await r.json().catch(() => null) }; };
  try {
    const pair = (await j('POST', '/desk/pair', null, '')).j; assert.match(pair.code, /^\d{6}$/);
    assert.deepEqual((await j('GET', '/desk/pair?pair=' + pair.pair, null, '')).j, { waiting: true });
    assert.equal((await j('POST', '/desk/claim', { code: pair.code }, 'someone')).c, 401);
    assert.equal((await j('POST', '/desk/claim', { code: pair.code })).c, 200);
    const ap = (await j('POST', '/desk/pair?kind=apple', null, '')).j, old = globalThis.fetch;
    globalThis.fetch = async (u, o) => String(u).includes('/_synapse/admin/v1/users/') ? new Response('{"access_token":"syt_watch"}') : old(u, o);
    try { assert.equal((await j('POST', '/desk/claim', { code: ap.code })).c, 200); } finally { globalThis.fetch = old; }
    assert.equal((await j('GET', '/desk/pair?pair=' + ap.pair, null, '')).j.key, 'syt_watch');
    const key = (await j('GET', '/desk/pair?pair=' + pair.pair, null, '')).j.key; assert.ok(key);
    assert.equal((await j('GET', '/desk/pair?pair=' + pair.pair, null, '')).c, 404);
    assert.equal((await j('POST', '/desk/upload', null, 'wrong', Buffer.alloc(900, 1))).c, 401);
    assert.equal((await j('GET', '/desk', null, key)).c, 401, 'the watch key only uploads');
    const up = await j('POST', '/desk/upload', null, key, Buffer.alloc(900, 1)); assert.equal(up.c, 200);

    await readDesk(s); assert.equal(s.db.desk[0].status, 'failed', 'waits for the Sarvam key');
    assert.equal((await j('POST', '/desk/key', { key: 'sk_test_1234567890' })).j.sarvam, true);
    assert.equal(s.db.desk[0].status, 'queued');
    globalThis.__fakeClaude = async () => ({ title: 'H-1B batch review', summary: 'Went through the March batch.', items: [{ quote: 'Speaker 1: I will send the LCA by Friday', need: 'do', title: 'Send the LCA', kind: 'todo', area: 'work', due: '2099-12-18' }] });
    let alerted = ''; await readDesk(s, async t => { alerted = t; }, { transcribe: async (f, k) => { assert.equal(k, 'sk_test_1234567890'); return [{ who: 'Speaker 1', s: 0, text: 'I will send the LCA by Friday.' }]; } });
    delete globalThis.__fakeClaude;
    const rec = s.db.desk[0]; assert.equal(rec.status, 'done'); assert.equal(rec.from, 'watch'); assert.equal(rec.tasks.length, 1); assert.equal(alerted, 'Recording: H-1B batch review');
    const t = s.db.tasks.find(x => x.id === rec.tasks[0]); assert.equal(t.title, 'Send the LCA'); assert.equal(t.source.type, 'desk');
    const v = (await j('GET', '/desk')).j; assert.equal(v.recordings[0].summary, 'Went through the March batch.'); assert.equal(v.watches.length, 2); assert.equal(v.watches[1].name, 'Apple Watch');
    const one = (await j('GET', '/desk/one?id=' + rec.id)).j; assert.equal(one.turns[0].text, 'I will send the LCA by Friday.');
    const au = await fetch(`${b}/desk/audio?id=${rec.id}`, { headers: { Authorization: 'Bearer owner', Range: 'bytes=0-9' } }); assert.equal(au.status, 206); assert.equal((await au.arrayBuffer()).byteLength, 10);
    assert.equal((await j('POST', '/desk/delete', { id: rec.id })).j.recordings.length, 0);
  } finally { s.flush(); a.server.close(); a.server.closeAllConnections(); }
});

test('speaker turns from Sarvam', () => {
  assert.deepEqual(turnsFrom({ diarized_transcript: { entries: [{ speaker_id: 'speaker_1', transcript: 'Hi', start_time_seconds: 0 }, { speaker_id: 'speaker_1', transcript: 'there', start_time_seconds: 1 }, { speaker_id: 'speaker_2', transcript: 'Yes', start_time_seconds: 3 }] } }),
    [{ who: 'Speaker 1', s: 0, text: 'Hi there' }, { who: 'Speaker 2', s: 3, text: 'Yes' }]);
});

test('a followed match: its score goes to the Lock Screen', async () => {
  const s = new Store(dir()), a = makeApp(s, new Feed(s), auth); await new Promise(r => a.server.listen(0, r));
  const b = `http://127.0.0.1:${a.server.address().port}/assistant/api`, old = globalThis.fetch, sent = [];
  let feed = '<rss><channel><item><title>India 120/2 * v Australia 250/10</title><guid>http://www.cricinfo.com/ci/engine/match/123.html</guid></item></channel></rss>';
  try {
    const r = await old(b + '/feed/follow', { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ id: '123', token: 'ab'.repeat(32) }) }); assert.equal(r.status, 200);
    globalThis.fetch = async (u, o) => { if (String(u).includes('cricinfo')) return new Response(feed); if (String(u).endsWith('/live')) { sent.push(JSON.parse(o.body)); return new Response('{"status":200}'); } return old(u, o); };
    const { scores } = await import('../src/scores.mjs'); void scores;
    await new Promise(r => setTimeout(r, 400)); // the follow call starts one run
    assert.equal(sent.length, 1); assert.equal(sent[0].state.aScore, '120/2'); assert.equal(sent[0].state.aBat, true); assert.equal(sent[0].end, false);
  } finally { globalThis.fetch = old; s.flush(); a.server.close(); a.server.closeAllConnections(); }
});

test('watch: Today is today only; chats come from Synapse as you', async () => {
  const s = new Store(dir()), a = makeApp(s, new Feed(s), auth); await new Promise(r => a.server.listen(0, r));
  const b = `http://127.0.0.1:${a.server.address().port}/assistant/api`, old = globalThis.fetch, puts = [];
  try {
    s.addTask({ title: 'Send the LCA', need: 'do', kind: 'todo', area: 'work', due: new Date(Date.now() - 36e5).toISOString().slice(0, 16).replace('T', ' ') }, { type: 'you', label: 'You' });
    s.addTask({ title: 'Next week thing', need: 'do', kind: 'todo', area: 'work', due: '2099-01-01 10:00' }, { type: 'you', label: 'You' });
    const t = await (await old(b + '/watch/today', { headers: { Authorization: 'Bearer owner' } })).json();
    assert.deepEqual(t.items.map(x => x.title), ['Send the LCA']);
    globalThis.fetch = async (u, o) => {
      u = String(u);
      if (u.includes('/sync')) return new Response(JSON.stringify({ rooms: { join: { '!a:x': { timeline: { events: [{ type: 'm.room.message', content: { msgtype: 'm.text', body: 'Dinner at 8?' }, origin_server_ts: 5 }] }, state: { events: [{ type: 'm.room.name', content: { name: 'Sangi' } }] }, unread_notifications: { notification_count: 2 } } } } }));
      if (u.includes('/whoami')) return new Response('{"user_id":"@me:x"}');
      if (u.includes('/messages')) return new Response(JSON.stringify({ chunk: [{ event_id: '$2', sender: '@me:x', content: { msgtype: 'm.text', body: 'Yes' }, origin_server_ts: 6 }, { event_id: '$1', sender: '@s:x', content: { msgtype: 'm.audio', body: 'voice' }, origin_server_ts: 5 }], state: [{ type: 'm.room.member', state_key: '@s:x', content: { displayname: 'Sangi' } }] }));
      if (u.includes('/send/')) { puts.push(JSON.parse(o.body)); return new Response('{"event_id":"$3"}'); }
      return old(u, o);
    };
    const c = await (await old(b + '/watch/chats', { headers: { Authorization: 'Bearer owner' } })).json();
    assert.deepEqual(c.chats, [{ id: '!a:x', name: 'Sangi', last: 'Dinner at 8?', at: 5, unread: 2 }]);
    const m = await (await old(b + '/watch/chat?id=' + encodeURIComponent('!a:x'), { headers: { Authorization: 'Bearer owner' } })).json();
    assert.deepEqual(m.messages.map(x => [x.who, x.text]), [['Sangi', '🎤 Voice message'], ['You', 'Yes']]);
    assert.equal((await old(b + '/watch/send', { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ id: '!a:x', text: 'On my way' }) })).status, 200);
    assert.deepEqual(puts, [{ msgtype: 'm.text', body: 'On my way' }]);
    assert.equal((await old(b + '/watch/chats', { headers: { Authorization: 'Bearer nope' } })).status, 401);
  } finally { globalThis.fetch = old; s.flush(); a.server.close(); a.server.closeAllConnections(); }
});
