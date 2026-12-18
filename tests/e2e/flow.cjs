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
  // A live build has sign-in and the shared gallery (src/lib/backend.json); a demo build has neither.
  // On a live build this suite only reads from the shared database, never writes.
  const live = (await page.locator('html').getAttribute('data-backend')) === 'live';
  console.log(`(testing a ${live ? 'live' : 'demo'} build)`);
  const csp = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
  // Live, the platform's sign-in buttons set inline style attributes, so style-src-attr allows them; nothing else may.
  const cspRest = live ? csp.replace("style-src-attr 'unsafe-inline'", '') : csp;
  ok(/default-src 'self'/.test(csp) && /script-src 'self'[^;]*'sha256-/.test(csp) && !/unsafe-inline/.test(cspRest), 'pages carry a hash-based Content-Security-Policy');

  // Certificate locked before any quiz is passed.
  await page.goto(BASE + 'certificate/');
  ok(await page.locator('#show-preview').isDisabled(), 'certificate preview locked before module 1 is passed');

  // Home: map of 25 (20 core, 5 optional), nothing started.
  await page.goto(BASE);
  ok((await page.locator('.tile').count()) === 25, 'home shows 25 module tiles');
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
  ok((await page.locator('#progress-text').textContent()).startsWith('1 of 20 certificate'), 'home counts 1 of 20 certificate quizzes');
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


  // Gallery. Demo build: share, validation, thumbs up, report, remove, all in this browser.
  // Live build: the list comes from the shared database, and a visitor who is not signed in can look but not share or vote.
  if (!live) {
    await page.evaluate(() => { localStorage.removeItem('afp:gallery-demo:v1'); localStorage.setItem('afp:theme', 'light'); });
    await page.goto(BASE + 'gallery/');
    ok(await page.locator('#demo-note').isVisible(), 'gallery says it is a demo while the backend is off');
    ok((await page.locator('#list-status').textContent()).includes('Nothing shared'), 'empty gallery says so');
    await page.locator('#f-url').fill('https://example.com/not-claude');
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    ok((await page.locator('#e-url').textContent()).includes('claude.ai'), 'a non-Claude link is refused with a reason');
    ok((await page.locator('#e-consent').textContent()).length > 0, 'sharing needs both boxes ticked');
    await page.locator('#f-url').fill('https://claude.ai/public/artifacts/0f3c2a9e-1b2c-4d5e-8f90-123456789abc?ref=x');
    await page.locator('#f-title').fill('Cell biology flashcards');
    await page.locator('#f-description').fill('Twenty cards for week 2.');
    await page.locator('#f-name').fill('Test Teacher');
    await page.locator('#f-public').check();
    await page.locator('#f-own').check();
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.waitForSelector('.gallery-item');
    ok((await page.locator('.gallery-item .by').first().textContent()).includes('Shared by Test Teacher'), 'the shared item shows the name typed');
    ok((await page.locator('.gallery-item a').first().getAttribute('href')) === 'https://claude.ai/public/artifacts/0f3c2a9e-1b2c-4d5e-8f90-123456789abc', 'the link is stored without its query string');
    const vote = page.locator('.gallery-item .vote').first();
    await vote.click();
    await page.waitForFunction(() => document.querySelector('.gallery-item .vote')?.getAttribute('aria-pressed') === 'true');
    ok((await page.locator('.gallery-item .vote').first().textContent()).includes('1 thumb up'), 'thumbs up counts one');
    await page.locator('.gallery-item .vote').first().click();
    await page.waitForFunction(() => document.querySelector('.gallery-item .vote')?.getAttribute('aria-pressed') === 'false');
    ok((await page.locator('.gallery-item .vote').first().textContent()).includes('0 thumbs up'), 'a second click takes the thumbs up back');
    await axe(page, 'gallery (light)');
    await shot(page, '06-gallery.png');
    page.once('dialog', (d) => d.accept());
    await page.locator('.gallery-item .remove').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.gallery-item').length === 0);
    ok(true, 'the person removes their own item');
  } else {
    await page.evaluate(() => localStorage.setItem('afp:theme', 'light'));
    await page.goto(BASE + 'gallery/');
    // The list status names a count or says nothing is shared; an error from the database would say something else.
    const loaded = await page.waitForFunction(() => /shared items?\.|Nothing shared/.test(document.querySelector('#list-status')?.textContent ?? ''), null, { timeout: 15000 }).then(() => true, () => false);
    ok(loaded, `the gallery list loads from the shared database (status: ${await page.locator('#list-status').textContent()})`);
    ok(!(await page.locator('#demo-note').isVisible()), 'no demo note on a live build');
    ok(await page.locator('#signin-needed').isVisible() && !(await page.locator('#share-form').isVisible()), 'signed out: no share form, a note to sign in');
    ok((await page.locator('#signin').textContent()).includes('Sign in'), 'the header shows the sign-in buttons');
    const votes = page.locator('.gallery-item .vote');
    ok((await votes.count()) === 0 || (await votes.first().isDisabled()), 'a visitor who is not signed in cannot vote');
    await axe(page, 'gallery (light)');
    await shot(page, '06-gallery.png');
  }
  await page.evaluate(() => localStorage.setItem('afp:theme', 'dark'));
  await page.goto(BASE + 'gallery/?project=other');
  // The page script sets it once it runs; on a slow live page that can be after the load event.
  const preselected = await page.waitForFunction(() => document.querySelector('#f-tag')?.value === 'other', null, { timeout: 10000 }).then(() => true, () => false);
  ok(preselected, `?project= preselects what the item goes with (${await page.locator('#f-tag').inputValue()})`);
  await axe(page, 'gallery (dark)');
  await page.evaluate(() => { localStorage.setItem('afp:theme', 'light'); localStorage.removeItem('afp:gallery-demo:v1'); });

  // The HintWise footer (claude-built-apps scripts/site-footer.mjs), once per page, styled (its CSP hash works),
  // with "More apps" going to hintwise.org; on a live build, the platform's analytics tag.
  await page.goto(BASE);
  ok((await page.locator('site-footer[data-site-footer]').count()) === 1, 'the HintWise footer is on the page once');
  ok((await page.locator('site-footer a', { hasText: 'hintwise.org' }).last().getAttribute('href')) === 'https://hintwise.org/', '"More apps" links to hintwise.org');
  ok((await page.locator('site-footer aside').evaluate((el) => getComputedStyle(el).textAlign)) === 'center', 'the footer\'s own style applies (the CSP allows its hash)');
  const tag = page.locator('script[src$="hw-events.js"]');
  if (live) ok((await tag.count()) === 1 && (await tag.getAttribute('data-app')) === 'ai-for-professors', 'live: the analytics script is tagged for this course');
  else ok((await tag.count()) === 0, 'demo: no analytics');
  const script = await page.request.get(BASE + 'hw-events.js');
  if (live) ok(script.ok(), 'live: the analytics script is served');
  else ok(script.status() === 404, 'demo: the analytics script is not shipped');
  await page.goto(BASE + 'about/');
  const visits = await page.locator('h3:has-text("Visit counts") + p').textContent();
  if (live) ok(visits.includes('sets no cookie') && visits.includes('Cloudflare'), "live: About says the script sets no cookie and Cloudflare may set its own");
  else ok(visits.includes('built without visit counts'), 'demo: About says nothing is sent');
  await page.goto(BASE);
  ok((await page.locator('link[rel="icon"]').count()) === 1, 'the HintWise favicon is set');

  // The admin page: kept out of search engines and the menu. A demo build says it needs the live backend.
  await page.goto(BASE + 'admin/');
  ok((await page.locator('meta[name="robots"]').getAttribute('content')) === 'noindex, nofollow', 'the admin page is noindex');
  ok((await page.locator('.site-nav a[href$="admin/"]').count()) === 0, 'the menu has no admin link');
  if (!live) ok(await page.locator('#admin-demo').isVisible() && !(await page.locator('#admin-view').isVisible()), 'demo: the admin page says it needs the live backend and lists nothing');
  else ok(!(await page.locator('#admin-view').isVisible()), 'live, signed out: the admin page lists nothing');
  const note = await page.locator('.admin-note').textContent();
  ok(note.includes('opened no module') && note.includes('not signing in to other HintWise apps'), 'the admin page says who is not listed and that last seen is this course only');
  await axe(page, 'admin');
  await page.goto(BASE + 'about/');
  const aboutText = await page.locator('main').textContent();
  ok(aboutText.includes('never shown publicly') && aboutText.includes('when you first and last used the course, how many'), 'About: email never shown publicly; the admin list has course activity, not sign-ins');

  // Projects index.
  await page.goto(BASE + 'projects/');
  ok((await page.locator('h1').textContent()) === 'Small projects', 'projects page loads');
  await axe(page, 'projects index');

  // A fake key, built at runtime so no key-shaped text sits in the repository (Netlify's secret scanner).
  const FAKE_KEY = ['sk', 'ant', 'test'].join('-') + '-' + 'x'.repeat(24);
  // Run it here (module 3), with the learner's own key. Anthropic's API is stubbed: no real call.
  const anthropicCalls = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    const hh = await req.allHeaders();
    anthropicCalls.push({ key: hh['x-api-key'] || (hh.authorization || '').replace(/^Bearer /, ''), body: JSON.parse(req.postData() || '{}') });
    await route.fulfill({
      status: 200, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null,
        // Several lines and one long unbroken address, like a deck of cards with a link: the reply must keep its
        // line breaks and wrap the address (review of #35).
        content: [{ type: 'text', text: `Stub answer ${anthropicCalls.length}\nFront: first card\nBack: its answer\nhttps://example.com/${'x'.repeat(300)}` }], usage: { input_tokens: 1, output_tokens: 1 } }),
    });
  });
  await page.goto(BASE + 'modules/how-llms-work/');
  const runit = page.locator('[data-runit]').first();
  if (!live) {
    ok(await runit.locator('input[value="gateway"]').isDisabled(), 'the HintWise key is off until sign-in launches');
    ok(await runit.locator('input[value="byok"]').isChecked(), 'own key is chosen when the HintWise key is off');
  } else {
    ok(await runit.locator('input[value="gateway"]').isEnabled() && (await runit.locator('input[value="gateway"]').isChecked()), 'live: the HintWise key is offered first');
    await runit.locator('input[value="byok"]').check();
  }
  await runit.locator('.runit-go').click();
  ok((await runit.locator('.runit-status').textContent()).includes('topic'), 'asks for a topic first');
  await runit.locator('.runit-topic').fill('opportunity cost');
  await runit.locator('.runit-go').click();
  ok((await runit.locator('.runit-status').textContent()).includes('sk-ant-'), 'asks for a key first');
  await runit.locator('.runit-key input').fill(FAKE_KEY);
  await runit.locator('.runit-go').click();
  await page.waitForFunction(() => document.querySelectorAll('.runit-out li').length === 3, null, { timeout: 15000 });
  ok(anthropicCalls.length === 3, `three separate calls to Anthropic (${anthropicCalls.length})`);
  ok(anthropicCalls.every((c) => c.key === FAKE_KEY), `the key goes to Anthropic in its header (${JSON.stringify(anthropicCalls.map((c) => c.key))})`);
  ok(anthropicCalls[0].body.model === 'claude-haiku-5-5' && anthropicCalls[0].body.thinking?.type === 'disabled' && anthropicCalls[0].body.messages[0].content.includes('main idea of opportunity cost'), 'the fixed prompt carries the topic, on the cheapest model, thinking off');
  ok((await runit.locator('.runit-out').textContent()).includes('Stub answer 3'), 'all three answers are shown');
  await axe(page, 'module 3 with Run it here answers');
  // The small projects' boxes run once a click (the owner, 17 December 2026). The key saved above carries over.
  for (const [slug, topic] of [['flashcards', 'acids and bases'], ['exit-tickets', 'natural selection'], ['rubric-comment-bank', 'lab report, use of evidence']]) {
    const before = anthropicCalls.length;
    await page.goto(BASE + `projects/${slug}/`);
    const box = page.locator('[data-runit]');
    ok((await box.count()) === 1 && (await box.locator('.runit-go').textContent()).trim() === 'Run it' && !(await box.textContent()).includes('a click'), `${slug}: one Run it here box, one run a click`);
    if (live) await box.locator('input[value="byok"]').check();
    await box.locator('.runit-topic').fill(topic);
    await box.locator('.runit-go').click();
    await page.waitForFunction(() => document.querySelectorAll('.runit-out li').length === 1, null, { timeout: 15000 });
    await page.waitForTimeout(500); // let any extra call arrive before counting
    ok(anthropicCalls.length === before + 1 && anthropicCalls.at(-1).body.messages[0].content.includes(topic), `${slug}: one call, with the topic in the fixed prompt (${anthropicCalls.length - before})`);
    const said = await box.locator('.said').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { ws: cs.whiteSpace, wrap: cs.overflowWrap, lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight || '20')) };
    });
    ok(said.ws === 'pre-wrap' && said.wrap === 'anywhere' && said.lines >= 4, `${slug}: the reply keeps its line breaks and wraps long words (${JSON.stringify(said)})`);
    await axe(page, `project ${slug} with a Run it here answer`);
    await page.setViewportSize({ width: 320, height: 800 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `${slug}, 320 px: a long address in the reply causes no sideways scroll (${over}px over)`);
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.locator('.runit-forget').click();
  ok((await page.evaluate(() => localStorage.getItem('hintwise.anthropicKey'))) === null, 'Forget my key removes it from the browser');
  await page.unroute('https://api.anthropic.com/**');

  for (const slug of fs.readdirSync(path.join(__dirname, '../../content/projects'))) {
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('afp:theme', t), theme);
      await page.goto(BASE + `projects/${slug}/`);
      await axe(page, `project ${slug} (${theme})`);
    }
    await pp.goto(BASE + `projects/${slug}/`);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `375 px, no sideways scroll: /projects/${slug}/ (${over}px over)`);
  }
  await page.evaluate(() => localStorage.setItem('afp:theme', 'light'));
  for (const p of ['gallery/', 'projects/', 'modules/how-llms-work/', 'about/', 'admin/']) {
    await pp.goto(BASE + p);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `375 px, no sideways scroll: /${p} (${over}px over)`);
  }

  ok(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
