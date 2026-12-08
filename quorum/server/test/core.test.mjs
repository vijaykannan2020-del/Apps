import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room, resolve, T, TIMER } from '../src/core.mjs';
const QS = JSON.parse(fs.readFileSync(new URL('../content/questions.json', import.meta.url))).questions;

test('rules: majority stays, 2v2 replays, final flips, duel is speed', () => {
  const mk = (arr) => arr.map(([choice, t], id) => ({ id, choice, t }));
  let r = resolve(mk([['a', 1], ['a', 1], ['a', 1], ['b', 1], ['b', 1]]), 'normal'); assert.equal(r.kind, 'majority'); assert.deepEqual(r.out, [3, 4]);
  r = resolve(mk([['a', 1], ['a', 1], ['b', 1], ['b', 1]]), 'normal'); assert.equal(r.kind, 'replay4'); assert.deepEqual(r.out, []);
  r = resolve(mk([['a', 5], ['a', 5], ['a', 5], ['b', 1], ['b', 1], ['b', 1]]), 'normal'); assert.equal(r.kind, 'tieSpeed'); assert.equal(r.side, 'b');
  r = resolve(mk([['a', 1], ['a', 1], ['b', 9]]), 'final'); assert.equal(r.kind, 'finalWin'); assert.equal(r.winner, 2);
  r = resolve(mk([['a', 1], ['a', 1], ['a', 1]]), 'final'); assert.equal(r.kind, 'finalAgain');
  r = resolve(mk([['a', 3], ['b', 2]]), 'duel'); assert.equal(r.winner, 1);
  r = resolve(mk([['a', 1], ['a', 1], ['a', 1], [null, 10], ['b', 1]]), 'normal'); assert.deepEqual(r.out.sort(), [3, 4]);
});

test('3000 rooms with one real player always end with exactly one winner and one summary', () => {
  let wins = 0, finals = 0, maxRounds = 0;
  for (let g = 0; g < 3000; g++) {
    let now = 1e6, done = [];
    const room = new Room({ id: 'r', circle: 'IN', size: 13 + (g % 13), now, botNames: ['A', 'B', 'C'], pick: (rm) => { const pool = QS.filter(q => !rm.used.includes(q.id)); return pool[Math.floor(Math.random() * pool.length)] || QS[0]; }, hooks: { done: (s, sum) => done.push(sum) } });
    const me = room.addHuman('u1', 'Me', now);
    let guard = 0, lastRound = 0;
    while (room.phase !== 'over') {
      now += 200; room.tick(now); assert.ok(++guard < 20000, 'room got stuck');
      const v = room.view(me.id, now);
      if (v.phase === 'ask') { assert.equal(v.result, undefined); assert.ok(!('counts' in v)); }
      if (v.phase === 'ask' && v.you.alive && !v.you.answered && now >= v.askStart && v.round !== lastRound && Math.random() < 0.9) { lastRound = v.round; room.answer(me.id, Math.random() < .5 ? 'a' : 'b', now + Math.random() * 3000 > v.deadline ? v.deadline : now); }
    }
    assert.equal(room.alive.length, 1); assert.equal(room.alive[0].id, room.winner);
    assert.equal(done.length, 1); if (done[0].won) wins++; if (done[0].final) finals++; maxRounds = Math.max(maxRounds, room.round);
  }
  assert.ok(wins > 60 && wins < 400, 'win rate looks wrong: ' + wins); assert.ok(finals >= wins); assert.ok(maxRounds < 60);
});

test('leaving in the lobby hands the seat to a hidden player; leaving mid-room counts as out', () => {
  let now = 0, done = [];
  const room = new Room({ id: 'r', circle: 'W', size: 14, now, botNames: ['A'], pick: () => QS[0], hooks: { done: (s, sum) => done.push([s.uid, sum]) } });
  const a = room.addHuman('a', 'A', now), b = room.addHuman('b', 'B', now);
  room.leave(a.id, now);
  now += T.lobby + 1; room.tick(now);
  assert.equal(room.seats.length, 14); assert.equal(room.humans.length, 1); assert.equal(done.length, 0);
  now += T.intro + 1; room.tick(now); assert.equal(room.phase, 'ask');
  room.leave(b.id, now); assert.equal(done.length, 1); assert.equal(done[0][1].outReason, 'left'); assert.equal(done[0][1].won, false);
});
