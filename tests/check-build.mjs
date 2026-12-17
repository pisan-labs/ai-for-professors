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
// sitemap.xml (src/lib/sitemap.mjs): well-formed XML, every page that isn't noindex listed once, no noindex
// page listed, nothing listed that wasn't built; robots.txt names it.
{
  const { JSDOM } = await import('jsdom');
  const xml = existsSync('dist/sitemap.xml') ? readFileSync('dist/sitemap.xml', 'utf8') : '';
  if (!xml) fail('dist/sitemap.xml missing');
  const doc = new new JSDOM('').window.DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) fail('sitemap.xml is not well-formed XML');
  if (doc.documentElement.namespaceURI !== 'http://www.sitemaps.org/schemas/sitemap/0.9') fail('sitemap.xml lacks the sitemap namespace');
  const site = 'https://ai-for-professors.hintwise.org/';
  const listed = [...doc.getElementsByTagName('loc')].map((l) => l.textContent);
  const want = [...descriptions.keys()]
    .filter((p) => !/<meta\s+name="robots"\s+content="[^"]*\bnoindex\b/i.test(readFileSync(p, 'utf8')))
    .map((p) => site + p.replace(/^dist\/?/, '').replace(/index\.html$/, ''));
  const noindex = [...descriptions.keys()].filter((p) => /<meta\s+name="robots"\s+content="[^"]*\bnoindex\b/i.test(readFileSync(p, 'utf8')));
  if (!noindex.some((p) => p.includes('admin'))) fail('the admin page is no longer noindex');
  for (const p of noindex) if (listed.includes(site + p.replace(/^dist\/?/, '').replace(/index\.html$/, ''))) fail(`sitemap lists a noindex page: ${p}`);
  for (const u of want) if (!listed.includes(u)) fail(`sitemap misses ${u}`);
  for (const u of listed) if (!want.includes(u)) fail(`sitemap lists a page that wasn't built or is noindex: ${u}`);
  if (new Set(listed).size !== listed.length) fail('sitemap lists a page twice');
  for (const d of doc.getElementsByTagName('lastmod')) if (!/^\d{4}-\d{2}-\d{2}$/.test(d.textContent)) fail(`sitemap lastmod is not a date: ${d.textContent}`);
  const robots = existsSync('dist/robots.txt') ? readFileSync('dist/robots.txt', 'utf8') : '';
  if (!robots.includes('Sitemap: https://ai-for-professors.hintwise.org/sitemap.xml') || !/^Allow: \/$/m.test(robots)) fail('robots.txt does not allow all and name the sitemap');
  console.log(`sitemap: ${listed.length} pages listed, ${noindex.length} noindex left out`);
}
console.log(`${descriptions.size} pages checked, ${failures} failures`);
process.exit(failures ? 1 : 0);
