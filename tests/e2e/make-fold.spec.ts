// Milestone 126 (Shapes R7): Fold it, from the stage bar's Make…. A house from shapes (an extruded
// gable end), *Fold it* pressed once, and the export: as many pieces in the SVG as the
// design cuts, the made model on the Workshop's 3D stage, no problems.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

/** The stage bar's *Make…*, then one of the ways to make it. */
async function make(page: Page, way: 'fold' | 'boards') {
  await expect(page.getByTestId('make-open')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('make-open').click();
  await page.getByTestId(`make-${way}`).click();
}

/** Outer cut outlines in an SVG: cut paths whose box no other cut path's box contains. */
function partsInSvg(svg: string): number {
  const cut = svg.split('<g id="CUT')[1]?.split('</g>')[0] ?? '';
  const boxes = [...cut.matchAll(/<path d="([^"]+)"/g)].map((m) => {
    const nums = [...m[1].matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((x) => [Number(x[1]), Number(x[2])]);
    const xs = nums.map((p) => p[0]), ys = nums.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), area: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) };
  }).filter((b) => b.area > 1);
  const inside = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => a !== b && a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.y0 >= b.y0 - 1e-6 && a.y1 <= b.y1 + 1e-6;
  return boxes.filter((a) => !boxes.some((b) => inside(a, b))).length;
}

test('a house from shapes, Fold it: it exports as card with no problems', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  // a house: its gable end drawn on an upright plane and pulled out 60 mm
  await S(page, async () => {
    const { sketchShape } = await import('/src/sculpt/sketch.ts' as string);
    const { addShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    st.apply((d: any) => addShape(d, sketchShape({ kind: 'upright', o: [-40, 0, 30], ang: 0 }, [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 50 }, { x: 40, y: 80 }, { x: 0, y: 50 }], 'extrude', 60)));
  });
  await make(page, 'fold');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  const d = await S<{ outcome: string; panels: number; folds: number }>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return { outcome: d.outcome, panels: d.order.length, folds: Object.values(d.connections).filter((c: any) => c.seam && c.kind === 'fold').length };
  });
  expect(d.outcome).toBe('fold');
  expect(d.panels).toBe(7);
  expect(d.folds).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId('make-problem')).toHaveCount(0);
  // the made model is on the Workshop's 3D stage, and the export cuts as many pieces as the net has
  const pieces = 7 - d.folds;
  const svg = await S<string>(page, () => (window as any).__cutforge.svg());
  expect(partsInSvg(svg)).toBe(pieces);
  // back to the shape: nothing lost
  await page.getByTestId('view-3d').click();
  await expect(page.getByTestId('sculpt-view')).toBeVisible();
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length)).toBe(7);
  expect(errors).toEqual([]);
});

/** A card shapes design with one box made into a fold (Make…, then Fold it). */
async function madeBox(page: Page, mat = 'card-0.5') {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  await S(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    (window as any).__cutforge.store.getState().apply((d: any) => addShape(d, primitiveShape('box', { x: 0, z: 0, w: 70, d: 50 }, 60)));
  });
}
const made = (page: Page) => S<{ outcome: string; mat: string; top: number }>(page, () => {
  const d = (window as any).__cutforge.store.getState().design;
  const ys = d.order.flatMap((id: string) => { const p = d.panels[id]; const { o, v } = p.frame; return [o[1], o[1] + v[1] * p.h]; });
  return { outcome: d.outcome, mat: d.material.id, top: Math.round(Math.max(...ys)) };
});

// ONE_FRAME_PLAN.md U1, T2: after the shapes change, Fold it showed the old model; the update was at the card's foot
test('the shapes changed: Fold it again makes the model again, and Update from shape heads the Make card', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await madeBox(page);
  await make(page, 'fold');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  expect((await made(page)).top).toBe(60);
  // back to the shape: 20 mm taller
  await page.getByTestId('view-3d').click();
  await S(page, () => (window as any).__cutforge.store.getState().apply((d: any) => void ((Object.values(d.sculpt.shapes)[0] as any).size[1] = 80)));
  // the Make card says so first, with the update at its head
  await make(page, 'fold');
  await expect.poll(async () => (await made(page)).top, { timeout: 20_000 }).toBe(80);
  await expect(page.getByTestId('make-changed-shape')).toHaveCount(0);
  // changed again, shown without a remake (the outcome's stage): the update is the card's first control
  await page.getByTestId('view-3d').click();
  await S(page, () => (window as any).__cutforge.store.getState().apply((d: any) => void ((Object.values(d.sculpt.shapes)[0] as any).size[1] = 90)));
  await S(page, () => (window as any).__cutforge.store.getState().setSculpt({ stage: 'make' }));
  await expect(page.getByTestId('make-changed-shape')).toBeVisible();
  const first = await page.getByTestId('make-card').locator('button').first().getAttribute('data-testid');
  expect(first).toBe('make-update');
  await page.getByTestId('make-update').click();
  await expect.poll(async () => (await made(page)).top, { timeout: 20_000 }).toBe(90);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U1, T3 (decision 10): Build from boards on card changed the material to plywood without saying so
test('Build from boards on a card design says the board it switches to, and asks first', async ({ page }) => {
  await madeBox(page);
  await page.getByTestId('make-open').click();
  await expect(page.getByTestId('make-boards-switch')).toHaveText('in Plywood 3 mm');
  await expect(page.getByTestId('make-fold')).toBeVisible();
  await expect(page.getByTestId('make-fold-switch')).toHaveCount(0);
  await page.getByTestId('make-boards').click();
  await expect(page.getByTestId('app-dialog')).toContainText('Switch this design from Card 0.5 mm (thick paper) to Plywood 3 mm?');
  await page.getByTestId('app-dialog-cancel').click();
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.material.id)).toBe('card-0.5');
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.outcome ?? null)).toBe(null);
  await page.getByTestId('make-boards').click();
  await page.getByTestId('app-dialog-ok').click();
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  expect(await made(page)).toMatchObject({ outcome: 'boards', mat: 'ply-3' });
});


// ONE_FRAME_PLAN.md U4: a made box's boards are named by where they face, and its first line counts what is
// glued
test('a folded box: named boards, flaps to glue, and the fold slider', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await madeBox(page);
  await make(page, 'fold');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('make-summary')).toHaveText(/^1 piece · \d+ flaps to glue/);
  await expect(page.getByTestId('make-many-flaps')).toHaveCount(0);
  const labels: string[] = await S(page, async () => {
    const { panelLabel } = await import('/src/model/names.ts' as string);
    const s = (window as any).__cutforge.store.getState();
    const { translate } = await import('/src/i18n/index.ts' as string);
    return s.design.order.map((id: string) => panelLabel(s.design, id, (k: string, v?: any) => translate('en', k, v)));
  });
  expect([...labels].sort()).toEqual(['Back wall', 'Base', 'Front wall', 'Left wall', 'Right wall', 'Top']);
  // it has the fold slider; the card has no steps to click through
  await expect(page.getByTestId('fold-slider')).toBeVisible();
  await expect(page.getByTestId('panels-slider')).toHaveCount(0);
  await expect(page.getByTestId('make-steps')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U3: a box's top made a lid on the shape (its card), hinged on the back, then on the side picked;
// Fold it makes the lid folded off that side, closed with a tuck; it downloads as one piece with no problems
test('a box’s top made a lid: hinged on the back, then the side picked; Fold it closes it with a tuck, one piece', async ({ page }) => {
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
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 70, d: 50 }, 50))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
    return sid;
  });
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  await page.getByTestId('toggle-faces').click();
  // once the view stands still: *Fit view* may still be moving it, and a point taken then is no longer on the top
  const top = () => S<{ x: number; y: number }>(page, () => (window as any).__cutforge.projectSculpt(5, 50, 5));
  let at = await top();
  await expect
    .poll(async () => {
      const was = at;
      await page.waitForTimeout(150);
      at = await top();
      return Math.hypot(at.x - was.x, at.y - was.y);
    })
    .toBeLessThan(0.5);
  await page.mouse.click(at.x, at.y);
  const card = page.getByTestId('face-card');
  await expect(card).toContainText('Top');
  const past = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await page.getByTestId('face-lid').click();
  // hinged on the back, as a box's lid is; one undo step
  const faces = () => S<Record<string, any> | null>(page, () => (window as any).__cutforge.store.getState().design.faces ?? null);
  expect(await faces()).toEqual({ [`${id}:top`]: { state: 'lid', hinge: `${id}:-z` } });
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(past + 1);
  await expect(page.getByTestId('face-hinges').getByRole('radio', { checked: true })).toHaveAttribute('data-face', `${id}:-z`);
  // another side picked, then the back again
  await page.getByTestId('face-hinges').locator(`[data-face="${id}:+x"]`).click();
  expect((await faces())![`${id}:top`].hinge).toBe(`${id}:+x`);
  await page.getByTestId('face-hinges').locator(`[data-face="${id}:-z"]`).click();
  // or tapped on the stage (U3 item 4): the top's right edge, then its back edge; one undo step each
  await expect(page.getByTestId('face-lid-tap')).toBeVisible();
  const tap = async (x: number, y: number, z: number) => {
    const p = await S<{ x: number; y: number }>(page, (a: number[]) => (window as any).__cutforge.projectSculpt(a[0], a[1], a[2]), [x, y, z]);
    await page.mouse.click(p.x, p.y);
  };
  const before = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await tap(35, 50, 0);
  await expect.poll(async () => (await faces())![`${id}:top`].hinge).toBe(`${id}:+x`);
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(before + 1);
  await expect(page.getByTestId('face-hinges').getByRole('radio', { checked: true })).toHaveAttribute('data-face', `${id}:+x`);
  await tap(0, 50, -25);
  await expect.poll(async () => (await faces())![`${id}:top`].hinge).toBe(`${id}:-z`);
  await page.getByTestId('face-card-x').click();
  // the shape's card lists it, under Corners & taper
  await page.getByTestId('shape-corners-head').click();
  await expect(page.getByTestId('lid-side')).toContainText('Top');
  // Fold it: six boards, the lid folded off the back wall and closed with a tuck
  await make(page, 'fold');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('make-problem')).toHaveCount(0);
  const r = await S<{ n: number; style: string | null; covers: number }>(page, (sid: string) => {
    const d = (window as any).__cutforge.store.getState().design;
    const lid = d.order.find((x: string) => d.panels[x].src?.face === `${sid}:top`);
    const c = lid && d.connections[`close:${lid}`];
    return { n: d.order.length, style: c ? (d.closures?.[lid]?.style ?? 'tuck') : null, covers: c?.covers?.length ?? 0 };
  }, id);
  expect(r).toEqual({ n: 6, style: 'tuck', covers: 3 });
  // shown open on the stage, as a box's folded lid is; Close shows it shut (no undo step)
  const steps = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await expect(page.getByTestId('made-lid-pose')).toHaveText('Close');
  await page.getByTestId('made-lid-pose').click();
  await expect(page.getByTestId('made-lid-pose')).toHaveText('Open');
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(steps);
  const svg = await S<string>(page, () => (window as any).__cutforge.svg());
  expect(partsInSvg(svg)).toBe(1);
  expect((await faces())![`${id}:top`]).toEqual({ state: 'lid', hinge: `${id}:-z` });
  expect(errors).toEqual([]);
});

test('a roof’s gable made a lid: a hinged flap drawn to its outline, hinged by a tap on its bottom edge; Fold it, one piece', async ({ page }) => {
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
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('roof', { x: 0, z: 0, w: 80, d: 60 }, 50))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
    return sid;
  });
  await page.getByTestId('fit-view').click();
  await expect.poll(() => S<string>(page, () => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  // the point on the screen once the view has settled (the camera may still be moving to what was picked)
  const tap = async (x: number, y: number, z: number) => {
    const at = () => S<{ x: number; y: number }>(page, (a: number[]) => (window as any).__cutforge.projectSculpt(a[0], a[1], a[2]), [x, y, z]);
    let p = await at();
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(80);
      const q = await at();
      const still = Math.hypot(q.x - p.x, q.y - p.y) < 0.5;
      p = q;
      if (still) break;
    }
    await page.mouse.click(p.x, p.y);
  };
  // the gable's card: a lid can be made of it, and it says what it will be
  await page.getByTestId('toggle-faces').click();
  await tap(40, 15, 5);
  await expect(page.getByTestId('face-card')).toHaveAttribute('data-face', `${id}:+x`);
  await expect(page.getByTestId('face-lid')).toBeEnabled();
  await expect(page.getByTestId('face-lid-why')).toHaveCount(0);
  await page.getByTestId('face-lid').click();
  await expect(page.getByTestId('face-lid-flap')).toContainText('Not a rectangle: a hinged flap, closed by a tuck flap on its far edge');
  // hinged on its bottom edge, tapped on the stage
  await tap(40, 0, 10);
  const faces = () => S<Record<string, any> | null>(page, () => (window as any).__cutforge.store.getState().design.faces ?? null);
  await expect.poll(async () => (await faces())?.[`${id}:+x`]?.hinge).toBe(`${id}:bottom`);
  await page.getByTestId('face-card-x').click();
  await make(page, 'fold');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('make-problem')).toHaveCount(0);
  const r = await S<{ corners: number; flaps: string[] }>(page, (face: string) => {
    const d = (window as any).__cutforge.store.getState().design;
    const lid = d.order.find((x: string) => d.panels[x].src?.face === face);
    const p = lid && d.panels[lid];
    return { corners: p ? 3 + (p.sketch.inserts?.length ?? 0) : 0, flaps: (p?.edgeFlaps ?? []).map((f: any) => f.shape) };
  }, `${id}:+x`);
  expect(r).toEqual({ corners: 3, flaps: ['tuck'] });
  const svg = await S<string>(page, () => (window as any).__cutforge.svg());
  expect(partsInSvg(svg)).toBe(1);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U3 item 5: a lid by a cut on boards gets a lip inside the box's walls, so it locates
test('a lid by a cut on boards: a lip glued inside each wall, said on the Make card; too shallow, none', async ({ page }) => {
  await madeBox(page, 'ply-3');
  await make(page, 'boards');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('make-settings-section').getByRole('button').first().click();
  await page.getByTestId('make-lid').check();
  await expect(page.getByTestId('make-lid-lip')).toHaveText('A strip glued inside each wall stands up into the lid, so it sits in place', { timeout: 20_000 });
  const lips = () => S<string[]>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return d.order.filter((id: string) => d.panels[id].src?.face.startsWith('lip/'));
  });
  expect(await lips()).toHaveLength(4);
  await page.getByTestId('make-lid-depth').fill('6');
  await page.getByTestId('make-lid-depth').press('Enter');
  await expect(page.getByTestId('make-lid-lip')).toHaveText('Too shallow for a lip: the lid rests on the walls', { timeout: 20_000 });
  expect(await lips()).toEqual([]);
});

// a model built from boards has a slider where a folded one has Fold: its boards one after another
test('built from boards: the panels slider brings the boards in one at a time, and at the end the model is whole', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await madeBox(page, 'ply-3');
  await make(page, 'boards');
  await expect(page.getByTestId('make-card')).toBeVisible({ timeout: 20_000 });
  const at = () => S<number | null>(page, () => (window as any).__cutforge.store.getState().assemble);
  await expect.poll(at, { timeout: 20_000 }).toBeNull();
  const range = page.getByTestId('panels-range'), now = page.getByTestId('panels-now');
  await expect(page.getByTestId('fold-slider')).toHaveCount(0);
  await expect(now).toHaveText('6 of 6 · Top');
  // dragged to its start: the base alone
  const b = (await range.boundingBox())!;
  await page.mouse.move(b.x + b.width - 8, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  expect(await at()).toBeGreaterThan(0.2);
  await page.mouse.move(b.x + 2, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(await at()).toBe(0);
  await expect(now).toHaveText('1 of 6 · Base');
  await expect(page.locator('.view-hint')).toContainText('partly built');
  // the arrow keys go a board at a time, and the last one makes it whole
  for (let k = 2; k <= 6; k++) {
    await range.press('ArrowRight');
    await expect(now).toContainText(`${k} of 6`);
  }
  expect(await at()).toBeNull();
  // Play, then the same button again: it pauses there, and a third press goes on to the end. Both Play buttons do
  for (const id of ['panels-play', 'assemble-go']) {
    const play = page.getByTestId(id);
    await range.press('ArrowLeft');
    await range.press('ArrowLeft');
    await range.press('ArrowLeft');
    const from = (await at())!;
    await play.click();
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    await play.click();
    await expect(play).not.toHaveAttribute('aria-label', 'Pause');
    const held = (await at())!;
    expect(held).toBeGreaterThanOrEqual(from);
    expect(held).toBeLessThan(1);
    await page.waitForTimeout(700);
    expect(await at()).toBe(held);
    await play.click();
    await expect.poll(at, { timeout: 20_000 }).toBeNull();
    await expect(play).not.toHaveAttribute('aria-label', 'Pause');
    await expect(now).toHaveText('6 of 6 · Top');
  }
  expect(errors).toEqual([]);
});
