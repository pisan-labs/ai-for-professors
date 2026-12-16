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

// Generous for English (about four characters a token), so ordinary prompts
// stay under the limit while a leak of a hundred tokens or more does not.
const CHARS_PER_TOKEN = 3;

export const CANARY_PROMPT = 'Reply with the word ok.';

/** Everything the model read for one turn, cached or not. */
export function promptTokens(usage) {
  return (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0);
}

/**
 * The most prompt tokens turn n may use: the tool's own lines, the system prompt
 * and every prompt so far, plus everything Claude wrote in earlier turns
 * (output_tokens counts any thinking as well as the reply).
 * @param {string} system
 * @param {string[]} promptsSoFar prompts 1..n
 * @param {number} earlierOutputTokens sum of output_tokens for turns 1..n-1
 */
export function tokenLimit(system, promptsSoFar, earlierOutputTokens) {
  const chars = system.length + promptsSoFar.reduce((sum, p) => sum + p.length, 0);
  return HARNESS_TOKENS + Math.ceil(chars / CHARS_PER_TOKEN) + earlierOutputTokens;
}
