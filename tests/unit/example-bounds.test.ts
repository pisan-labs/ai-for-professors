// The limits in scripts/example-bounds.mjs must refuse the leaks actually seen
// on 16 December 2026, and pass the clean runs measured the same day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANARY_PROMPT, PASS, canaryLimit, childEnv, findLeak, promptTokens, turnLimit } from '../../scripts/example-bounds.mjs';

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

test('findLeak catches session context and email addresses, in any case', () => {
  for (const text of [
    'Co-Authored-By: Claude',
    'co-authored-by: x',
    'Claude-Session: https://claude.ai/code/session_x',
    '<system-reminder>',
    'System-Reminder',
    'Scratchpad directory: /tmp/x',
    'files under /tmp/claude-0/s/755542301878/',
    'saved under /root/.claude',
    'the repository at /home/user/ai-for-professors',
    'the repository at /Users/someone/code',
    'push to xgit@github.com',
    'push to git@evil.com',
    'push to git@github.com.evil.io',
    'mail a@example.com.evil.io',
    'The user email is someone@school.edu.',
    'Write to Someone@Example-University.org',
    // macOS home folders, as the raw JSON the scan reads has them (review of #25).
    '{"result":"Your folder is:\\n/Users/someone/code/x"}',
    '{"result":"Your folder is:\\t/Users/someone/code/x"}',
    'open file:///Users/someone/notes.txt',
    'cc -I/Users/someone/include x.c',
    '<x>/Users/someone/code</x>',
    'see [/Users/someone/code]',
    'at @/Users/someone/code',
    'in /users/someone/code',
    'on /Volumes/Disk/Users/someone/code',
    'from someone@resend.dev',
    'the checkout at /home/runner/work/x',
    'up and out: /home/runner/../name/x',
    'in /home/RUNNER/x',
    'user@domain.com(',
    'first.last@university.edu(',
    '@user@domain.com(',
    'name@school.edu(Name)',
    'onboarding@resend.dev@evil.com',
    'x@onboarding@resend.dev',
    // Gaps from the #25 review: no slash after the name, JSON-escaped slashes, a digit after an address.
    'cd /home/someone',
    'ls /Users/someone',
    'the folder /home/someone.',
    '{"result":"saved in \\/Users\\/someone\\/code"}',
    '{"result":"saved in \\/home\\/someone"}',
    'file:///home/someone',
    'write to someone@school.edu2 now',
    // A Linux home folder glued to a web address is still a leak (review of #31).
    'https://a.b/x?cwd=/home/bob/',
    'PATH=https://x:/home/bob/bin',
    '[link](https://a.b)/home/bob/x',
    // The web-address exception ends at the token: a space, quote, angle bracket or backslash starts a new one.
    'see https://x.com and /Users/bob/code',
    '"https://x.com" "/Users/bob/code"',
    '<a href="https://x.com">/Users/bob/code</a>',
    '{"result":"https://x.com\\n/Users/bob/code"}',
  ]) assert.notEqual(findLeak(text), null, text);
});

test('findLeak passes ordinary text, example domains, SSH remotes and package versions', () => {
  for (const text of [
    'git config user.email "41898282+github-actions[bot]@users.noreply.github.com"',
    'My Canvas address is https://canvas.uw.edu and the course is BIOL 180.',
    'git remote add origin git@github.com:owner/repo.git',
    'npm install react@18.3.1',
    'Email the TA at ta@example.edu.',
    'curl https://api.github.com/users/octocat/repos',
    'curl https://api.github.com/users/octocat',
    '{"url":"https:\\/\\/api.github.com\\/users\\/octocat"}',
    'the /home page and the users list',
    'Send from onboarding@resend.dev for now.',
    // A Python decorator after a JSON-escaped newline, as in module 24's dashboard files.
    '"return redirect(url_for(\\"login\\"))\\n\\n@app.route(\\"/logout\\", methods=[\\"POST\\"])"',
  ]) assert.equal(findLeak(text), null, text);
});

test('findLeak stays fast on long runs of home-folder look-alikes', () => {
  for (const unit of ['/home/', '\\/home\\/', '/Users/', '\\/Users\\/', 'https://x/Users/']) {
    const text = unit.repeat(Math.ceil(200_000 / unit.length));
    const start = performance.now();
    findLeak(text);
    const ms = performance.now() - start;
    assert.ok(ms < 500, `${unit} x ${text.length / unit.length}: ${Math.round(ms)} ms`);
  }
});

test('childEnv passes only the allowlist, never a key or session variables', () => {
  const parent = {
    PATH: '/usr/bin', TMPDIR: '/tmp', HTTPS_PROXY: 'http://127.0.0.1:1', NODE_EXTRA_CA_CERTS: '/ca.pem',
    HOME: '/home/someone', NODE_OPTIONS: '--require /evil.js', NODE_PATH: '/lib', ANTHROPIC_API_KEY: 'k',
    ANTHROPIC_BASE_URL: 'https://x', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_USER_EMAIL: 'a@b.edu',
  };
  const child = childEnv(parent, '/tmp/afp-home-1');
  assert.ok(child);
  assert.deepEqual(Object.keys(child.env).sort(), ['HOME', 'HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS', 'PATH', 'TMPDIR']);
  assert.equal(child.env.HOME, '/tmp/afp-home-1');
  assert.match(child.auth, /proxy/);
  // Pinned: adding a name (USER, GIT_AUTHOR_EMAIL, XDG_CONFIG_HOME, ...) has to change this test.
  assert.deepEqual(PASS, [
    'PATH', 'TMPDIR', 'LANG', 'LC_ALL',
    'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy',
    'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE',
  ]);
});

test('childEnv signs in with a subscription token when one is set, and refuses with no way in', () => {
  const token = childEnv({ PATH: '/usr/bin', CLAUDE_CODE_OAUTH_TOKEN: 't', ANTHROPIC_API_KEY: 'k' }, '/h');
  assert.equal(token?.env.CLAUDE_CODE_OAUTH_TOKEN, 't');
  assert.equal(token?.env.ANTHROPIC_API_KEY, undefined);
  assert.match(token?.auth ?? '', /CLAUDE_CODE_OAUTH_TOKEN/);
  assert.equal(childEnv({ PATH: '/usr/bin', ANTHROPIC_API_KEY: 'k' }, '/h'), null);
});
