// PLYWOOD_PRESETS_PLAN.md §6 (P1): on plywood the first word lists its cards in seven groups, a merged card's kinds
// under its own word; the design card's Kind switch reaches a merged kind on another structure.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, unfold } from './util';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));

test('plywood lists seven groups, and the organiser switches to a scoop tray', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('sen-structure').click();
  const list = page.getByTestId('sen-structure-list');
  await expect(list.getByTestId('sen-structure-group').first()).toBeVisible({ timeout: 60_000 });
  await expect(list.getByTestId('sen-structure-group')).toHaveText(['Everyday boxes', 'Gift and show', 'Bent wood', 'Crates, baskets and garden', 'Desk and home', 'Shelves and wall', 'Games and machines'], { timeout: 60_000 });
  // the scoop tray is a kind of the organiser, not an entry of its own
  await expect(list.getByTestId('sen-structure-opt-scoopTray')).toHaveCount(0);
  await list.getByTestId('sen-structure-opt-dividerTray').click();
  await page.getByTestId('start-sentence').click();
  expect((await design(page)).template.id).toBe('dividerTray');
  const head = page.getByTestId('settings-head-template');
  await expect(head).toBeVisible({ timeout: 15_000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await unfold(page, 'variant-change');
  await expect(page.getByTestId('variant-dividerTray')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
  await page.getByTestId('variant-scoopTray').click();
  await expect(page.getByTestId('variant-scoopTray')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
  expect((await design(page)).template.id).toBe('scoopTray');
  // one undo step back
  await page.evaluate(() => (window as any).__cutforge.store.getState().undo());
  await expect(page.getByTestId('variant-dividerTray')).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
  expect(errors).toEqual([]);
});
