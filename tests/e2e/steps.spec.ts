// ONE_FRAME_PLAN.md U6: one top bar and three steps. The level as three segments where they fit, Shape · Details · Cut
// at every level, and the labelled add bar under the 3D view.
import { test, expect, type Page } from '@playwright/test';
import { QUICK_STATE, pickMaterial, needsLevel } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) => S<{ step: string; view: string; tool: string; stage: string; outcome?: string }>(page, () => {
  const s = (window as any).__cutforge.store.getState();
  return { step: s.step, view: s.view, tool: s.tool, stage: s.sculpt.stage, outcome: s.design.outcome };
});

test.use({ storageState: QUICK_STATE });

test('a board design: the level as segments, the three steps, and the add bar of each step', async ({ page }) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  await expect(page.getByTestId('mode-toggle')).toHaveAttribute('data-kind', 'segments');
  await expect(page.getByTestId('mode-quick')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('view-3d')).toHaveAttribute('aria-selected', 'true');
  // Shape: the boards' tools, each a word
  const bar = page.getByTestId('add-bar');
  await expect(bar).toBeVisible();
  for (const id of ['add-board', 'add-wall', 'add-lid', 'add-divider-tool']) await expect(bar.getByTestId(id)).toBeVisible();
  await bar.getByTestId('add-board').click();
  expect(await state(page)).toMatchObject({ tool: 'panel' });
  await expect(bar.getByTestId('add-board')).toHaveAttribute('aria-pressed', 'true');
  // pressed again: back to Select
  await bar.getByTestId('add-board').click();
  expect(await state(page)).toMatchObject({ tool: 'select' });
  // Details: the details' tools; no undo step for the step
  const past = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await page.getByTestId('step-details').click();
  expect(await state(page)).toMatchObject({ step: 'details', view: '3d' });
  for (const id of ['add-rect', 'add-rounded', 'add-circle', 'add-text', 'add-sticker', 'add-op']) await expect(bar.getByTestId(id)).toBeVisible();
  await bar.getByTestId('add-text').click();
  expect(await state(page)).toMatchObject({ tool: 'text' });
  await page.keyboard.press('Escape');
  // Cut: the plan, no add bar
  await page.getByTestId('view-2d').click();
  expect(await state(page)).toMatchObject({ step: 'cut', view: '2d' });
  await expect(page.getByTestId('add-bar')).toHaveCount(0);
  await page.getByTestId('view-3d').click();
  expect(await state(page)).toMatchObject({ step: 'shape', view: '3d' });
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(past);
  // a narrower window: the level in its menu
  await page.setViewportSize({ width: 1200, height: 850 });
  await expect(page.getByTestId('mode-toggle')).toHaveAttribute('data-kind', 'menu');
  await page.getByTestId('mode-toggle').click();
  await page.getByTestId('mode-workshop').click();
  await expect(page.getByTestId('step-tabs')).toBeVisible();
  // LEAN_LEVELS_PLAN.md: Workshop's rail holds the tools: Build · Cut, no add bar on a board design
  await expect(page.getByTestId('add-bar')).toHaveCount(0);
  await expect(page.getByTestId('step-details')).toHaveCount(0);
  await expect(page.getByTestId('tool-shapes')).toBeVisible();
  expect(errors).toEqual([]);
});

// LEAN_LEVELS_PLAN.md: Quick build's only toolbar is the bar; Details is shapes on faces that cut out or engrave
test("Quick build: no rail, Details' shapes cut out or engrave, the grow arrows rest, a key brings its step", async ({ page }) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  await expect(page.locator('nav.rail')).toHaveCount(0);
  const bar = page.getByTestId('add-bar');
  for (const id of ['add-box', 'add-board', 'add-wall', 'add-divider-tool', 'add-lid']) await expect(bar.getByTestId(id)).toBeVisible();
  // Board's card: flat or standing
  await bar.getByTestId('add-board').click();
  await page.getByTestId('pose-standing').click();
  expect(await S<string>(page, () => (window as any).__cutforge.store.getState().panelPose)).toBe('standing');
  await page.keyboard.press('Escape');
  // Details: shapes cut out, text engraves, each remembers its own
  await page.getByTestId('step-details').click();
  await bar.getByTestId('add-circle').click();
  await expect(page.getByTestId('add-op-cut')).toHaveAttribute('aria-checked', 'true');
  await bar.getByTestId('add-text').click();
  await expect(page.getByTestId('add-op-engrave')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('add-op-cut').click();
  expect(await state(page)).toMatchObject({ tool: 'text' });
  expect(await S<string>(page, () => (window as any).__cutforge.store.getState().shapeOp)).toBe('cut');
  await bar.getByTestId('add-circle').click();
  await bar.getByTestId('add-text').click();
  await expect(page.getByTestId('add-op-cut')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  // Details grows nothing: an edge picked in Build is let go on the way in
  await page.getByTestId('view-3d').click();
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const wall = s.design.order.find((id: string) => !s.design.panels[id].tray);
    s.select({ kind: 'edge', panelId: wall ?? s.design.order[1], edge: 'e2' });
  });
  await page.getByTestId('step-details').click();
  expect(await S<string | null>(page, () => (window as any).__cutforge.store.getState().selection?.kind ?? null)).toBeNull();
  // B brings Build back with the Box tool
  await page.keyboard.press('b');
  expect(await state(page)).toMatchObject({ step: 'shape', tool: 'box' });
  // H brings Details back with a hole
  await page.keyboard.press('Escape');
  await page.keyboard.press('h');
  expect(await state(page)).toMatchObject({ step: 'details', tool: 'circle' });
  // the board card has no hole, text or divider of its own
  await page.keyboard.press('Escape');
  await page.getByTestId('view-3d').click();
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const tray = Object.values(s.design.trays ?? {})[0] as any;
    s.select({ kind: 'panel', id: tray.baseId });
  });
  for (const k of ['part-cut-hole', 'part-add-text', 'part-add-divider']) await expect(page.getByTestId(k)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a shapes design: Details waits for a shape, makes it, and Shape goes back to the shapes', async ({ page }) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.getByTestId('step-details')).toBeDisabled();
  const bar = page.getByTestId('add-bar');
  for (const id of ['add-select', 'add-ruler', 'add-shape', 'add-magnet', 'make-open']) await expect(bar.getByTestId(id)).toBeVisible();
  await expect(bar.getByTestId('make-open')).toBeDisabled();
  await bar.getByTestId('add-shape').click();
  await page.getByTestId('shape-tile-box').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('step-details')).toBeEnabled();
  await expect(bar.getByTestId('make-open')).toBeEnabled();
  // Details opens the Make chooser (no silent auto-Make)
  await page.getByTestId('step-details').click();
  await expect(page.getByTestId('make-chooser')).toBeVisible();
  await page.getByTestId('make-fold').click();
  await expect.poll(async () => (await state(page)).outcome, { timeout: 30_000 }).toBe('fold');
  expect(await state(page)).toMatchObject({ step: 'details', stage: 'make' });
  await expect(bar.getByTestId('add-circle')).toBeVisible();
  // Shape: back to the shapes; Details again: the made model, without a new Make
  await page.getByTestId('view-3d').click();
  expect(await state(page)).toMatchObject({ step: 'shape', stage: 'shape' });
  const past = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await page.getByTestId('step-details').click();
  expect(await state(page)).toMatchObject({ step: 'details', stage: 'make' });
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(past);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U11: every way in lands on the same first step, each with one labelled first action
test('every way in lands on Shape in 3D, Select on, with its first action', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto('/');
  const leaveOnCut = async () => {
    await page.getByTestId('view-2d').click();
    await page.getByTestId('brand-home').click();
    await expect(page.getByTestId('material-dialog')).toBeVisible();
  };
  const onShape = async () => {
    await expect(page.getByTestId('view-3d')).toHaveAttribute('aria-selected', 'true');
    expect(await state(page)).toMatchObject({ step: 'shape', view: '3d', tool: 'select' });
  };
  // the sentence: the box, its sizes open on the card
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-sentence').click();
  await onShape();
  await expect(page.getByTestId('template-section')).toBeVisible();
  // folded by hand, it stays folded
  await page.getByTestId('settings-toggle').click();
  await expect(page.getByTestId('template-section')).toHaveCount(0);
  // blank: Draw your first board
  await leaveOnCut();
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await onShape();
  await expect(page.getByTestId('first-board')).toBeVisible();
  // shapes: Add your first shape
  await page.getByTestId('brand-home').click();
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await onShape();
  await expect(page.getByTestId('first-shape')).toBeVisible();
  expect(errors).toEqual([]);
});
