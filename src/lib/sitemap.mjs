// The sitemap and robots.txt, written into the build folder after `astro build`
// (astro.config.mjs). Every built page is listed unless it is marked noindex
// (the admin page). A page's lastmod is the date of the last commit that changed
// its source; when that can't be known (no git, or a shallow clone, where old
// files would all show the clone's date), lastmod is left out rather than
// stamping the build date. Lives under src/ so a change to it triggers a deploy
// (netlify.toml's ignore rule).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const SITE = 'https://ai-for-professors.hintwise.org';

const NOINDEX = /<meta\s+name="robots"\s+content="[^"]*\bnoindex\b/i;

/** True when a built page asks search engines to stay away. */
export function isNoindex(html) {
  return NOINDEX.test(html);
}

/** Every built page as its path ('' for home, 'modules/start-here/' and so on), sorted. */
export function builtPages(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'index.html') {
        const rel = relative(dir, d).split(sep).join('/');
        out.push({ path: rel ? `${rel}/` : '', html: readFileSync(p, 'utf8') });
      }
    }
  };
  walk(dir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** The file or folder a page is built from, relative to the repository, or null. */
export function sourceOf(path, root = '.') {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 2 && parts[0] === 'modules') {
    const folder = existsSync(join(root, 'content/modules'))
      ? readdirSync(join(root, 'content/modules')).find((f) => f.slice(3) === parts[1] && /^\d\d-/.test(f))
      : undefined;
    return folder ? `content/modules/${folder}` : null;
  }
  if (parts.length === 2 && parts[0] === 'projects') {
    return existsSync(join(root, 'content/projects', parts[1])) ? `content/projects/${parts[1]}` : null;
  }
  const page = parts.length ? `src/pages/${parts.join('/')}/index.astro` : 'src/pages/index.astro';
  return existsSync(join(root, page)) ? page : null;
}

/** A function from a source path to its last commit date (YYYY-MM-DD), or null when git can't say. */
export function gitDates(root = '.') {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    if (git('rev-parse', '--is-shallow-repository') !== 'false') return () => null;
  } catch {
    return () => null;
  }
  return (source) => {
    try {
      return git('log', '-1', '--format=%cs', '--', source) || null;
    } catch {
      return null;
    }
  };
}

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The sitemap XML for these entries ({ path, lastmod? }). */
export function sitemapXml(entries, site = SITE) {
  const urls = entries.map((e) => {
    const lastmod = e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : '';
    return `  <url><loc>${escapeXml(`${site}/${e.path}`)}</loc>${lastmod}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function robotsTxt(site = SITE) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`;
}

/** Writes sitemap.xml and robots.txt into the build folder; returns the listed paths. */
export function writeSitemap(dir, root = '.') {
  const dateOf = gitDates(root);
  const entries = builtPages(dir)
    .filter((p) => !isNoindex(p.html))
    .map((p) => {
      const source = sourceOf(p.path, root);
      return { path: p.path, lastmod: source ? dateOf(source) : null };
    });
  writeFileSync(join(dir, 'sitemap.xml'), sitemapXml(entries));
  writeFileSync(join(dir, 'robots.txt'), robotsTxt());
  return entries.map((e) => e.path);
}
