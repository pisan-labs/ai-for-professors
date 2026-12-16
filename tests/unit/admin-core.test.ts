import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminError, lastSeen, normalizeRows, shortDate, totals, type LearnerRow } from '../../src/scripts/admin-core.ts';

const row = (over: Partial<LearnerRow> = {}): LearnerRow => ({
  user_id: 'u',
  display_name: 'Ann',
  email: 'ann@example.edu',
  first_seen: null,
  last_seen: null,
  last_sign_in: null,
  core_passed: 0,
  other_passed: 0,
  capstone_done: false,
  cert_name: null,
  ...over,
});

test('normalizeRows turns counts into numbers and missing text into null', () => {
  const [r] = normalizeRows([{ user_id: 'a', display_name: 'Ann', email: null, core_passed: '3', other_passed: null, capstone_done: true, cert_name: '' }]);
  assert.equal(r.core_passed, 3);
  assert.equal(r.other_passed, 0);
  assert.equal(r.email, null);
  assert.equal(r.cert_name, null);
  assert.equal(r.capstone_done, true);
});

test('normalizeRows gives an empty list for anything that is not a list', () => {
  assert.deepEqual(normalizeRows(null), []);
  assert.deepEqual(normalizeRows({ error: 'x' }), []);
});

test('totals count learners, at least one core pass, and all core passes', () => {
  const rows = [row({ core_passed: 0, other_passed: 2 }), row({ core_passed: 1 }), row({ core_passed: 20 })];
  assert.deepEqual(totals(rows, 20), { learners: 3, passedOne: 2, passedAll: 1 });
  assert.deepEqual(totals([], 20), { learners: 0, passedOne: 0, passedAll: 0 });
});

test('an optional module alone does not count as passing one', () => {
  assert.equal(totals([row({ other_passed: 5 })], 20).passedOne, 0);
});

test('shortDate reads as day, month and year, and a dash when missing or broken', () => {
  assert.equal(shortDate('2026-12-16T08:00:00Z', 'UTC'), '16 Dec 2026');
  assert.equal(shortDate(null), '–');
  assert.equal(shortDate('not a date'), '–');
});

test('lastSeen takes the later of course activity and sign-in', () => {
  assert.equal(lastSeen(row({ last_seen: '2026-12-10T00:00:00Z', last_sign_in: '2026-12-12T00:00:00Z' })), '2026-12-12T00:00:00Z');
  assert.equal(lastSeen(row({ last_seen: '2026-12-14T00:00:00+00:00', last_sign_in: '2026-12-12T00:00:00Z' })), '2026-12-14T00:00:00+00:00');
  assert.equal(lastSeen(row({ last_sign_in: '2026-12-12T00:00:00Z' })), '2026-12-12T00:00:00Z');
  assert.equal(lastSeen(row()), null);
});

test('adminError explains a refusal without echoing the database message', () => {
  assert.match(adminError(new Error('admin-only')), /not an administrator/);
  assert.match(adminError(new Error('permission denied for function admin_learners')), /Sign in/);
  assert.match(adminError(new Error('relation "x" does not exist')), /could not be loaded/);
});
