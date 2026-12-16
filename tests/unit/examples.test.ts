// Every worked-example transcript must match the raw output it came from:
// the prompts match the spec, and each of Claude's replies is the tool's
// `result`, byte for byte. Nobody edits a transcript by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const folders = [
  ...readdirSync('content/modules').filter((f) => /^\d\d-/.test(f)).map((f) => join('content/modules', f)),
  ...(existsSync('content/projects') ? readdirSync('content/projects').map((f) => join('content/projects', f)) : []),
];
for (const folder of folders) {
  const dir = join(folder, 'examples');
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.spec.json'))) {
    const name = file.replace(/\.json$/, '');
    test(`${folder}/examples/${file} is verbatim`, () => {
      const t = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      const spec = JSON.parse(readFileSync(join(dir, `${name}.spec.json`), 'utf8'));
      assert.ok(t.ranOn && t.how && t.title, 'ranOn, how and title are recorded');
      // A run that saw this environment's own session context (scripts/run-example.mjs, "A clean environment").
      assert.doesNotMatch(JSON.stringify(t), /Co-Authored-By|Claude-Session|claude\.ai\/code\/session/, 'no session context leaked into the transcript');
      assert.equal(t.turns.length, spec.turns.length * 2, 'one reply per prompt');
      spec.turns.forEach((prompt: string, i: number) => {
        assert.deepEqual(t.turns[2 * i], { role: 'you', text: prompt }, `prompt ${i + 1} matches the spec`);
        const raw = JSON.parse(readFileSync(join(dir, 'raw', `${name}-${i + 1}.json`), 'utf8'));
        assert.equal(raw.is_error, false);
        assert.deepEqual(t.turns[2 * i + 1], { role: 'claude', text: raw.result }, `reply ${i + 1} matches the raw output`);
      });
    });
  }
}
