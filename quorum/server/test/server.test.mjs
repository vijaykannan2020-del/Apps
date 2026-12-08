import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.PORT = '18792'; process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quorum-'));
const { server, db } = await import('../src/server.mjs');
const B = 'http://127.0.0.1:18792';
const call = async (p, { token, body, ip } = {}) => {
  const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};
test('guest account, one full room over HTTP, stats saved, same connection never shares a room', async (t) => {
  t.after(() => { server.close(); server.closeAllConnections(); });
  assert.equal((await call('/api/me')).status, 401);
  const g1 = (await call('/api/auth/guest', { body: { name: 'Vijay <b>', country: 'IN' }, ip: '1.1.1.1' })).json;
  const g2 = (await call('/api/auth/guest', { body: { country: 'IN' }, ip: '1.1.1.1' })).json;
  const g3 = (await call('/api/auth/guest', { body: { country: 'IN' }, ip: '2.2.2.2' })).json;
  assert.equal(g1.user.name, 'Vijay b'); assert.match(g2.user.name, /^Guest \d{4}$/);
  const v1 = (await call('/api/room/join', { token: g1.token, body: {}, ip: '1.1.1.1' })).json;
  const v2 = (await call('/api/room/join', { token: g2.token, body: {}, ip: '1.1.1.1' })).json;
  const v3 = (await call('/api/room/join', { token: g3.token, body: {}, ip: '2.2.2.2' })).json;
  assert.notEqual(v1.room, v2.room, 'same connection must be split'); assert.equal(v3.room, v2.room, 'different connections share the filling room');
  assert.equal(v1.phase, 'lobby'); assert.equal(v1.you.seat, 0);
  // play g1's room to the end
  let v = v1, since = 0, last = 0, sawAsk = false, answered = 0;
  const end = Date.now() + 170000;
  while (v.phase !== 'over' && !(v.you && v.you.summary && !v.you.alive) && Date.now() < end) {
    const r = await call('/api/room/state?since=' + since, { token: g1.token }); assert.equal(r.status, 200); v = r.json; since = v.seq;
    if (v.phase === 'ask') { sawAsk = true; assert.ok(!v.result, 'no result during the question'); assert.ok(v.locks.every(l => l.length === 2), 'locks carry no choice'); }
    if (v.phase === 'ask' && v.you.alive && !v.you.answered && v.round !== last) { last = v.round; await new Promise(r => setTimeout(r, Math.max(0, v.askStart - Date.now() + 60))); const a = await call('/api/room/answer', { token: g1.token, body: { choice: 'a' } }); assert.equal(a.status, 200); answered++; }
  }
  assert.ok(sawAsk); assert.ok(v.you.summary, 'a summary arrives when you are out or win');
  const me = (await call('/api/me', { token: g1.token })).json.user;
  assert.equal(me.stats.games, 1); assert.equal(me.history.length, 1);
  const rk = (await call('/api/ranks', { token: g1.token })).json; assert.equal(rk.me.games, 1); assert.equal(rk.me.need, 4);
  assert.equal((await call('/api/pulse', { token: g1.token })).json.items.length, 0, 'pulse stays empty until enough real answers');
  assert.ok((await call('/api/feed', { token: g1.token })).json.items.length > 0);
  assert.ok(answered >= 1); assert.ok(Object.keys(db.tallies).length >= 1); assert.equal(me.stats.ansCount, answered);
  await call('/api/room/leave', { token: g1.token, body: {} });
});
