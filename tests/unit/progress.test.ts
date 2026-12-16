import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAttempt, emptyProgress, parseProgress, passedCount, stateOf } from '../../src/scripts/progress.ts';

test('parseProgress turns anything unexpected into an empty record', () => {
  for (const raw of [null, '', 'not json', '[]', '{"version":2,"modules":{}}', '{"version":1}', '{"version":1,"modules":null}']) {
    assert.deepEqual(parseProgress(raw), emptyProgress(), String(raw));
  }
});

test('parseProgress keeps a valid record', () => {
  const p = parseProgress(JSON.stringify({ version: 1, modules: { a: { passedAt: 't' } }, notes: { a: 'hi' }, last: 'a', capstoneDone: true }));
  assert.equal(stateOf(p, 'a'), 'passed');
  assert.equal(p.notes.a, 'hi');
  assert.equal(p.last, 'a');
  assert.equal(p.capstoneDone, true);
});

test('a module moves from not started to in progress to passed', () => {
  const p = emptyProgress();
  assert.equal(stateOf(p, 'm'), 'not-started');
  applyAttempt(p, 'm', 3, 5, 4, 't1');
  assert.equal(stateOf(p, 'm'), 'in-progress');
  applyAttempt(p, 'm', 4, 5, 4, 't2');
  assert.equal(stateOf(p, 'm'), 'passed');
  assert.equal(p.modules.m.attempts, 2);
});

test('the first pass stands and the best score is kept', () => {
  const p = emptyProgress();
  applyAttempt(p, 'm', 5, 5, 4, 't1');
  applyAttempt(p, 'm', 2, 5, 4, 't2');
  assert.equal(p.modules.m.passedAt, 't1');
  assert.equal(p.modules.m.best, 1);
});

test('passedCount counts only passed modules', () => {
  const p = emptyProgress();
  applyAttempt(p, 'a', 4, 5, 4);
  applyAttempt(p, 'b', 1, 5, 4);
  assert.equal(passedCount(p, ['a', 'b', 'c']), 1);
});
