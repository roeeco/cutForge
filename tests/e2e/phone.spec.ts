// The phone mode (PHONE_SENTENCE_PLAN.md PS2–PS9): the spec sheet on a 390 px phone (it was a sentence until 11
// December 2026), its sheets, Back closing a sheet, the add-ons as rows of their own, the wizard's steps (the lid's kinds
// in place, a swipe to the next step, the lid opened and shut), the size arrow, the stage's views, the sheet as a
// picture, and Hebrew mirrored.
import { test, expect, devices, type Page } from '@playwright/test';

const like = (name: string) => {
  const { defaultBrowserType: _, ...d } = devices[name];
  return d;
};
test.use(like('iPhone 13'));

const params = (page: Page) => page.evaluate(() => (window as any).__cutforge.store.getState().design.template?.params);

async function openBox(page: Page, lang: 'en' | 'he' = 'en') {
  await page.goto('/#/phone');
  if (lang === 'he') await page.evaluate(() => (window as any).__cutforge.store.getState().setLang('he'));
  await page.getByTestId('ph-card-box').click();
  await expect(page.getByTestId('ph-sentence-screen')).toBeVisible();
}

test('a size typed on the keypad, one refused with its reason, Back closing the sheet', async ({ page }) => {
  await openBox(page);
  await page.getByTestId('ph-dim-width').click();
  await expect(page.getByTestId('ph-sheet-size')).toBeVisible();
  await page.getByTestId('ph-num-width-value').click();
  await page.getByTestId('ph-num-width-input').fill('175');
  await page.getByTestId('ph-num-width-input').press('Enter');
  await expect.poll(async () => (await params(page)).width).toBe(175);
  await page.getByTestId('ph-num-depth-value').click();
  await page.getByTestId('ph-num-depth-input').fill('900');
  await page.getByTestId('ph-num-depth-input').press('Enter');
  await expect(page.getByTestId('ph-num-depth-refused')).toBeVisible();
  expect((await params(page)).depth).toBe(110);
  await page.goBack();
  await expect(page.getByTestId('ph-sheet-size')).toHaveCount(0);
  await expect(page.getByTestId('ph-sentence-screen')).toBeVisible();
  await expect(page.getByTestId('ph-dim-width')).toContainText('175');
});

test('every size and row of the box opens its sheet; Add puts a lid on, × takes it away', async ({ page }) => {
  await openBox(page);
  for (const id of await page.locator('button[data-testid^=ph-dim-], button[data-testid^=ph-spec-]').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-testid')!))) {
    await page.getByTestId(id).click();
    await expect(page.locator('.ph-sheet')).toHaveCount(1);
    await page.locator('.ph-sheet [data-testid$=-done]').click();
    await expect(page.locator('.ph-sheet')).toHaveCount(0);
  }
  await page.getByTestId('ph-more').click();
  await page.getByTestId('ph-more-lid').click();
  await expect(page.getByTestId('ph-sheet-lid')).toBeVisible();
  await page.getByTestId('ph-sheet-lid-done').click();
  expect((await params(page)).lid).not.toBe('none');
  await page.getByTestId('ph-remove-lid').click();
  await expect.poll(async () => (await params(page)).lid).toBe('none');
});

test('Make it yours: the steps, a divider split by hand, a name, and the check', async ({ page }) => {
  await openBox(page);
  await page.getByTestId('ph-make').click();
  await expect(page.getByTestId('ph-wizard')).toHaveAttribute('data-step', 'size');
  for (const s of ['size', 'lid', 'inside', 'extras', 'decorate', 'send']) await expect(page.getByTestId(`ph-stp-${s}`)).toBeVisible();
  await page.getByTestId('ph-next').click();
  await page.getByTestId('ph-next').click();
  await expect(page.getByTestId('ph-wizard')).toHaveAttribute('data-step', 'inside');
  const n = await page.evaluate(() => (window as any).__cutforge.store.getState().design.order.length);
  await page.getByTestId('g-add-divider').click();
  await expect.poll(() => page.evaluate(() => (window as any).__cutforge.store.getState().design.order.length)).toBe(n + 1);
  await page.getByTestId('ph-stp-decorate').click();
  await page.getByTestId('g-add-name').click();
  await expect(page.getByTestId('g-deco-text')).toBeVisible();
  await page.getByTestId('ph-stp-send').click();
  await expect(page.getByTestId('g-ready')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('g-download')).toBeEnabled();
  // the sentence is one tap away, with the split kept
  await page.getByTestId('ph-summary').click();
  await expect(page.getByTestId('ph-sentence-screen')).toBeVisible();
});

test('in Hebrew the phone mirrors and the spec sheet reads in Hebrew', async ({ page }) => {
  await openBox(page, 'he');
  await expect(page.getByTestId('phone')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('ph-spec')).toContainText('מה להכין');
  await expect(page.getByTestId('ph-spec-shape')).toContainText('פינות ישרות');
  await page.getByTestId('ph-make').click();
  await expect(page.getByTestId('ph-stp-size')).toContainText('גודל וצורה');
});

test('the class material first; add-ons as rows with their own ×, short values, the row sheet; the size arrow while a size is open', async ({ page }) => {
  await page.goto('/#/phone');
  // the material comes before the things, and what can be made follows it
  const mats = page.getByTestId('ph-start-mat');
  await expect(mats).toBeVisible();
  const box = await page.getByTestId('ph-start').boundingBox();
  const mat = await mats.boundingBox();
  const card = await page.getByTestId('ph-card-box').boundingBox();
  expect(box && mat && card && mat.y < card.y).toBeTruthy();
  await page.getByTestId('ph-card-box').click();
  await expect(page.getByTestId('ph-sentence-screen')).toBeVisible();
  // two add-ons: each a row of its own, with its own ×; a value on its own, not a sentence's words
  for (const k of ['lid', 'window']) {
    await page.getByTestId('ph-more').click();
    await page.getByTestId(`ph-more-${k}`).click();
    await page.locator('.ph-sheet [data-testid$=-done]').click();
    await expect(page.locator('.ph-sheet')).toHaveCount(0);
  }
  await expect(page.locator('.ph-li .ph-x')).toHaveCount(2);
  // the first lid offered is the closed top (20 December 2026)
  await expect(page.getByTestId('ph-spec-lid')).toContainText('Closed top');
  await expect(page.getByTestId('ph-spec-window')).toContainText('Round window');
  await expect(page.getByTestId('ph-remove-window')).toBeVisible();
  await page.getByTestId('ph-spec-window').click();
  await expect(page.locator('.ph-sheet')).toHaveCount(1);
  await expect(page.locator('.ph-sheet .ph-opt img').first()).toBeVisible();
  await page.locator('.ph-sheet [data-testid$=-close]').click();
  await page.getByTestId('ph-remove-window').click();
  await expect.poll(async () => (await params(page)).window).toBe('none');
  await expect(page.locator('.ph-li .ph-x')).toHaveCount(1);
  // the size arrow on the stage while that size is being changed
  await page.getByTestId('ph-dim-depth').click();
  await expect(page.getByTestId('ph-size-arrow-depth')).toBeVisible();
  await page.getByTestId('ph-num-height-value').click();
  await expect(page.getByTestId('ph-size-arrow-height')).toBeVisible();
  await page.getByTestId('ph-sheet-size-close').click();
  await expect(page.locator('[data-testid^=ph-size-arrow-]')).toHaveCount(0);
});

test('the stage: Look around, From above, Watch it go together; the layout never scrolls the screen', async ({ page }) => {
  await openBox(page);
  const cam = () => page.evaluate(() => ((window as any).__cutforge.camera?.()?.position ?? [0, 0, 0]) as number[]);
  await page.getByTestId('ph-view-above').click();
  await expect.poll(async () => { const [x, y, z] = await cam(); return y > 5 * Math.abs(z) && Math.abs(x) < y; }).toBe(true);
  await page.getByTestId('ph-view-around').click();
  await expect.poll(async () => { const [, y, z] = await cam(); return z > 0.5 * y; }).toBe(true);
  await page.getByTestId('ph-view-play').click();
  await expect(page.getByTestId('ph-view-play')).toHaveAttribute('aria-pressed', 'true');
  // sheets and add-ons do not scroll the phone's screen away (the owner, 10 December 2026)
  await page.getByTestId('ph-more').click();
  await page.getByTestId('ph-more-lid').click();
  await page.locator('.ph-sheet [data-testid$=-done]').click();
  expect(await page.evaluate(() => [...document.querySelectorAll('.ph, .ph-screen, .ph-stage')].every((e) => e.scrollTop === 0))).toBe(true);
});

test('the wizard: the lid kinds in place, the lid opened and shut, a swipe to the next step, the sheet as a picture', async ({ page }) => {
  await openBox(page);
  await page.getByTestId('ph-make').click();
  await page.getByTestId('ph-stp-lid').click();
  // the lid's kinds as cards, the rest a tap away
  await expect(page.getByTestId('ph-here-lid')).toBeVisible();
  await page.getByTestId('ph-here-lid-opt-liftoff').click();
  await expect.poll(async () => (await params(page)).lid).toBe('liftoff');
  // put on and taken off again
  const tray = () => page.evaluate(() => { const s = (window as any).__cutforge.store.getState(); return Object.values(s.lidShut)[0] ?? false; });
  await page.getByTestId('ph-lid-pose').click();
  await expect.poll(tray).toBe(true);
  await page.getByTestId('ph-lid-pose').click();
  await expect.poll(tray).toBe(false);
  // a swipe to the left reads on to Inside
  const at = await page.locator('.ph-scroll').boundingBox();
  const y = at!.y + 40;
  await page.locator('.ph-scroll').dispatchEvent('pointerdown', { pointerType: 'touch', clientX: 300, clientY: y, isPrimary: true });
  await page.locator('.ph-scroll').dispatchEvent('pointerup', { pointerType: 'touch', clientX: 120, clientY: y + 6, isPrimary: true });
  await expect(page.getByTestId('ph-wizard')).toHaveAttribute('data-step', 'inside');
  // Check & send: the sheet as a picture, the whole screen on a tap
  await page.getByTestId('ph-stp-send').click();
  await expect(page.getByTestId('ph-sheet-pic-0')).toBeVisible();
  await page.getByTestId('ph-sheet-pic-0').click();
  const v = await page.getByTestId('ph-sheet-viewer').boundingBox();
  expect(v!.y).toBeLessThan(10);
  await page.getByTestId('ph-sheet-viewer-close').click();
  await expect(page.getByTestId('ph-sheet-viewer')).toHaveCount(0);
});

test('see-through by itself in Inside, a toggle elsewhere; Send to my class opens into name, project and code', async ({ page }) => {
  // the class server, mocked: a send goes only to a class its code names
  await page.route('**/api/class/**', (r) => {
    if (r.request().method() !== 'GET') return r.fulfill({ status: 201, json: { id: 's_1' } });
    if (r.request().url().endsWith('/ABC123')) return r.fulfill({ json: { name: 'Class 7', open: true, material: null } });
    return r.fulfill({ status: 404, json: { error: 'noClass' } });
  });
  await openBox(page);
  await page.getByTestId('ph-make').click();
  const pref = () => page.evaluate(() => !!(window as any).__cutforge.store.getState().viewPrefs.seeThrough);
  // Inside: see-through already, no toggle
  await page.getByTestId('ph-stp-inside').click();
  await expect(page.getByTestId('ph-view-through')).toHaveCount(0);
  // Lid: the toggle, kept as the viewer's choice
  await page.getByTestId('ph-stp-lid').click();
  await page.getByTestId('ph-view-through').click();
  await expect(page.getByTestId('ph-view-through')).toHaveAttribute('aria-pressed', 'true');
  expect(await pref()).toBe(true);
  await page.getByTestId('ph-view-through').click();
  expect(await pref()).toBe(false);
  // Check & send: the file to share, and Send to my class beside it
  await page.getByTestId('ph-stp-send').click();
  await expect(page.getByTestId('g-download')).toBeVisible();
  await expect(page.getByTestId('g-send-form')).toHaveCount(0);
  await page.getByTestId('g-have-code').click();
  await expect(page.getByTestId('g-send-form')).toBeVisible();
  await page.getByTestId('g-send-name').fill('Noa');
  await page.getByTestId('g-send-project').fill('Pencil box');
  // no code, no send
  await expect(page.getByTestId('g-send-teacher')).toBeDisabled();
  await page.getByTestId('g-send-code').fill('zzz999');
  await page.getByTestId('g-send-teacher').click();
  await expect(page.getByTestId('g-send-error')).toBeVisible();
  // the class's code
  await page.getByTestId('g-send-code').fill('abc123');
  await expect(page.getByTestId('g-send-code')).toHaveValue('ABC123');
  const posted = page.waitForRequest((r) => r.url().endsWith('/api/class/ABC123/submit') && r.method() === 'POST');
  await page.getByTestId('g-send-teacher').click();
  const body = (await posted).postDataJSON();
  expect(body.displayName).toBe('Noa');
  expect(body.title).toBe('Pencil box');
  expect(body.project).toContain('"panels"');
  await expect(page.getByTestId('g-sent')).toBeVisible();
});

test('no grips on the phone stage; the little plan opens large and a divider drags, its spaces sized as it goes', async ({ page }) => {
  await openBox(page);
  await page.getByTestId('ph-make').click();
  await page.getByTestId('ph-stp-inside').click();
  for (let k = 0; k < 2; k++) {
    const n = await page.evaluate(() => (window as any).__cutforge.store.getState().design.order.length);
    await page.getByTestId('g-add-divider').click();
    await expect.poll(() => page.evaluate(() => (window as any).__cutforge.store.getState().design.order.length)).toBe(n + 1);
  }
  await expect(page.locator('.ph-stage [data-testid^="g-grip"]')).toHaveCount(0);
  await page.getByTestId('ph-divplan-open').click();
  await expect(page.getByTestId('ph-divplan')).toBeVisible();
  const sizes = () => page.locator('[data-testid^="ph-divplan-space-"] text').allTextContents();
  const before = await sizes();
  expect(before).toHaveLength(3);
  const undo = await page.evaluate(() => (window as any).__cutforge.store.getState().past.length);
  // each divider by its pill, the way it moves; where they meet, each pill still takes its own
  const pills = page.locator('[data-testid^="ph-divplan-pill-"]');
  await expect(pills).toHaveCount(2);
  let last = before;
  for (let k = 0; k < 2; k++) {
    const b = (await pills.nth(k).boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + b.height / 2, across = b.height > b.width;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(across ? x + 40 : x, across ? y : y - 40, { steps: 8 });
    await expect(page.locator('.ph-divplan .size .hot').first()).toBeVisible();
    await page.mouse.up();
    await expect.poll(sizes).not.toEqual(last);
    last = await sizes();
  }
  // one change each, with Undo
  expect(await page.evaluate(() => (window as any).__cutforge.store.getState().past.length)).toBe(undo + 2);
  await page.getByTestId('ph-divplan-done').click();
  await expect(page.getByTestId('ph-divplan')).toHaveCount(0);
});

test('See it flat is a toggle: flat, then folded again', async ({ page }) => {
  await page.goto('/#/phone');
  await page.getByTestId('ph-start-mat').click();
  await page.getByTestId('ph-start-mat-card-0.5').click();
  await page.getByTestId('ph-card-box').click();
  await page.getByTestId('ph-make').click();
  await page.getByTestId('ph-stp-send').click();
  const foldT = () => page.evaluate(() => (window as any).__cutforge.store.getState().foldT);
  await page.getByTestId('g-flat').click();
  await expect(page.getByTestId('g-flat')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(foldT).toBe(0);
  await expect(page.getByTestId('g-flat')).toContainText('folded');
  await page.getByTestId('g-flat').click();
  await expect(page.getByTestId('g-flat')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(foldT).toBe(1);
});

test("a row's sheet: its pictures and its other words together (a card's rounded corners and their radius)", async ({ page }) => {
  await page.goto('/#/phone');
  await page.getByTestId('ph-start-mat').click();
  await page.getByTestId('ph-start-mat-card-0.5').click();
  await page.getByTestId('ph-card-box').click();
  await page.getByTestId('ph-spec-structure').click();
  await page.getByTestId('ph-sheet-structure-opt-flatCard').click();
  await expect(page.getByTestId('ph-spec')).toHaveAttribute('data-structure', 'flatCard');
  await page.getByTestId('ph-more').click();
  await page.getByTestId('ph-more-rounded').click();
  if (await page.locator('.ph-sheet').count()) await page.locator('.ph-sheet [data-testid$=-done]').click();
  await expect(page.getByTestId('ph-spec-rounded')).toContainText('Rounded corners · 5 mm');
  await page.getByTestId('ph-spec-rounded').click();
  await expect(page.locator('.ph-sheet .ph-opt')).toHaveCount(2);
  await expect(page.getByTestId('ph-num-cornerR')).toBeVisible();
  // Square corners takes the add-on away: the sheet closes and its row goes
  await page.locator('.ph-sheet .ph-opt').first().click();
  await expect.poll(async () => (await params(page)).rounded).toBe('none');
  await expect(page.locator('.ph-sheet')).toHaveCount(0);
  await expect(page.getByTestId('ph-spec-rounded')).toHaveCount(0);
});
