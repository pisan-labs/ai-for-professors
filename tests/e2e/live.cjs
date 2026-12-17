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
  await page.goto(BASE + 'projects/flashcards/');
  ok(await page.locator('[data-runit] input[value="gateway"]').isEnabled(), 'a small project\'s box offers the HintWise key too');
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
  // Progress across devices (0003_progress.sql), signed in, with the database stubbed: the browser sends its
  // progress without the notes, saves the merged answer, and the home page shows what came from the other device.
  {
    const ctx = await browser.newContext();
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const user = { id: '00000000-0000-0000-0000-0000000000e1', aud: 'authenticated', role: 'authenticated', email: 'ellen@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-16T00:00:00Z' };
    const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user };
    const local = { version: 1, modules: { 'what-ai-is': { firstVisit: '2026-12-10T10:00:00.000Z', lastVisit: '2026-12-10T11:00:00.000Z', attempts: 1, best: 0.6 } }, notes: { 'what-ai-is': 'private note' }, last: 'what-ai-is' };
    await ctx.addInitScript(([s, l]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('sb-auth-auth-token', s);
        localStorage.setItem('afp:progress:v1', l);
        sessionStorage.setItem('seeded', '1');
      }
    }, [JSON.stringify(session), JSON.stringify(local)]);
    const page2 = await ctx.newPage();
    const errs = [];
    page2.on('pageerror', (e) => errs.push(e.message));
    page2.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const sent = [];
    await page2.route('https://auth.hintwise.org/**', async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (req.url().includes('/rest/v1/rpc/sync_progress')) {
        sent.push(JSON.parse(req.postData() || '{}'));
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
          modules: {
            'what-ai-is': { firstVisit: '2026-12-09T08:00:00+00:00', lastVisit: '2026-12-10T11:00:00+00:00', attempts: 2, best: 0.8, passedAt: '2026-12-09T08:30:00+00:00' },
            'short-history': { firstVisit: '2026-12-11T09:00:00+00:00', attempts: 1, best: 1, passedAt: '2026-12-11T09:30:00+00:00' },
          },
          capstoneDone: false,
        }) });
      }
      if (req.url().includes('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(user) });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: 'null' });
    });
    await page2.goto(BASE);
    const synced = await page2.waitForFunction(() => document.documentElement.dataset.progressSync === 'on', null, { timeout: 10000 }).then(() => true, () => false);
    ok(synced, 'signed in: progress syncs on load');
    ok(sent.length >= 1 && sent[0].p && !('notes' in sent[0].p) && !JSON.stringify(sent[0]).includes('private note'), 'the notes are not sent');
    ok(sent[0]?.p?.modules?.['what-ai-is']?.best === 0.6, "the browser's progress is sent");
    const stored = await page2.evaluate(() => JSON.parse(localStorage.getItem('afp:progress:v1')));
    ok(stored.modules['short-history']?.passedAt === '2026-12-11T09:30:00.000Z' && stored.modules['what-ai-is'].best === 0.8, 'the merged progress is saved in the browser');
    ok(stored.notes['what-ai-is'] === 'private note', 'the browser keeps its notes');
    ok((await page2.locator('#progress-text').textContent()).includes('in your HintWise account'), 'the home page says the progress is in the account too');
    ok((await page2.locator('[data-badge="short-history"]').textContent()) === 'Quiz passed', 'a pass from the other device shows on the map');
    ok(errs.length === 0, `signed in: no page errors or CSP violations${errs.length ? ': ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
  // A shared browser: its copy last synced with another account. Nothing is sent; the copy is replaced by this
  // account's, the notes stay, and the page says so.
  {
    const ctx = await browser.newContext();
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const user = { id: '00000000-0000-0000-0000-0000000000f1', aud: 'authenticated', role: 'authenticated', email: 'fran@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-16T00:00:00Z' };
    const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user };
    const local = { version: 1, modules: { 'start-here': { firstVisit: '2026-12-10T10:00:00.000Z', lastVisit: '2026-12-10T11:00:00.000Z', attempts: 1, best: 0.6, passedAt: '2026-12-10T11:00:00.000Z' } }, notes: { 'start-here': 'private note' }, last: 'start-here' };
    await ctx.addInitScript(([s, l]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('sb-auth-auth-token', s);
        localStorage.setItem('afp:progress:v1', l);
        localStorage.setItem('afp:progress-owner:v1', '00000000-0000-0000-0000-0000000000e1');
        sessionStorage.setItem('seeded', '1');
      }
    }, [JSON.stringify(session), JSON.stringify(local)]);
    const page3 = await ctx.newPage();
    const errs = [];
    page3.on('pageerror', (e) => errs.push(e.message));
    page3.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const rpcs = [];
    await page3.route('https://auth.hintwise.org/**', async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const rpc = req.url().match(/\/rest\/v1\/rpc\/(\w+)/);
      if (rpc) {
        if (rpc[1].endsWith('_progress')) rpcs.push(rpc[1]);
        const body = rpc[1] === 'my_progress' ? { modules: { 'short-history': { firstVisit: '2026-12-12T09:00:00+00:00', lastVisit: '2026-12-12T09:00:00+00:00', attempts: 1, best: 0.4 } }, capstoneDone: false } : { modules: {} };
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
      }
      if (req.url().includes('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(user) });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: 'null' });
    });
    await page3.goto(BASE);
    const synced = await page3.waitForFunction(() => document.documentElement.dataset.progressSync === 'on', null, { timeout: 10000 }).then(() => true, () => false);
    ok(synced, 'another account signed in: the sync finishes');
    ok(rpcs.length >= 1 && rpcs[0] === 'my_progress' && !rpcs.includes('sync_progress'), `another account: nothing from this browser is sent (${rpcs.join(', ')})`);
    const stored = await page3.evaluate(() => ({ p: JSON.parse(localStorage.getItem('afp:progress:v1')), owner: localStorage.getItem('afp:progress-owner:v1') }));
    ok(!stored.p.modules['start-here'] && stored.p.modules['short-history']?.best === 0.4, "the browser's copy is replaced by the account's");
    ok(stored.p.notes['start-here'] === 'private note', 'the notes stay');
    ok(stored.owner === user.id, 'the browser now remembers this account');
    ok(await page3.locator('#progress-notice').isVisible(), 'the page says the copy was replaced');
    ok((await page3.locator('[data-badge="start-here"]').textContent()) !== 'Quiz passed', "the other account's pass no longer shows on the map");
    ok(errs.length === 0, `another account: no page errors or CSP violations${errs.length ? ': ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }

  // The admin page (0004_admin.sql), with the database stubbed. Signed out: a note, no calls. A signed-in learner
  // who is not an admin: is_admin() says no and the list is never asked for. An admin: totals and the table, which
  // scrolls inside its own box at 375 px instead of pushing the page sideways.
  {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    // What admin_learners() returns: the rows, newest course activity first, with the totals on every row.
    const tot = { total_learners: 3, total_passed_one: 2, total_passed_all: 1, total_certificate: 1 };
    const rows = [
      { display_name: 'Bo from Biology', email: 'bo.example.with.a.long.address@example.edu', first_seen: '2026-12-16T08:00:00+00:00', last_seen: '2026-12-16T08:00:00+00:00', core_passed: 0, optional_passed: 0, capstone_done: false, cert_name: null, ...tot },
      { display_name: 'Ann Example', email: 'ann@example.edu', first_seen: '2026-12-10T10:00:00+00:00', last_seen: '2026-12-13T12:00:00+00:00', core_passed: 20, optional_passed: 2, capstone_done: true, cert_name: 'Ann Q. Example', ...tot },
      { display_name: 'Cy', email: 'cy@example.edu', first_seen: '2026-12-09T10:00:00+00:00', last_seen: '2026-12-09T10:00:00+00:00', core_passed: 3, optional_passed: 0, capstone_done: false, cert_name: null, ...tot },
    ];
    const openAdmin = async (userId, isAdmin, width, answer = rows) => {
      const ctx = await browser.newContext({ viewport: { width, height: 800 } });
      if (userId) {
        const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'x@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-16T00:00:00Z' };
        const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: userId, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user };
        await ctx.addInitScript((s) => { localStorage.setItem('sb-auth-auth-token', s); }, JSON.stringify(session));
      }
      const pg = await ctx.newPage();
      const errs = [];
      const calls = [];
      pg.on('pageerror', (e) => errs.push(e.message));
      pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      await pg.route('https://auth.hintwise.org/**', async (route) => {
        const req = route.request();
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const rpc = req.url().match(/\/rest\/v1\/rpc\/(\w+)/);
        if (rpc) {
          calls.push({ fn: rpc[1], body: req.postData() });
          if (rpc[1] === 'is_admin') return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(isAdmin) });
          if (rpc[1] === 'admin_learners') {
            if (!isAdmin) return route.fulfill({ status: 403, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: '42501', message: 'admin-only' }) });
            return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(answer) });
          }
          return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ modules: {}, capstoneDone: false }) });
        }
        if (req.url().includes('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{}' });
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: 'null' });
      });
      await pg.goto(BASE + 'admin/');
      await pg.waitForFunction(() => !/Checking|Loading/.test(document.getElementById('admin-status').textContent), null, { timeout: 10000 }).catch(() => {});
      return { pg, ctx, errs, calls };
    };

    {
      const { pg, ctx, errs, calls } = await openAdmin(null, false, 1280);
      ok((await pg.locator('#admin-status').textContent()).includes('Sign in with an administrator account'), 'admin page, signed out: asks for an administrator sign-in');
      ok(!(await pg.locator('#admin-view').isVisible()) && !calls.some((c) => c.fn === 'admin_learners'), 'admin page, signed out: no list, and the list is never asked for');
      ok(errs.length === 0, `admin page, signed out: no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
      await ctx.close();
    }
    {
      const { pg, ctx, errs, calls } = await openAdmin('00000000-0000-0000-0000-0000000000e2', false, 1280);
      ok((await pg.locator('#admin-status').textContent()).includes('not an administrator'), 'admin page, a learner who is not an admin: says so');
      ok(!(await pg.locator('#admin-view').isVisible()) && (await pg.locator('#admin-rows tr').count()) === 0, 'admin page, not an admin: no table, no rows');
      ok(calls.some((c) => c.fn === 'is_admin') && !calls.some((c) => c.fn === 'admin_learners'), `admin page, not an admin: only is_admin() is asked (${calls.map((c) => c.fn).join(', ')})`);
      ok(errs.length === 0, `admin page, not an admin: no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
      await ctx.close();
    }
    for (const width of [1280, 375]) {
      const { pg, ctx, errs, calls } = await openAdmin('00000000-0000-0000-0000-0000000000ad', true, width);
      const list = calls.find((c) => c.fn === 'admin_learners');
      const args = list ? JSON.parse(list.body) : {};
      const core = args.p_core ?? [];
      const optional = args.p_optional ?? [];
      ok(core.length === 20 && core[0] === 'start-here' && !core.includes('practice-app'), `${width} px, admin: the list is asked for with the 20 core modules (${core.length})`);
      ok(optional.length === 5 && optional.includes('practice-app') && !optional.some((m) => core.includes(m)), `${width} px, admin: and with the 5 Part 6 modules as the optional ones (${optional.join(', ')})`);
      ok(await pg.locator('#admin-view').isVisible(), `${width} px, admin: the table shows`);
      const t = await Promise.all(['#t-learners', '#t-one', '#t-all', '#t-cert'].map((id) => pg.locator(id).textContent()));
      ok(t.join(',') === '3,2,1,1', `${width} px, admin: totals from the function: 3 learners, 2 passed one, 1 passed all core, 1 met the certificate rule (${t.join(',')})`);
      ok((await pg.locator('#t-cert').locator('..').textContent()).includes('and the capstone'), `${width} px, admin: the certificate total says it needs the capstone`);
      ok((await pg.locator('#admin-status').textContent()) === '3 learners.', `${width} px, admin: the status counts the learners`);
      const first = await pg.locator('#admin-rows tr').first().locator('th, td').allTextContents();
      ok(first[0] === 'Bo from Biology' && first[4] === '0 of 20', `${width} px, admin: rows in the order given, newest first (${first.slice(0, 5).join(' | ')})`);
      const ann = await pg.locator('#admin-rows tr').nth(1).locator('th, td').allTextContents();
      ok(ann[4] === '20 of 20 (+2)' && ann[5] === 'Done' && ann[6] === 'Ann Q. Example' && ann[3] === '13 Dec 2026', `${width} px, admin: passes with optional ones in brackets, capstone, certificate name, last seen in this course (${ann.join(' | ')})`);
      const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(over <= 0, `${width} px, admin: no sideways page scroll (${over}px over)`);
      if (width === 375) {
        const box = await pg.locator('.admin-scroll').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, focusable: el.tabIndex === 0 }));
        ok(box.scroll > box.client && box.focusable, `375 px, admin: the table scrolls inside its own box, which takes keyboard focus (${box.scroll} > ${box.client})`);
      }
      ok(errs.length === 0, `${width} px, admin: no page errors or CSP violations${errs.length ? ': ' + errs.join(' | ') : ''}`);
      await ctx.close();
    }
    {
      // A list cut short (the API's row cap or the function's limit): the totals still count everyone, and the page says so.
      const capped = rows.map((r) => ({ ...r, total_learners: 1200, total_passed_one: 800, total_passed_all: 40, total_certificate: 12 }));
      const { pg, ctx, errs } = await openAdmin('00000000-0000-0000-0000-0000000000ad', true, 1280, capped);
      ok((await pg.locator('#t-learners').textContent()) === '1200', 'admin, list cut short: the total counts everyone, not the rows that arrived');
      ok((await pg.locator('#admin-status').textContent()).includes('Showing the first 3'), `admin, list cut short: the page says it shows only the first rows (${await pg.locator('#admin-status').textContent()})`);
      ok(errs.length === 0, `admin, list cut short: no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
      await ctx.close();
    }
  }

  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
