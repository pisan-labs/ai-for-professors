// How many prompt tokens a clean run of the claude tool may use. Shared by
// scripts/run-example.mjs (which refuses to save a run over the limit) and
// tests/unit/examples.test.ts (which checks every saved raw output again).
//
// Measured on 16 December 2026 (claude 2.1.348, model claude-haiku-5-5): with
// the system prompt "You are Claude." and the prompt "Reply with the word ok.",
// a clean run used 412 prompt tokens. The tool adds its own lines even then: one
// sentence saying it is an agent built on the Claude Agent SDK, and a note on
// its environment (working folder, platform, model name, today's date). A run
// that inherited the surrounding session's context used 1,389 (the person's
// email address, a commit-attribution reminder and more); one with the old
// partial clean-up used 702. HARNESS_TOKENS leaves room for the tool's own
// lines on another machine (a longer folder path) and nothing like either leak.
export const HARNESS_TOKENS = 480;

// Generous for English prose (about four characters a token), so the canary's
// short system prompt stays under the limit while a leak of a hundred tokens or
// more does not.
const CHARS_PER_TOKEN = 3;
// For the turns themselves: tables, CSV and code can run near two characters
// a token, so a turn's limit is coarser. The canary is the real check on the
// environment; the turn limit is a backstop against a leak that appears later.
const DENSE_CHARS_PER_TOKEN = 2;
// Each message in a conversation carries a few tokens of framing (its role and
// boundaries) that no character count sees. A short two-turn run came within
// 6 tokens of the limit without this.
const TOKENS_PER_TURN = 10;

export const CANARY_PROMPT = 'Reply with the word ok.';

/** Everything the model read for one turn, cached or not. */
export function promptTokens(usage) {
  return (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0);
}

/** The most prompt tokens the bare canary run may use: the tool's own lines and the system prompt. */
export function canaryLimit(system) {
  return HARNESS_TOKENS + Math.ceil((system.length + CANARY_PROMPT.length) / CHARS_PER_TOKEN);
}

/**
 * The most prompt tokens turn n may use: what the canary read (the tool's own
 * lines and the system prompt), every prompt so far, and everything Claude wrote
 * in earlier turns (output_tokens counts any thinking as well as the reply),
 * plus a little framing per message.
 * @param {number} canaryTokens prompt tokens the canary read
 * @param {string[]} promptsSoFar prompts 1..n
 * @param {number} earlierOutputTokens sum of output_tokens for turns 1..n-1
 */
export function turnLimit(canaryTokens, promptsSoFar, earlierOutputTokens) {
  const chars = promptsSoFar.reduce((sum, p) => sum + p.length, 0);
  return canaryTokens + Math.ceil(chars / DENSE_CHARS_PER_TOKEN) + earlierOutputTokens + TOKENS_PER_TURN * promptsSoFar.length;
}

// What a run that saw a Claude Code session's own context looked like: the
// attribution reminder, the session link, the system-reminder wrapper, the
// session's scratchpad or a home folder (Linux or macOS), the account block, or anyone's email
// address. Case does not matter.
const LEAK = /Co-Authored-By|Claude-Session|claude\.ai\/code\/session|system-reminder|userEmail|scratchpad|\/root\b|\/home\/[\w.-]+|\/tmp\/claude-\d+\//i;
// A macOS home folder anywhere in a path, in any case, with or without a slash after
// the name, except inside a web address, so https://api.github.com/users/<name> is not
// one. A Linux /home/<name> (in LEAK) has no such exception: glued to a web address it
// is still a leak (review of #31). The scan reads raw JSON, where a newline before the
// path is the two characters \n (review of #25) and a slash may be written \/ (findLeak
// undoes that first). Checked token by token rather than with a lookbehind, which took
// seconds on a long run of /Users/ (review of #31).
const MAC_HOME = /\/Users\/[\w.-]+/i;
const URL_START = /https?:\/\//i;
function macHome(raw) {
  for (const token of raw.split(/[\s"'<>\\]+/)) {
    const m = MAC_HOME.exec(token);
    if (!m) continue;
    const url = token.search(URL_START);
    if (url < 0 || url > m.index) return m[0]; // not after a web address in the same token
  }
  return null;
}
// An email address needs a top-level domain of letters, so a package version
// (react@18.3.1) is not one. A digit straight after it still ends it (a@school.edu2).
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}(?![A-Za-z])/g;
// Addresses that appear in clean answers: GitHub's no-reply and SSH remotes
// (git@github.com:owner/repo.git), and example.com, .org and .net (reserved for
// examples, RFC 2606) plus example.edu (not reserved, but a common stand-in), and
// onboarding@resend.dev, the test sender Resend gives every account (module 25).
const ALLOWED_EMAIL = /@users\.noreply\.github\.com$|^git@(github|gitlab)\.com$|@example\.(com|org|net|edu)$|^onboarding@resend\.dev$/i;

/** The first piece of leaked session context in text, or null. */
export function findLeak(text) {
  const raw = text.replace(/\\\//g, '/'); // JSON may write a slash as \/
  const m = LEAK.exec(raw);
  if (m) return m[0].trim();
  const mac = macHome(raw);
  if (mac) return mac;
  // A JSON-escaped newline or tab before a Python decorator ("...\\n@app.route(") would otherwise
  // read as part of an address, so escapes count as spaces here.
  const plain = raw.replace(/\\[nrt]/g, ' ');
  for (const m of plain.matchAll(EMAIL)) {
    const e = m[0];
    const end = m.index + e.length;
    // An allowed address glued to another @ (onboarding@resend.dev@evil.com) is not allowed.
    if (!ALLOWED_EMAIL.test(e) || plain[m.index - 1] === '@' || plain[end] === '@') return e;
  }
  return null;
}

// The child run's environment is built from nothing. Inside a Claude Code
// session the tool otherwise hands the child that session's context: the
// signed-in person's email address, a commit-attribution reminder and the
// session's notes. Found on 16 December 2026; removing a list of known session
// variables was not enough, so nothing is inherited except these names.
export const PASS = [
  'PATH', 'TMPDIR', 'LANG', 'LC_ALL', // find the tool and a temp folder
  'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', // reach the network
  'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', // trust that network's certificates
];

/**
 * The child's environment and how it signs in, from the parent's environment
 * and a fresh empty home folder. Only two sign-in paths, chosen on purpose and
 * named in the transcript; ANTHROPIC_API_KEY is never passed, so a run cannot
 * bill a key.
 *   1. CLAUDE_CODE_OAUTH_TOKEN: a subscription token from `claude setup-token`
 *      (the way to run this on your own machine, where HOME is replaced).
 *   2. A cloud session's network proxy (HTTPS_PROXY), which signs requests in
 *      for the session's own subscription; no credential is in the environment.
 * Returns null when neither is available.
 * @param {Record<string, string | undefined>} parent
 * @param {string} home
 * @returns {{ env: Record<string, string>, auth: string } | null}
 */
export function childEnv(parent, home) {
  const env = { HOME: home };
  for (const k of PASS) if (parent[k] !== undefined) env[k] = parent[k];
  if (parent.CLAUDE_CODE_OAUTH_TOKEN) {
    env.CLAUDE_CODE_OAUTH_TOKEN = parent.CLAUDE_CODE_OAUTH_TOKEN;
    return { env, auth: 'a subscription token (CLAUDE_CODE_OAUTH_TOKEN)' };
  }
  if (parent.HTTPS_PROXY || parent.https_proxy) {
    return { env, auth: "the cloud session's network proxy (HTTPS_PROXY); no credential in the environment" };
  }
  return null;
}

// The closing bare run may read only a little more than the opening one: the
// same prompt in the same environment read the same count in every test run.
export const CANARY_DRIFT_TOKENS = 25;

/** Runs dated after this need the closing canary (the script added it on 16 December 2026). */
export const CLOSING_CANARY_SINCE = Date.UTC(2026, 11, 17);
