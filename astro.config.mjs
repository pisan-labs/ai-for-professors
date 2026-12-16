import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://ai-for-professors.hintwise.org',
  trailingSlash: 'always',
  integrations: [mdx()],
  // Shiki writes inline style attributes, which the CSP below would block; code blocks stay plain.
  markdown: { syntaxHighlight: false },
  // A Content-Security-Policy in a <meta> tag on every page, with a hash for each
  // inline script and style Astro renders, so nothing else runs. The headers a
  // meta tag cannot carry (frame-ancestors, HSTS and the rest) are in netlify.toml.
  // Only the site's own host until sign-in (PLAN.md section 8).
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
});
