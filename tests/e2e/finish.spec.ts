// ONE_FRAME_PLAN.md U10: one finish. The Ready badge at every level, the Cut step's card with each problem, Show and
// its fix, and the export dialog on the problems and Download with its options folded.
import { test, expect, type Page } from '@playwright/test';
import { pickLevel, pickMaterial, needsLevel } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('a board too big for its sheet: the badge, the Cut card, its fix, and the download', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const nudge = page.getByTestId('tour-nudge-dismiss');
  if (await nudge.isVisible().catch(() => false)) await nudge.click();
  // Workshop: the badge shows when all is well too (it showed only problems before)
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addRootPanel(d, 0, 0, 120, 80));
  });
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addRootPanel(d, 200, 0, d.material.sheetW + 50, 100));
  });
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'false');
  // Cut: the card says it first, names the board, and fixes it
  await page.getByTestId('view-2d').click();
  const card = page.getByTestId('cut-card');
  await expect(card).toHaveAttribute('data-ok', 'false');
  await expect(card.getByTestId('cut-issue')).toHaveCount(1);
  await expect(card.getByTestId('issue-parts')).not.toBeEmpty();
  await expect(card.getByTestId('cut-show')).toBeVisible();
  await card.getByTestId('cut-fix').click();
  await expect(page.getByTestId('cut-card')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  // the download: Download first, the options folded under one line
  await page.getByTestId('cut-download').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  await expect(page.getByTestId('export-go')).toBeVisible();
  await expect(page.getByTestId('fmt-svg')).toHaveCount(0);
  await expect(page.getByTestId('export-more')).toContainText('SVG');
  await page.getByTestId('export-more').click();
  await expect(page.getByTestId('fmt-dxf')).toBeVisible();
  await page.getByTestId('fmt-dxf').check();
  await expect(page.getByTestId('export-more')).toContainText('DXF');
  await page.getByTestId('export-cancel').click();
  // kept open for the next time
  await page.getByTestId('open-export').click();
  await expect(page.getByTestId('fmt-svg')).toBeVisible();
  await page.getByTestId('export-cancel').click();
  expect(errors).toEqual([]);
});

test('Guided has the same badge, and its dot on Cut agrees with it', async ({ page }) => {
  needsLevel('guided');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const nudge = page.getByTestId('tour-nudge-dismiss');
  if (await nudge.isVisible().catch(() => false)) await nudge.click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addRootPanel(d, 0, 0, 120, 80));
  });
  await pickLevel(page, 'guided');
  await expect(page.getByTestId('g-topbar')).toBeVisible();
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('step-cut-dot')).toHaveAttribute('data-warn', 'false');
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addRootPanel(d, 200, 0, d.material.sheetW + 50, 100));
  });
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('step-cut-dot')).toHaveAttribute('data-warn', 'true');
  // no way to Workshop from Guided's badge: its fix, or Show
  await page.getByTestId('ready-badge').click();
  await expect(page.getByTestId('ready-workshop')).toHaveCount(0);
});
