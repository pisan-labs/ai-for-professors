import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtPages, isNoindex, robotsTxt, sitemapXml, sourceOf, writeSitemap } from '../../src/lib/sitemap.mjs';

const page = (robots = '') => `<!doctype html><html><head><title>x</title>${robots}</head><body></body></html>`;

test('isNoindex spots the robots meta tag the admin page carries', () => {
  assert.equal(isNoindex(page('<meta name="robots" content="noindex, nofollow" />')), true);
  assert.equal(isNoindex(page('<meta name="robots" content="NOINDEX">')), true);
  assert.equal(isNoindex(page()), false);
  assert.equal(isNoindex(page('<meta name="description" content="how noindex works">')), false);
});

test('sitemapXml writes one url per page, escapes the address, and leaves out a missing lastmod', () => {
  const xml = sitemapXml([{ path: '' , lastmod: '2026-12-16' }, { path: 'a&b/', lastmod: null }], 'https://x.org');
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<url><loc>https:\/\/x\.org\/<\/loc><lastmod>2026-12-16<\/lastmod><\/url>/);
  assert.match(xml, /<url><loc>https:\/\/x\.org\/a&amp;b\/<\/loc><\/url>/);
});

test('robots.txt allows everything and names the sitemap', () => {
  assert.equal(robotsTxt('https://x.org'), 'User-agent: *\nAllow: /\n\nSitemap: https://x.org/sitemap.xml\n');
});

test('sourceOf maps each page to the file or folder it is built from', () => {
  assert.equal(sourceOf(''), 'src/pages/index.astro');
  assert.equal(sourceOf('about/'), 'src/pages/about/index.astro');
  assert.equal(sourceOf('projects/'), 'src/pages/projects/index.astro');
  assert.equal(sourceOf('modules/start-here/'), 'content/modules/01-start-here');
  assert.equal(sourceOf('modules/scheduled-jobs-and-claude-code/'), 'content/modules/25-scheduled-jobs-and-claude-code');
  assert.equal(sourceOf('projects/flashcards/'), 'content/projects/flashcards');
  assert.equal(sourceOf('modules/no-such-module/'), null);
  assert.equal(sourceOf('nowhere/'), null);
});

test('writeSitemap lists every built page but the noindex ones, and writes robots.txt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'afp-sitemap-'));
  writeFileSync(join(dir, 'index.html'), page());
  for (const [p, robots] of [['about', ''], ['admin', '<meta name="robots" content="noindex, nofollow" />'], ['modules/start-here', '']]) {
    mkdirSync(join(dir, p), { recursive: true });
    writeFileSync(join(dir, p, 'index.html'), page(robots));
  }
  writeFileSync(join(dir, '404.html'), page());
  assert.deepEqual(builtPages(dir).map((p) => p.path), ['', 'about/', 'admin/', 'modules/start-here/']);
  // The temporary folder is not a git repository, so no page gets a lastmod.
  const listed = writeSitemap(dir, dir);
  assert.deepEqual(listed, ['', 'about/', 'modules/start-here/']);
  const xml = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
  assert.ok(!xml.includes('admin') && !xml.includes('404') && !xml.includes('<lastmod>'), xml);
  assert.match(readFileSync(join(dir, 'robots.txt'), 'utf8'), /^Sitemap: https:\/\/ai-for-professors\.hintwise\.org\/sitemap\.xml$/m);
});
