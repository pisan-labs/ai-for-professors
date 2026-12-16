import { defineConfig } from 'vitest/config';

// The platform modules copied from claude-built-apps (src/lib/platform) and the
// course's own browser code that uses them. The content tests run with node:test.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/platform/**/*.test.ts'],
    // No Supabase env in tests: the modules' defaults would otherwise reach the real sign-in service.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
  },
});
