// Every worked-example transcript must match the raw output it came from:
// the prompts match the spec, and each of Claude's replies is the tool's
// `result`, byte for byte. Nobody edits a transcript by hand. Every run must
// also have been clean: nothing besides the system prompt and the prompts
// reached the model (scripts/run-example.mjs, scripts/example-bounds.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CANARY_DRIFT_TOKENS, CLOSING_CANARY_SINCE, canaryLimit, findLeak, promptTokens, turnLimit } from '../../scripts/example-bounds.mjs';


const folders = [
  ...readdirSync('content/modules').filter((f) => /^\d\d-/.test(f)).map((f) => join('content/modules', f)),
  ...(existsSync('content/projects') ? readdirSync('content/projects').map((f) => join('content/projects', f)) : []),
];
for (const folder of folders) {
  const dir = join(folder, 'examples');
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.spec.json'))) {
    const name = file.replace(/\.json$/, '');
    test(`${folder}/examples/${file} is verbatim and clean`, () => {
      const t = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      const spec = JSON.parse(readFileSync(join(dir, `${name}.spec.json`), 'utf8'));
      assert.ok(t.ranOn && t.how && t.title, 'ranOn, how and title are recorded');
      assert.equal(t.clean, true, 'run by scripts/run-example.mjs in a clean environment');
      assert.ok(typeof t.auth === 'string' && !/API_KEY/.test(t.auth), 'how the run signed in is recorded, and it was not an API key');
      assert.equal(typeof t.system, 'string');
      assert.equal(findLeak(JSON.stringify(t)), null, 'no session context in the transcript');

      const canaryText = readFileSync(join(dir, 'raw', `${name}-canary.json`), 'utf8');
      assert.equal(findLeak(canaryText), null, 'no session context in the bare run');
      const canary = JSON.parse(canaryText);
      assert.equal(canary.is_error, false);
      assert.equal(promptTokens(canary.usage), t.canaryTokens, 'canaryTokens matches the bare run');
      assert.ok(t.canaryTokens <= canaryLimit(t.system), `the bare run read ${t.canaryTokens} prompt tokens, more than a clean run needs`);

      // Runs made after 16 December 2026 also make a bare run after the last turn.
      const ranOn = Date.parse(`${t.ranOn} UTC`);
      assert.ok(!Number.isNaN(ranOn), `ranOn is a date (${t.ranOn})`);
      if (ranOn >= CLOSING_CANARY_SINCE) assert.equal(typeof t.canaryAfterTokens, 'number', 'runs after 16 December 2026 record the closing bare run');
      if (t.canaryAfterTokens !== undefined) {
        const afterText = readFileSync(join(dir, 'raw', `${name}-canary-after.json`), 'utf8');
        assert.equal(findLeak(afterText), null, 'no session context in the closing bare run');
        const after = JSON.parse(afterText);
        assert.equal(after.is_error, false);
        assert.equal(promptTokens(after.usage), t.canaryAfterTokens, 'canaryAfterTokens matches the closing bare run');
        assert.ok(t.canaryAfterTokens <= t.canaryTokens + CANARY_DRIFT_TOKENS, `the closing bare run read ${t.canaryAfterTokens} prompt tokens, against ${t.canaryTokens} at the start`);
      }

      assert.equal(t.turns.length, spec.turns.length * 2, 'one reply per prompt');
      let earlierOutput = 0;
      spec.turns.forEach((prompt: string, i: number) => {
        assert.deepEqual(t.turns[2 * i], { role: 'you', text: prompt }, `prompt ${i + 1} matches the spec`);
        const rawText = readFileSync(join(dir, 'raw', `${name}-${i + 1}.json`), 'utf8');
        assert.equal(findLeak(rawText), null, `no session context in raw output ${i + 1}`);
        const raw = JSON.parse(rawText);
        assert.equal(raw.is_error, false);
        assert.deepEqual(t.turns[2 * i + 1], { role: 'claude', text: raw.result }, `reply ${i + 1} matches the raw output`);
        const used = promptTokens(raw.usage);
        const limit = turnLimit(t.canaryTokens, spec.turns.slice(0, i + 1), earlierOutput);
        assert.ok(used <= limit, `turn ${i + 1} read ${used} prompt tokens, more than ${limit}`);
        earlierOutput += raw.usage?.output_tokens ?? 0;
      });
    });
  }
}
