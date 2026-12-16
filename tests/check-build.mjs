// After `astro build`: every quiz question's section link points at a heading
// that exists on its module page, and every page has its own description.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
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
// Content-Security-Policy: every page has the meta tag before any script, and
// every inline script that runs is in it by hash (a script before the tag would
// run unchecked; one without its hash would be blocked).
for (const p of descriptions.keys()) {
  const page = readFileSync(p, 'utf8');
  const metaAt = page.search(/<meta http-equiv="content-security-policy"/i);
  if (metaAt < 0) { fail(`${p}: no Content-Security-Policy meta tag`); continue; }
  const csp = page.slice(metaAt).match(/content="([^"]*)"/)[1];
  for (const m of page.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] ?? '';
    if (m.index < metaAt) fail(`${p}: a script comes before the Content-Security-Policy meta tag`);
    if (/\ssrc=/.test(attrs) || /type="application\/json"/.test(attrs)) continue;
    const hash = `'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`;
    if (!csp.includes(hash)) fail(`${p}: an inline script is not in the Content-Security-Policy (${hash})`);
  }
}
console.log(`${descriptions.size} pages checked, ${failures} failures`);
process.exit(failures ? 1 : 0);
