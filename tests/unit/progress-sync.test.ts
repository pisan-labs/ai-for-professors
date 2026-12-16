// The browser's half of progress across devices: what is sent (never the notes),
// how the database's answer merges in, and the sync controller (a person
// switching on a shared browser, unchanged records not sent, a delete voiding a
// sync in flight). The rules match sync_progress() in
// supabase/migrations/0003_progress.sql (tests/db/progress.sql checks that side).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  clearAll,
  cleanCertName,
  emptyProgress,
  load,
  mergeProgress,
  replaceWithAccount,
  setActionDone,
  setCertName,
  setNote,
  toSyncRecord,
  type Progress,
} from '../../src/scripts/progress.ts';
import { OWNER_KEY, SWITCHED_MESSAGE, createProgressSync, type RpcClient } from '../../src/scripts/progress-sync-core.ts';

// A localStorage for node.
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
});
beforeEach(() => store.clear());

const local = (): Progress => ({
  version: 1,
  modules: {
    'what-ai-is': { firstVisit: '2026-12-10T10:00:00.000Z', lastVisit: '2026-12-10T11:00:00.000Z', attempts: 2, best: 0.6 },
    'short-history': {
      firstVisit: '2026-12-11T09:00:00.000Z',
      lastVisit: '2026-12-11T09:30:00.000Z',
      attempts: 1,
      best: 1,
      passedAt: '2026-12-11T09:30:00.000Z',
      actionDone: true,
      actionDoneAt: '2026-12-11T09:40:00.000Z',
    },
  },
  notes: { 'what-ai-is': 'my private note' },
  last: 'short-history',
  certName: 'Ellen Example',
  certNameAt: '2026-12-11T10:00:00.000Z',
  capstoneDone: false,
});

test('the notes never go to the database', () => {
  const r = toSyncRecord(local());
  assert.ok(!('notes' in r));
  assert.ok(!JSON.stringify(r).includes('my private note'));
  assert.equal(r.certName, 'Ellen Example');
  assert.equal(r.certNameAt, '2026-12-11T10:00:00.000Z');
  assert.ok(!('last' in r), 'the last module is worked out, not sent');
  assert.deepEqual(Object.keys(r.modules).sort(), ['short-history', 'what-ai-is']);
});

test('the learner fields go only when they say something', () => {
  const r = toSyncRecord({ ...emptyProgress(), modules: { 'what-ai-is': {} } });
  assert.deepEqual(r, { modules: { 'what-ai-is': {} } });
  const cleared = toSyncRecord({ ...emptyProgress(), certNameAt: '2026-12-12T00:00:00.000Z', capstoneDoneAt: '2026-12-12T00:00:00.000Z' });
  assert.equal(cleared.certName, '', 'a cleared name is sent, so the newer clearing wins');
  assert.equal(cleared.capstoneDone, false);
});

test('only the known module fields are sent', () => {
  const p = local();
  (p.modules['what-ai-is'] as Record<string, unknown>).extra = 'x';
  assert.ok(!('extra' in toSyncRecord(p).modules['what-ai-is']));
  assert.equal(toSyncRecord(p).modules['short-history'].actionDoneAt, '2026-12-11T09:40:00.000Z');
});

test('a certificate name loses control characters and stops at 80 characters', () => {
  assert.equal(cleanCertName(' Ellen\u0007 Example\n'), 'Ellen Example');
  assert.equal(cleanCertName('x'.repeat(100)).length, 80);
  assert.equal(toSyncRecord({ ...emptyProgress(), certName: 'A\u0000B', certNameAt: '2026-12-12T00:00:00.000Z' }).certName, 'AB');
  setCertName('Bad\u0007Name', '2026-12-12T00:00:00.000Z');
  assert.equal(load().certName, 'BadName');
});

test('a certificate name is cut by character, never through an emoji', () => {
  const name = 'x'.repeat(79) + '\u{1F393}' + 'y';
  assert.equal(cleanCertName(name), 'x'.repeat(79) + '\u{1F393}');
});

test('setting the same certificate name again keeps its time', () => {
  setCertName('Ellen', '2026-12-12T00:00:00.000Z');
  setCertName('Ellen ', '2026-12-13T00:00:00.000Z');
  assert.equal(load().certNameAt, '2026-12-12T00:00:00.000Z');
});

test('merge: best score, earliest pass and first visit, latest last visit, larger attempts', () => {
  const merged = mergeProgress(local(), {
    modules: {
      'what-ai-is': { firstVisit: '2026-12-09T08:00:00+00:00', lastVisit: '2026-12-09T08:30:00+00:00', attempts: 1, best: 0.8, passedAt: '2026-12-09T08:30:00+00:00' },
      'short-history': { attempts: 3, best: 0.4, passedAt: '2026-12-12T10:00:00+00:00' },
      prompting: { firstVisit: '2026-12-12T12:00:00+00:00', lastVisit: '2026-12-12T12:00:00+00:00' },
    },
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
  assert.equal(sh.actionDone, true, 'a tick with no newer change on the other side stays');
  assert.equal(merged.notes['what-ai-is'], 'my private note', 'the browser keeps its notes');
  assert.equal(merged.last, 'prompting', 'the last module is the one opened most recently, on any device');
});

test('merge: the newer change to a tick wins, both ways', () => {
  const untickedElsewhere = mergeProgress(local(), {
    modules: { 'short-history': { actionDone: false, actionDoneAt: '2026-12-13T09:00:00+00:00' } },
  });
  assert.equal(untickedElsewhere.modules['short-history'].actionDone, undefined, 'a newer untick wins');
  assert.equal(untickedElsewhere.modules['short-history'].actionDoneAt, '2026-12-13T09:00:00.000Z');
  const staleTick = mergeProgress(
    { ...emptyProgress(), modules: { 'short-history': { actionDone: false, actionDoneAt: '2026-12-13T09:00:00.000Z' } } },
    { modules: { 'short-history': { actionDone: true, actionDoneAt: '2026-12-12T09:00:00+00:00' } } },
  );
  assert.equal(staleTick.modules['short-history'].actionDone, undefined, 'an older tick does not undo a newer untick');
  const tie = mergeProgress(
    { ...emptyProgress(), modules: { m: { actionDone: true, actionDoneAt: '2026-12-13T09:00:00.000Z' } } },
    { modules: { m: { actionDone: false, actionDoneAt: '2026-12-13T09:00:00+00:00' } } },
  );
  assert.equal(tie.modules.m.actionDone, undefined, 'a tie goes to the database');
  const legacy = mergeProgress({ ...emptyProgress(), modules: { m: { actionDone: true } } }, { modules: { m: {} } });
  assert.equal(legacy.modules.m.actionDone, true, 'a tick from before ticks had times stays when neither side has one');
});

test('merge: the capstone and the certificate name take the newer change', () => {
  const merged = mergeProgress(
    { ...local(), capstoneDone: true, capstoneDoneAt: '2026-12-12T00:00:00.000Z' },
    { modules: {}, certName: 'Ellen Q. Example', certNameAt: '2026-12-14T00:00:00+00:00', capstoneDone: false, capstoneDoneAt: '2026-12-13T00:00:00+00:00' },
  );
  assert.equal(merged.certName, 'Ellen Q. Example');
  assert.equal(merged.capstoneDone, false);
  const older = mergeProgress(local(), { modules: {}, certName: 'Old Name', certNameAt: '2026-12-01T00:00:00+00:00' });
  assert.equal(older.certName, 'Ellen Example');
  assert.equal(older.certNameAt, '2026-12-11T10:00:00.000Z');
});

test('merge fills what the browser lacks from the database', () => {
  const merged = mergeProgress(emptyProgress(), { modules: { prompting: { lastVisit: '2026-12-12T12:00:00Z' } }, certName: 'Ellen Example' });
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

test("replacing with another account's copy keeps only the notes", () => {
  const replaced = replaceWithAccount(local(), { modules: { prompting: { best: 0.4 } }, capstoneDone: false });
  assert.deepEqual(Object.keys(replaced.modules), ['prompting']);
  assert.equal(replaced.certName, undefined);
  assert.equal(replaced.notes['what-ai-is'], 'my private note');
});

// The sync controller, with a fake database.
function fakeClient(answer: (fn: string, args?: Record<string, unknown>) => unknown = () => ({ modules: {} })) {
  const calls: { fn: string; args?: Record<string, unknown> }[] = [];
  let hold: Promise<void> | null = null;
  const client: RpcClient = {
    async rpc(fn, args) {
      calls.push({ fn, args });
      if (hold) await hold;
      return { data: answer(fn, args), error: null };
    },
  };
  return {
    client,
    calls,
    holdNext() {
      let release!: () => void;
      hold = new Promise((r) => (release = r));
      return () => {
        hold = null;
        release();
      };
    },
  };
}
const saveLocal = (p: Progress) => store.set(STORAGE_KEY, JSON.stringify(p));
const tick = () => new Promise((r) => setTimeout(r, 5));

test('sign-in sends the browser copy, merges the answer and remembers the account', async () => {
  saveLocal(local());
  const db = fakeClient(() => ({ modules: { prompting: { lastVisit: '2026-12-12T12:00:00Z' } }, capstoneDone: true, capstoneDoneAt: '2026-12-12T12:00:00Z' }));
  const states: string[] = [];
  const applied: Progress[] = [];
  const sync = createProgressSync(db.client, { delayMs: 1, onState: (s) => states.push(s), onApplied: (p) => applied.push(p) });
  await sync.setUser('user-a');
  assert.deepEqual(db.calls.map((c) => c.fn), ['sync_progress']);
  assert.ok(!JSON.stringify(db.calls[0].args).includes('my private note'));
  assert.equal(store.get(OWNER_KEY), 'user-a');
  assert.equal(load().capstoneDone, true);
  assert.ok(load().modules.prompting);
  assert.deepEqual(states, ['on']);
  assert.equal(applied.length, 1);
  sync.stop();
});

test('a record that has not changed is not sent again; typing a note sends nothing', async () => {
  saveLocal(local());
  const db = fakeClient((_fn, args) => (args as { p: unknown }).p);
  const sync = createProgressSync(db.client, { delayMs: 1 });
  await sync.setUser('user-a');
  assert.equal(await sync.syncNow(), null);
  setNote('what-ai-is', 'more private text');
  await tick();
  assert.equal(db.calls.length, 1, 'a note is not a change to the record');
  setActionDone('what-ai-is', true);
  await tick();
  assert.equal(db.calls.length, 2, 'a tick is');
  assert.ok(!JSON.stringify(db.calls).includes('more private text'));
  sync.stop();
});

test('another account signing in replaces the browser copy, keeps the notes and says so', async () => {
  saveLocal(local());
  store.set(OWNER_KEY, 'user-a');
  const db = fakeClient((fn) => (fn === 'my_progress' ? { modules: { prompting: { best: 0.4, lastVisit: '2026-12-12T12:00:00Z' } }, capstoneDone: false } : null));
  const notes: string[] = [];
  const sync = createProgressSync(db.client, { delayMs: 1, notify: (m) => notes.push(m) });
  await sync.setUser('user-b');
  assert.deepEqual(db.calls.map((c) => c.fn), ['my_progress'], "A's progress is never sent to B's account");
  const p = load();
  assert.deepEqual(Object.keys(p.modules), ['prompting']);
  assert.equal(p.certName, undefined);
  assert.equal(p.notes['what-ai-is'], 'my private note');
  assert.equal(store.get(OWNER_KEY), 'user-b');
  assert.deepEqual(notes, [SWITCHED_MESSAGE]);
  sync.stop();
});

test('the same account signing in again merges as usual', async () => {
  saveLocal(local());
  store.set(OWNER_KEY, 'user-a');
  const db = fakeClient();
  const sync = createProgressSync(db.client, { delayMs: 1 });
  await sync.setUser('user-a');
  assert.deepEqual(db.calls.map((c) => c.fn), ['sync_progress']);
  assert.ok(load().modules['what-ai-is']);
  sync.stop();
});

test('a delete voids a sync still on its way back', async () => {
  saveLocal(local());
  const db = fakeClient(() => local());
  const sync = createProgressSync(db.client, { delayMs: 1 });
  const release = db.holdNext();
  const pending = sync.setUser('user-a');
  await tick();
  const deleting = sync.deleteEverywhere();
  store.delete(STORAGE_KEY); // the About page clears this browser's copy
  release();
  await Promise.all([pending, deleting]);
  assert.equal(store.get(STORAGE_KEY), undefined, 'the old answer did not bring the progress back');
  assert.deepEqual(db.calls.map((c) => c.fn), ['sync_progress', 'delete_progress']);
  sync.stop();
});

test('signing out stops sending; a failed sync is reported, not thrown', async () => {
  saveLocal(local());
  const states: string[] = [];
  const sync = createProgressSync({ rpc: async () => ({ data: null, error: { message: 'down' } }) }, { delayMs: 1, onState: (s) => states.push(s) });
  await sync.setUser('user-a');
  await sync.setUser(null);
  setActionDone('what-ai-is', true);
  await tick();
  assert.deepEqual(states, ['error', 'off']);
  sync.stop();
});

test('"Delete my progress on this device" also forgets the account it synced with', async () => {
  saveLocal(local());
  store.set(OWNER_KEY, 'user-a');
  clearAll();
  assert.equal(store.get(OWNER_KEY), undefined);
  // So the next person to sign in merges, with no notice blaming another account.
  const db = fakeClient();
  const notes: string[] = [];
  const sync = createProgressSync(db.client, { delayMs: 1, notify: (m) => notes.push(m) });
  await sync.setUser('user-b');
  assert.deepEqual(db.calls.map((c) => c.fn), ['sync_progress']);
  assert.deepEqual(notes, []);
  sync.stop();
});

test('a change made while a sync is out is sent afterwards, not marked as sent', async () => {
  saveLocal(local());
  const db = fakeClient((_fn, args) => (args as { p: unknown }).p);
  const sync = createProgressSync(db.client, { delayMs: 40 }); // longer than the request, the case the review found
  const release = db.holdNext();
  const first = sync.setUser('user-a');
  await tick();
  setActionDone('short-history', false, '2026-12-14T00:00:00.000Z'); // the untick happens while the request is out
  release();
  await first;
  assert.equal(db.calls.length, 1, 'nothing else went out while the first request was out');
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(db.calls.length, 2, 'a second sync went out after the answer');
  const last = db.calls.at(-1)!.args as { p: { modules: Record<string, { actionDone?: boolean; actionDoneAt?: string }> } };
  const sent = last.p.modules['short-history'];
  assert.ok(sent.actionDone !== true && sent.actionDoneAt === '2026-12-14T00:00:00.000Z', 'and it carried the untick, with its time');
  sync.stop();
});
