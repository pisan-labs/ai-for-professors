import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillPrompt, topicProblem, capMessage, runError, looksLikeKey, TOPIC_MAX } from '../../src/scripts/runit-core.ts';

test('fillPrompt puts the topic in, trimmed and capped', () => {
  assert.equal(fillPrompt('Explain {topic}. Then {topic} again.', '  photosynthesis\n in C4  plants '), 'Explain photosynthesis in C4 plants. Then photosynthesis in C4 plants again.');
  assert.equal(fillPrompt('{topic}', 'x'.repeat(300)).length, TOPIC_MAX);
  assert.equal(fillPrompt('About {topic}.', 'cost $& benefit $1'), 'About cost $& benefit $1.', 'replacement patterns stay literal');
});

test('topicProblem', () => {
  assert.match(topicProblem('  ')!, /Type a topic/);
  assert.match(topicProblem('x'.repeat(101))!, /100 characters/);
  assert.equal(topicProblem('supply and demand'), null);
});

test('capMessage names whose allowance and when it resets', () => {
  const at = '2026-12-17T00:00:00Z';
  assert.match(capMessage('user-day', at, 'en-US', 'UTC'), /^Your daily HintWise allowance is used up\. It resets Thu,? 12:00 AM/);
  assert.match(capMessage('app-user-day-calls', at, 'en-US', 'UTC'), /^Your daily allowance in this course/);
  assert.match(capMessage('app-user-week', at, 'en-US', 'UTC'), /^Your weekly allowance/);
  assert.match(capMessage('app-day', at, 'en-US', 'UTC'), /shared allowance/);
  assert.match(capMessage('app-day', 'garbage'), /resets later/);
  assert.match(capMessage('app-day', at), /your own Anthropic key/);
});

test('runError', () => {
  assert.equal(runError({ name: 'LlmUnavailable', message: 'Sign in to use the HintWise key.' }), 'Sign in to use the HintWise key.');
  assert.match(runError({ status: 401, message: 'invalid x-api-key' }), /did not accept that key/);
  assert.match(runError({ status: 429 }), /Too many requests/);
  assert.match(runError(new TypeError('Failed to fetch')), /could not be reached/);
  assert.match(runError(new Error('boom')), /The run failed/);
});

test('looksLikeKey', () => {
  // Built at runtime so no key-shaped text sits in the repository (Netlify's secret scanner).
  const fake = ['sk', 'ant', 'test'].join('-') + '-' + 'x'.repeat(24);
  assert.ok(looksLikeKey(` ${fake} `));
  assert.ok(!looksLikeKey('hello'));
});
