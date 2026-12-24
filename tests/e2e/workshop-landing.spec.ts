// The Workshop shows what a drop will do, shapes snap to the other boards on a face, and what the 2D sketcher made opens
// there again (the owner, 22 December 2026).
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);
const onFace = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });
const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};
/** A base with a wall on its right and a board standing on it, short of the wall. */
async function scene(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  return S<{ base: string; wall: string; id: string }>(page, () => {
    const cf = (window as any).__cutforge;
    const o: any = {};
    cf.store.getState().apply((d: any) => {
      o.base = cf.ops.addRootPanel(d, -100, 60, 200, 120);
      o.wall = cf.ops.growPanel(d, o.base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' }).panelId;
      cf.ops.solve(d);
      o.id = cf.ops.addPlacedPanel(d, { host: o.base, face: 1, x: 60, y: 50, rot: 0, pose: 'standing', side: 1 }, 100, 40);
    });
    cf.store.getState().select({ kind: 'panel', id: o.id });
    return o;
  });
}

test('a board dragged to a wall lights its edge and names it before it is let go; Shift says nothing', async ({ page }) => {
  const errors = errorsOf(page);
  const { base, wall } = await scene(page);
  await S(page, () => (window as any).__cutforge.setCamera([-120, 330, 330], [0, 0, 0]));
  await settle(page);
  await page.keyboard.press('1');
  await expect.poll(() => handle(page, 'placed-gizmo-pad')).not.toBeNull();
  const at = (await handle(page, 'placed-gizmo-pad'))!;
  const a = await onFace(page, base, 60, 60), b = await onFace(page, base, 95, 60);
  const tag = page.getByTestId('will-join'), lines = () => S<number>(page, () => (window as any).__cutforge.store.getState().landing?.segs.length ?? -1);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + (b.x - a.x) * 0.4, at.y + (b.y - a.y) * 0.4, { steps: 4 });
  await expect(tag).toHaveCount(0);
  await page.mouse.move(at.x + (b.x - a.x), at.y + (b.y - a.y), { steps: 5 });
  await expect(tag).toHaveCount(1);
  await expect(tag).toHaveAttribute('data-panel', wall);
  await expect(tag).toContainText('Will join:');
  expect(await lines()).toBeGreaterThan(0);
  await settle(page);
  await page.screenshot({ path: 'test-results/will-join.png' });
  await page.keyboard.down('Shift');
  await page.mouse.move(at.x + (b.x - a.x) * 0.97, at.y + (b.y - a.y) * 0.97, { steps: 2 });
  await expect(tag).toHaveCount(0);
  await page.keyboard.up('Shift');
  await page.mouse.move(at.x + (b.x - a.x), at.y + (b.y - a.y), { steps: 2 });
  await expect(tag).toHaveCount(1);
  await page.mouse.up();
  await expect(tag).toHaveCount(0);
  expect(await lines()).toBe(-1);
  expect(errors).toEqual([]);
});

test('in the face view a hole dragged beside a board standing there lands on its side, the board lit', async ({ page }) => {
  const errors = errorsOf(page);
  const { base, id } = await scene(page);
  await S(page, (b: string) => {
    const s = (window as any).__cutforge.store.getState();
    s.apply((d: any) => void d.panels[b].details.push({ id: 'hole', shape: 'rect', op: 'cut', cx: 100, cy: 80, w: 20, h: 10 }));
    s.openSolo(b);
  }, base);
  const band = page.getByTestId(`onion-${id}`).locator('polygon');
  await expect(band).toBeVisible();
  const cy = () => S<number>(page, (b: string) => (window as any).__cutforge.store.getState().design.panels[b].details.find((x: any) => x.id === 'hole').cy, base);
  // the board's two sides, in the base's own millimetres
  const ys = await S<Promise<number[]>>(page, async (a: any) => {
    const { onionSkin } = await import('/src/model/onion.ts' as string);
    return onionSkin((window as any).__cutforge.store.getState().design, a.base).find((o: any) => o.id === a.id).pts.map((q: any) => q.y);
  }, { base, id });
  const side = Math.max(...ys);
  const k = await band.evaluate((el) => (el as unknown as SVGGraphicsElement).getScreenCTM()!.a);
  const h = (await page.getByTestId('detail-hole').first().boundingBox())!;
  const from = { x: h.x + h.width / 2, y: h.y + h.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // down to 3 px short of touching the board
  await page.mouse.move(from.x + 23, from.y + (80 - (side + 5)) * k - 3, { steps: 6 });
  await expect(page.getByTestId(`onion-${id}`).locator('.lit')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/face-snap.png' });
  await page.mouse.up();
  expect(await cy()).toBeCloseTo(side + 5, 6);
  expect(errors).toEqual([]);
});

test('a shape made in the sketcher opens there again: double-clicked in the face view, or from its card', async ({ page }) => {
  const errors = errorsOf(page);
  const { base, id } = await scene(page);
  const made = await S<string>(page, (b: string) => {
    const st = (window as any).__cutforge.store;
    st.getState().openBoardSketch(b, 1);
    st.getState().sketchEdit((g: any) => {
      const m = st.getState().sketch.board.mirror ? -1 : 1;
      Object.assign(g.pts, { a: { x: 20 * m, y: 75, r: 4 }, b: { x: 60 * m, y: 75 }, c: { x: 60 * m, y: 95 }, d: { x: 20 * m, y: 95 } });
      Object.assign(g.segs, { s0: { a: 'a', b: 'b', k: 'line' }, s1: { a: 'b', b: 'c', k: 'arc', bulge: m }, s2: { a: 'c', b: 'd', k: 'line' }, s3: { a: 'd', b: 'a', k: 'line' } });
      g.order.push('s0', 's1', 's2', 's3');
    });
    st.getState().finishSketch();
    return st.getState().selection.id;
  }, base);
  const detail = () => S<any>(page, (a: any) => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design.panels[a.base].details.find((x: any) => x.id === a.made))), { base, made });
  const kinds = () => S<string[]>(page, () => Object.values((window as any).__cutforge.store.getState().sketch.draft.segs).map((s: any) => s.k).sort());
  // from its card in 3D
  await page.getByTestId('detail-edit-sketch').click();
  await expect(page.getByTestId('sketch-view')).toBeVisible();
  expect(await kinds()).toEqual(['arc', 'line', 'line', 'line']);
  await expect(page.getByTestId('sketch-board-makes')).toContainText('This shape is');
  await expect(page.getByTestId(`onion-${id}`)).toHaveCount(1);
  await page.getByTestId('sketch-cancel').click();
  await expect(page.getByTestId('sketch-view')).toHaveCount(0);
  await expect(page.getByTestId('inspector-detail')).toBeVisible();
  // double-clicked in the face view: back there after
  await S(page, (b: string) => (window as any).__cutforge.store.getState().openSolo(b), base);
  const r = (await page.getByTestId(`detail-${made}`).first().boundingBox())!;
  await page.mouse.dblclick(r.x + r.width / 2, r.y + r.height / 2);
  await expect(page.getByTestId('sketch-view')).toBeVisible();
  await expect(page.getByTestId('sketch-finish')).toBeEnabled();
  // its tools work on it: the whole outline moved, with smart duplicate beside it
  const w = (await detail()).w;
  const seg = (await page.getByTestId('sk-seg-s3').boundingBox())!;
  await page.mouse.click(seg.x + seg.width / 2, seg.y + seg.height / 2);
  await expect.poll(() => S<number>(page, () => (window as any).__cutforge.store.getState().sketch.sel.segs.length)).toBe(1);
  await settle(page);
  await page.screenshot({ path: 'test-results/reopen-sketch.png' });
  await S(page, () => (window as any).__cutforge.store.getState().setSketch({ sel: { pts: ['a', 'b', 'c', 'd'], segs: [] } }));
  await page.keyboard.press('Control+d');
  expect(await kinds()).toHaveLength(8);
  await page.getByTestId('sketch-finish').click();
  await expect(page.getByTestId('solo')).toBeVisible();
  const after = await detail();
  expect(after.w > w || after.h > 20.01).toBe(true);
  expect(after.path.polys).toHaveLength(2);
  expect(errors).toEqual([]);
});
