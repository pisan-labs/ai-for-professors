import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draw, isCorrect, shuffle, validatePool, type PoolQuestion } from '../../src/scripts/quiz-core.ts';

const pool: PoolQuestion[] = Array.from({ length: 8 }, (_, n) => ({
  id: `q${n}`,
  type: n % 2 ? 'multiple' : 'single',
  prompt: `Question ${n}`,
  options: ['a', 'b', 'c', 'd'].map((o) => `${o}${n}`),
  answer: n % 2 ? [0, 2] : [1],
  explanation: 'because',
}));

// Deterministic generator so failures reproduce.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('draw returns the requested number of distinct questions', () => {
  const qs = draw(pool, 5, seeded(1));
  assert.equal(qs.length, 5);
  assert.equal(new Set(qs.map((q) => q.id)).size, 5);
});

test('draw keeps each answer pointing at the same option text after shuffling', () => {
  for (let seed = 1; seed < 50; seed++) {
    for (const q of draw(pool, 8, seeded(seed))) {
      const orig = pool.find((p) => p.id === q.id)!;
      const want = orig.answer.map((i) => orig.options[i]).sort();
      const got = q.answer.map((i) => q.options[i]).sort();
      assert.deepEqual(got, want, `seed ${seed}, ${q.id}`);
      assert.deepEqual([...q.options].sort(), [...orig.options].sort());
    }
  }
});

test('draw never asks for more than the pool holds', () => {
  assert.equal(draw(pool, 20).length, 8);
});

test('isCorrect needs exactly the set of right options', () => {
  const q = { id: 'x', type: 'multiple' as const, prompt: '', options: ['a', 'b', 'c'], answer: [0, 2], explanation: '' };
  assert.equal(isCorrect(q, [2, 0]), true);
  assert.equal(isCorrect(q, [0]), false);
  assert.equal(isCorrect(q, [0, 1, 2]), false);
  assert.equal(isCorrect(q, [0, 0, 2]), true);
  assert.equal(isCorrect(q, []), false);
});

test('shuffle keeps every item', () => {
  const a = [1, 2, 3, 4, 5, 6];
  assert.deepEqual([...shuffle(a, seeded(7))].sort(), a);
});

test('validatePool reports broken questions', () => {
  const bad: PoolQuestion[] = [
    { id: 'a', type: 'single', prompt: 'p', options: ['x', 'y'], answer: [0, 1], explanation: 'e' },
    { id: 'a', type: 'single', prompt: 'p', options: ['x', 'x'], answer: [5], explanation: ' ' },
  ];
  const problems = validatePool(bad, 5, 6).join('\n');
  for (const expected of ['fewer than', 'pass mark', 'duplicate id', 'out of range', 'single-choice', 'repeated option', 'no explanation']) {
    assert.match(problems, new RegExp(expected));
  }
  assert.deepEqual(validatePool(pool, 5, 4), []);
});
