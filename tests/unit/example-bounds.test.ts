// The limits in scripts/example-bounds.mjs must refuse the leaks actually seen
// on 16 December 2026, and pass the clean runs measured the same day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANARY_PROMPT, canaryLimit, findLeak, promptTokens, turnLimit } from '../../scripts/example-bounds.mjs';

const SHORT = 'You are Claude.';
const DEFAULT =
  'You are Claude, an AI assistant made by Anthropic, talking with a user in a chat. ' +
  "In this conversation you have no tools: you cannot search the web, open links or run code. Today's date is 16 December 2026.";

test('a clean bare run passes the canary limit', () => {
  assert.ok(412 <= canaryLimit(SHORT)); // measured, system prompt "You are Claude."
  assert.ok(473 <= canaryLimit(DEFAULT)); // measured, the script's default system prompt
});

test('the leaks seen on 16 December 2026 fail the canary limit', () => {
  for (const system of [SHORT, DEFAULT]) {
    assert.ok(702 > canaryLimit(system), `old denylist clean-up (702) passes with ${system.length}-character system prompt`);
    assert.ok(1389 > canaryLimit(system), `full session environment (1,389) passes with ${system.length}-character system prompt`);
  }
});

test('a turn limit measured from a clean canary refuses the same leaks', () => {
  // A one-turn example whose prompt is the canary itself: the leak would add about 290 or 977 tokens.
  const limit = turnLimit(412, [CANARY_PROMPT], 0);
  assert.ok(412 + 290 > limit && 412 + 977 > limit);
});

test('promptTokens counts cached and uncached input', () => {
  assert.equal(promptTokens({ input_tokens: 2, cache_creation_input_tokens: 1387, cache_read_input_tokens: 0 }), 1389);
  assert.equal(promptTokens(undefined), 0);
});

test('findLeak catches session context and email addresses', () => {
  for (const text of [
    'Co-Authored-By: Claude',
    'Claude-Session: https://claude.ai/code/session_x',
    '<system-reminder>',
    'Scratchpad directory: /tmp/claude-0/s/1/scratchpad',
    'saved under /root/.claude',
    'The user email is someone@school.edu.',
  ]) assert.notEqual(findLeak(text), null, text);
});

test('findLeak passes ordinary text and GitHub no-reply addresses', () => {
  assert.equal(findLeak('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"'), null);
  assert.equal(findLeak('My Canvas address is https://canvas.uw.edu and the course is BIOL 180.'), null);
});
