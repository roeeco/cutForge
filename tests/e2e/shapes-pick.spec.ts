// SHAPES_STUDIO_PLAN.md P1–P4: two shapes picked with plain clicks (no key held), a cut previewed on the Combine card and
// made with Apply (EDITOR_CLARITY_PLAN.md), and a lone hole told what to cut.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function boxAndCylinder(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  const ids = await S<Promise<string[]>>(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let a = '', c = '';
    st.apply((d: any) => void ((a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 120, d: 80 }, 70))), (c = addShape(d, primitiveShape('cylinder', { x: 30, z: 0, w: 50, d: 50 }, 110)))));
    st.select(null);
    return [a, c];
  });
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  await settle(page);
  return ids as [string, string];
}
const at = (page: Page, x: number, y: number, z: number) => S<{ x: number; y: number }>(page, (p: number[]) => (window as any).__cutforge.projectSculpt(p[0], p[1], p[2]), [x, y, z]);
const sculpt = (page: Page) => S<{ order: string[]; holes: string[] }>(page, () => {
  const sc = (window as any).__cutforge.store.getState().design.sculpt;
  return { order: sc.order, holes: Object.values(sc.shapes).filter((s: any) => s.hole).map((s: any) => s.id) };
});

test('two shapes with plain clicks, a cut previewed, then made with Apply', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [box, cyl] = await boxAndCylinder(page);
  // the box's front, clicked: its card, Solid on
  const front = await at(page, -30, 35, 40);
  await page.mouse.click(front.x, front.y);
  await expect(page.getByTestId('shape-card')).toBeVisible();
  await expect(page.getByTestId('shape-solid')).toHaveAttribute('aria-checked', 'true');
  // Combine with another shape, then a plain click on the cylinder's top
  await page.getByTestId('shape-partner').click();
  await expect(page.getByTestId('sculpt-hint')).toContainText('Box 1');
  const top = await at(page, 30, 110, 0);
  await page.mouse.click(top.x, top.y);
  await expect(page.getByTestId('shapes-multi')).toBeVisible();
  await expect(page.getByTestId('sel-item-0')).toContainText('Box 1');
  await expect(page.getByTestId('sel-item-1')).toContainText('Cylinder 1');
  // Combine: a choice only previews what it does
  const preview = () => S<string[] | null>(page, () => (window as any).__cutforge.store.getState().sculpt.previewHole);
  await page.getByTestId('multi-open-combine').click();
  await page.getByTestId('multi-cut-1').click();
  await expect.poll(preview).toEqual([box]);
  await page.getByTestId('multi-join').click();
  await expect.poll(preview).toBeNull();
  await expect(page.getByTestId('multi-cut-0')).toHaveText('Cut Cylinder 1 out of Box 1');
  await page.getByTestId('multi-cut-0').click();
  await expect(page.getByTestId('multi-cut-0')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(preview).toEqual([cyl]);
  expect(await sculpt(page)).toEqual({ order: [box, cyl], holes: [] });
  await page.getByTestId('combine-apply').click();
  const after = await sculpt(page);
  expect(after.order.length).toBe(1);
  expect(after.holes).toEqual([cyl]);
  await expect(page.getByTestId('shape-card')).toBeVisible();
  expect(await S(page, () => (window as any).__cutforge.store.getState().sculpt.previewHole)).toBeNull();
  expect(errors).toEqual([]);
});

test('the list: a shape made a hole, or left out of the selection; Esc stops a pick', async ({ page }) => {
  const [box, cyl] = await boxAndCylinder(page);
  await S(page, (ids: string[]) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id: ids[1], ids }), [box, cyl]);
  await page.getByTestId('sel-hole-1').click();
  expect((await sculpt(page)).holes).toEqual([cyl]);
  await page.getByTestId('sel-drop-0').click();
  await expect(page.getByTestId('shape-card')).toBeVisible();
  // the cylinder alone is a hole that cuts nothing: Choose what it cuts, then Esc
  await expect(page.getByTestId('hole-pick-target')).toBeVisible();
  await page.getByTestId('hole-pick-target').click();
  await expect(page.getByTestId('sculpt-hint')).toContainText('should cut');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sculpt-hint')).not.toContainText('should cut');
  await expect(page.getByTestId('shape-card')).toBeVisible();
  // and again, then the box's front: cut at once
  await page.getByTestId('hole-pick-target').click();
  const front = await at(page, -30, 35, 40);
  await page.mouse.click(front.x, front.y);
  const after = await sculpt(page);
  expect(after.order.length).toBe(1);
  expect(after.holes).toEqual([cyl]);
});

// The owner, 23 December 2026: Solid or Hole is on a shape's card once it is made; a new shape's is in the tool's menu.
test('Solid or Hole: the tool’s menu for a new shape, the card for a made one or several, not beside the rail', async ({ page }) => {
  const [box, cyl] = await boxAndCylinder(page);
  const card = page.getByTestId('sculpt-card');
  await page.getByTestId('sculpt-tool-shapes').click();
  await expect(page.getByTestId('tool-fly').getByTestId('next-hole')).toBeVisible();
  await expect(page.getByTestId('shape-solid-hole')).toHaveCount(0);
  await page.getByTestId('sculpt-tool-select').click();
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id, ids: [id] }), cyl);
  await expect(page.getByTestId('select-strip').getByTestId('xform-mode')).toBeVisible();
  await expect(page.getByTestId('select-strip').getByRole('radio')).toHaveCount(3);
  await card.getByTestId('shape-hole').click();
  await expect(card.getByTestId('shape-hole')).toHaveAttribute('aria-checked', 'true');
  expect((await sculpt(page)).holes).toEqual([cyl]);
  // several: neither is on while they differ, and one press makes them all the same, one step back
  await S(page, (ids: string[]) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id: ids[1], ids }), [box, cyl]);
  await expect(card.getByTestId('shape-solid')).toHaveAttribute('aria-checked', 'false');
  await expect(card.getByTestId('shape-hole')).toHaveAttribute('aria-checked', 'false');
  await card.getByTestId('shape-solid').click();
  expect((await sculpt(page)).holes).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await sculpt(page)).holes).toEqual([cyl]);
});
