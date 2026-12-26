// ONE_FRAME_PLAN.md U9: the flat pieces beside the model. The tile in the stage's corner at every level, sharing the
// selection both ways; Expand goes to the Cut step; a view setting turns it off; under 1200 px it is a button that
// swaps it with the model.
import { test, expect, type Page } from '@playwright/test';
import { pickLevel, pickMaterial, needsLevel } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function sentenceBox(page: Page, mat: string) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
}

test('a plywood box: every piece in the tile, the selection both ways, Expand, and the view setting', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await sentenceBox(page, 'ply-3');
  const tile = page.getByTestId('net-tile');
  await expect(tile).toBeVisible();
  await expect(tile).toHaveAttribute('data-pieces', '5');
  // a box selected on the stage lights all its pieces, its base by itself one
  const base = await S<string>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const id = (Object.values(s.design.trays)[0] as any).baseId;
    s.select({ kind: 'panel', id });
    return id;
  });
  await expect(tile.locator('[data-sel="true"]')).toHaveCount(5);
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    s.select({ ...s.selection, alone: true });
  });
  await expect(tile.locator(`[data-piece="${base}"]`)).toHaveAttribute('data-sel', 'true');
  await expect(tile.locator('[data-sel="true"]')).toHaveCount(1);
  // a piece pressed in the tile selects its board, with no undo step
  const before = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const key = await tile.locator('.tile-piece:not([data-sel="true"])').first().getAttribute('data-piece');
  const other = tile.locator(`[data-piece="${key}"]`);
  await other.locator('path').first().click({ force: true });
  await expect.poll(() => S(page, () => (window as any).__cutforge.store.getState().selection?.id)).toBe(key);
  await expect(other).toHaveAttribute('data-sel', 'true');
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(before);
  // Expand: the Cut step
  await page.getByTestId('net-tile-expand').click();
  await expect(page.getByTestId('view-2d')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('net-tile')).toHaveCount(0);
  await page.getByTestId('view-3d').click();
  // the view setting turns it off, and back on
  await page.getByTestId('open-view-settings').click();
  await page.getByTestId('pref-net-tile').uncheck();
  await expect(page.getByTestId('net-tile')).toHaveCount(0);
  await page.getByTestId('pref-net-tile').check();
  await expect(page.getByTestId('net-tile')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Guided has it too; a card net is one piece, and a board of it is lit inside it', async ({ page }) => {
  needsLevel('guided');
  await page.setViewportSize({ width: 1366, height: 768 });
  await sentenceBox(page, 'card-0.5');
  await pickLevel(page, 'guided');
  const tile = page.getByTestId('net-tile');
  await expect(tile).toBeVisible();
  await expect(tile).toHaveAttribute('data-pieces', '1');
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    s.select({ kind: 'panel', id: (Object.values(s.design.trays)[0] as any).baseId });
  });
  await expect(tile.locator('.tile-board')).toHaveCount(1);
});

test('under 1200 px: a button that swaps the pieces and the model', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await sentenceBox(page, 'card-0.5');
  await expect(page.getByTestId('net-tile')).toHaveCount(0);
  await page.getByTestId('net-tile-show').click();
  await expect(page.getByTestId('net-tile')).toBeVisible();
  await page.getByTestId('net-tile-back').click();
  await expect(page.getByTestId('net-tile')).toHaveCount(0);
  await expect(page.getByTestId('net-tile-show')).toBeVisible();
});
