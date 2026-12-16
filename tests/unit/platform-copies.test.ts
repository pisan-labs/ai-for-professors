// Files copied byte for byte from claude-built-apps (the HintWise platform), so
// a change there or here is noticed. To update one, copy it again from that
// repository and change its hash here, in the same commit.
//   site-footer.html   node -e "import('<cba>/scripts/site-footer.mjs').then(m => process.stdout.write(m.footerHtml('ai-for-professors')))"
//   favicon-link.html  platform/brand/favicon-link.html
//   hw-events.js       platform/src/analytics/hw-events.js
// Copied 16 December 2026 from claude-built-apps 0c26fa9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

test('the HintWise footer is the platform\'s, for this course', () => {
  assert.equal(sha('src/lib/platform/site-footer.html'), '7e26470c369c8d8cd6f7ebdc774024e57cf6c21eaa1a704586ed5c0a5e12cd24');
});

test('its style hash is the platform\'s FOOTER_STYLE_CSP', () => {
  const style = readFileSync('src/lib/platform/site-footer.html', 'utf8').match(/<style>([\s\S]*?)<\/style>/)![1];
  assert.equal(createHash('sha256').update(style).digest('base64'), '4VDViIffTKl8oDDJg58VHCVBOHSQm7GPM7eZ1fAKuzc=');
});

test('the favicon is the HintWise icon', () => {
  assert.equal(sha('src/lib/platform/favicon-link.html'), '63090b0dd8129ceb35ba0e7fc8c309b8275c556ea475acd02b34ab7fb72b248d');
});

test('the analytics script is the platform\'s, unchanged', () => {
  assert.equal(sha('public/hw-events.js'), '60a5d0f1b298e7e2d9f2d64108bdc6a4543488d6abb60d5f3cb6506d20eba9ff');
});
