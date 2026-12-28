// The phone's landing page (src/phone/landing, 28 December 2026): one scroll from a box that opens flat, round the app on
// a computer's screen, to the start; the way straight there; the material dropdown; and who does not see it.
import { test, expect, devices, type Page } from '@playwright/test';

const like = (name: string) => {
  const { defaultBrowserType: _, ...d } = devices[name];
  return d;
};
test.use(like('iPhone 13'));

const to = (page: Page, u: number) =>
  page.getByTestId('ph-start-scroll').evaluate((s, v) => void (s.scrollTop = v * s.clientHeight), u);
const angle = (page: Page) => page.locator('[data-board=lid]').evaluate((x) => (x as HTMLElement).style.transform);

test('one scroll: the box opens, the computer comes in, its modes, the start', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every box starts as a flat sheet');
  await expect(page.locator('.ld-monitor')).toBeHidden();
  const shut = await angle(page);
  await to(page, 2.3);
  await expect.poll(() => angle(page)).not.toBe(shut);
  await expect(page.locator('[data-cap=lines]')).toBeVisible();
  for (const [u, cap] of [[3.5, 'big'], [4.5, 'workshop'], [5.45, 'shapes'], [6.4, 'standards'], [7.35, 'popup'], [8.3, 'automata'], [9.7, 'back']] as const) {
    await to(page, u);
    await expect(page.locator(`[data-cap=${cap}]`)).toBeVisible();
    // one at a time
    await expect(page.locator('.ld-cap:visible')).toHaveCount(1);
  }
  await expect(page.getByTestId('land-share')).toBeInViewport();
  await page.getByTestId('ph-card-box').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('ph-go')).toBeHidden();
  // nothing makes the page wider than the phone
  expect(await page.getByTestId('ph-start-scroll').evaluate((s) => s.scrollWidth - s.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('Make something now goes straight to the start; the material is a dropdown that stays at the top; a group’s chip goes to it', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('ph-go').tap();
  await expect(page.getByRole('heading', { name: 'What shall we make?' })).toBeInViewport();
  const mat = page.getByTestId('ph-start-mat');
  await expect(mat).toContainText('Plywood 3 mm');
  await mat.tap();
  await expect(page.getByTestId('ph-start-mats').getByRole('option')).toHaveCount(4);
  await page.getByTestId('ph-start-mat-corr-4').tap();
  await expect(page.getByTestId('ph-start-mats')).toHaveCount(0);
  await expect(mat).toContainText('Corrugated cardboard 4 mm');
  await page.locator('.ph-jumps button', { hasText: 'Cartons' }).tap();
  await expect(page.getByRole('heading', { name: 'Cartons' })).toBeInViewport();
  await expect(mat).toBeInViewport();
  const heading = (await page.getByRole('heading', { name: 'Cartons' }).boundingBox())!, bar = (await page.locator('.ph-pick').boundingBox())!;
  await expect.poll(async () => (await page.getByRole('heading', { name: 'Cartons' }).boundingBox())!.y).toBeLessThan(bar.y + bar.height + 60);
  expect(heading.height).toBeGreaterThan(0);
});

test('Make something else opens at the start, with the design to go back to', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('ph-card-box').click();
  await page.getByTestId('ph-menu').click();
  await page.getByTestId('ph-menu-new').click();
  await expect(page.getByTestId('ph-keep')).toBeInViewport();
  await expect(page.getByTestId('ph-start-mat')).toBeInViewport();
});

test('a class kept to one level sees only the start', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => (window as any).__cutforge.store.setState((s: any) => ({ viewPrefs: { ...s.viewPrefs, modeLocked: true } })));
  await expect(page.getByTestId('landing')).toHaveCount(0);
  await expect(page.getByTestId('ph-start-mat')).toBeInViewport();
  await expect(page.getByTestId('ph-go')).toHaveCount(0);
});

test('with less motion asked for the page stands still, and says the same', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.ld-stage')).toHaveCount(0);
  await expect(page.locator('.ld-still-tour figure')).toHaveCount(5);
  await page.getByTestId('ph-go').tap();
  await expect(page.getByTestId('ph-start-mat')).toBeInViewport();
});
