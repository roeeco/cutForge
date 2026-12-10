// The phone mode (PHONE_SENTENCE_PLAN.md PS2–PS8): the sentence on a 390 px phone, its sheets, Back closing a sheet,
// the wizard's steps, and Hebrew mirrored.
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
  await page.getByTestId('ph-pill-width').click();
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
  await expect(page.getByTestId('ph-pill-width')).toHaveText('175');
});

test('every word of the box opens its sheet; + more adds a lid, × takes it away', async ({ page }) => {
  await openBox(page);
  for (const id of await page.locator('[data-testid^=ph-pill-]').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-testid')!))) {
    await page.getByTestId(id).click();
    await expect(page.locator('.ph-sheet')).toHaveCount(1);
    await page.locator('.ph-sheet .ph-done').click();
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

test('in Hebrew the phone mirrors and the sentence is whole', async ({ page }) => {
  await openBox(page, 'he');
  await expect(page.getByTestId('phone')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('ph-sentence')).toContainText('אני רוצה להכין');
  await page.getByTestId('ph-make').click();
  await expect(page.getByTestId('ph-stp-size')).toContainText('גודל וצורה');
});
