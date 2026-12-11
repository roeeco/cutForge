// See through on the desktop's stage, and the onion skin of a board's face view (the owner, 11 December 2026).
import { test, expect, type Page } from '@playwright/test';

/** A box with three spaces, made on the phone route (it saves), then opened in the Workshop. */
async function boxWithDividers(page: Page) {
  await page.goto('/#/phone');
  await page.getByTestId('ph-card-box').click();
  await page.getByTestId('ph-more').click();
  await page.getByTestId('ph-more-spacesBy').click();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).__cutforge.store.getState().design.order.length)).toBeGreaterThan(6);
  await page.waitForTimeout(1500);
  await page.goto('/');
  await page.reload();
  await expect(page.getByTestId('view3d')).toBeVisible();
}

test('Guided and the Workshop have See through, one choice kept for the viewer', async ({ page }) => {
  await boxWithDividers(page);
  const pref = () => page.evaluate(() => !!(window as any).__cutforge.store.getState().viewPrefs.seeThrough);
  // Guided's view buttons
  await page.evaluate(() => (window as any).__cutforge.store.getState().setPrefs({ mode: 'guided' }));
  await page.getByTestId('g-view-through').click();
  await expect(page.getByTestId('g-view-through')).toHaveAttribute('aria-pressed', 'true');
  expect(await pref()).toBe(true);
  // the Workshop's: the same choice
  await page.evaluate(() => (window as any).__cutforge.store.getState().setPrefs({ mode: 'workshop' }));
  const btn = page.getByTestId('toggle-see-through');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect(await pref()).toBe(false);
  await btn.click();
  await page.reload();
  await expect(page.getByTestId('toggle-see-through')).toHaveAttribute('aria-pressed', 'true');
});

test('a wall’s face view shows where the dividers meet it', async ({ page }) => {
  await boxWithDividers(page);
  const n = await page.evaluate(async () => {
    const st = (window as any).__cutforge.store.getState();
    const d = st.design;
    const wall = d.order.find((id: string) => /wall-e0$/.test(id)) ?? d.order[1];
    st.set({ soloPanel: wall, prevView: st.view, view: 'solo' });
    return wall;
  });
  expect(n).toBeTruthy();
  await expect(page.getByTestId('onion-2d')).toBeVisible();
  await expect(page.getByTestId('onion-2d').locator('text')).toContainText(['Divider 1', 'Divider 2']);
});
