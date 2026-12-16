// The gallery's rules and the demo store (the database side is tests/db).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateShare, normalizeLink, errorMessage, votesLabel, cleanReason, LINK_PATTERN, type ShareInput } from '../../src/scripts/gallery-core.ts';
import { DemoStore, LiveStore, DEMO_KEY } from '../../src/scripts/gallery-store.ts';

const good: ShareInput = {
  displayName: 'Yusuf Pisan',
  title: 'Flashcards for data structures',
  description: 'Flip cards for week 3.',
  url: 'https://claude.ai/public/artifacts/0f3c2a9e-1b2c-4d5e-8f90-123456789abc',
  tag: 'flashcards',
  consent: true,
};

function memStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

test('a good share has no errors', () => assert.deepEqual(validateShare(good), {}));

test('links: only claude.ai artifact links', () => {
  assert.ok(LINK_PATTERN.test(good.url));
  assert.ok(LINK_PATTERN.test('https://claude.ai/artifact/abcdef12-3456'));
  assert.ok(LINK_PATTERN.test('https://claude.ai/code/artifact/abcdef12-3456'));
  for (const bad of ['http://claude.ai/public/artifacts/abcdef123', 'https://claude.ai.evil.com/public/artifacts/abcdef123', 'https://example.com/x', 'https://claude.ai/chat/abcdef12-3456', 'javascript:alert(1)']) {
    assert.ok(validateShare({ ...good, url: bad }).url, bad);
  }
});

test('normalizeLink drops a trailing slash, so one artifact is one link', () => {
  assert.equal(normalizeLink('https://claude.ai/public/artifacts/abcdef12-3456/'), 'https://claude.ai/public/artifacts/abcdef12-3456');
  assert.ok(!LINK_PATTERN.test('https://claude.ai/public/artifacts/abcdef12-3456/'), 'the stored form has no slash');
  assert.deepEqual(validateShare({ ...good, url: good.url + '/' }), {});
});

test('cleanReason turns control characters into spaces and caps the length', () => {
  assert.equal(cleanReason(' tab\there\nline '), 'tab here line');
  assert.equal(cleanReason('x'.repeat(400)).length, 300);
});

test('a link copied from claude.ai Share works as it comes (question 27, the owner\'s link, id changed)', () => {
  const copied = 'https://claude.ai/public/artifacts/12345678-abcd-4ef0-9123-456789abcdef#no_universal_links';
  assert.equal(normalizeLink(copied), 'https://claude.ai/public/artifacts/12345678-abcd-4ef0-9123-456789abcdef');
  assert.deepEqual(validateShare({ ...good, url: copied }), {});
});

test('normalizeLink drops a query string and fragment', () => {
  assert.equal(normalizeLink(' https://claude.ai/public/artifacts/abcdef12-3456?utm=x#top '), 'https://claude.ai/public/artifacts/abcdef12-3456');
  assert.deepEqual(validateShare({ ...good, url: good.url + '?ref=share' }), {});
});

test('name, title, description, tag and consent are checked', () => {
  const e = validateShare({ displayName: ' ', title: 'ab', description: 'x'.repeat(201), url: good.url, tag: 'Bad Tag', consent: false });
  assert.deepEqual(Object.keys(e).sort(), ['consent', 'description', 'displayName', 'tag', 'title']);
});

test('database errors become plain words', () => {
  assert.match(errorMessage(new Error('share-limit')), /5 items a day/);
  assert.match(errorMessage({ message: 'already-shared' }), /already in the gallery/);
  assert.match(errorMessage(new TypeError('Failed to fetch')), /could not be reached/);
  assert.match(errorMessage(new Error('link-blocked')), /cannot be shared again/);
  assert.match(errorMessage(new Error('own-item')), /your own item/);
  assert.match(errorMessage('weird'), /Something went wrong/);
});

test('votes label', () => {
  assert.equal(votesLabel(1), '1 thumb up');
  assert.equal(votesLabel(0), '0 thumbs up');
});

test('demo store: share, list, vote, remove, limits', async () => {
  const storage = memStorage();
  let t = Date.parse('2026-12-16T10:00:00Z');
  let n = 0;
  const store = new DemoStore(storage, () => new Date(t), () => `id${++n}`);
  assert.equal(store.kind, 'demo');
  const id = await store.share(good);
  await assert.rejects(store.share(good), /already-shared/);
  await assert.rejects(store.share({ ...good, consent: false }), /consent-required/);
  for (let i = 2; i <= 5; i++) {
    t += 1000;
    await store.share({ ...good, url: `https://claude.ai/public/artifacts/abcdef12-000${i}`, tag: 'other' });
  }
  await assert.rejects(store.share({ ...good, url: 'https://claude.ai/public/artifacts/abcdef12-0006' }), /share-limit/);
  t += 25 * 3600 * 1000;
  await store.share({ ...good, url: 'https://claude.ai/public/artifacts/abcdef12-0006' });
  assert.equal((await store.list()).length, 6);
  assert.equal((await store.list('flashcards')).length, 2);
  assert.equal(await store.vote(id, true), 1);
  assert.equal(await store.vote(id, true), 1, 'one vote per person');
  assert.equal((await store.list())[0].id, id, 'most votes first');
  assert.equal(await store.vote(id, false), 0);
  await store.report(id, 'test');
  assert.equal((await store.list()).length, 5, 'a report hides the item in the demo');
  await assert.rejects(store.vote(id, true), /not-found/);
  assert.ok(await store.remove('id2'));
  assert.equal((await store.list()).length, 4);
  await assert.rejects(store.share({ ...good, url: good.url }), /link-blocked/, 'a link hidden by a report cannot be shared again');
  assert.ok(storage.m.has(DEMO_KEY));
});

test('demo store: removing an item gives no share back', async () => {
  let n = 0;
  const store = new DemoStore(memStorage(), () => new Date('2026-12-16T10:00:00Z'), () => `id${++n}`);
  for (let i = 1; i <= 5; i++) await store.share({ ...good, url: `https://claude.ai/public/artifacts/abcdef12-100${i}` });
  assert.ok(await store.remove('id1'));
  await assert.rejects(store.share({ ...good, url: 'https://claude.ai/public/artifacts/abcdef12-1006' }), /share-limit/);
});

test('demo store works with no storage', async () => {
  const store = new DemoStore(null);
  await store.share(good);
  assert.equal((await store.list()).length, 1);
});

test('live store calls the database functions with their argument names', async () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const results: Record<string, unknown> = {
    gallery: [{ ...good, id: 'x', display_name: 'Y', created_at: '2026-12-16', votes: '2', voted: false, mine: true }],
    share_item: 'new-id', remove_item: true, set_vote: '3', report_item: true,
  };
  const client = { rpc: async (fn: string, args?: Record<string, unknown>) => (calls.push([fn, args]), { data: results[fn], error: null }) };
  const store = new LiveStore(client);
  const items = await store.list('flashcards');
  assert.equal(items[0].votes, 2);
  assert.equal(await store.share({ ...good, url: good.url + '?x=1' }), 'new-id');
  assert.equal(await store.vote('x', true), 3);
  assert.ok(await store.remove('x'));
  await store.report('x', 'spam');
  assert.deepEqual(calls.map((c) => c[0]), ['gallery', 'share_item', 'set_vote', 'remove_item', 'report_item']);
  assert.deepEqual(calls[0][1], { p_tag: 'flashcards' });
  assert.equal(calls[1][1]!.p_url, good.url);
  assert.deepEqual(Object.keys(calls[1][1]!), ['p_display_name', 'p_title', 'p_description', 'p_url', 'p_tag', 'p_consent']);
  const failing = new LiveStore({ rpc: async () => ({ data: null, error: { message: 'share-limit' } }) });
  await assert.rejects(failing.share(good), /share-limit/);
});
