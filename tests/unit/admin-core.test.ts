import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminError, listStatus, normalizeRows, shortDate, totals } from '../../src/scripts/admin-core.ts';

test('normalizeRows turns counts into numbers and missing text into null', () => {
  const [r] = normalizeRows([{ display_name: 'Ann', email: null, core_passed: '3', optional_passed: null, capstone_done: true, cert_name: '' }]);
  assert.equal(r.core_passed, 3);
  assert.equal(r.optional_passed, 0);
  assert.equal(r.email, null);
  assert.equal(r.cert_name, null);
  assert.equal(r.capstone_done, true);
});

test('normalizeRows keeps only the columns the page shows', () => {
  const [r] = normalizeRows([{ display_name: 'Ann', user_id: 'u1', last_sign_in: '2026-12-16T00:00:00Z', total_learners: 3 }]);
  assert.deepEqual(Object.keys(r).sort(), ['capstone_done', 'cert_name', 'core_passed', 'display_name', 'email', 'first_seen', 'last_seen', 'optional_passed']);
});

test('normalizeRows gives an empty list for anything that is not a list', () => {
  assert.deepEqual(normalizeRows(null), []);
  assert.deepEqual(normalizeRows({ error: 'x' }), []);
});

test('totals come from the function, not from counting the rows that arrived', () => {
  const rows = [{ display_name: 'Ann', total_learners: '1200', total_passed_one: 800, total_passed_all: 40, total_certificate: '12' }];
  assert.deepEqual(totals(rows), { learners: 1200, passedOne: 800, passedAll: 40, certificate: 12 });
  assert.deepEqual(totals([]), { learners: 0, passedOne: 0, passedAll: 0, certificate: 0 });
  assert.deepEqual(totals(null), { learners: 0, passedOne: 0, passedAll: 0, certificate: 0 });
});

test('listStatus says when the table shows fewer than are listed', () => {
  assert.equal(listStatus(3, 3), '3 learners.');
  assert.equal(listStatus(1, 1), '1 learner.');
  assert.equal(listStatus(1000, 1200), '1200 learners. Showing the first 1000, most recently active first.');
  assert.match(listStatus(0, 0), /Nobody/);
});

test('shortDate reads as day, month and year, and a dash when missing or broken', () => {
  assert.equal(shortDate('2026-12-16T08:00:00Z', 'UTC'), '16 Dec 2026');
  assert.equal(shortDate(null), '–');
  assert.equal(shortDate('not a date'), '–');
});

test('adminError explains a refusal without echoing the database message', () => {
  assert.match(adminError(new Error('admin-only')), /not an administrator/);
  assert.match(adminError(new Error('permission denied for function admin_learners')), /Sign in/);
  assert.match(adminError(new Error('relation "x" does not exist')), /could not be loaded/);
});
