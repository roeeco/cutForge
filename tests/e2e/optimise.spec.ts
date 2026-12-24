// *Optimise* (OPTIMISE_PLAN.md): a box started from blank, its second dieline used, followed through an edit in
// 3D and edits its form cannot hold, downloaded, and given back for the original.
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { pickMaterial, unfold } from './util';

test.setTimeout(60_000);
test.use({ actionTimeout: 10_000 });
const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const built = (page: Page) => S<string>(page, () => JSON.stringify({ ...(window as any).__cutforge.store.getState().design, dieline: undefined }));

/** A blank card box (120 × 80 mm) with a window in its front wall; returns its base, its front wall and the window. */
async function box(page: Page, [w, dd, h] = [120, 80, 40]) {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  return S<{ base: string; wall: string; window: string }>(page, ([w, dd, h]) => {
    const { store, ops } = (window as any).__cutforge;
    let base = '';
    store.getState().apply((d: any) => {
      base = ops.addRootPanel(d, 0, 0, w, dd);
      ops.addTray(d, base, h);
    });
    const d = store.getState().design;
    const wall = (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === base && c.a.edge === 'e0').b.panelId;
    store.getState().apply((x: any) => void ops.addDetail(x, wall, 'rect', 'cut', 50, 20, 30, 14));
    return { base, wall, window: store.getState().design.panels[wall].details[0].id };
  }, [w, dd, h]);
}
async function download(page: Page): Promise<string> {
  const dl = page.waitForEvent('download');
  await page.getByTestId('open-export').click();
  await page.getByTestId('export-go').click();
  return readFileSync((await (await dl).path())!, 'utf8');
}

test('the optimised dieline: used, followed through edits, downloaded, and given back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { base, wall, window: win } = await box(page);
  const original = await download(page);
  const was = await built(page);

  // from the box's card: both dielines, the bottom's choice, then Use
  await S(page, (id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), base);
  await page.getByTestId('optimise').click();
  const dialog = page.getByTestId('optimise-dialog');
  await expect(dialog).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('optimise-original')).toContainText('4 glue flaps');
  await expect(page.getByTestId('optimise-optimised')).toContainText('1 glue flap · 1 part · 1 sheet');
  await page.getByTestId('optimise-bottom-snap').click();
  await expect(page.getByTestId('optimise-notes')).toContainText('locks without glue');
  await page.getByTestId('optimise-bottom-slotted').click();
  await page.getByTestId('optimise-use').click();
  await expect(dialog).toHaveCount(0);

  // the 3D design is as it was, and a mark says which dieline is cut
  expect(await built(page)).toBe(was);
  await page.getByTestId('dieline-mark').click();
  const plan = page.getByTestId('optimised-plan');
  await expect(plan).toHaveAttribute('data-pieces', '1');
  await expect(page.getByTestId('cut-dieline')).toHaveAttribute('data-use', 'optimised');
  const optimised = await download(page);
  expect(optimised).not.toBe(original);

  // clicking a board, a window or the bottom's flaps picks the design's own
  const picked = () => S<any>(page, () => (window as any).__cutforge.store.getState().selection);
  await plan.locator(`[data-from="${wall}"]`).click({ position: { x: 8, y: 8 } });
  expect(await picked()).toMatchObject({ kind: 'panel', id: wall });
  await page.getByTestId(`opt-shape-${win}`).click({ force: true });
  expect(await picked()).toMatchObject({ kind: 'detail', id: win });
  await page.screenshot({ path: test.info().outputPath('optimised-plan.png') });

  // an edit in 3D: the dieline follows
  await page.getByTestId('view-3d').click();
  await S(page, (id) => (window as any).__cutforge.store.getState().apply((d: any) => void (d.panels[id].details[0].cx += 10)), wall);
  const moved = await download(page);
  expect(moved).not.toBe(optimised);

  // a size too long for a strip, on which glue flaps gain nothing: the original is cut, and says why; undo brings the strip back
  await S(page, (id) => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.setPanelSize(d, id, 230, 200));
  }, base);
  await page.getByTestId('view-2d').click();
  await expect(plan).toHaveCount(0);
  await expect(page.getByTestId('dieline-switch-why')).toContainText('does not fit one sheet');
  await page.keyboard.press('Control+z');
  await expect(plan).toHaveAttribute('data-pieces', '1');
  await expect(page.getByTestId('dieline-switch-why')).toHaveCount(0);
  expect(await download(page)).toBe(moved);

  // rounded folds, which no form can hold: the original is cut, and says why
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => (Object.values(d.connections) as any[]).filter((c) => c.grown).forEach((c) => ops.setConnection(d, c.id, { radius: 12 })));
  });
  await expect(plan).toHaveCount(0);
  await expect(page.getByTestId('dieline-switch-why')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(plan).toBeVisible();
  expect(await download(page)).toBe(moved);

  // back to the original: with the window where it was, the file of the start
  await page.getByTestId('dieline-switch-original').click();
  await expect(plan).toHaveCount(0);
  await expect(page.getByTestId('cut-dieline')).toHaveAttribute('data-use', 'original');
  await S(page, (id) => (window as any).__cutforge.store.getState().apply((d: any) => void (d.panels[id].details[0].cx -= 10)), wall);
  expect(await download(page)).toBe(original);
  expect(errors).toEqual([]);
});

test('a box with a divider is a strip too, and the divider stands in slots through its bottom', async ({ page }) => {
  const { base } = await box(page);
  await S(page, (id) => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => void ops.addDividerLine(d, id, { x: 60, y: 0 }, { x: 60, y: d.panels[id].h }, 30));
    store.getState().select({ kind: 'panel', id });
  }, base);
  await page.getByTestId('optimise').click();
  await expect(page.getByTestId('optimise-original')).toContainText('7 glue flaps · 2 parts');
  await expect(page.getByTestId('optimise-optimised')).toContainText('3 glue flaps · 2 parts');
  await expect(page.getByTestId('optimise-slotted')).toContainText('1 divider stands in slots');
  await expect(page.getByTestId('optimise-bottom')).toBeVisible();
  // the other form: its bottom in one piece, every edge that is no fold with its glue flap
  await page.getByTestId('optimise-form-net').click();
  await expect(page.getByTestId('optimise-optimised')).toContainText('6 glue flaps · 2 parts');
  await expect(page.getByTestId('optimise-bottom')).toHaveCount(0);
  await page.getByTestId('optimise-form-strip').click();
  await page.screenshot({ path: test.info().outputPath('optimise-divider.png') });
});

test('walls raised one by one, each its own height, are a strip that keeps them so', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'corr-1.6');
  await page.getByTestId('start-go').click();
  // the owner's box: 679 mm long as a strip, on 678 mm
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => {
      const b = ops.addRootPanel(d, 0, 0, 192, 133);
      for (const [e, height] of [[2, 40], [3, 78], [0, 78], [1, 40]]) ops.growPanel(d, b, e, { height, angle: 90, dir: 'up', kind: 'fold' });
      ops.autoConnect(d);
    });
  });
  const was = await built(page);
  await S(page, () => (window as any).__cutforge.store.getState().set({ optimiseOpen: true }));
  await expect(page.getByTestId('optimise-original')).toContainText('4 glue flaps · 1 part');
  await expect(page.getByTestId('optimise-optimised')).toContainText('1 glue flap · 1 part · 1 sheet');
  await expect(page.locator('[data-testid="optimise-folded"] canvas')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('uneven-walls.png') });
  await page.getByTestId('optimise-use').click();
  expect(await built(page)).toBe(was);
  await page.getByTestId('dieline-mark').click();
  await expect(page.getByTestId('optimised-plan')).toHaveAttribute('data-pieces', '1');
});

test('a design it cannot help says why', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    let b = '';
    store.getState().apply((d: any) => void (b = ops.addRootPanel(d, 0, 0, 120, 80)));
    store.getState().select({ kind: 'panel', id: b });
  });
  await S(page, () => (window as any).__cutforge.store.getState().set({ optimiseOpen: true }));
  await expect(page.getByTestId('optimise-dialog')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('optimise-why')).toContainText('folded walls');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('optimise-dialog')).toHaveCount(0);
});

test('nothing is offered for plywood', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    let b = '';
    store.getState().apply((d: any) => {
      b = ops.addRootPanel(d, 0, 0, 120, 80);
      ops.addTray(d, b, 40);
    });
    store.getState().select({ kind: 'panel', id: b });
  });
  await expect(page.getByTestId('panel-kicker')).toBeVisible();
  await expect(page.getByTestId('optimise')).toHaveCount(0);
});

test('Stronger: longer flaps with their price, on the dieline as it is, switched off one by one; a better form offered after an edit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // (tall enough for both forms to be worth having)
  const { base } = await box(page, [90, 90, 90]);
  const was = await built(page);
  await S(page, (id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), base);
  await page.getByTestId('optimise-stronger').click();
  await expect(page.getByTestId('optimise-form-own')).toHaveClass(/on/);
  // the same flaps and parts, longer
  await expect(page.getByTestId('optimise-optimised')).toContainText('4 glue flaps · 1 part · 1 sheet');
  await expect(page.getByTestId('stronger')).toContainText(/Longer flaps \+\d+ cm²/);
  await expect(page.getByTestId('stronger-area')).toContainText('times the glued area');
  await expect(page.getByTestId('stronger-flaps')).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('stronger.png') });
  // on the strip, its bottom may overlap too, and each can be left out
  await page.getByTestId('optimise-form-strip').click();
  await expect(page.getByTestId('stronger')).toContainText(/Overlapping bottom \+\d+ cm²/);
  await page.getByTestId('stronger-overlap').uncheck();
  await page.getByTestId('optimise-form-net').click();
  await expect(page.getByTestId('stronger-overlap')).toHaveCount(0);
  await page.getByTestId('optimise-use').click();
  expect(await built(page)).toBe(was);
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.dieline)).toEqual({ form: 'net', strong: ['flaps'], over: ['strip'], use: 'optimised' });
  await page.getByTestId('dieline-mark').click();
  await expect(page.getByTestId('optimised-plan')).toHaveAttribute('data-pieces', '1');
  // the strip was passed over, so it is not offered; chosen where it could not be had, it is once it can
  await S(page, () => (window as any).__cutforge.store.getState().setDieline({ form: 'net', use: 'optimised' }));
  await expect(page.getByTestId('dieline-better')).toContainText('FEFCO strip would now take 1 glue flap');
  await page.getByTestId('dieline-better-use').click();
  await expect(page.getByTestId('dieline-better')).toHaveCount(0);
  await expect(page.getByTestId('dieline-switch')).toContainText('1 glue flap');
  expect(errors).toEqual([]);
});

test('a loose lid: a hinged one is offered as an edit of the design, and undo takes it back', async ({ page }) => {
  const { base } = await box(page);
  await S(page, (id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), base);
  await unfold(page, 'lid-head');
  await page.getByTestId('lid-liftoff').click();
  const was = await built(page);
  await S(page, () => (window as any).__cutforge.store.getState().set({ optimiseOpen: true }));
  await expect(page.getByTestId('optimise-optimised')).toContainText('2 parts');
  await expect(page.getByTestId('lid-offer')).toContainText('1 part');
  await page.screenshot({ path: test.info().outputPath('lid-offer.png') });
  await page.getByTestId('lid-offer-go').click();
  await expect(page.getByTestId('optimise-optimised')).toContainText('1 glue flap · 1 part');
  await expect(page.getByTestId('lid-offer')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await built(page)).not.toBe(was);
  await page.keyboard.press('Control+z');
  expect(await built(page)).toBe(was);
});
