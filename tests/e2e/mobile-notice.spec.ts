// Phones are not supported yet (the owner, 6 December 2026): a phone's browser is told so, once a visit; a computer never.
import { test, expect, devices } from '@playwright/test';

// a device's screen and touch, in the config's own browser
const like = (name: string) => {
  const { defaultBrowserType: _, ...d } = devices[name];
  return d;
};

test.describe('on a phone', () => {
  test.use(like('Pixel 5'));
  test('the notice says phones are not supported, and Continue anyway shows the app for the rest of the visit', async ({ page }) => {
    await page.goto('/');
    const notice = page.getByTestId('mobile-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Phones are not supported yet');
    await expect(notice).toContainText('CutForge works on a computer');
    await page.getByTestId('mobile-notice-continue').click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('start-go')).toBeVisible();
    await expect(notice).toHaveCount(0);
  });
  test('in Hebrew', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => (window as any).__cutforge.store.getState().setLang('he'));
    await expect(page.getByTestId('mobile-notice')).toContainText('עדיין אין תמיכה בטלפונים');
  });
});

test.describe('on a tablet', () => {
  test.use(like('Galaxy Tab S4'));
  test('there is no notice', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('start-go')).toBeVisible();
    await expect(page.getByTestId('mobile-notice')).toHaveCount(0);
  });
});

test('on a computer there is no notice', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('start-go')).toBeVisible();
  await expect(page.getByTestId('mobile-notice')).toHaveCount(0);
});
