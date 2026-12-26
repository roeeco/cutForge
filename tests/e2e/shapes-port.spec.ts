// Milestone 120 (Shapes R1): the shape modeller on this branch. Start *Shapes*, place
// a box and a cylinder, make the cylinder a hole, combine them. The stage bar's *Make…* is
// greyed while there is nothing to make; with a shape it opens the ways to make it, *Fold it*
// and *Build from boards* among them.
import { test, expect, type Page } from '@playwright/test';
import { QUICK_STATE, pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const shapes = (page: Page) => S<{ kind: string; hole?: boolean }[]>(page, () => Object.values((window as any).__cutforge.store.getState().design.sculpt?.shapes ?? {}).map((s: any) => ({ kind: s.kind, hole: s.hole })));

test('shapes: a box with a cylinder hole, combined; Make waits for a shape', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('step-tabs')).toBeVisible();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  // nothing yet: Make is greyed
  await expect(page.getByTestId('make-open')).toBeDisabled();

  await page.keyboard.press('s');
  await page.getByTestId('shape-tile-box').click();
  for (const [f, v] of [['shape-w', '80'], ['shape-d', '80'], ['shape-h', '40']] as const) {
    await page.getByTestId(f).fill(v);
    await page.getByTestId(f).press('Enter');
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  await page.getByTestId('shape-tile-cylinder').click();
  await page.keyboard.press('h');
  await page.keyboard.press('Escape');
  expect((await shapes(page)).map((s) => s.kind).sort()).toEqual(['box', 'cylinder']);
  // select both and combine
  await S(page, () => {
    const st = (window as any).__cutforge.store.getState();
    const ids = st.design.sculpt.order;
    st.select({ kind: 'shape', id: ids[ids.length - 1], ids });
  });
  await page.keyboard.press('Control+g');
  const after = await shapes(page);
  expect(after.some((s) => s.kind === 'group')).toBe(true);
  expect(after.some((s) => s.kind === 'cylinder' && s.hole)).toBe(true);

  // something to make: both ways work (126, 127)
  await page.getByTestId('make-open').click();
  await expect(page.getByTestId('make-fold')).toBeEnabled();
  await expect(page.getByTestId('make-boards')).toBeEnabled();
  // one level is offered (the owner, 21 December 2026), so there is no level to switch
  await expect(page.getByTestId('mode-toggle')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U2: a side of the selected shape, clicked on the stage, is left open by Make; its card and the
// shape's card close it again
test('open a side on the shape: click its top, Open this side, Fold it leaves it open; Close on the shape’s card', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  const id: string = await S(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let sid = '';
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 70, d: 70 }, 50))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
    return sid;
  });
  await expect(page.getByTestId('toggle-faces')).toBeVisible();
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  await settle(page);
  // the top's middle, clicked in Face Edit mode: its card
  await page.getByTestId('toggle-faces').click();
  const at = await S<{ x: number; y: number }>(page, () => (window as any).__cutforge.projectSculpt(5, 50, 5));
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('face-card')).toBeVisible();
  await expect(page.getByTestId('face-card')).toContainText('Top');
  await page.getByTestId('face-open').click();
  await expect(page.getByTestId('face-card')).toHaveCount(0);
  const faces = () => S<Record<string, unknown> | null>(page, () => (window as any).__cutforge.store.getState().design.faces ?? null);
  expect(await faces()).toEqual({ [`${id}:top`]: { state: 'open' } });
  // the shape's card counts it, and lists it by name
  await expect(page.getByTestId('shape-corners-head')).toContainText('1 open side');
  await page.getByTestId('shape-corners-head').click();
  await expect(page.getByTestId('open-side')).toHaveText(/Top/);
  // Fold it: five boards, no top
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-fold').click();
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length)).toBe(5);
  await page.getByTestId('make-settings-section').getByRole('button').first().click();
  await expect(page.getByTestId('make-open-side')).toHaveText(/Top/);
  // back on the shape: Close on its card, and the Make button makes it again, closed
  await page.getByTestId('view-3d').click();
  await S(page, (sid: string) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id: sid, ids: [sid] }), id);
  await page.getByTestId('open-side-close').click();
  expect(await faces()).toBeNull();
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-fold').click();
  await expect.poll(() => S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length), { timeout: 20_000 }).toBe(6);
  expect(errors).toEqual([]);
});

// A cylinder has no corners to set, so no section for them: its open top is listed on its card all the same
test('an open top on a cylinder is listed on its card, and Close there closes it', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await S(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let sid = '';
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('cylinder', { x: 0, z: 0, w: 70, d: 70 }, 50))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
  });
  await expect(page.getByTestId('shape-card')).toBeVisible();
  await expect(page.getByTestId('open-side')).toHaveCount(0);
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  await settle(page);
  await page.getByTestId('toggle-faces').click();
  const at = await S<{ x: number; y: number }>(page, () => (window as any).__cutforge.projectSculpt(5, 50, 5));
  await page.mouse.click(at.x, at.y);
  await page.getByTestId('face-open').click();
  await expect(page.getByTestId('open-side')).toHaveText(/Top/);
  await page.getByTestId('open-side-close').click();
  await expect(page.getByTestId('open-side')).toHaveCount(0);
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.faces ?? null)).toBeNull();
});

// ONE_FRAME_PLAN.md U5: the empty workbench's one first action; a shape added while another is selected stands on it and
// follows it; Make… shows each way to make it, with a picture and one line, from a dry run that changes nothing.
// (Written for Quick build, which is hidden since 21 December 2026: easy/offered.ts OFFERED_LEVELS. A browser that saved it
// opens in the Workshop, as here.)
test.describe('the workbench', () => {
  test.use({ storageState: QUICK_STATE });
  test('Add your first shape, a shape on a shape, the ways to make it shown before one is made', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await pickMaterial(page, 'card-0.5');
    await page.getByTestId('tpl-shapes').click();
    await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
    // the Workshop's rail, though the browser saved Quick build
    for (const id of ['select', 'shapes', 'sketch']) await expect(page.getByTestId(`sculpt-tool-${id}`)).toBeVisible();
    // the card is the design's own; the stage has one first action, which opens the tiles
    await expect(page.getByTestId('sculpt-overview-title')).toHaveText('Untitled design');
    await expect(page.getByTestId('first-shape')).toBeVisible();
    await page.getByTestId('first-shape-add').click();
    await expect(page.getByTestId('shapes-card')).toBeVisible();
    await expect(page.getByTestId('first-shape')).toHaveCount(0);
    await page.getByTestId('shape-tile-box').click();
    await page.getByTestId('shape-h').fill('50');
    await page.getByTestId('shape-h').press('Enter');
    // the box still selected: Shapes, a cylinder; it stands in the middle of the box's top
    await page.getByTestId('sculpt-tool-shapes').click();
    await page.getByTestId('shape-tile-cylinder').click();
    const pair = () =>
      S<{ base: any; top: any }>(page, () => {
        const sc = (window as any).__cutforge.store.getState().design.sculpt;
        const [a, b] = sc.order.map((id: string) => sc.shapes[id]);
        return { base: a, top: b };
      });
    const p = await pair();
    expect(p.top.kind).toBe('cylinder');
    expect(p.top.on).toBe(p.base.id);
    expect(p.top.at).toEqual([p.base.at[0], 50, p.base.at[2]]);
    // the box made taller: the cylinder goes up with it
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id, ids: [id] }), p.base.id);
    await page.getByTestId('shape-h').fill('70');
    await page.getByTestId('shape-h').press('Enter');
    expect((await pair()).top.at[1]).toBe(70);
    // Make…: what each way makes, shown without a change to the design
    const past = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
    await page.keyboard.press('Escape');
    await page.getByTestId('make-open').click();
    await expect(page.getByTestId('make-outcomes')).toBeVisible();
    await expect(page.getByTestId('make-outcome-line-fold')).toHaveText(/^\d+ pieces? · card$/, { timeout: 20_000 });
    await expect(page.getByTestId('make-outcome-line-boards')).toHaveText(/^\d+ boards · plywood$/, { timeout: 20_000 });
    await expect(page.getByTestId('make-fold').locator('img')).toBeVisible();
    await expect(page.getByTestId('make-boards').locator('img')).toBeVisible();
    // card folds as it is; boards say which material they change to
    await expect(page.getByTestId('make-fold-switch')).toHaveCount(0);
    await expect(page.getByTestId('make-boards-switch')).toHaveText(/^in Plywood 3 mm$/);
    expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(past);
    expect(await S<string | null>(page, () => (window as any).__cutforge.store.getState().design.outcome ?? null)).toBe(null);
    // a press makes it: Fold it
    await page.getByTestId('make-fold').click();
    await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
    expect(await S<string>(page, () => (window as any).__cutforge.store.getState().design.outcome)).toBe('fold');
    expect(errors).toEqual([]);
  });
});

test('S1, S3: a starter on the empty stage is one group of plain shapes, selected; the quarter turn and Select all on the card', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await expect(page.getByTestId('starters')).toBeVisible();
  await page.getByTestId('starter-dog').click();
  await expect(page.getByTestId('first-shape')).toHaveCount(0);
  const got = await S<{ order: { name: string; kids: string[] }[]; sel: string[] }>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const sc = s.design.sculpt;
    return { order: sc.order.map((id: string) => ({ name: sc.shapes[id].name, kids: sc.shapes[id].children.map((k: string) => sc.shapes[k].kind) })), sel: s.selection?.ids ?? [] };
  });
  expect(got.order).toHaveLength(1);
  expect(got.order[0].name).toBe('Dog');
  expect(got.order[0].kids).toEqual(['box', 'box', 'box', 'box', 'box', 'sphere']);
  expect(got.sel).toHaveLength(1);
  // the only shape: no *Combine with another shape* on the card, and the hint does not name it
  await expect(page.getByTestId('shape-partner')).toHaveCount(0);
  await expect(page.getByTestId('sculpt-hint')).toHaveText('Drag an arrow or the square to move it.');
  // Turn: three quarter turns
  await page.getByTestId('xform-turn').click();
  await expect(page.getByTestId('shape-quarter')).toBeVisible();
  await page.getByTestId('shape-quarter-y').click();
  const q = await S<number[]>(page, () => {
    const sc = (window as any).__cutforge.store.getState().design.sculpt;
    return sc.shapes[sc.order[0]].q;
  });
  expect(Math.abs(q[1])).toBeCloseTo(Math.SQRT1_2, 3);
  // nothing selected: with one shape there is nothing for *Select all*; with a second, it picks both
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  await expect(page.getByTestId('select-all')).toHaveCount(0);
  await page.getByTestId('sculpt-tool-shapes').click();
  await page.getByTestId('shape-tile-box').click();
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  await page.getByTestId('select-all').click();
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().selection?.ids.length ?? 0)).toBe(2);
  expect(errors).toEqual([]);
});
