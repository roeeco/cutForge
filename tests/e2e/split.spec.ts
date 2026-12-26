// milestone 69 (PACKAGING_PLAN.md §9): splitting a net, nesting, the yield report.
import { test, expect, type Page } from '@playwright/test';
import { answerDialog, pickMaterial, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));

async function classSet(page: Page, w: number, h: number, ht: number, q: number) {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  return S<string>(
    page,
    ([w, h, ht, q]: number[]) => {
      const { store, ops } = (window as any).__cutforge;
      let base = '';
      store.getState().apply((d: any) => {
        // the sheet these nets are too big for (688 × 488 is the default since 24 December 2026)
        d.material = { ...d.material, sheetW: 500, sheetH: 300 };
        base = ops.addRootPanel(d, 0, 0, w, h);
        ops.addTray(d, base, ht);
        d.pieces[base].quantity = q;
      });
      return base;
    },
    [w, h, ht, q],
  );
}

test('a class set of card trays is nested without asking; Use less board offers the walls cut off, and saves a sheet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // four fit one sheet by their real shapes (as boxes they took two); nothing is saved in the design, nothing to press
  const base = await classSet(page, 60, 60, 50, 4);
  await page.getByTestId('view-2d').click();
  const y = page.getByTestId('yield');
  await expect(y).toHaveAttribute('data-sheets', '1');
  expect((await design(page)).placements).toEqual({});
  await page.screenshot({ path: test.info().outputPath('nested.png') });
  // six take two, or one with their walls cut off
  await S(page, (id: string) => (window as any).__cutforge.store.getState().apply((d: any) => void (d.pieces[id].quantity = 6)), base);
  await expect(y).toHaveAttribute('data-pieces', '6');
  await expect(y).toHaveAttribute('data-sheets', '2');
  await page.getByTestId('use-less').click();
  await expect(page.getByTestId('less-text')).toContainText('Now 2 sheets. Can be 1 sheet');
  await expect(page.getByTestId('less-text')).toContainText('18 pieces, not 6.');
  await page.screenshot({ path: test.info().outputPath('use-less.png') });
  await page.getByTestId('less-apply').click();
  await expect(y).toHaveAttribute('data-sheets', '1');
  expect(Object.values((await design(page)).connections).some((c: any) => c.cut === 'cut' && c.split)).toBe(true);
  // one undo step brings the whole nets back
  await page.keyboard.press('Control+z');
  await expect(y).toHaveAttribute('data-sheets', '2');
  await page.keyboard.press('Control+y');
  await expect(y).toHaveAttribute('data-sheets', '1');
  expect(errors).toEqual([]);
});

test('a large set is nested in the background; a piece moved by hand stays, the others too; Repack nests them all again', async ({ page }) => {
  const errors: string[] = [], workers: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('worker', (w) => workers.push(w.url()));
  await classSet(page, 60, 60, 50, 20);
  await page.getByTestId('view-2d').click();
  const y = page.getByTestId('yield');
  await expect(y).toHaveAttribute('data-ready', 'true');
  expect(workers.some((u) => u.includes('nest.worker'))).toBe(true);
  const nested = Number(await y.getAttribute('data-sheets'));
  const paths = () => page.locator('path.piece').evaluateAll((els) => els.map((e) => { const b = (e as SVGGraphicsElement).getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y)].join(); }));
  await expect(page.locator('path.piece')).toHaveCount(20);
  await page.getByTestId('fit-view').click();
  await page.screenshot({ path: test.info().outputPath('large-set.png') });
  const before = await paths();
  // the last sheet's piece, dropped beyond it on a sheet of its own: only it has moved
  const last = before.map((v, i) => ({ i, x: Number(v.split(',')[0]) })).sort((a, b) => b.x - a.x)[0].i;
  const b = (await page.locator('path.piece').nth(last).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 12, b.y + b.height / 2 + 25, { steps: 6 });
  await page.mouse.up();
  await expect(y).toHaveAttribute('data-ready', 'true');
  const hand = Object.values((await design(page)).placements).filter((p: any) => p.manual && !p.nested);
  expect(hand).toHaveLength(1);
  const after = await paths();
  const still = before.filter((v, i) => v === after[i]).length;
  expect(still).toBeGreaterThanOrEqual(17);
  await page.screenshot({ path: test.info().outputPath('moved-by-hand.png') });
  await page.getByTestId('repack').click();
  await answerDialog(page);
  await expect(y).toHaveAttribute('data-sheets', String(nested));
  await expect.poll(paths).toEqual(before);
  expect((await design(page)).placements).toEqual({});
  // the file has as many sheets as the plan
  await page.getByTestId('open-export').click();
  await expect(page.getByTestId('export-dialog')).toContainText(`${nested} sheets, 20 pieces`);
  expect(errors).toEqual([]);
});

test('a tray too tall for its sheet is cut so it fits; a fold pinned Keep whole moves the cut; the wall card says why it is cut', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // its net (319 × 299) is taller than the sheet inside its margin; a crease takes no strip (the overhaul of 19 November)
  await classSet(page, 200, 180, 60, 1);
  const d = await design(page);
  const cut = Object.values(d.connections).find((c: any) => c.autoCut) as any;
  expect(cut).toBeTruthy();
  await S(page, (id: string) => (window as any).__cutforge.store.getState().set({ selection: { kind: 'panel', id } }), cut.b.panelId);
  await unfold(page, 'angles-head');
  await expect(page.getByTestId('cut-choice')).toBeVisible();
  await expect(page.getByTestId('cut-note')).toContainText('fits its sheet');
  await page.getByTestId('cut-keep').click();
  const after = await design(page);
  expect(after.connections[cut.id].split).toBeUndefined();
  expect(Object.values(after.connections).some((c: any) => c.autoCut && c.split)).toBe(true);
  expect(errors).toEqual([]);
});
