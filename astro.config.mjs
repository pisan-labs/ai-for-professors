import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://ai-for-professors.hintwise.org',
  trailingSlash: 'always',
  integrations: [mdx()],
});
