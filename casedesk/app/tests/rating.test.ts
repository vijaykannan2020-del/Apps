// App Store rating ask: not right after setup; on a later day, then once more a month later. Made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratingStep } from '../src/core/ratingStep';

const base = { setupDone: true, people: 1, docs: 0, openDays: 1, today: '2026-12-02' };
test('rating: not on the setup day; on the next day the app is opened', () => {
  assert.equal(ratingStep(base), 0);
  assert.equal(ratingStep({ ...base, openDays: 2 }), 1);
  assert.equal(ratingStep({ ...base, setupDone: false, openDays: 3 }), 0);
});
test('rating: second ask only 30+ days later, once useful; never a third', () => {
  const asked = { ...base, askedAt: '2026-12-02', docs: 3, openDays: 4 };
  assert.equal(ratingStep({ ...asked, today: '2026-12-20' }), 0);
  assert.equal(ratingStep({ ...asked, today: '2027-01-05' }), 2);
  assert.equal(ratingStep({ ...asked, docs: 1, today: '2027-01-05' }), 0);
  assert.equal(ratingStep({ ...asked, asked2At: '2027-01-05', today: '2027-06-01' }), 0);
});
