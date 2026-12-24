import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { pickMaterial } from './util';

// NESTING_PLAN.md N6: what is left of a sheet is cut to rectangles, kept, and cut from again.
const S = <T,>(page: Page, fn: (a: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function tray(page: Page, q: number) {
  await page.goto('/');
  await pickMaterial(page, 'corr-1.6');
  await page.getByTestId('start-go').click();
  await S(page, (n: number) => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => {
      const b = ops.addRootPanel(d, 0, 0, 120, 90);
      ops.addTray(d, b, 50);
      d.pieces[b].quantity = n;
    });
  }, q);
  await page.getByTestId('view-2d').click();
}
async function download(page: Page): Promise<string> {
  await page.getByTestId('open-export').first().click();
  const [f] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-go').click()]);
  return readFileSync((await f.path())!, 'utf8');
}

test('leftovers: cut to rectangles on their own layer, kept in the list, and the next design is cut from one', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await tray(page, 1);
  await expect(page.getByTestId('leftover')).toHaveCount(0);
  await page.getByTestId('leftovers').click();
  await page.getByTestId('cut-leftovers').check();
  await expect(page.getByTestId('leftover').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('left-panel.png') });
  const sizes = await page.getByTestId('leftover').evaluateAll((els) => els.map((e) => e.getAttribute('data-size')));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('left-pop')).toHaveCount(0);
  await page.getByTestId('open-export').first().click();
  await expect(page.getByTestId('export-left-note')).toContainText(sizes[0]!);
  await page.screenshot({ path: test.info().outputPath('left-export.png') });
  await page.getByTestId('export-cancel').click();
  const svg = await download(page);
  expect(svg).toContain('id="LEFTOVER"');
  // downloaded again: the same leftovers, counted once
  await download(page);
  await page.getByTestId('leftovers').click();
  await expect(page.getByTestId('left-row')).toHaveCount(sizes.length);

  // the next design: a bigger set, cut from the first leftover before a whole sheet
  await S(page, () => {
    const { store } = (window as any).__cutforge;
    const d = structuredClone(store.getState().design);
    d.pieces[d.order[0]].quantity = 6;
    store.getState().replaceDesign({ ...d, id: 'second', name: 'Second' });
  });
  await page.getByTestId('view-2d').click();
  await page.getByTestId('leftovers').click();
  await page.getByTestId('left-use').first().check();
  await expect(page.getByTestId('yield')).toContainText('1 leftover');
  await page.screenshot({ path: test.info().outputPath('left-used.png') });
  // every row's buttons are inside the panel
  const pop = (await page.getByTestId('left-pop').boundingBox())!, x = (await page.getByTestId('left-remove').first().boundingBox())!;
  expect(x.x + x.width).toBeLessThanOrEqual(pop.x + pop.width);
  await page.keyboard.press('Escape');
  const next = await download(page);
  expect(next).toContain('id="CUT"');
  await page.getByTestId('leftovers').click();
  await expect(page.locator('.left-list li.used')).toHaveCount(1);
  await page.getByTestId('left-back').click();
  await expect(page.locator('.left-list li.used')).toHaveCount(0);
  // one added by its size, and removed
  const rows = await page.getByTestId('left-row').count();
  await page.getByTestId('left-add').click();
  await expect(page.getByTestId('left-row')).toHaveCount(rows + 1);
  await page.getByTestId('left-remove').last().click();
  await expect(page.getByTestId('left-row')).toHaveCount(rows);
  expect(errors).toEqual([]);
});

test('a piece dragged from a leftover to a whole sheet of another height lands where it is dropped (he)', async ({ page }) => {
  await tray(page, 2);
  await S(page, () => {
    const { store } = (window as any).__cutforge;
    store.getState().setLang('he');
    store.getState().apply((d: any) => void (d.leftovers = [{ id: 'l', board: 'corrugated-1.6', w: 300, h: 240 }]));
  });
  const at = () => S<any[]>(page, () => Object.values((window as any).__cutforge.store.getState().design.placements));
  await expect(page.getByTestId('yield')).toContainText('שארית');
  const piece = page.locator('path.piece').first();
  await page.waitForTimeout(300);
  const b = (await piece.boundingBox())!, sheet = (await page.locator('[data-sheet="corr-1.6#1"] rect.sheet').boundingBox())!;
  // held by its front wall: the card in the corner lies over the middle of it
  const low = b.height * 0.35;
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 + low }, to = { x: sheet.x + sheet.width * 0.7, y: sheet.y + sheet.height * 0.6 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await page.mouse.up();
  const put = (await at()).find((p) => p.manual && !p.nested);
  expect(put.sheet).toBe(1);
  const boxes = await page.locator('path.piece').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })));
  expect(Math.min(...boxes.map((q) => Math.hypot(q.x - to.x, q.y + low - to.y)))).toBeLessThan(4);
  await page.getByTestId('leftovers').click();
  await page.getByTestId('cut-leftovers').check();
  await page.screenshot({ path: test.info().outputPath('left-he.png') });
});
