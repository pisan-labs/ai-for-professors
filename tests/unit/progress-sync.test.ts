// The browser's half of progress across devices: what is sent (never the notes)
// and how the database's answer merges in. The rules match sync_progress() in
// supabase/migrations/0003_progress.sql (tests/db/progress.sql checks that side).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyProgress, mergeProgress, toSyncRecord, type Progress } from '../../src/scripts/progress.ts';

const local = (): Progress => ({
  version: 1,
  modules: {
    'what-ai-is': { firstVisit: '2026-12-10T10:00:00.000Z', lastVisit: '2026-12-10T11:00:00.000Z', attempts: 2, best: 0.6 },
    'short-history': { firstVisit: '2026-12-11T09:00:00.000Z', attempts: 1, best: 1, passedAt: '2026-12-11T09:30:00.000Z', actionDone: true },
  },
  notes: { 'what-ai-is': 'my private note' },
  last: 'short-history',
  certName: 'Ellen Example',
  capstoneDone: false,
});

test('the notes never go to the database', () => {
  const r = toSyncRecord(local());
  assert.ok(!('notes' in r));
  assert.ok(!JSON.stringify(r).includes('my private note'));
  assert.equal(r.certName, 'Ellen Example');
  assert.equal(r.capstoneDone, false);
  assert.deepEqual(Object.keys(r.modules).sort(), ['short-history', 'what-ai-is']);
});

test('only the known module fields are sent', () => {
  const p = local();
  (p.modules['what-ai-is'] as Record<string, unknown>).extra = 'x';
  assert.ok(!('extra' in toSyncRecord(p).modules['what-ai-is']));
});

test('merge: best score, earliest pass and first visit, latest last visit, larger attempts, ticks stay', () => {
  const merged = mergeProgress(local(), {
    modules: {
      'what-ai-is': { firstVisit: '2026-12-09T08:00:00+00:00', lastVisit: '2026-12-09T08:30:00+00:00', attempts: 1, best: 0.8, passedAt: '2026-12-09T08:30:00+00:00' },
      'short-history': { attempts: 3, best: 0.4, passedAt: '2026-12-12T10:00:00+00:00', actionDone: false },
      prompting: { firstVisit: '2026-12-12T12:00:00+00:00' },
    },
    capstoneDone: true,
  });
  assert.deepEqual(merged.modules['what-ai-is'], {
    firstVisit: '2026-12-09T08:00:00.000Z',
    lastVisit: '2026-12-10T11:00:00.000Z',
    attempts: 2,
    best: 0.8,
    passedAt: '2026-12-09T08:30:00.000Z',
  });
  const sh = merged.modules['short-history'];
  assert.equal(sh.best, 1);
  assert.equal(sh.attempts, 3);
  assert.equal(sh.passedAt, '2026-12-11T09:30:00.000Z');
  assert.equal(sh.actionDone, true);
  assert.equal(merged.modules.prompting.firstVisit, '2026-12-12T12:00:00.000Z');
  assert.equal(merged.capstoneDone, true);
  assert.equal(merged.notes['what-ai-is'], 'my private note', 'the browser keeps its notes');
  assert.equal(merged.last, 'short-history', "the browser's last module wins");
});

test('merge fills what the browser lacks from the database', () => {
  const merged = mergeProgress(emptyProgress(), { modules: {}, last: 'prompting', certName: 'Ellen Example' });
  assert.equal(merged.last, 'prompting');
  assert.equal(merged.certName, 'Ellen Example');
});

test('merge ignores what does not look like progress', () => {
  const before = local();
  const merged = mergeProgress(before, { modules: { 'Bad Slug': { best: 1 }, 'what-ai-is': { best: 7, passedAt: 'not a date' } as never } });
  assert.ok(!('Bad Slug' in merged.modules));
  assert.equal(merged.modules['what-ai-is'].best, 1, 'a score is capped at 1');
  assert.equal(merged.modules['what-ai-is'].passedAt, undefined);
  assert.deepEqual(mergeProgress(before, null).modules, before.modules);
});
