import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { readFileSync } from 'node:fs';

// The platform modules (src/lib/platform) read VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY. They are public values; while the backend is not
// live they are empty, and the site runs without sign-in (src/lib/backend.json).
const backend = JSON.parse(readFileSync(new URL('./src/lib/backend.json', import.meta.url), 'utf8'));
// AFP_BACKEND=on builds the live wiring for tests/e2e/live.cjs, which stubs the database; =off forces it off.
const live = (backend.live === true || process.env.AFP_BACKEND === 'on') && process.env.AFP_BACKEND !== 'off';

export default defineConfig({
  site: 'https://ai-for-professors.hintwise.org',
  trailingSlash: 'always',
  outDir: process.env.AFP_OUT_DIR || 'dist',
  integrations: [mdx()],
  vite: {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(live ? backend.url : ''),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(live ? backend.anonKey : ''),
    },
  },
});
