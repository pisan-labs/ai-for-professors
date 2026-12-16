// The live wiring, with the shared database stubbed: the gallery reads through
// the gallery() function, a visitor who is not signed in sees the list but no
// share form, and the header shows the platform's sign-in buttons.
// Usage: npm run e2e:live (builds into dist-live with AFP_BACKEND=on, serves it, runs this).
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:4322/';
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); // CSP violations land here
  const db = [];
  await page.route('https://auth.hintwise.org/**', async (route) => {
    const req = route.request();
    db.push(`${req.method()} ${new URL(req.url()).pathname}`);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (req.url().includes('/rest/v1/rpc/gallery')) {
      ok(req.headers()['content-profile'] === 'app_ai_for_professors' || (await req.allHeaders())['content-profile'] === 'app_ai_for_professors', 'gallery() is called in the course schema');
      return route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([
          { id: 'a1', display_name: 'Ann Example', title: 'Kinematics practice quiz', description: 'Ten questions.', url: 'https://claude.ai/public/artifacts/abcdef12-0001', tag: 'other', created_at: '2026-12-16T10:00:00Z', votes: 4, voted: false, mine: false },
        ]),
      });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
  });
  await page.goto(BASE + 'gallery/');
  await page.waitForSelector('.gallery-item');
  await page.waitForTimeout(500); // let any repeat loads arrive before counting them
  const galleryCalls = db.filter((d) => d === 'POST /rest/v1/rpc/gallery').length;
  ok((await page.locator('#list-status').textContent()).includes('1 shared item'), 'the status counts the items');
  ok(!(await page.locator('#demo-note').isVisible()), 'no demo note when the backend is live');
  ok((await page.locator('.gallery-item .by').textContent()).includes('Shared by Ann Example'), 'the name is shown next to the item');
  ok((await page.locator('.gallery-item .vote').textContent()).includes('4 thumbs up'), 'vote count shown');
  ok(await page.locator('.gallery-item .vote').isDisabled(), 'a visitor who is not signed in cannot vote');
  ok(await page.locator('#signin-needed').isVisible() && !(await page.locator('#share-form').isVisible()), 'signed out: no share form, a note to sign in');
  ok(await page.locator('#signin').isVisible(), 'the header shows the sign-in area');
  ok((await page.locator('#signin').textContent()).includes('Sign in with Google'), 'the platform sign-in buttons are mounted');
  await page.goto(BASE + 'modules/how-llms-work/');
  ok(await page.locator('[data-runit] input[value="gateway"]').isEnabled(), 'the HintWise key can be chosen once the backend is live');
  ok(db.some((d) => d.includes('/rest/v1/rpc/gallery')), `the database was reached only through the stub (${[...new Set(db)].join(', ')})`);
  ok(galleryCalls === 1, `the gallery page loads the list once (${galleryCalls} calls)`);
  ok(errors.length === 0, `no page errors or CSP violations${errors.length ? ': ' + errors.join(' | ') : ''}`);

  // Phones: the sign-in buttons and the email-code panel, at each step, stay on screen (an iPhone showed
  // the panel cut off on the left, 16 December 2026). The sign-in function is stubbed: no email is sent.
  for (const width of [320, 375, 390, 500]) {
    const phone = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    const phoneErrors = [];
    phone.on('pageerror', (e) => phoneErrors.push(e.message));
    phone.on('console', (m) => { if (m.type() === 'error') phoneErrors.push(m.text()); });
    await phone.route('https://auth.hintwise.org/**', async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (req.url().includes('/functions/v1/sign-in-link')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ status: 'sent', withCode: true }) });
      if (req.url().includes('/rest/v1/rpc/gallery')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
      return route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{}' });
    });
    const inside = async (locator, what) => {
      // The panel redraws as its step changes; give a redrawn element a moment to be measurable.
      let box = null;
      for (let i = 0; i < 20 && !box; i++) {
        box = await locator.boundingBox({ timeout: 1000 }).catch(() => null);
        if (!box) await phone.waitForTimeout(100);
      }
      const vw = await phone.evaluate(() => window.innerWidth);
      ok(box !== null && box.x >= 0 && box.x + box.width <= vw, `${width} px: ${what} stays on screen (x ${box && Math.round(box.x)}, right ${box && Math.round(box.x + box.width)}, width ${vw})`);
    };
    await phone.goto(BASE + 'gallery/');
    await phone.waitForSelector('#signin .hw-signin-panel, #signin button');
    await inside(phone.getByRole('button', { name: 'Sign in with Google' }), 'the Google button');
    await inside(phone.getByRole('button', { name: 'Email code' }), 'the email-code button');
    await phone.getByRole('button', { name: 'Email code' }).click();
    const panel = phone.locator('.hw-signin-panel');
    await panel.waitFor({ state: 'visible' });
    await inside(panel, 'the email-code panel');
    await inside(panel.locator('input[type="email"]'), 'the email field');
    await inside(phone.getByRole('button', { name: 'Email me a sign-in code' }), 'the send button');
    await panel.locator('input[type="email"]').fill('someone@example.com');
    await phone.getByRole('button', { name: 'Email me a sign-in code' }).click();
    await phone.getByLabel('Sign-in code').waitFor({ state: 'visible' });
    await inside(panel, 'the code-entry panel');
    await inside(phone.getByLabel('Sign-in code'), 'the code field');
    ok(phoneErrors.length === 0, `${width} px: no page errors or CSP violations${phoneErrors.length ? ': ' + phoneErrors.join(' | ') : ''}`);
    await phone.context().close();
  }
  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
