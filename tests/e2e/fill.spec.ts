// NESTING_PLAN.md N4: *Fill the sheet* in the cut plan.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

/** A card tray, `lid` sets a second, smaller one beside it, and the cut plan open. */
async function trays(page: Page, size: number[], lid?: number[], lang = 'en') {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  await S(
    page,
    ({ size, lid, lang }: any) => {
      const { store, ops } = (window as any).__cutforge;
      store.getState().setLang(lang);
      store.getState().apply((d: any) => {
        for (const [i, s] of [size, lid].entries()) if (s) ops.addTray(d, ops.addRootPanel(d, i * 300, 0, s[0], s[1]), s[2]);
      });
    },
    { size, lid, lang },
  );
  await page.getByTestId('view-2d').click();
}

test('fills the sheet with copies in one step; undo brings the one back; full says so', async ({ page }) => {
  const errors: string[] = [], workers: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('worker', (w) => workers.push(w.url()));
  await trays(page, [60, 60, 50]);
  const y = page.getByTestId('yield');
  await expect(y).toHaveAttribute('data-pieces', '1');
  await page.getByTestId('yield-fill').click();
  const text = page.getByTestId('fill-text');
  await expect(text).toContainText(/Room for \d+ more: \d+ copies, not 1\. Still 1 sheet, \d+% used\./);
  expect(workers.length).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('fill-ask.png') });
  const n = (await text.getAttribute('data-sets'))!, pct = (await text.textContent())!.match(/(\d+)% used/)![1];
  await page.getByTestId('fill-apply').click();
  await expect(page.getByTestId('fill-pop')).toHaveCount(0);
  await expect(y).toHaveAttribute('data-pieces', n);
  await expect(y).toHaveAttribute('data-sheets', '1');
  await expect(y).toHaveAttribute('data-ready', 'true');
  await expect(y).toContainText(`${pct}% used`);
  await expect(page.locator('path.piece')).toHaveCount(Number(n));
  // nothing is pinned: the pieces are laid by the nester
  expect(await S(page, () => Object.keys((window as any).__cutforge.store.getState().design.placements))).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('filled.png') });
  await page.getByTestId('yield-fill').click();
  await expect(text).toHaveText('Full: one more copy would take another sheet.');
  await page.getByTestId('fill-close').click();
  await page.keyboard.press('Control+z');
  await expect(y).toHaveAttribute('data-pieces', '1');
  expect(errors).toEqual([]);
});

test('fills by whole sets, asked in Hebrew on a small screen; an edit puts the answer away', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await trays(page, [60, 40, 15], [30, 30, 10], 'he');
  const y = page.getByTestId('yield');
  await expect(y).toHaveAttribute('data-pieces', '2');
  await page.getByTestId('yield-fill').click();
  const text = page.getByTestId('fill-text');
  await expect(text).toContainText('סטים של 2 חלקים');
  const bar = (await y.boundingBox())!, pop = (await page.getByTestId('fill-pop').boundingBox())!;
  for (const b of [bar, pop]) expect(b.x >= 0 && b.x + b.width <= 1024).toBe(true);
  await page.screenshot({ path: test.info().outputPath('fill-he.png') });
  const n = Number(await text.getAttribute('data-sets'));
  expect(n).toBeGreaterThan(3);
  await S(page, () => (window as any).__cutforge.store.getState().apply((d: any) => void (d.sheetSpacing = 4)));
  await expect(page.getByTestId('fill-pop')).toHaveCount(0);
  await page.getByTestId('yield-fill').click();
  await page.getByTestId('fill-apply').click();
  await expect(y).toHaveAttribute('data-sheets', '1');
  const q = await S<number[]>(page, () => Object.values((window as any).__cutforge.store.getState().design.pieces).map((p: any) => p.quantity).filter((n: number) => n > 1));
  // (the walls folded from each base have a setting of their own, which nothing is cut by)
  expect(q).toHaveLength(2);
  expect(q[0]).toBe(q[1]);
  await expect(y).toHaveAttribute('data-pieces', String(2 * q[0]));
});

test('hundreds of small tags: the page goes on while it looks, and it can be stopped', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addRootPanel(d, 0, 0, 30, 20));
  });
  await page.getByTestId('view-2d').click();
  // a worker that never answers: it is looking until stopped
  await S(page, () => void ((window as any).__W = window.Worker, (window as any).Worker = class { postMessage() {} terminate() { (window as any).__stopped = true; } }));
  await page.getByTestId('yield-fill').click();
  await expect(page.getByTestId('fill-looking')).toBeVisible();
  await page.getByTestId('fill-stop').click();
  await expect(page.getByTestId('fill-pop')).toHaveCount(0);
  expect(await S(page, () => (window as any).__stopped)).toBe(true);
  await S(page, () => void (window.Worker = (window as any).__W));
  await page.getByTestId('yield-fill').click();
  await page.getByTestId('fill-apply').click();
  const y = page.getByTestId('yield');
  // (one sheet before the fill too: the pieces say when it is laid out again)
  await expect.poll(async () => Number(await y.getAttribute('data-pieces'))).toBeGreaterThan(150);
  await expect(y).toHaveAttribute('data-sheets', '1');
  await page.screenshot({ path: test.info().outputPath('tags.png') });
});
