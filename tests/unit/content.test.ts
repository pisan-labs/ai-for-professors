// Checks every written module against the curriculum, and every quiz pool.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { MODULES, CORE_MODULES } from '../../src/data/curriculum.ts';
import { validatePool } from '../../src/scripts/quiz-core.ts';

const dir = 'content/modules';
const folders = readdirSync(dir).filter((f) => /^\d\d-/.test(f));

test('the curriculum has 20 core modules and 5 optional ones, numbered 1 to 25, with unique slugs', () => {
  assert.equal(MODULES.length, 25);
  assert.deepEqual(MODULES.map((m) => m.number), Array.from({ length: 25 }, (_, i) => i + 1));
  assert.equal(new Set(MODULES.map((m) => m.slug)).size, 25);
  assert.deepEqual(CORE_MODULES.map((m) => m.number), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok(MODULES.filter((m) => m.number > 20).every((m) => m.optional && m.part === 6));
});

for (const folder of folders) {
  const number = Number(folder.slice(0, 2));
  const slug = folder.slice(3);

  test(`${folder} matches the curriculum`, () => {
    const info = MODULES.find((m) => m.number === number);
    assert.ok(info, `no module ${number} in the curriculum`);
    assert.equal(info!.slug, slug);
    const mdx = readFileSync(join(dir, folder, 'index.mdx'), 'utf8');
    const fm = parse(mdx.split('---')[1]);
    assert.equal(fm.number, number);
    assert.equal(fm.title, info!.title);
  });

  test(`${folder} prose has no em dashes`, () => {
    const files = ['index.mdx', 'quiz.yaml'].map((f) => join(dir, folder, f)).filter(existsSync);
    for (const f of files) assert.doesNotMatch(readFileSync(f, 'utf8'), /—/, f);
  });

  test(`${folder} quiz pool is usable`, () => {
    const file = join(dir, folder, 'quiz.yaml');
    assert.ok(existsSync(file), 'a written module needs a quiz');
    const quiz = parse(readFileSync(file, 'utf8'));
    assert.deepEqual(validatePool(quiz.questions, quiz.draw, quiz.pass), []);
    assert.ok(quiz.questions.length >= 8, 'pools hold at least 8 questions');
  });
}

// Small projects: front matter present, no em dashes, the starter prompt keeps the questions line.
const projectsDir = 'content/projects';
for (const slug of existsSync(projectsDir) ? readdirSync(projectsDir) : []) {
  test(`project ${slug} is well formed`, () => {
    const mdx = readFileSync(join(projectsDir, slug, 'index.mdx'), 'utf8');
    assert.doesNotMatch(mdx, /—/, 'no em dashes');
    const fm = parse(mdx.split('---')[1]);
    assert.ok(fm.title && fm.description && fm.youGet, 'title, description and youGet');
    assert.match(mdx, /Ask me any questions before you start\./, 'the starter prompt asks for questions first');
  });
}
