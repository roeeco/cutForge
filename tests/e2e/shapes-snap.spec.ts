// SHAPES_STUDIO_PLAN.md P5–P7: a move snaps flush to another shape's side and says so; a shape dragged from the
// library snaps to the middle of a top; with the magnet on, it lands on a side, turned to it.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function twoBoxes(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  const ids = await S<Promise<string[]>>(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let a = '', b = '';
    st.apply((d: any) => void ((a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 40))), (b = addShape(d, primitiveShape('box', { x: 110, z: 0, w: 70, d: 70 }, 60)))));
    st.select(null);
    return [a, b];
  });
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.handleSculpt)).toBe('function');
  await settle(page);
  return ids as [string, string];
}
const at = (page: Page, x: number, y: number, z: number) => S<{ x: number; y: number }>(page, (p: number[]) => (window as any).__cutforge.projectSculpt(p[0], p[1], p[2]), [x, y, z]);
const shape = (page: Page, id: string) => S<{ at: number[]; q: number[] }>(page, (id: string) => (window as any).__cutforge.store.getState().design.sculpt.shapes[id], id);
const lastShape = (page: Page) => S<{ kind: string; at: number[]; q: number[] }>(page, () => {
  const sc = (window as any).__cutforge.store.getState().design.sculpt;
  return sc.shapes[sc.order[sc.order.length - 1]];
});

test('a move snaps flush against the next shape, and says so', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [a] = await twoBoxes(page);
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id, ids: [id] }), a);
  // the view turns to what was selected (Follow): wait until the square stands still
  const padAt = () => S<{ x: number; y: number } | null>(page, () => (window as any).__cutforge.handleSculpt('shape-gizmo-pad'));
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await padAt());
    const still = now !== 'null' && now === last;
    last = now;
    return still;
  }, { intervals: [150] }).toBe(true);
  const pad = (await padAt())!;
  // a's right side (x = 30) towards b's left side (x = 75): released 1.5 mm short
  const from = await at(page, 0, 0, 0), to = await at(page, 43.5, 0, 1.2);
  await page.mouse.move(pad.x, pad.y);
  await page.mouse.down();
  await page.mouse.move(pad.x + (to.x - from.x) / 2, pad.y + (to.y - from.y) / 2, { steps: 4 });
  await page.mouse.move(pad.x + (to.x - from.x), pad.y + (to.y - from.y), { steps: 4 });
  await expect(page.getByTestId('snap-word')).toHaveText('Flush');
  await page.mouse.up();
  await expect(page.getByTestId('snap-word')).toHaveCount(0);
  const s = await shape(page, a);
  expect(s.at[0]).toBeCloseTo(45, 5);
  expect(errors).toEqual([]);
});

test('a shape dragged onto a top snaps to its middle; with the magnet, onto a side, turned to it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await twoBoxes(page);
  await page.getByTestId('sculpt-tool-shapes').click();
  const drag = async (kind: string, x: number, y: number, z: number, check: () => Promise<void>) => {
    const tile = (await page.getByTestId(`shape-tile-${kind}`).boundingBox())!;
    const p = await at(page, x, y, z);
    await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
    await page.mouse.down();
    await page.mouse.move(p.x - 30, p.y, { steps: 5 });
    await page.mouse.move(p.x, p.y, { steps: 5 });
    await check();
    await page.mouse.up();
  };
  // b's top is at y = 60, its middle at (110, 60, 0): dropped 1 mm off it
  await drag('cylinder', 110.6, 60, 0.7, async () => {
    await expect(page.getByTestId('snap-word')).toHaveText('Middle of face');
  });
  let s = await lastShape(page);
  expect(s.kind).toBe('cylinder');
  expect(s.at[0]).toBeCloseTo(110, 5);
  expect(s.at[1]).toBeCloseTo(60, 5);
  expect(s.at[2]).toBeCloseTo(0, 5);
  // M turns the magnet on; a cone dropped on a's front side (z = 30) stands out of it
  await page.keyboard.press('m');
  await expect(page.getByTestId('sculpt-magnet')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sculpt-tool-shapes').click();
  await drag('cone', 0.5, 20.4, 30, async () => {
    await expect(page.getByTestId('snap-word')).toHaveText('Middle of face');
  });
  s = await lastShape(page);
  expect(s.kind).toBe('cone');
  expect(s.at.map((v) => Math.round(v * 100) / 100)).toEqual([0, 20, 30]);
  // its up (+y) turned to the side's normal (+z)
  const [x, y, z, w] = s.q;
  const up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  expect(up[2]).toBeCloseTo(1, 5);
  expect(errors).toEqual([]);
});

test('the size handles on the near sides are not under their measurements; one dragged lines up with the next shape', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [a] = await twoBoxes(page);
  await S(page, (id: string) => {
    const st = (window as any).__cutforge.store.getState();
    st.setSculpt({ xform: 'size' });
    st.select({ kind: 'shape', id, ids: [id] });
  }, a);
  const handleAt = (id: string) => S<{ x: number; y: number } | null>(page, (id: string) => (window as any).__cutforge.handleSculpt(id), id);
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await handleAt('scale-xx'));
    const still = now !== 'null' && now === last;
    last = now;
    return still;
  }, { intervals: [150] }).toBe(true);
  // nothing of the page lies over the near side handles (the W and D measurements used to)
  for (const id of ['scale-xx', 'scale-zx']) {
    const h = (await handleAt(id))!;
    expect(await S<string>(page, (p: { x: number; y: number }) => document.elementFromPoint(p.x, p.y)?.tagName ?? '', h)).toBe('CANVAS');
  }
  const h = (await handleAt('scale-xx'))!;
  const from = await at(page, 30, 0, 0), to = await at(page, 73.4, 0, 0);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(h.x + (to.x - from.x) / 2, h.y + (to.y - from.y) / 2, { steps: 4 });
  await page.mouse.move(h.x + (to.x - from.x), h.y + (to.y - from.y), { steps: 4 });
  await expect(page.getByTestId('snap-word')).toHaveText('Lined up');
  await page.mouse.up();
  const s = await S<{ size: number[]; at: number[] }>(page, (id: string) => (window as any).__cutforge.store.getState().design.sculpt.shapes[id], a);
  expect(s.size[0]).toBeCloseTo(105, 5);
  expect(errors).toEqual([]);
});
