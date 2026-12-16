// After `astro build`: every quiz question's section link points at a heading
// that exists on its module page, and every page has its own description.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL', msg); };

for (const folder of readdirSync('content/modules').filter((f) => /^\d\d-/.test(f))) {
  const slug = folder.slice(3);
  const html = join('dist/modules', slug, 'index.html');
  if (!existsSync(html)) { fail(`${html} missing`); continue; }
  const page = readFileSync(html, 'utf8');
  const quiz = parse(readFileSync(join('content/modules', folder, 'quiz.yaml'), 'utf8'));
  for (const q of quiz.questions) {
    if (q.section && !page.includes(`id="${q.section}"`)) fail(`${slug}: ${q.id} links to #${q.section}, which is not on the page`);
  }
}

const descriptions = new Map();
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === 'index.html') {
      const m = readFileSync(p, 'utf8').match(/<meta name="description" content="([^"]*)"/);
      if (!m) fail(`${p}: no meta description`);
      else descriptions.set(p, m[1]);
    }
  }
};
walk('dist');
const seen = new Map();
for (const [p, d] of descriptions) {
  if (seen.has(d)) fail(`${p} shares its description with ${seen.get(d)}`);
  seen.set(d, p);
}
console.log(`${descriptions.size} pages checked, ${failures} failures`);
process.exit(failures ? 1 : 0);
