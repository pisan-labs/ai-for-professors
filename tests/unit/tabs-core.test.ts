import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialTab, nextTab } from '../../src/scripts/tabs-core.ts';

test('arrow keys move and wrap around', () => {
  assert.equal(nextTab(0, 'ArrowRight', 4), 1);
  assert.equal(nextTab(3, 'ArrowRight', 4), 0);
  assert.equal(nextTab(0, 'ArrowLeft', 4), 3);
  assert.equal(nextTab(2, 'ArrowDown', 4), 3);
  assert.equal(nextTab(2, 'ArrowUp', 4), 1);
});

test('Home and End jump to the ends; other keys do nothing', () => {
  assert.equal(nextTab(2, 'Home', 4), 0);
  assert.equal(nextTab(1, 'End', 4), 3);
  assert.equal(nextTab(1, 'Enter', 4), null);
  assert.equal(nextTab(0, 'ArrowRight', 0), null);
});

test('a link target wins, then the remembered tab, then the first', () => {
  const ids = ['stem', 'humanities', 'social', 'professional'];
  assert.equal(initialTab(ids, 'social', 'professional'), 3);
  assert.equal(initialTab(ids, 'social', null), 2);
  assert.equal(initialTab(ids, 'gone', null), 0);
  assert.equal(initialTab(ids, null, 'nowhere'), 0);
});
