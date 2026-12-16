import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from 'marked';
import { safeHref, linkRenderer } from '../../src/scripts/safe-href.ts';

test('safeHref allows web, mail and in-page links only', () => {
  for (const ok of ['https://example.com', 'http://x.org/a', 'mailto:a@b.c', '#sec', '/modules/']) assert.ok(safeHref(ok), ok);
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.com', 'file:///etc']) assert.ok(!safeHref(bad), bad);
});

test('the link renderer Example.astro uses drops a javascript: link', () => {
  const md = new Marked();
  md.use({ renderer: { link: linkRenderer } });
  assert.equal((md.parse('[click](javascript:alert(1))', { async: false }) as string).trim(), '<p>click</p>');
  assert.match(md.parse('[ok](https://a.b/?x=1&y=2)', { async: false }) as string, /<a href="https:\/\/a.b\/\?x=1&amp;y=2" rel="nofollow noopener">ok<\/a>/);
});
