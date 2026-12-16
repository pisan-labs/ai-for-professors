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
import { CANARY_DRIFT_TOKENS, CANARY_PROMPT, canaryLimit, childEnv, findLeak, promptTokens, turnLimit } from './example-bounds.mjs';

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

const home = mkdtempSync(join(tmpdir(), 'afp-home-')); // empty: no saved account, settings or memory
const cwd = mkdtempSync(join(tmpdir(), 'afp-example-')); // empty: no project files or instructions
// Built from nothing but an allowlist (scripts/example-bounds.mjs, childEnv).
const child = childEnv(process.env, home);
if (!child) {
  rmSync(home, { recursive: true, force: true });
  rmSync(cwd, { recursive: true, force: true });
  console.error('No way to sign in: run `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN. An API key is not used.');
  process.exit(2);
}
const { env, auth } = child;

// Every call of the tool goes through here. A failed call (non-zero exit,
// timeout, tool missing) throws with its stdout attached, which Node would
// print unscanned; it is scanned here and never passed on. Its own messages
// (stderr) go to this terminal only; nothing of them is saved. stdin is closed,
// or the tool waits a few seconds for piped input.
function runClaude(args, timeout = 10 * 60 * 1000) {
  let out;
  try {
    out = execFileSync('claude', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024, timeout });
  } catch (err) {
    if (err?.code === 'ENOENT') throw new Error('the claude tool was not found on PATH');
    const partial = String(err?.stdout ?? '');
    const why = err?.signal ? `stopped by ${err.signal}` : `exit ${err?.status ?? 'unknown'}`;
    const shown = !partial ? '' : findLeak(partial) ? '; its output held session context and is not shown' : `: ${partial.slice(0, 500)}`;
    throw new Error(`the claude tool failed (${why})${shown}`);
  }
  // The leaked text itself is not repeated in the message, only what kind of thing it was.
  const hit = findLeak(out);
  if (hit) {
    const kind = hit.includes('@') ? `an email address ending in .${hit.split('.').pop()}` : 'a session marker or a home folder path';
    throw new Error(`not clean: the output contains ${kind}; nothing was saved`);
  }
  return out;
}

function ask(args) {
  const out = runClaude(args);
  const raw = JSON.parse(out);
  if (raw.is_error || typeof raw.result !== 'string') throw new Error(`run failed: ${out.slice(0, 500)}`);
  return raw;
}
const baseArgs = ['-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--system-prompt', SYSTEM, '--output-format', 'json'];
if (spec.model) baseArgs.push('--model', spec.model);

try {
  const version = runClaude(['--version'], 60 * 1000).trim(); // scanned too: it goes into the transcript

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
  if (canaryAfterTokens > canaryTokens + CANARY_DRIFT_TOKENS) {
    throw new Error(`not clean: the closing bare run read ${canaryAfterTokens} prompt tokens, against ${canaryTokens} at the start`);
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
