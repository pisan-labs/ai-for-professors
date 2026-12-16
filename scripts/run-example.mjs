#!/usr/bin/env node
// Runs a worked example in Claude through the local `claude` command-line tool
// (included in the subscription; no API key) and saves the transcript verbatim.
//
//   node scripts/run-example.mjs content/modules/03-how-llms-work/examples/citation-test.spec.json
//
// The spec holds the title and the user's turns. The script writes, next to it:
//   <name>.json          the transcript the page shows (never edit by hand)
//   raw/<name>-<n>.json  the tool's own output for each turn, kept as evidence;
//                        tests/unit/examples.test.ts checks the transcript against it.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { tmpdir } from 'node:os';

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

// An empty folder, so no project files or instructions are picked up.
const cwd = mkdtempSync(join(tmpdir(), 'afp-example-'));

// A clean environment. Inside a Claude Code session the tool otherwise hands the
// child run that session's context: the signed-in person's email (from the
// account saved under HOME) and a reminder about commit attribution. Found on
// 16 December 2026; those runs answered with that context in view. A fresh,
// empty HOME and no session variables leave only the system prompt below and
// the tool's own short note about its environment.
const SESSION_VARS = ['CLAUDE_CODE_REMOTE_SESSION_ID', 'CLAUDE_CODE_REMOTE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_USER_EMAIL', 'CLAUDE_CODE_SESSION_OWNER'];
const env = { ...process.env, HOME: mkdtempSync(join(tmpdir(), 'afp-home-')) };
for (const k of SESSION_VARS) delete env[k];
const version = execFileSync('claude', ['--version'], { encoding: 'utf8', env }).trim();

const turns = [];
const models = new Set();
let session;
for (const [i, message] of spec.turns.entries()) {
  const args = ['-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--system-prompt', SYSTEM, '--output-format', 'json'];
  if (spec.model) args.push('--model', spec.model);
  if (session) args.push('--resume', session);
  args.push(message);
  const out = execFileSync('claude', args, { cwd, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 10 * 60 * 1000 });
  const raw = JSON.parse(out);
  if (raw.is_error || typeof raw.result !== 'string') throw new Error(`turn ${i + 1} failed: ${out.slice(0, 500)}`);
  writeFileSync(join(dir, 'raw', `${name}-${i + 1}.json`), JSON.stringify(raw, null, 2) + '\n');
  session = raw.session_id;
  for (const m of Object.keys(raw.modelUsage ?? {})) models.add(m);
  turns.push({ role: 'you', text: message }, { role: 'claude', text: raw.result });
  console.error(`turn ${i + 1} of ${spec.turns.length} done`);
}

const transcript = {
  title: spec.title,
  ranOn: today,
  how: `the claude command-line tool (${version}), not the claude.ai app; model ${[...models].join(', ') || 'unknown'}; no tools and no web search; a clean environment with a two-sentence system prompt in place of the app's`,
  clean: true,
  system: SYSTEM,
  turns,
};
writeFileSync(join(dir, `${name}.json`), JSON.stringify(transcript, null, 2) + '\n');
console.log(join(dir, `${name}.json`));
