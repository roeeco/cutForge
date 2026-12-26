// Milestone 6 (acceptance 10): a student submits with a class code and name;
// the teacher sees it, batches it with another submission of the same
// material onto shared sheets with name labels, downloads the result and
// marks both as cut. Mixed materials are refused. A failed submission
// offers the download instead and loses no work. Runs against the real
// Worker (workerd, local D1 and R2).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { WORKSHOP_STATE, startTemplate, pickMaterial, needsLevel, needsMissions } from './util';

const KEY = 'e2e-teacher-key';

async function student(browser: Browser, material: string, name: string, code: string, title: string) {
  const ctx = await browser.newContext({ storageState: WORKSHOP_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await startTemplate(page, 'organiser', material);
  await page.getByLabel('Design name').fill(title);
  await page.getByLabel('Design name').blur();
  await page.getByTestId('top-more').click();
  await page.getByTestId('open-submit').click();
  await page.getByTestId('sub-code').fill(code);
  await page.getByTestId('sub-name').fill(name);
  await page.getByTestId('submit-go').click();
  return { page, ctx };
}

async function teacherLogin(page: Page) {
  await page.goto('/#/teacher');
  await page.getByTestId('teacher-key').fill(KEY);
  await page.getByTestId('teacher-login').click();
  await expect(page.getByTestId('classes')).toBeVisible();
}

test('submit to class, teacher batches, downloads and marks as cut', async ({ browser, page }) => {
  await teacherLogin(page);
  const cname = `Grade 8 ${Date.now()}`;
  await page.getByTestId('new-class-name').fill(cname);
  await page.getByTestId('create-class').click();
  const code = (await page.locator('.class-list li', { hasText: cname }).getByTestId('class-code').innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  // two plywood students and one corrugated student
  const a = await student(browser, 'ply-3', 'נועה כהן', code, 'Dice box');
  await expect(a.page.getByTestId('submit-done')).toBeVisible();
  const b = await student(browser, 'ply-3', 'Dan Levi', code, 'Pencil tray');
  await expect(b.page.getByTestId('submit-done')).toBeVisible();
  const c = await student(browser, 'corr-1.6', 'Maya', code, 'Card box');
  await expect(c.page.getByTestId('submit-done')).toBeVisible();

  // teacher sees them
  await page.getByTestId(`class-${code}`).click();
  await expect(page.getByTestId('submission-row')).toHaveCount(3);
  await expect(page.getByTestId('submissions')).toContainText('נועה כהן');

  const row = (name: string) => page.getByTestId('submission-row').filter({ hasText: name });
  // Incompatible material settings get separate files and a visible reason.
  await row('Maya').getByTestId('sub-select').check();
  await row('Dan Levi').getByTestId('sub-select').check();
  await page.getByTestId('batch').click();
  await expect(page.getByTestId('batch-ready')).toContainText('different material values or sheet settings');
  await expect(page.getByTestId('batch-svg')).toHaveCount(2);
  const separateNames: string[] = [];
  for (const button of await page.getByTestId('batch-svg').all()) {
    const downloaded = page.waitForEvent('download');
    await button.click();
    separateNames.push((await downloaded).suggestedFilename());
  }
  expect(new Set(separateNames).size).toBe(2);
  await row('Maya').getByTestId('sub-select').uncheck();

  // same material: batch onto shared sheets with name labels on the guide layer
  await row('נועה כהן').getByTestId('sub-select').check();
  await page.getByTestId('batch').click();
  await expect(page.getByTestId('batch-ready')).toBeVisible();
  // NESTING_PLAN.md N6: what the class leaves is cut to rectangles, and kept in the teacher's own list
  const before = await page.getByTestId('left-row').count();
  await page.getByTestId('batch-cut-leftovers').check();
  // (it says none until the sheets are laid out again)
  await expect(page.getByTestId('batch-left')).toContainText(/\d+ × \d+/);
  const leaves = (await page.getByTestId('batch-left').textContent())!.match(/\d+ × \d+/g)?.length ?? 0;
  await page.screenshot({ path: test.info().outputPath('batch-left.png'), fullPage: true });
  const dl = page.waitForEvent('download');
  await page.getByTestId('batch-svg').click();
  const svg = readFileSync((await (await dl).path())!, 'utf8');
  expect(svg).toMatch(/id="GUIDE/);
  expect(svg).toMatch(/id="CUT/);
  expect(svg).not.toMatch(/<text/);
  expect(/id="LEFTOVER/.test(svg)).toBe(leaves > 0);
  await expect(page.getByTestId('left-row')).toHaveCount(before + leaves);

  // KITS_PLAN.md: the same two as kits, each in a frame of its own, with the sizes the teacher sets
  await expect(page.getByTestId('batch-loose')).toContainText(/\d+ sheet/);
  await page.getByTestId('batch-kits').click();
  await expect(page.getByTestId('batch-sum')).toContainText('2 kits');
  await expect(page.getByTestId('batch-kits')).toContainText(/\d+ sheet/);
  await expect(page.getByTestId('batch-sheets').locator('img').first()).toBeVisible();
  const kitFile = async () => {
    const d = page.waitForEvent('download');
    await page.getByTestId('batch-svg').click();
    const f = await d;
    expect(f.suggestedFilename()).toMatch(/^kits-/);
    return readFileSync((await f.path())!, 'utf8');
  };
  const usual = await kitFile();
  expect(usual).toMatch(/id="LEFTOVER/);
  await expect(page.getByTestId('kit-reset')).toHaveCount(0);
  await page.getByTestId('kit-tab').fill('2');
  await page.getByTestId('kit-tab').press('Enter');
  await page.getByTestId('kit-frame').fill('14');
  await page.getByTestId('kit-frame').press('Enter');
  await expect(page.getByTestId('kit-reset')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('kits.png'), fullPage: true });
  expect(await kitFile()).not.toBe(usual);
  await page.getByTestId('kit-reset').click();
  await expect(page.getByTestId('kit-reset')).toHaveCount(0);
  expect(await kitFile()).toBe(usual);
  await page.getByTestId('batch-loose').click();
  await expect(page.getByTestId('batch-sum')).toContainText('green guide layer');

  // mark both as cut
  await page.getByTestId('batch-mark-cut').click();
  await expect(row('נועה כהן').getByTestId('sub-status')).toHaveText('Cut');
  await expect(row('Dan Levi').getByTestId('sub-status')).toHaveText('Cut');
  await expect(row('Maya').getByTestId('sub-status')).toHaveText('New');

  // a single submission downloads as files regenerated from its project
  const dl2 = page.waitForEvent('download');
  await row('Maya').getByTestId('sub-svg').click();
  expect((await dl2).suggestedFilename()).toMatch(/Maya-Card-box-compensated\.svg$/);
  for (const s of [a, b, c]) await s.ctx.close();
});

test('a class profile mismatch is explained; a failed submission offers the download and keeps the work', async ({ browser, page }) => {
  await teacherLogin(page);
  const cname = `Profile ${Date.now()}`;
  await page.getByTestId('new-class-name').fill(cname);
  await page.getByTestId('create-class').click();
  const code = (await page.locator('.class-list li', { hasText: cname }).getByTestId('class-code').innerText()).trim();
  await page.getByTestId('class-profile').selectOption('corr-4');
  await expect(page.getByTestId('class-profile')).toHaveValue('corr-4');
  await expect.poll(() => page.evaluate(async (n) => (await (await fetch('/api/teacher/classes')).json()).find((c: any) => c.name === n)?.material?.id, cname)).toBe('corr-4');

  const ctx = await browser.newContext({ storageState: WORKSHOP_STATE });
  const st = await ctx.newPage();
  await st.goto('/');
  await startTemplate(st, 'organiser', 'ply-3');
  await st.getByTestId('top-more').click();
  await st.getByTestId('open-submit').click();
  await st.getByTestId('sub-code').fill(code);
  await st.getByTestId('sub-name').fill('Omer');
  await st.getByTestId('submit-go').click();
  await expect(st.getByTestId('submit-profile')).toContainText('Your class uses');
  await st.getByTestId('submit-use-class').click();
  await expect(st.getByTestId('submit-done')).toBeVisible();
  const mat = await st.evaluate(() => (window as any).__cutforge.store.getState().design.material.id);
  expect(mat).toBe('corr-4');
  await st.getByText('Close').click();

  // server unreachable: plain message, download offered, nothing lost
  const before = await st.evaluate(() => JSON.stringify((window as any).__cutforge.store.getState().design));
  await st.route('**/api/**', (r) => r.abort());
  await st.getByTestId('top-more').click();
  await st.getByTestId('open-submit').click();
  await st.getByTestId('submit-go').click();
  await expect(st.getByTestId('submit-error')).toContainText('Could not reach the class server');
  await st.getByTestId('submit-fallback-download').click();
  await expect(st.getByTestId('export-dialog')).toBeVisible();
  const dl = st.waitForEvent('download');
  await st.getByTestId('export-go').click();
  expect((await dl).suggestedFilename()).toMatch(/\.svg$/);
  expect(await st.evaluate(() => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(before);
  await ctx.close();
});

test('a class that locks Quick build: a student from its link starts there and cannot switch (milestone 37)', async ({ browser, page }) => {
  needsLevel('quick');
  await teacherLogin(page);
  const cname = `Quick ${Date.now()}`;
  await page.getByTestId('new-class-name').fill(cname);
  await page.getByTestId('create-class').click();
  const code = (await page.locator('.class-list li', { hasText: cname }).getByTestId('class-code').innerText()).trim();
  await page.getByTestId(`class-${code}`).click();
  await page.getByTestId('class-mode').selectOption('quick');
  await page.getByTestId('class-mode-locked').click();
  await expect(page.getByTestId('class-mode-locked')).toBeChecked();
  await expect.poll(() => page.evaluate(async (n) => (await (await fetch('/api/teacher/classes')).json()).find((c: any) => c.name === n), cname)).toMatchObject({ mode: 'quick', modeLocked: true });

  // a student who used the Workshop before follows the class link
  const ctx = await browser.newContext({ storageState: WORKSHOP_STATE });
  const st = await ctx.newPage();
  await st.goto(`/?class=${code}`);
  await pickMaterial(st, 'ply-3');
  await st.getByTestId('start-go').click();
  await expect(st.getByTestId('add-bar')).toBeVisible();
  await expect(st.getByTestId('mode-toggle')).toHaveCount(0);
  await st.reload();
  // still Quick build after a reload (behind the welcome screen, which hides the bar)
  await expect.poll(() => st.evaluate(() => (window as any).__cutforge.store.getState().viewPrefs.mode)).toBe('quick');
  await expect(st.getByTestId('mode-toggle')).toHaveCount(0);
  await ctx.close();

  // unlocked: the toggle is back
  await page.getByTestId('class-mode-locked').click();
  await expect(page.getByTestId('class-mode-locked')).not.toBeChecked();
  await expect.poll(() => page.evaluate(async (n) => (await (await fetch('/api/teacher/classes')).json()).find((c: any) => c.name === n)?.modeLocked, cname)).toBe(false);
  const ctx2 = await browser.newContext({ storageState: WORKSHOP_STATE });
  const st2 = await ctx2.newPage();
  await st2.goto(`/?class=${code}`);
  await pickMaterial(st2, 'ply-3');
  await st2.getByTestId('start-go').click();
  await expect(st2.getByTestId('add-bar')).toBeVisible();
  await expect(st2.getByTestId('mode-toggle')).toBeVisible();
  await ctx2.close();
});

test('a class offers one mission; the submission shows it and its goals met (milestone 40)', async ({ browser, page }) => {
  needsLevel('quick');
  needsMissions();
  await teacherLogin(page);
  const cname = `Missions ${Date.now()}`;
  await page.getByTestId('new-class-name').fill(cname);
  await page.getByTestId('create-class').click();
  const code = (await page.locator('.class-list li', { hasText: cname }).getByTestId('class-code').innerText()).trim();
  await page.getByTestId(`class-${code}`).click();
  await page.getByTestId('class-mode').selectOption('quick');
  await page.getByTestId('class-missions-all').click();
  await expect(page.getByTestId('class-mission-dice-tray')).toBeVisible();
  for (const m of ['dice-tray', 'card-stand', 'game-organiser']) {
    await page.getByTestId(`class-mission-${m}`).click();
    await expect(page.getByTestId(`class-mission-${m}`)).not.toBeChecked();
  }
  // milestone 106: the list also names Guided's plain things, all offered
  const listed = () => page.evaluate(async (n) => (await (await fetch('/api/teacher/classes')).json()).find((c: any) => c.name === n)?.missions as string[], cname);
  await expect.poll(async () => (await listed()).filter((x) => ['pencil-box', 'dice-tray', 'card-stand', 'game-organiser'].includes(x))).toEqual(['pencil-box']);
  expect(await listed()).toEqual(expect.arrayContaining(['box', 'box-lid', 'round-box', 'carton']));

  const ctx = await browser.newContext({ storageState: WORKSHOP_STATE });
  const st = await ctx.newPage();
  await st.goto(`/?class=${code}`);
  await pickMaterial(st, 'ply-3');
  await st.getByTestId('start-missions').click();
  await expect(st.getByTestId('mission-pencil-box')).toBeVisible();
  await expect(st.getByTestId('mission-dice-tray')).toHaveCount(0);
  // *Follow a mission* shows the class's missions in the composer, then one starts (the welcome redesign, 20 November)
  await st.getByTestId('mission-pencil-box').click();
  await st.getByTestId('start-mission').click();
  await expect(st.getByTestId('mission-panel')).toBeVisible();
  await st.getByTestId('top-more').click();
  await st.getByTestId('open-submit').click();
  await st.getByTestId('sub-code').fill(code);
  await st.getByTestId('sub-name').fill('Noa');
  await st.getByTestId('submit-go').click();
  await expect(st.getByTestId('submit-done')).toBeVisible();
  await ctx.close();

  await page.getByTestId('refresh-subs').click();
  await expect(page.getByTestId('sub-mission')).toContainText('Pencil box');
  await expect(page.getByTestId('sub-mission')).toContainText('3 of 5 goals');
});

test('a class that starts in Guided, locked, with a board: the link starts there, Send to my teacher, the teacher sees the goals (milestone 109)', async ({ browser, page }) => {
  needsLevel('guided');
  await teacherLogin(page);
  const cname = `Guided ${Date.now()}`;
  await page.getByTestId('new-class-name').fill(cname);
  await page.getByTestId('create-class').click();
  const code = (await page.locator('.class-list li', { hasText: cname }).getByTestId('class-code').innerText()).trim();
  await page.getByTestId(`class-${code}`).click();
  await page.getByTestId('class-profile').selectOption('ply-3');
  await page.getByTestId('class-mode').selectOption('guided');
  await page.getByTestId('class-mode-locked').click();
  await expect.poll(() => page.evaluate(async (n) => (await (await fetch('/api/teacher/classes')).json()).find((c: any) => c.name === n), cname)).toMatchObject({ mode: 'guided', modeLocked: true, material: { id: 'ply-3' } });

  // a student who used the Workshop before follows the class link
  const ctx = await browser.newContext({ storageState: WORKSHOP_STATE });
  const st = await ctx.newPage();
  await st.goto(`/?class=${code}`);
  await expect(st.getByTestId('g-start')).toBeVisible();
  await expect(st.getByTestId('g-class-material')).toBeVisible();
  await expect(st.getByTestId('g-materials')).toHaveCount(0);
  await expect(st.getByTestId('g-start-more')).toHaveCount(0);
  await st.getByTestId('g-thing-pencil-box').click();
  await st.getByTestId('g-demo-ok').click();
  expect(await st.evaluate(() => (window as any).__cutforge.store.getState().design.material.id)).toBe('ply-3');
  // no way to the other levels
  await expect(st.getByTestId('mode-toggle')).toHaveCount(0);
  await expect(st.getByTestId('mode-quick')).toHaveCount(0);
  await expect(st.getByTestId('mode-workshop')).toHaveCount(0);
  // Make it fit, a name, Send
  await st.getByTestId('g-add-inside').click();
  await st.getByTestId('g-fit-pencil').click();
  await st.getByTestId('step-details').click();
  await st.getByTestId('g-add-name').click();
  await st.getByTestId('g-deco-text').fill('Noa');
  await st.getByTestId('g-deco-text').blur();
  await st.getByTestId('view-2d').click();
  await expect(st.getByTestId('g-ready')).toHaveAttribute('data-ok', 'true');
  await st.getByTestId('g-send-name').fill('Noa');
  await st.getByTestId('g-send-teacher').click();
  await expect(st.getByTestId('g-sent')).toBeVisible();
  await ctx.close();

  await page.getByTestId('refresh-subs').click();
  await expect(page.getByTestId('sub-mission')).toContainText('Pencil box');
  await expect(page.getByTestId('sub-mission')).toContainText('5 of 5 goals');
});
