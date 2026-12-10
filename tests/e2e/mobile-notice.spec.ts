// The full app is made for a computer (the owner, 6 December 2026). Since the phone mode (PHONE_SENTENCE_PLAN.md) a
// phone opens that by itself; the notice is seen only after *Open the full app*, once a visit, and offers the way back.
// A tablet and a computer never see either.
import { test, expect, devices } from '@playwright/test';

// a device's screen and touch, in the config's own browser
const like = (name: string) => {
  const { defaultBrowserType: _, ...d } = devices[name];
  return d;
};

test.describe('on a phone', () => {
  test.use(like('Pixel 5'));
  test('the phone mode opens; the full app says it is made for a computer, and Continue anyway shows it for the rest of the visit', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('ph-start')).toBeVisible();
    const notice = page.getByTestId('mobile-notice');
    await expect(notice).toHaveCount(0);
    await page.locator('[data-testid^=ph-card-]').first().click();
    await page.getByTestId('ph-menu').click();
    await page.getByTestId('ph-menu-full').click();
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('The full app is made for a computer');
    await expect(notice).toContainText('CutForge');
    await page.getByTestId('mobile-notice-continue').click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('phone')).toHaveCount(0);
    await expect(notice).toHaveCount(0);
  });
  test('Use the phone version goes back to it', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-testid^=ph-card-]').first().click();
    await page.getByTestId('ph-menu').click();
    await page.getByTestId('ph-menu-full').click();
    await page.getByTestId('mobile-notice-phone').click();
    await expect(page.getByTestId('phone')).toBeVisible();
    await expect(page.getByTestId('mobile-notice')).toHaveCount(0);
  });
  test('in Hebrew', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => (window as any).__cutforge.store.getState().setLang('he'));
    await page.locator('[data-testid^=ph-card-]').first().click();
    await page.getByTestId('ph-menu').click();
    await page.getByTestId('ph-menu-full').click();
    await expect(page.getByTestId('mobile-notice')).toContainText('האפליקציה המלאה מיועדת למחשב');
  });
});

test.describe('on a tablet', () => {
  test.use(like('Galaxy Tab S4'));
  test('there is no notice and no phone mode', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('start-go')).toBeVisible();
    await expect(page.getByTestId('mobile-notice')).toHaveCount(0);
    await expect(page.getByTestId('phone')).toHaveCount(0);
  });
});

test('on a computer there is no notice and no phone mode', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('start-go')).toBeVisible();
  await expect(page.getByTestId('mobile-notice')).toHaveCount(0);
  await expect(page.getByTestId('phone')).toHaveCount(0);
});
