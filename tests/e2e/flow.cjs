// End-to-end check of the vertical slice against a built site served locally.
// Usage: node tests/e2e/flow.cjs [baseUrl] [screenshotDir]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:4321/';
const SHOTS = process.argv[3] || '';
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };

async function axe(page, label) {
  // Evaluated through DevTools, which the page's Content-Security-Policy does not govern; a script tag would be blocked.
  await page.evaluate(axeSource);
  const res = await page.evaluate(async () =>
    (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
  ok(res.length === 0, `axe, no serious issues: ${label}${res.length ? '\n     ' + res.join('\n     ') : ''}`);
}

async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true });
}

/** True once the locator is hidden, waiting up to 5 s: the page's scripts may still be loading on a slow network. */
async function hiddenSoon(locator) {
  try { await locator.waitFor({ state: 'hidden', timeout: 5000 }); return true; } catch { return false; }
}

/** Answer the current quiz attempt, getting `wrong` questions wrong on purpose. */
async function takeQuiz(page, wrong) {
  await page.locator('.quiz[data-ready="true"]').waitFor(); // the quiz's script has bound its buttons
  await page.getByRole('button', { name: /Start the quiz|Try again/ }).click();
  ok(await hiddenSoon(page.locator('.quiz button.start')), 'start button is hidden while a quiz is under way');
  const data = JSON.parse(await page.locator('.quiz-data').textContent());
  for (let i = 0; i < data.draw; i++) {
    const prompt = await page.locator('.quiz legend').evaluate((l) => l.lastChild.textContent);
    const q = data.questions.find((x) => x.prompt === prompt);
    const right = q.answer.map((a) => q.options[a]);
    const labels = page.locator('.quiz label.option');
    const n = await labels.count();
    const makeWrong = i < wrong;
    for (let k = 0; k < n; k++) {
      const text = (await labels.nth(k).textContent()).trim();
      const isRight = right.includes(text);
      if (makeWrong ? !isRight && k === (await firstWrongIndex(labels, right, n)) : isRight) {
        await labels.nth(k).locator('input').check();
      }
    }
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: /Next question|See your result/ }).click();
  }
  return (await page.locator('.quiz .quiz-body').textContent()).trim();
}

async function firstWrongIndex(labels, right, n) {
  for (let k = 0; k < n; k++) if (!right.includes((await labels.nth(k).textContent()).trim())) return k;
  return -1;
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // On a deploy preview, Netlify injects its toolbar (an iframe from app.netlify.com and a styled div),
  // which the site's Content-Security-Policy rightly blocks. Those messages are not the site's.
  const preview = /deploy-preview-\d+--/.test(BASE);
  const fromToolbar = (t) => preview && /app\.netlify\.com|Applying inline style violates/.test(t);
  page.on('console', (m) => { if (m.type() === 'error' && !fromToolbar(m.text())) errors.push(m.text()); });

  // Content-Security-Policy: Astro's meta tag with hashes, no 'unsafe-inline'.
  await page.goto(BASE);
  const csp = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
  ok(/default-src 'self'/.test(csp) && /script-src 'self' 'sha256-/.test(csp) && !/unsafe-inline/.test(csp), 'pages carry a hash-based Content-Security-Policy');

  // Certificate locked before any quiz is passed.
  await page.goto(BASE + 'certificate/');
  ok(await page.locator('#show-preview').isDisabled(), 'certificate preview locked before module 1 is passed');

  // Home: map of 20, nothing started.
  await page.goto(BASE);
  ok((await page.locator('.tile').count()) === 20, 'home shows 20 module tiles');
  ok((await page.locator('#progress-text').textContent()).includes("haven't started"), 'home says nothing started yet');
  await axe(page, 'home (light)');
  await shot(page, '01-home.png');

  // Jump straight to the last module without going through the others.
  await page.goto(BASE + 'modules/research-and-next/');
  ok((await page.locator('h1').textContent()).includes('Research'), 'can jump to module 20');

  // Module 1: fail once, then pass.
  await page.goto(BASE + 'modules/start-here/');
  ok((await page.locator('#module-state').textContent()) === 'in progress', 'visiting a module marks it in progress');
  await axe(page, 'module 1');
  const failText = await takeQuiz(page, 2);
  ok(/3 of 5/.test(failText) && /Not yet/.test(failText), `failing attempt reported: "${failText.slice(0, 60)}"`);
  const passText = await takeQuiz(page, 0);
  ok(/5 of 5/.test(passText) && /Passed/.test(passText), `passing attempt reported: "${passText.slice(0, 60)}"`);
  ok((await page.locator('#module-state').textContent()) === 'quiz passed', 'module state updates to passed');
  await axe(page, 'module 1 after the quiz');
  await shot(page, '02-module-1-passed.png');

  // In your course note persists.
  await page.locator('.in-your-course textarea').fill('Discussion questions for week 4 of my seminar.');
  await page.waitForTimeout(600);
  await page.reload();
  ok((await page.locator('.in-your-course textarea').inputValue()).includes('week 4'), 'In your course note survives a reload');

  // Home reflects progress and offers to continue.
  await page.goto(BASE);
  ok((await page.locator('[data-badge="start-here"]').textContent()) === 'Quiz passed', 'map shows module 1 passed');
  ok((await page.locator('#progress-text').textContent()).startsWith('1 of 20'), 'home counts 1 of 20');
  ok((await page.locator('#continue').textContent()).includes('module 1'), 'continue points at the last module');

  // Keyboard-only quiz attempt on module 2.
  await page.goto(BASE + 'modules/short-history/');
  await page.getByRole('button', { name: 'Start the quiz' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab'); // first option
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+Tab');
  const focusedTag = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
  ok(['LEGEND', 'BODY', 'MAIN'].includes(focusedTag) || focusedTag === 'INPUT', `keyboard moves through the quiz (focus on ${focusedTag})`);
  await page.locator('.quiz label.option input').first().check();
  await page.getByRole('button', { name: 'Check answer' }).press('Enter');
  ok((await page.locator('.feedback').count()) >= 1, 'Enter on Check answer shows feedback');

  // Certificate preview unlocked by module 1.
  await page.goto(BASE + 'certificate/');
  await page.locator('#show-preview[data-ready="true"]').waitFor();
  ok((await hiddenSoon(page.locator('#certificate'))) && (await hiddenSoon(page.locator('#print'))), 'certificate and print button hidden until the preview is asked for');
  ok(await page.locator('#show-preview').isEnabled(), 'certificate preview unlocked after module 1');
  await page.locator('#cert-name').fill('Ada Lovelace');
  await page.locator('#show-preview').click();
  ok((await page.locator('#c-name').textContent()) === 'Ada Lovelace', 'preview shows the name');
  ok((await page.locator('.certificate').textContent()).includes('Chief Education Officer, HintWise'), 'signature line carries the title');
  await axe(page, 'certificate');
  await shot(page, '03-certificate-preview.png');

  // Capstone collects notes.
  await page.goto(BASE + 'capstone/');
  ok((await page.locator('#notes').textContent()).includes('week 4'), 'capstone collects In your course notes');

  // Theme: switch to dark, persists across pages.
  await page.goto(BASE);
  await page.locator('#theme-toggle').click();
  await page.goto(BASE + 'modules/start-here/');
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark theme remembered across pages');
  await axe(page, 'module 1 (dark)');
  await shot(page, '04-module-1-dark.png');

  // Phone width: no sideways scrolling.
  const phone = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const pp = await phone.newPage();
  for (const p of ['', 'modules/start-here/', 'certificate/', 'capstone/', 'about/']) {
    await pp.goto(BASE + p);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `375 px, no sideways scroll: /${p} (${over}px over)`);
  }
  await pp.goto(BASE + 'modules/start-here/');
  await shot(pp, '05-phone-module-1.png');

  // Policy builder (module 11): choices become text, and nothing leaves the site.
  const offsite = [];
  // Netlify's deploy-preview toolbar loads from app.netlify.com on previews only; it is not the site's.
  const watch = (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('https://app.netlify.com/')) offsite.push(r.url()); };
  page.on('request', watch);
  await page.goto(BASE + 'modules/course-ai-policy/');
  const pb = page.locator('.policy-builder');
  await pb.locator('input[name="course"]').fill('PSYC 301');
  await pb.locator('input[name="stance"][value="disclose"]').check();
  await pb.locator('input[name="a0"]').fill('Final exam');
  await pb.locator('select[name="l0"]').selectOption('none');
  await pb.locator('textarea[name="why"]').fill('The exam checks what you can do on your own.');
  const policy = await pb.locator('#pb-output').inputValue();
  ok(policy.includes('In PSYC 301, you may use generative AI tools') && policy.includes('- Final exam: No AI.') && policy.includes('Why: The exam checks'),
    'policy builder turns choices into text');
  ok(offsite.length === 0, `policy builder sends nothing off the site${offsite.length ? ': ' + offsite.join(' ') : ''}`);
  page.off('request', watch);

  // Discipline tabs: one panel at a time, arrow keys move, the choice is
  // remembered, and a link to a heading in a hidden panel opens it.
  await page.evaluate(() => localStorage.removeItem('afp-tab-discipline'));
  await page.goto(BASE + 'modules/discipline-playbooks/');
  const tabNames = await page.locator('[role="tab"]').allTextContents();
  ok(tabNames.join('|') === 'STEM|Humanities|Social sciences|Professional and arts', `four discipline tabs: ${tabNames.join(', ')}`);
  const visible = () => page.evaluate(() => [...document.querySelectorAll('.tab-panel')].filter((p) => !p.hidden).map((p) => p.dataset.tabId).join(','));
  ok((await visible()) === 'stem', 'STEM shows first, alone');
  await page.getByRole('tab', { name: 'Humanities' }).click();
  ok((await visible()) === 'humanities', 'clicking Humanities shows only its panel');
  await page.keyboard.press('ArrowRight');
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  ok((await visible()) === 'social-sciences' && focused === 'Social sciences', 'ArrowRight moves to the next tab and focuses it');
  await page.reload();
  ok((await visible()) === 'social-sciences', 'the chosen tab is remembered after a reload');
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = '#professional-and-arts';
    a.id = 'test-link';
    a.textContent = 'jump';
    document.querySelector('main').prepend(a);
  });
  await page.click('#test-link');
  ok((await visible()) === 'professional-and-arts', 'a link to a heading in a hidden panel opens that panel');
  await page.evaluate(() => localStorage.removeItem('afp-tab-discipline'));

  // Every written module: axe in light and dark, and no sideways scroll at 375 px.
  const written = fs.readdirSync(path.join(__dirname, '../../content/modules'))
    .filter((d) => /^\d\d-/.test(d) && d !== '01-start-here')
    .map((d) => d.replace(/^\d\d-/, ''));
  for (const slug of written) {
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('afp:theme', t), theme);
      await page.goto(BASE + `modules/${slug}/`);
      await axe(page, `${slug} (${theme})`);
    }
    await pp.goto(BASE + `modules/${slug}/`);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `375 px, no sideways scroll: /modules/${slug}/ (${over}px over)`);
  }

  ok(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
