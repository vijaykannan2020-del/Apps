// News pushes: which story a phone gets, and the daily cap. Made-up stories only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNews } from '../src/push.mjs';

const sub = (o = {}) => ({ news: { enabled: true, tags: ['H-1B'], importantOnly: true, webNews: false }, ...o });
const web = (id, tags, n, date = '2026-12-01') => ({ id, kind: 'news', title: id, tags, sources: Array.from({ length: n }, (_, k) => ({ k })), date });
const off = (id, tags, impact) => ({ id, kind: 'official', agency: 'USCIS', title: id, tags, impact });

test('news push: official high-impact first, then widely covered stories on the family topics', () => {
  assert.equal(pickNews(sub(), [web('a', ['H-1B'], 3), off('b', ['H-1B'], 'high')], '2026-12-02').id, 'b');
  assert.equal(pickNews(sub(), [web('a', ['H-1B'], 3), web('c', ['H-1B'], 2)], '2026-12-02').id, 'a');
  assert.equal(pickNews(sub(), [web('a', ['H-1B'], 1)], '2026-12-02'), null); // one outlet only: needs "Every news update"
  assert.equal(pickNews(sub({ news: { enabled: true, tags: ['H-1B'], importantOnly: false } }), [web('a', ['H-1B'], 1)], '2026-12-02').id, 'a');
  assert.equal(pickNews(sub(), [web('g', ['Green card'], 5)], '2026-12-02'), null); // not their topic
});

test('news push: at most 2 a day, and nothing when news is off', () => {
  assert.equal(pickNews(sub({ newsDay: '2026-12-02', newsCount: 2 }), [web('a', ['H-1B'], 3)], '2026-12-02'), null);
  assert.equal(pickNews(sub({ newsDay: '2026-12-01', newsCount: 2 }), [web('a', ['H-1B'], 3)], '2026-12-02').id, 'a');
  assert.equal(pickNews({ news: { enabled: false, tags: [] } }, [web('a', [], 3)], '2026-12-02'), null);
});
