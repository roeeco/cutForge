// SHAPES_STUDIO_PLAN.md E1–E2: a made model must cover its shape. A cylinder standing on a box is made whole (its walls
// held on the box's top) and is ready to cut; so is a ring, made square in section. A face left out is said at the cut
// step, naming the shape, and the 3D stage lights it.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function make(page: Page, shapes: [string, number, number, number, number][]) {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await S(page, async (list: [string, number, number, number, number][]) => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    st.apply((d: any) => list.forEach(([k, x, w, dd, h]) => addShape(d, primitiveShape(k, { x, z: 0, w, d: dd }, h))));
    st.select(null);
  }, shapes);
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-boards').click();
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => S<unknown>(page, () => (window as any).__cutforge.store.getState().assemble), { timeout: 60_000 }).toBeNull();
}

test('a cylinder on a box: every face made, ready to cut', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await make(page, [['box', 0, 120, 80, 70], ['cylinder', 30, 50, 50, 110]]);
  const d = await S<{ boards: number; boss: number; cover: unknown }>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return { boards: d.order.length, boss: Object.values(d.connections).filter((c: any) => String(c.why).startsWith('joint.why.boss')).length, cover: d.make?.uncovered ?? null };
  });
  expect(d.boards).toBeGreaterThan(10);
  expect(d.boss).toBeGreaterThan(0);
  expect(d.cover).toBeNull();
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  expect(errors).toEqual([]);
});

test('a ring is made from boards, square in section, ready to cut', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await make(page, [['torus', 0, 140, 140, 40]]);
  // a top, a bottom, eight walls out and eight in
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length)).toBe(18);
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  expect(errors).toEqual([]);
});

test('a face left out: a problem that names its shape, lit in 3D', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await make(page, [['box', 0, 120, 80, 70]]);
  // Make covers every shape it offers now (tests/coverage.test.ts works out what is left out), so the record is set here
  await S(page, () => {
    const st = (window as any).__cutforge.store.getState();
    const id = st.design.sculpt.order[0];
    const face = (key: string, x: number) => ({ key: `${id}:${key}`, pts: [[x, 0, 40], [x, 0, -40], [x, 70, -40], [x, 70, 40]] });
    st.apply((d: any) => void (d.make.uncovered = { pct: 75, faces: [face('+x', 60), face('-x', -60)] }));
  });
  const badge = page.getByTestId('ready-badge');
  await expect(badge).toHaveAttribute('data-ok', 'false');
  await badge.click();
  const row = page.locator('[data-testid="ready-issue"][data-key="val.uncovered"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Box 1');
  await expect(row).toContainText('75%');
  // the faces lit on the stage
  await expect.poll(() => S<number>(page, () => (window as any).__cutforge.litFaces)).toBe(2);
  expect(errors).toEqual([]);
});

/** How much of the canvas the shown design spans (normalised -1…1 extents), as the 3D stage's camera sees it. */
const span = (page: Page) =>
  S<Promise<{ w: number; h: number; inside: boolean }>>(page, async () => {
    const pose = await (async (p: string) => import(p))('/src/views/pose.ts');
    const h = (window as any).__cutforge;
    const s = h.store.getState();
    const b = pose.shownBox(s.design, s.lidShut);
    const { camera } = h.stage();
    camera.updateMatrixWorld();
    const xs: number[] = [], ys: number[] = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const v = b.min.clone().set(x, y, z).project(camera);
      xs.push(v.x), ys.push(v.y);
    }
    return { w: (Math.max(...xs) - Math.min(...xs)) / 2, h: (Math.max(...ys) - Math.min(...ys)) / 2, inside: [...xs, ...ys].every((q) => Math.abs(q) <= 1) };
  });

test('E3: the made model is framed, however far out the shapes were seen', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await S(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    st.apply((d: any) => void addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 50 }, 40)));
    st.select(null);
  });
  // the shapes seen from far out
  await page.mouse.move(700, 450);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-boards').click();
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => S<unknown>(page, () => (window as any).__cutforge.store.getState().assemble), { timeout: 60_000 }).toBeNull();
  const s = await span(page);
  expect(s.inside).toBe(true);
  // as *Fit view* frames it
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(300);
  const f = await span(page);
  expect(Math.abs(s.w - f.w)).toBeLessThan(0.03);
  expect(Math.abs(s.h - f.h)).toBeLessThan(0.03);
});
