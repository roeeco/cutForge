// Smart duplicate in Build from shapes (the owner, 22 December 2026): duplicate, change the copy while it stays selected,
// and Ctrl+D (Cmd+D) or the Duplicate button repeats that step as often as it is pressed.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const shapes = (page: Page) => S<{ at: number[]; q: number[]; size: number[] }[]>(page, () => {
  const sc = (window as any).__cutforge.store.getState().design.sculpt;
  return sc.order.map((id: string) => sc.shapes[id]);
});
const xs = async (page: Page) => (await shapes(page)).map((s) => Math.round(s.at[0] * 10) / 10).sort((a, b) => a - b);

async function box(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await S<Promise<void>>(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let id = '';
    st.apply((d: any) => void (id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 30, d: 30 }, 40))));
    st.select({ kind: 'shape', id, ids: [id] });
  });
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.handleSculpt)).toBe('function');
}
const field = async (page: Page, id: string, v: number) => {
  const f = page.getByTestId(id);
  await f.fill(String(v));
  await f.press('Enter');
  await f.blur();
};

test.setTimeout(45_000);

test('a copy moved with its handle, then Ctrl+D twice and the button: an even row; undo takes one copy off', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await box(page);
  await page.keyboard.press('Control+d');
  const hint = page.getByTestId('sculpt-hint');
  await expect(hint).toContainText('on top of the original');
  expect(await xs(page)).toEqual([0, 0]);
  // nothing changed yet: no hidden copies pile up
  await page.keyboard.press('Control+d');
  expect(await xs(page)).toEqual([0, 0]);
  const padAt = () => S<{ x: number; y: number } | null>(page, () => (window as any).__cutforge.handleSculpt('shape-gizmo-pad'));
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await padAt());
    const still = now !== 'null' && now === last;
    last = now;
    return still;
  }, { intervals: [150] }).toBe(true);
  const pad = (await padAt())!;
  await page.mouse.move(pad.x, pad.y);
  await page.mouse.down();
  await page.mouse.move(pad.x + 60, pad.y, { steps: 5 });
  await page.mouse.move(pad.x + 120, pad.y + 4, { steps: 5 });
  await page.mouse.up();
  await expect(hint).toContainText('repeats the same step');
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Meta+d');
  await page.getByTestId('shape-duplicate').click();
  await expect.poll(async () => (await shapes(page)).length).toBe(5);
  const at = (await shapes(page)).map((s) => s.at).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  expect(Math.hypot(...at[1])).toBeGreaterThan(5);
  at.forEach((p, i) => [0, 1, 2].forEach((k) => expect(p[k]).toBeCloseTo(at[1][k] * i, 3)));
  await page.keyboard.press('Control+z');
  expect((await shapes(page)).length).toBe(4);
  expect(errors).toEqual([]);
});

test('moved, turned and resized: each copy repeats all three; another shape picked forgets the step', async ({ page }) => {
  await box(page);
  await page.keyboard.press('Control+d');
  if (!(await page.getByTestId('shape-x-field').isVisible())) await page.getByTestId('shape-transform-head').click();
  await field(page, 'shape-x-field', 60);
  await S(page, () => (window as any).__cutforge.store.getState().setSculpt({ xform: 'turn' }));
  await field(page, 'shape-rot-y', 30);
  await S(page, () => (window as any).__cutforge.store.getState().setSculpt({ xform: 'size' }));
  await field(page, 'shape-h', 20);
  await page.getByTestId('shape-duplicate').click();
  await page.keyboard.press('Control+d');
  const s = (await shapes(page)).sort((a, b) => b.size[1] - a.size[1]);
  expect(s.map((x) => x.size[1])).toEqual([40, 20, 10, 5]);
  s.forEach((x, i) => {
    expect((2 * Math.atan2(x.q[1], x.q[3]) * 180) / Math.PI).toBeCloseTo(30 * i, 2);
    // they go on standing on the floor
    expect(x.at[1]).toBeCloseTo(0, 3);
  });
  for (let i = 1; i < 4; i++) expect(Math.hypot(s[i].at[0] - s[i - 1].at[0], s[i].at[2] - s[i - 1].at[2])).toBeCloseTo(60, 2);
  // the first shape picked: its duplicate is a plain one, in its place
  await S(page, () => {
    const st = (window as any).__cutforge.store.getState(), sc = st.design.sculpt;
    const id = sc.order.find((x: string) => sc.shapes[x].size[1] === 40);
    st.select({ kind: 'shape', id, ids: [id] });
  });
  await page.keyboard.press('Control+d');
  expect((await shapes(page)).filter((x) => x.size[1] === 40).map((x) => Math.round(x.at[0]))).toEqual([0, 0]);
});

test('the sketch editor on a Workshop board: a hole moved and resized with the mouse, then Ctrl+D and the button repeat it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await S<Promise<void>>(page, async () => {
    const { addRootPanel, createDesign } = await import('/src/model/ops.ts' as string);
    const { materialById } = await import('/src/model/materials.ts' as string);
    const { stamp } = await import('/src/sketch/ops.ts' as string);
    const store = (window as any).__cutforge.store, st = store.getState();
    const d = createDesign(materialById('card-0.5'));
    addRootPanel(d, { w: 300, h: 200 });
    st.replaceDesign(d);
    st.openBoardSketch(d.order[0], 1);
    let sel: any = null;
    store.getState().sketchEdit((x: any) => void (sel = stamp(x, 'circle', { x: 40, y: 100 }, { w: 20, h: 20 })));
    store.getState().setSketch({ tool: 'select', sel });
  });
  await expect(page.getByTestId('sketch-view')).toBeVisible();
  await page.getByTestId('sketch-fit').click();
  type Pt = { x: number; y: number };
  /** Every circle's or oval's box, left to right. */
  const outlines = () => S<Promise<{ cx: number; cy: number; w: number; h: number }[]>>(page, async () => {
    const { chains } = await import('/src/sketch/model.ts' as string), { flatChain } = await import('/src/sketch/flatten.ts' as string);
    const k = (window as any).__cutforge.store.getState().sketch.draft;
    return chains(k).map((c: any) => {
      const p = flatChain(k, c), x = p.map((q: Pt) => q.x), y = p.map((q: Pt) => q.y);
      const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    }).sort((a: any, b: any) => a.cx - b.cx);
  });
  await page.keyboard.press('Control+d');
  const hint = page.locator('.sk-hint');
  await expect(hint).toContainText('Move, turn or resize the copy');
  // beside its original, not over it
  const [o1, o2] = await outlines();
  expect(o2.cx - o1.cx).toBeGreaterThan(20);
  /** A place of the sketch on the screen. */
  const at = (p: Pt) => S<Pt>(page, (q: Pt) => {
    const svg = document.querySelector('[data-testid="sketch-view"] svg') as SVGSVGElement;
    const r = new DOMPoint(q.x, -q.y).matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, p);
  const drag = async (from: Pt, to: Pt) => {
    const a = await at(from), b = await at(to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
  };
  // taller, by the size panel's own scaling, then moved by its rim: the oval keeps its shape
  await S<Promise<void>>(page, async () => {
    const { scaleSel } = await import('/src/sketch/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState(), sel = st.sketch.sel, b = st.sketch.draft.pts[sel.pts[0]];
    st.sketchEdit((x: any) => scaleSel(x, sel, { x: b.x + 10, y: b.y }, 1, 1.5));
  });
  const c = (await outlines())[1];
  await page.getByTestId('sketch-fit').click();
  expect(c.h).toBeCloseTo(30, 0);
  await drag({ x: c.cx + 10 * Math.SQRT1_2, y: c.cy + 15 * Math.SQRT1_2 }, { x: c.cx + 10 * Math.SQRT1_2 + 15, y: c.cy + 15 * Math.SQRT1_2 + 20 });
  await expect(hint).toContainText('repeats the same step');
  const [first, moved] = await outlines();
  expect(moved.w).toBeCloseTo(20, 0);
  expect(moved.h).toBeCloseTo(30, 0);
  await page.keyboard.press('Meta+d');
  await page.getByTestId('sk-duplicate').click();
  const all = await outlines();
  expect(all).toHaveLength(4);
  const dx = moved.cx - first.cx;
  expect(dx).toBeCloseTo(c.cx - first.cx + 15, -1);
  all.forEach((o, i) => {
    expect(o.cx).toBeCloseTo(first.cx + dx * i, 1);
    expect(o.w).toBeCloseTo(20, 0);
    expect(o.h / (20 * 1.5 ** i)).toBeCloseTo(1, 1);
  });
  // undo takes one copy off
  await page.keyboard.press('Control+z');
  expect(await outlines()).toHaveLength(3);
  expect(errors).toEqual([]);
});
