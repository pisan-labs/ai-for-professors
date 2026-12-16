#!/usr/bin/env node
// Runs a worked example in Claude through the local `claude` command-line tool
// (included in the subscription; never an API key) and saves the transcript verbatim.
//
//   node scripts/run-example.mjs content/modules/03-how-llms-work/examples/citation-test.spec.json
//
// The spec holds the title and the user's turns. The script writes, next to it:
//   <name>.json          the transcript the page shows (never edit by hand)
//   raw/<name>-<n>.json  the tool's own output for each turn, kept as evidence;
//   raw/<name>-canary.json  a bare run made first, to show the environment is clean;
//   raw/<name>-canary-after.json  another after the last turn.
// tests/unit/examples.test.ts checks the transcript against the raw output.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { CANARY_PROMPT, canaryLimit, findLeak, promptTokens, turnLimit } from './example-bounds.mjs';

const specPath = process.argv[2];
if (!specPath || !specPath.endsWith('.spec.json')) {
  console.error('usage: node scripts/run-example.mjs <path>/<name>.spec.json');
  process.exit(2);
}
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const dir = dirname(specPath);
const name = basename(specPath, '.spec.json');
mkdirSync(join(dir, 'raw'), { recursive: true });

const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const SYSTEM =
  spec.system ??
  `You are Claude, an AI assistant made by Anthropic, talking with a user in a chat. ` +
    `In this conversation you have no tools: you cannot search the web, open links or run code. Today's date is ${today}.`;

// The child run's environment is built from nothing. Inside a Claude Code
// session the tool otherwise hands the child that session's context: the
// signed-in person's email address, a commit-attribution reminder and the
// session's notes. Found on 16 December 2026; removing a list of known session
// variables was not enough, so nothing is inherited except the names below.
const PASS = [
  'PATH', 'TMPDIR', 'LANG', 'LC_ALL', // find the tool and a temp folder
  'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', // reach the network
  'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', // trust that network's certificates
];
// How the run signs in. Only these two paths, chosen on purpose and named in the
// transcript; ANTHROPIC_API_KEY is never passed, so a run cannot bill a key.
//   1. CLAUDE_CODE_OAUTH_TOKEN: a subscription token from `claude setup-token`
//      (the way to run this on your own machine, where HOME is replaced below).
//   2. A cloud session's network proxy (HTTPS_PROXY), which signs requests in
//      for the session's own subscription; no credential is in the environment.
const home = mkdtempSync(join(tmpdir(), 'afp-home-')); // empty: no saved account, settings or memory
const cwd = mkdtempSync(join(tmpdir(), 'afp-example-')); // empty: no project files or instructions
const env = { HOME: home };
for (const k of PASS) if (process.env[k] !== undefined) env[k] = process.env[k];
let auth;
if (process.env.CLAUDE_CODE_OAUTH_TOKEN) {
  env.CLAUDE_CODE_OAUTH_TOKEN = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  auth = 'a subscription token (CLAUDE_CODE_OAUTH_TOKEN)';
} else if (process.env.HTTPS_PROXY || process.env.https_proxy) {
  auth = "the cloud session's network proxy (HTTPS_PROXY); no credential in the environment";
} else {
  console.error('No way to sign in: run `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN. An API key is not used.');
  process.exit(2);
}

function ask(args) {
  // stdin closed: otherwise the tool waits a few seconds for piped input.
  const out = execFileSync('claude', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  const raw = JSON.parse(out);
  if (raw.is_error || typeof raw.result !== 'string') throw new Error(`run failed: ${out.slice(0, 500)}`);
  const leak = findLeak(out);
  if (leak) throw new Error(`not clean: the output contains session context (${leak})`);
  return raw;
}
const baseArgs = ['-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--system-prompt', SYSTEM, '--output-format', 'json'];
if (spec.model) baseArgs.push('--model', spec.model);

try {
  const version = execFileSync('claude', ['--version'], { encoding: 'utf8', env }).trim();

  // A bare run first. If the environment still leaks context into the prompt,
  // this shows it before anything is saved as an example.
  const canary = ask([...baseArgs, CANARY_PROMPT]);
  const canaryTokens = promptTokens(canary.usage);
  if (canaryTokens > canaryLimit(SYSTEM)) {
    throw new Error(`not clean: the bare run read ${canaryTokens} prompt tokens (limit ${canaryLimit(SYSTEM)}); something besides the system prompt reached the model`);
  }
  writeFileSync(join(dir, 'raw', `${name}-canary.json`), JSON.stringify(canary, null, 2) + '\n');

  const turns = [];
  const models = new Set();
  let session;
  let earlierOutput = 0;
  for (const [i, message] of spec.turns.entries()) {
    const raw = ask([...baseArgs, ...(session ? ['--resume', session] : []), message]);
    const used = promptTokens(raw.usage);
    const limit = turnLimit(canaryTokens, spec.turns.slice(0, i + 1), earlierOutput);
    if (used > limit) throw new Error(`not clean: turn ${i + 1} read ${used} prompt tokens (limit ${limit})`);
    writeFileSync(join(dir, 'raw', `${name}-${i + 1}.json`), JSON.stringify(raw, null, 2) + '\n');
    session = raw.session_id;
    earlierOutput += raw.usage?.output_tokens ?? 0;
    for (const m of Object.keys(raw.modelUsage ?? {})) models.add(m);
    turns.push({ role: 'you', text: message }, { role: 'claude', text: raw.result });
    console.error(`turn ${i + 1} of ${spec.turns.length} done (${used} of ${limit} prompt tokens)`);
  }

  // A second bare run after the last turn, in a fresh conversation: the
  // environment must still be clean at the end, not only at the start.
  const after = ask([...baseArgs, CANARY_PROMPT]);
  const canaryAfterTokens = promptTokens(after.usage);
  if (canaryAfterTokens > canaryLimit(SYSTEM)) {
    throw new Error(`not clean: the closing bare run read ${canaryAfterTokens} prompt tokens (limit ${canaryLimit(SYSTEM)})`);
  }
  writeFileSync(join(dir, 'raw', `${name}-canary-after.json`), JSON.stringify(after, null, 2) + '\n');

  const transcript = {
    title: spec.title,
    ranOn: today,
    how:
      `the claude command-line tool (${version}), not the claude.ai app; model ${[...models].join(', ') || 'unknown'}; no tools and no web search; ` +
      `a short system prompt in place of the app's, in an environment that passed on nothing from the computer it ran on beyond the network settings. ` +
      `The tool still adds a line saying it is an agent and a note on its environment (folder, platform, model name and date)`,
    clean: true,
    auth,
    canaryTokens,
    canaryAfterTokens,
    system: SYSTEM,
    turns,
  };
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(transcript, null, 2) + '\n');
  console.log(join(dir, `${name}.json`));
} finally {
  rmSync(home, { recursive: true, force: true });
  rmSync(cwd, { recursive: true, force: true });
}
