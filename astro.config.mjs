import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SIGN_IN_CSS } from './src/lib/platform/signin-styles.ts';

// The platform modules (src/lib/platform) read VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY. They are public values; while the backend is not
// live they are empty, and the site runs without sign-in (src/lib/backend.json).
const backend = JSON.parse(readFileSync(new URL('./src/lib/backend.json', import.meta.url), 'utf8'));
// AFP_BACKEND=on builds the live wiring for tests/e2e/live.cjs, which stubs the database; =off forces it off.
const live = (backend.live === true || process.env.AFP_BACKEND === 'on') && process.env.AFP_BACKEND !== 'off';

// Hosts the Content-Security-Policy allows beyond the site's own. Run it here with
// the learner's own key calls api.anthropic.com from the browser. Once the backend
// is live: sign-in, the database and the LLM gateway on auth.hintwise.org, and the
// Turnstile check from challenges.cloudflare.com. The platform's sign-in panel adds
// one <style> (hashed here), and Google's G logo carries style attributes, which
// can style but never run code.
const sha256 = (s) => `sha256-${createHash('sha256').update(s).digest('base64')}`;
const connect = ["'self'", 'https://api.anthropic.com', ...(live ? ['https://auth.hintwise.org'] : [])];
const turnstile = live ? ['https://challenges.cloudflare.com'] : [];

export default defineConfig({
  site: 'https://ai-for-professors.hintwise.org',
  trailingSlash: 'always',
  outDir: process.env.AFP_OUT_DIR || 'dist',
  integrations: [mdx()],
  // Shiki writes inline style attributes, which the CSP below would block; code blocks stay plain.
  markdown: { syntaxHighlight: false },
  // A Content-Security-Policy in a <meta> tag on every page, with a hash for each
  // inline script and style Astro renders, so nothing else runs. The headers a
  // meta tag cannot carry (frame-ancestors, HSTS and the rest) are in netlify.toml.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        `connect-src ${connect.join(' ')}`,
        ...(live ? [`frame-src ${turnstile.join(' ')}`] : []),
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      scriptDirective: { resources: ["'self'", ...turnstile] },
      ...(live && {
        styleDirective: {
          resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
          hashes: [sha256(SIGN_IN_CSS)],
        },
      }),
    },
  },
  vite: {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(live ? backend.url : ''),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(live ? backend.anonKey : ''),
    },
  },
});
