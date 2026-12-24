// Sketching on a board's face in the Workshop (the owner, 22 December 2026): the other boards show under the sketch as
// they do in the face view, and lines snap to middles, right angles and the design's own lines; Shift lets go.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
type Pt = { x: number; y: number };

test('a sketch on a wall shows the boards that meet it, and snaps to the design; Shift lets go', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  const wall = await S<Promise<string>>(page, async () => {
    const { addDivider, addRootPanel, createDesign, growPanel } = await import('/src/model/ops.ts' as string);
    const { materialById } = await import('/src/model/materials.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    const d = createDesign(materialById('ply-3'));
    const base = addRootPanel(d, 0, 0, 200, 120);
    const up = { height: 90, angle: 90, dir: 'up', kind: 'finger' };
    const front = growPanel(d, base, 'e0', up).panelId;
    growPanel(d, base, 'e1', up);
    growPanel(d, base, 'e2', up);
    growPanel(d, base, 'e3', up);
    addDivider(d, base, 'e1', 80, 60);
    st.replaceDesign(d);
    st.openSolo(front);
    return front;
  });
  const names = () => page.locator('[data-testid^="onion-"]:not([data-testid="onion-2d"])').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid).sort());
  await expect(page.getByTestId('solo')).toBeVisible();
  const inFace = await names();
  expect(inFace.length).toBeGreaterThanOrEqual(4);
  await page.screenshot({ path: 'test-results/face-view.png' });
  await S(page, (id) => (window as any).__cutforge.store.getState().openBoardSketch(id, 1), wall);
  await expect(page.getByTestId('sketch-view')).toBeVisible();
  expect(await names()).toEqual(inFace);

  const at = (p: Pt) => S<Pt>(page, (q: Pt) => {
    const svg = document.querySelector('[data-testid="sketch-canvas"]') as SVGSVGElement;
    const r = new DOMPoint(q.x, -q.y).matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, p);
  const board = await S<{ w: number; h: number; m: number }>(page, (id) => {
    const s = (window as any).__cutforge.store.getState(), p = s.design.panels[id];
    return { w: p.w, h: p.h, m: s.sketch.board.mirror ? -1 : 1 };
  }, wall);
  const X = (x: number) => x * board.m;
  const label = page.getByTestId('sk-snap-label');
  const move = async (x: number, y: number, off: Pt = { x: 0, y: 0 }) => {
    const q = await at({ x, y });
    await page.mouse.move(q.x + off.x, q.y + off.y);
    return { x: q.x + off.x, y: q.y + off.y };
  };
  const pts = () => S<Pt[]>(page, () => Object.values((window as any).__cutforge.store.getState().sketch.draft.pts).map((p: any) => ({ x: p.x, y: p.y })));

  // the board's centre, a few pixels off
  await move(X(board.w / 2), board.h / 2, { x: 3, y: 3 });
  await expect(label).toHaveText('Centre');
  await page.mouse.down();
  await page.mouse.up();
  // nearly level comes out level
  await move(X(board.w / 2 + 31), board.h / 2, { x: 0, y: 5 });
  await expect(label).toContainText('Level');
  await page.screenshot({ path: 'test-results/sketch-snap.png' });
  // Shift lets go without moving the pointer, and takes hold again
  await page.keyboard.down('Shift');
  await expect(label).toHaveCount(0);
  await page.keyboard.up('Shift');
  await expect(label).toContainText('Level');
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(async () => (await pts()).length).toBe(2);
  const [a, b] = await pts();
  expect(b.y).toBeCloseTo(a.y, 9);
  // then nearly square to it
  await move(b.x, b.y + 17, { x: 4, y: 0 });
  await expect(label).toContainText('90°');
  await expect(page.getByTestId('sk-guide-ref')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/sketch-snap-90.png' });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(async () => (await pts()).length).toBe(3);
  expect((await pts())[2].x).toBeCloseTo(b.x, 9);
  // with Shift held the next one stays off square
  await page.keyboard.down('Shift');
  await move(b.x - Math.sign(b.x - a.x) * 20, b.y + 17 + 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await pts()).length).toBe(4);
  const p = await pts();
  expect(Math.abs(p[3].y - p[2].y)).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});
