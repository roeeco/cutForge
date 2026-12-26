// Panels and dividers round (PANELS_AND_DIVIDERS.md): a material for each
// board (milestone 36).
import { boardTool, drawBoard, settle, setNum, shapeTool, pickMaterial } from './util';
import { test, expect, type Page } from '@playwright/test';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));

async function start(page: Page, mat: string) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
}

/** A plywood box (base and four finger-jointed walls); returns the base and wall ids. */
async function plyBox(page: Page) {
  return S<{ base: string; walls: string[] }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -40, 30, 80, 60);
      const walls = [0, 1, 2, 3].map((e) => cf.ops.growPanel(d, b, e, { height: 40, angle: 90, dir: 'up', kind: 'finger' }).panelId);
      cf.ops.autoConnect(d);
      out = { base: b, walls };
    });
    return out;
  });
}

// The Workshop brief, milestone 1 (5 December 2026): the empty stage's *Draw your first board* (a drag on the grid, the
// size shown while dragging) and *Enter exact size* (Width and Depth, a preview, *Add board*) each make the first board
// at the size shown, selected with its card, as one undo step; Esc and Cancel leave nothing behind
test('the first board: drawn on the grid or typed, at the size shown, selected, one undo step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const st = () => S<any>(page, () => { const s = (window as any).__cutforge.store.getState(); return { n: s.design.order.length, tool: s.tool, past: s.past.length, sel: s.selection, ghost: s.panelGhost, exact: s.exactBoard }; });
  const world = (x: number, y: number, z: number) => S<{ x: number; y: number }>(page, (a: number[]) => (window as any).__cutforge.projectWorld(a[0], a[1], a[2]), [x, y, z]);
  await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
  await settle(page);
  // 1. Draw your first board, then a drag on the grid: the size shown while dragging is the board made
  await expect(page.getByTestId('first-board')).toBeVisible();
  await page.getByTestId('first-board-draw').click();
  await expect(page.getByTestId('first-board')).toHaveCount(0);
  await expect(page.getByTestId('first-board-bar')).toHaveAttribute('data-stage', 'drawing');
  const from = await world(-50, 0, 35), to = await world(40, 0, -25);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  const shown = (await page.locator('.dim-label').textContent())!.replace(/\s+/g, ' ');
  await page.mouse.up();
  let s = await st();
  expect(s).toMatchObject({ n: 1, tool: 'select', past: 1, ghost: null });
  const drawn = s.sel.id as string;
  let d = await design(page);
  expect(shown).toBe(`${d.panels[drawn].w} × ${d.panels[drawn].h} mm`);
  expect([d.panels[drawn].w, d.panels[drawn].h]).toEqual([90, 60]);
  // its card at once: the sizes as typed into the form (Width and Depth), and what it can do next
  await expect(page.getByTestId('panel-w')).toHaveValue('90');
  await expect(page.getByTestId('panel-h')).toHaveValue('60');
  await expect(page.locator('.field', { has: page.getByTestId('panel-h') })).toContainText('Depth');
  await expect(page.getByTestId('first-board-bar')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await st()).n).toBe(0);
  await expect(page.getByTestId('first-board')).toBeVisible();
  // 2. Enter exact size: Width and Depth, a preview on the grid, Esc puts nothing down and gives the focus back
  await page.getByTestId('first-board-exact').click();
  await expect(page.getByTestId('first-board-bar')).toHaveAttribute('data-stage', 'typing');
  await expect(page.getByTestId('first-w')).toBeFocused();
  s = await st();
  expect(s.ghost).toMatchObject({ host: null, pose: 'flat', a: { x: -75, y: -50 }, b: { x: 75, y: 50 } });
  await page.getByTestId('first-w').blur();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('first-board')).toBeVisible();
  await expect(page.getByTestId('first-board-exact')).toBeFocused();
  expect(await st()).toMatchObject({ n: 0, past: 0, ghost: null, exact: null, tool: 'select' });
  // typed: Enter in Width goes on to Depth, Add board makes it
  await page.getByTestId('first-board-exact').click();
  await page.getByTestId('first-w').fill('120');
  await page.getByTestId('first-w').press('Enter');
  await expect(page.getByTestId('first-h')).toBeFocused();
  await page.getByTestId('first-h').fill('85');
  await page.getByTestId('first-h').press('Tab');
  s = await st();
  expect(s.ghost).toMatchObject({ a: { x: -60, y: -43 }, b: { x: 60, y: 42 } });
  expect(s.n).toBe(0);
  await page.getByTestId('first-board-add').click();
  s = await st();
  expect(s).toMatchObject({ n: 1, tool: 'select', past: 1, ghost: null, exact: null });
  d = await design(page);
  const typed = s.sel.id as string;
  expect([d.panels[typed].w, d.panels[typed].h]).toEqual([120, 85]);
  await expect(page.getByTestId('panel-w')).toHaveValue('120');
  await expect(page.getByTestId('panel-h')).toHaveValue('85');
  await expect(page.getByTestId('dim-h')).toContainText('D');
  // one undo step; Enter in Depth adds it too, at the last size typed
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await st()).n).toBe(0);
  await page.getByTestId('first-board-exact').click();
  await expect(page.getByTestId('first-w')).toHaveValue('120');
  await page.getByTestId('first-h').click();
  await page.getByTestId('first-h').press('Enter');
  expect(await st()).toMatchObject({ n: 1, past: 1, tool: 'select' });
  // the typed size's Cancel leaves the design as it was
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByTestId('first-board-exact').click();
  await page.getByTestId('first-board-cancel').click();
  expect(await st()).toMatchObject({ n: 0, past: 0, ghost: null, exact: null, tool: 'select' });
  await page.screenshot({ path: test.info().outputPath('first-board.png') });
  expect(errors).toEqual([]);
});

test('milestone 36: a board switched to another material changes colour and thickness, gets its own sheets and its own file', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const { walls } = await plyBox(page);
  const w = walls[0];
  const before = await S<any>(page, () => (window as any).__cutforge.stageBoxes());
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), w);
  await expect(page.getByTestId('board-material')).toHaveValue('__same__');
  // corrugated 4 mm: a different look, 4 mm thick
  await page.getByTestId('board-material').selectOption('corr-4');
  await expect(page.getByTestId('board-mat-result')).toBeVisible();
  const d = await design(page);
  expect(d.panels[w].material).toBe('corr-4');
  expect(d.materials['corr-4'].thickness).toBe(4);
  const after = await S<any>(page, () => (window as any).__cutforge.stageBoxes());
  expect(after.colors[w]).not.toBe(before.colors[w]);
  // the wall stands at the base's front edge: its slab is now 4 mm deep (along z) instead of 3
  const depth = (b: number[]) => Math.round((b[5] - b[2]) * 100) / 100;
  expect(depth(before.panels[w])).toBeCloseTo(3, 1);
  expect(depth(after.panels[w])).toBeCloseTo(4, 1);
  // the legend lists both materials
  await expect(page.getByTestId('material-legend')).toBeVisible();
  await expect(page.getByTestId('legend-corr-4')).toContainText('1');
  // the cut plan: a heading per material
  await page.getByTestId('view-2d').click();
  await expect(page.getByTestId('mat-heading-ply-3')).toBeVisible();
  await expect(page.getByTestId('mat-heading-corr-4')).toBeVisible();
  // the export names one file per material
  await page.getByTestId('open-export').click();
  await expect(page.getByTestId('export-per-material')).toContainText('ply-3');
  await expect(page.getByTestId('export-per-material')).toContainText('corr-4');
  const names: string[] = [];
  page.on('download', (dl) => names.push(dl.suggestedFilename()));
  await page.getByTestId('export-go').click();
  await expect.poll(() => names.length).toBe(2);
  expect(names.some((n) => n.includes('-ply-3-'))).toBe(true);
  expect(names.some((n) => n.includes('-corr-4-'))).toBe(true);
  expect(errors).toEqual([]);
});

test('milestone 35: an L base extruded past its flat height is told so, and Lower to … keeps the net in one piece', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'card-0.5');
  const b = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => {
      id = cf.ops.addRootPanel(d, -60, 60, 100, 100);
      const L = [ { x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 60 }, { x: 60, y: 60 }, { x: 60, y: 120 }, { x: 0, y: 120 } ];
      d.panels[id].sketch = { kind: 'poly', pts: L, edgeIds: L.map((_: unknown, i: number) => `e${i}`) };
      cf.ops.solve(d);
    });
    cf.store.getState().select({ kind: 'panel', id });
    return id;
  });
  await page.getByTestId('extrude').click();
  // at 40 mm the closing wall folds off its neighbour; the tick shows the flat height
  await expect(page.getByTestId('flat-hinge')).toBeVisible();
  await expect(page.getByTestId('flat-tick')).toBeVisible();
  const fh = Number(await page.getByTestId('flat-tick').getAttribute('data-h'));
  expect(fh).toBeGreaterThan(40);
  expect(fh).toBeLessThan(60);
  // past it: a wall is cut as its own piece
  const f = page.getByTestId('extrude-height');
  await f.click();
  await f.press('ControlOrMeta+a');
  await f.pressSequentially('80');
  await f.press('Enter');
  await expect(page.getByTestId('flat-own')).toContainText(`Above ${fh}`);
  await page.getByTestId('extrude-go').click();
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), b);
  await expect(page.getByTestId('tray-card')).toBeVisible();
  await expect(page.getByTestId('flat-own')).toBeVisible();
  await page.getByTestId('flat-lower').click();
  await expect(page.getByTestId('flat-own')).toHaveCount(0);
  const d = await design(page);
  const tray: any = Object.values(d.trays)[0];
  expect(tray.height).toBe(fh);
  expect(Object.values(tray.fixes ?? {})).not.toContain('own');
  expect(errors).toEqual([]);
});

/** Screen point of a point on a panel's material-side face. */
const proj = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });
async function dragOn(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await page.mouse.up();
}

test.describe('milestones 29 and 42: the Board tool on faces', () => {
  test('a flat board on a wall’s inner face, snapped to the wall’s corner, made on release', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, 'ply-3');
    const { walls } = await plyBox(page);
    const back = walls[2];
    // high enough to see the back wall's inner face over the front wall
    await S(page, () => (window as any).__cutforge.setCamera([0, 200, 160], [0, 20, -30]));
    await drawBoard(page, await proj(page, back, 30, 20), await proj(page, back, 0.8, 39.2));
    const d = await design(page);
    const p: any = Object.values(d.panels).find((x: any) => x.place);
    expect(p.place).toMatchObject({ host: back, face: 1, x: 0, y: 20, rot: 0, pose: 'flat' });
    expect([p.w, p.h]).toEqual([30, 20]);
    // selected, back to Select, its card says where it is
    await expect(page.getByTestId('panel-kicker')).toContainText('inner face');
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('perpendicular, a line drawn wall to wall across a box’s base: a divider joined to the base and both walls, with slots', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, 'ply-3');
    const { base } = await plyBox(page);
    await S(page, () => (window as any).__cutforge.setCamera([0, 260, 120], [0, 0, 0]));
    // a line across the box from just inside one side wall to just inside the other (walls stand at x 0–3 and 77–80 of the base)
    await drawBoard(page, await proj(page, base, 3.8, 30), await proj(page, base, 76.2, 30), { standing: true });
    const d = await design(page);
    const id = await S<string>(page, () => (window as any).__cutforge.store.getState().selection.id);
    const p: any = d.panels[id];
    const joins = Object.values(d.connections).filter((c: any) => c.a.panelId === p.id || c.b.panelId === p.id) as any[];
    expect(joins.length).toBe(3);
    expect(joins.every((c) => !c.broken)).toBe(true);
    // its joints put slots in the base and in both side walls
    const slotted = new Set(joins.map((c) => (c.a.panelId === p.id ? c.b.panelId : c.a.panelId)));
    expect(slotted.size).toBe(3);
    expect(slotted.has(base)).toBe(true);
    for (const c of joins.filter((c) => !c.grown)) expect(c.geom.holes.length).toBeGreaterThan(0);
    await page.getByTestId('view-2d').click();
    await expect(page.getByTestId('cutplan')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Esc during the drag drops the board', async ({ page }) => {
    await start(page, 'ply-3');
    const { base } = await plyBox(page);
    await S(page, () => (window as any).__cutforge.setCamera([0, 260, 120], [0, 0, 0]));
    await boardTool(page, 'rect');
    const before = Object.keys((await design(page)).panels).length;
    const a = await proj(page, base, 20, 20), b = await proj(page, base, 50, 40);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    expect(await S<any>(page, () => (window as any).__cutforge.store.getState().panelGhost)).not.toBeNull();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await S<any>(page, () => (window as any).__cutforge.store.getState().panelGhost)).toBeNull();
    expect(Object.keys((await design(page)).panels).length).toBe(before);
    // the tool stays
    await expect(page.getByTestId('pose-flat')).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('milestone 30: one floating ✓ for every ghost', () => {
  const past = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const nShapes = async (page: Page) => Object.values((await design(page)).panels).reduce((n: number, p: any) => n + p.details.length, 0);
  async function setup(page: Page) {
    await start(page, 'ply-3');
    const b = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let id = '';
      cf.store.getState().apply((d: any) => void (id = cf.ops.addRootPanel(d, -60, 50, 120, 100)));
      cf.store.getState().select(null);
      return id;
    });
    await S(page, () => (window as any).__cutforge.setCamera([0, 300, 1], [0, 0, 0]));
    return b;
  }

  test('rectangle, circle, rounded rectangle and text: ✓ is one undo step and back to Select; ✕, Esc and another tool drop it', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const b = await setup(page);
    // ✓
    const p0 = await past(page);
    await shapeTool(page, 'rect');
    await dragOn(page, await proj(page, b, 20, 20), await proj(page, b, 50, 40));
    await expect(page.getByTestId('pending-bar')).toBeVisible();
    expect(await nShapes(page)).toBe(1);
    // its size can still change before ✓
    await page.getByTestId('detail-w').fill('35');
    await page.getByTestId('detail-w').press('Enter');
    await page.getByTestId('ghost-ok').click();
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
    expect(await past(page)).toBe(p0 + 1);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await nShapes(page)).toBe(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    expect(await nShapes(page)).toBe(1);
    // ✕
    await shapeTool(page, 'circle');
    await dragOn(page, await proj(page, b, 70, 60), await proj(page, b, 90, 80));
    expect(await nShapes(page)).toBe(2);
    await page.getByTestId('ghost-cancel').click();
    expect(await nShapes(page)).toBe(1);
    // Esc
    await shapeTool(page, 'roundrect');
    await dragOn(page, await proj(page, b, 70, 60), await proj(page, b, 90, 80));
    expect(await nShapes(page)).toBe(2);
    await page.keyboard.press('Escape');
    expect(await nShapes(page)).toBe(1);
    // another tool drops it
    await shapeTool(page, 'rect');
    await dragOn(page, await proj(page, b, 70, 60), await proj(page, b, 90, 80));
    expect(await nShapes(page)).toBe(2);
    await shapeTool(page, 'circle');
    expect(await nShapes(page)).toBe(1);
    // text: placed, then ✓
    await page.getByTestId('tool-text').click();
    const q = await proj(page, b, 60, 70);
    await page.mouse.click(q.x, q.y);
    await expect(page.getByTestId('pending-bar')).toBeVisible();
    await page.keyboard.press('Enter');
    expect(await nShapes(page)).toBe(2);
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('grow and extrude are confirmed on the stage', async ({ page }) => {
    const b = await setup(page);
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'edge', panelId: id, edge: 'e0' }), b);
    await expect(page.getByTestId('grow-ghost-bar')).toBeVisible();
    const p0 = await past(page);
    await page.getByTestId('grow-go').click();
    expect(Object.keys((await design(page)).panels)).toHaveLength(2);
    expect(await past(page)).toBe(p0 + 1);
    // the card no longer has its own Grow button
    await expect(page.getByTestId('edgebar')).toHaveCount(0);
  });

  test('the cut plan: a drawn shape waits for ✓', async ({ page }) => {
    await setup(page);
    await page.getByTestId('view-2d').click();
    await shapeTool(page, 'rect');
    const piece = page.locator('path.piece').first();
    const bb = (await piece.boundingBox())!;
    // (the sheet stands clear of the open shapes menu)
    await dragOn(page, { x: bb.x + bb.width * 0.15, y: bb.y + bb.height * 0.3 }, { x: bb.x + bb.width * 0.45, y: bb.y + bb.height * 0.6 });
    await expect(page.getByTestId('pending-bar')).toBeVisible();
    await page.getByTestId('ghost-ok').click();
    await expect(page.getByTestId('pending-bar')).toHaveCount(0);
    expect(await nShapes(page)).toBe(1);
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('milestone 31: Shift-click three floor panels, distribute them, undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const ids = await S<string[]>(page, () => {
    const cf = (window as any).__cutforge;
    let out: string[] = [];
    cf.store.getState().apply((d: any) => void (out = [cf.ops.addRootPanel(d, -220, 20, 40, 30), cf.ops.addRootPanel(d, -40, 30, 20, 40), cf.ops.addRootPanel(d, 160, 10, 50, 30)]));
    cf.store.getState().select(null);
    return out;
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 500, 1], [0, 0, 0]));
  await page.waitForTimeout(300);
  const sizes = [[40, 30], [20, 40], [50, 30]];
  // under load the camera may still be settling: click again until each one is in the selection
  for (let i = 0; i < 3; i++) {
    await expect(async () => {
      const cur: string[] = await S(page, () => {
        const s = (window as any).__cutforge.store.getState().selection;
        return s?.kind === 'panel' ? (s.ids ?? [s.id]) : [];
      });
      if (cur.includes(ids[i])) return;
      const q = await proj(page, ids[i], sizes[i][0] / 2, sizes[i][1] / 2);
      if (i) await page.keyboard.down('Shift');
      await page.mouse.click(q.x, q.y);
      if (i) await page.keyboard.up('Shift');
      const now: string[] = await S(page, () => {
        const s = (window as any).__cutforge.store.getState().selection;
        return s?.kind === 'panel' ? (s.ids ?? [s.id]) : [];
      });
      expect(now).toContain(ids[i]);
    }).toPass({ timeout: 10_000 });
  }
  await expect(page.getByTestId('inspector-multi-panel')).toContainText('3 panels selected');
  const before = await design(page);
  await page.getByTestId('panel-dist-hgap').click();
  const d = await design(page);
  const x0 = (id: string) => d.panels[id].frame.o[0];
  const gap1 = x0(ids[1]) - (x0(ids[0]) + 40), gap2 = x0(ids[2]) - (x0(ids[1]) + 20);
  expect(gap1).toBeCloseTo(gap2, 6);
  await page.getByTestId('undo').click();
  expect((await design(page)).panels[ids[1]].frame.o).toEqual(before.panels[ids[1]].frame.o);
  // the panels stay selected; Shift-click takes one out again
  const q = await proj(page, ids[0], 20, 15);
  await page.keyboard.down('Shift');
  await page.mouse.click(q.x, q.y);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('inspector-multi-panel')).toContainText('2 panels selected');
  expect(errors).toEqual([]);
});

test('milestone 33: copy two shapes from the base, paste them onto a wall at its centre, undo in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const { base, walls } = await plyBox(page);
  const back = walls[2];
  const shapes = await S<string[]>(page, (b: string) => {
    const cf = (window as any).__cutforge;
    let out: string[] = [];
    cf.store.getState().apply((d: any) => void (out = [cf.ops.addDetail(d, b, 'circle', 'cut', 20, 20, 8, 8), cf.ops.addDetail(d, b, 'rect', 'cut', 40, 25, 10, 6)]));
    cf.store.getState().select({ kind: 'detail', id: out[1], ids: out });
    return out;
  }, base);
  await page.keyboard.press('ControlOrMeta+c');
  await S(page, () => (window as any).__cutforge.setCamera([0, 200, 160], [0, 20, -30]));
  await page.waitForTimeout(300);
  const W = (await design(page)).panels[back];
  // over the back wall's inner face, a hair off its centre: the paste follows and snaps there
  const c = await proj(page, back, W.w / 2 + 0.6, W.h / 2 - 0.4);
  await page.mouse.move(c.x - 30, c.y);
  await page.mouse.move(c.x, c.y, { steps: 4 });
  const p0 = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await page.keyboard.press('ControlOrMeta+v');
  await page.mouse.move(c.x + 1, c.y, { steps: 2 });
  await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.click(c.x, c.y);
  await expect(page.getByTestId('pending-bar')).toBeVisible();
  await page.getByTestId('ghost-ok').click();
  let d = await design(page);
  const pasted = d.panels[back].details;
  expect(pasted).toHaveLength(2);
  // the layout is kept: same offsets between them
  const src = d.panels[base].details;
  expect(pasted[1].cx - pasted[0].cx).toBeCloseTo(src[1].cx - src[0].cx, 9);
  expect(pasted[1].cy - pasted[0].cy).toBeCloseTo(src[1].cy - src[0].cy, 9);
  // the group's box is centred on the wall
  const minX = Math.min(pasted[0].cx - 4, pasted[1].cx - 5), maxX = Math.max(pasted[0].cx + 4, pasted[1].cx + 5);
  const minY = Math.min(pasted[0].cy - 4, pasted[1].cy - 3), maxY = Math.max(pasted[0].cy + 4, pasted[1].cy + 3);
  expect((minX + maxX) / 2).toBeCloseTo(W.w / 2, 6);
  expect((minY + maxY) / 2).toBeCloseTo(W.h / 2, 6);
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(p0 + 1);
  await page.getByTestId('undo').click();
  d = await design(page);
  expect(d.panels[back].details).toHaveLength(0);
  expect(d.panels[base].details.map((x: any) => x.id)).toEqual(shapes);
  expect(errors).toEqual([]);
});

test('milestone 35: Ctrl-drag along an edge from a third to the middle grows a panel on exactly that part', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const b = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => void (id = cf.ops.addRootPanel(d, -60, 40, 120, 80)));
    cf.store.getState().select(null);
    return id;
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 220, 200], [0, 0, 0]));
  await settle(page);
  // hover the panel so its edges can be picked, then Ctrl-drag along the front edge (e0) from ~40 to ~60 mm
  const mid = await proj(page, b, 60, 40);
  await page.mouse.move(mid.x, mid.y);
  const a = await proj(page, b, 40.6, 0), z = await proj(page, b, 59.5, 0);
  await page.mouse.move(a.x, a.y, { steps: 4 });
  // (Cmd on a Mac, where Ctrl and a press is a right click)
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.down();
  await page.mouse.move((a.x + z.x) / 2, (a.y + z.y) / 2, { steps: 4 });
  await expect(page.getByTestId('span-pick-label')).toBeVisible();
  await page.mouse.move(z.x, z.y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('ControlOrMeta');
  const g = await S<any>(page, () => (window as any).__cutforge.store.getState().grow);
  expect(g.span[0]).toBeCloseTo(40, 6);
  expect(g.span[1]).toBeCloseTo(60, 6);
  await page.getByTestId('grow-go').click();
  const d = await design(page);
  const c: any = Object.values(d.connections).find((x: any) => x.grown);
  expect(c.span[0]).toBeCloseTo(40, 6);
  expect(c.span[1]).toBeCloseTo(60, 6);
  expect(errors).toEqual([]);
});

test.describe('the Board tool, joints view and grow bar (follow-ups, milestone 42)', () => {
  const proj = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });

  test('the Board tool draws in one drag; Standing board is its own button; P switches between them', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, 'ply-3');
    const st = () => S<any>(page, () => {
      const s = (window as any).__cutforge.store.getState();
      return { tool: s.tool, past: s.past.length, sel: s.selection, ghost: s.panelGhost, n: Object.keys(s.design.panels).length };
    });
    const world = (x: number, y: number, z: number) => S<{ x: number; y: number }>(page, (a: number[]) => (window as any).__cutforge.projectWorld(a[0], a[1], a[2]), [x, y, z]);
    await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
    await page.waitForTimeout(300);
    // 1. the Shapes tool's rectangle as a board (milestone 75): Flat and Standing on its card; Flat checks only Flat
    await boardTool(page, 'rect');
    const main = page.getByTestId('pose-flat'), fly = page.getByTestId('pose-standing');
    await expect(main).toContainText('Flat');
    await expect(fly).toContainText('Standing');
    await expect(fly).toBeVisible();
    await main.click();
    await expect(main).toHaveAttribute('aria-checked', 'true');
    await expect(fly).toHaveAttribute('aria-checked', 'false');
    // 2. a drag on the floor: a floor board at the dragged size, selected, back to Select, one more undo step
    const s0 = await st();
    await drawBoard(page, await world(-40, 0, 30), await world(40, 0, -30));
    let s = await st();
    expect(s.n).toBe(s0.n + 1);
    expect(s.tool).toBe('select');
    expect(s.past).toBe(s0.past + 1);
    expect(s.ghost).toBeNull();
    const board = s.sel.id as string;
    let d = await design(page);
    expect([d.panels[board].w, d.panels[board].h]).toEqual([80, 60]);
    expect(d.panels[board].frame.o).toEqual([-40, 0, 30]);
    await expect(page.getByTestId('panel-ghost-bar')).toHaveCount(0);
    // 3. Standing, a line on the board's top face about 5° off level: a standing board, level, 40 mm tall
    await boardTool(page, 'rect', { standing: true });
    await expect(fly).toHaveAttribute('aria-checked', 'true');
    await expect(main).toHaveAttribute('aria-checked', 'false');
    const p1 = await st();
    await drawBoard(page, await proj(page, board, 10, 30), await proj(page, board, 60, 34.4), { standing: true });
    s = await st();
    expect(s.tool).toBe('select');
    let standing: any = (await design(page)).panels[s.sel.id];
    expect(standing.place).toMatchObject({ host: board, pose: 'standing' });
    expect(Math.abs(standing.place.rot) % 180).toBeCloseTo(0, 6);
    expect(standing.h).toBe(40);
    expect(s.past).toBe(p1.past + 1);
    await page.keyboard.press('ControlOrMeta+z');
    expect((await st()).n).toBe(p1.n);
    // again; then the card's Flip side and the stage's flip badge move its material, the card's H field its height
    await drawBoard(page, await proj(page, board, 10, 30), await proj(page, board, 60, 30), { standing: true });
    const sid = (await st()).sel.id as string;
    // (the badge is one of Turn's: WORKSHOP_CONTROLS_PLAN.md)
    await page.keyboard.press('2');
    await expect(page.getByTestId('placed-flip-badge')).toBeVisible();
    await page.getByTestId('placed-flip').click();
    expect((await design(page)).panels[sid].place.side).toBe(-1);
    await page.getByTestId('placed-flip-badge').click();
    expect((await design(page)).panels[sid].place.side).toBe(1);
    await setNum(page, 'panel-h', '25');
    standing = (await design(page)).panels[sid];
    expect(standing.h).toBe(25);
    expect(standing.place).toMatchObject({ host: board, pose: 'standing' });
    // 4. on a tray's base, a line with the Divider tool (milestone 44: Standing board makes boards only): a divider joined at both ends; the note shows while drawing
    const tray = await S<{ base: string; walls: string[] }>(page, () => {
      const cf = (window as any).__cutforge;
      let out: any;
      cf.store.getState().apply((dd: any) => {
        const b = cf.ops.addRootPanel(dd, 80, 40, 120, 80);
        cf.ops.addTray(dd, b, 40);
        out = { base: b, walls: Object.values(dd.connections).filter((c: any) => c.grown && c.a.panelId === b).map((c: any) => c.b.panelId) };
      });
      cf.store.getState().select(null);
      return out;
    });
    await page.waitForTimeout(200);
    await page.getByTestId('tool-divider').click();
    await expect(page.getByTestId('tool-divider')).toHaveAttribute('aria-pressed', 'true');
    const a = await proj(page, tray.base, 60, 20), b = await proj(page, tray.base, 60, 60);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await expect(page.getByTestId('divider-live')).toHaveAttribute('data-kind', 'divider');
    await page.mouse.up();
    // it waits for ✓, showing what its ends meet
    await expect(page.getByTestId('div-mark-board')).toHaveCount(2);
    // ✓ (Enter: this tray is far right, where the card covers the bar)
    await page.keyboard.press('Enter');
    d = await design(page);
    const div = (await st()).sel.id as string;
    expect(d.panels[div].divider).toBeTruthy();
    expect(d.panels[div].place.host).toBe(tray.base);
    // its ends, not its joint with the base
    const ends = Object.values(d.connections).filter((c: any) => !c.grown && (c.a.panelId === div || c.b.panelId === div) && c.a.panelId !== tray.base && c.b.panelId !== tray.base) as any[];
    expect(ends).toHaveLength(2);
    for (const c of ends) expect(tray.walls).toContain(c.a.panelId === div ? c.b.panelId : c.a.panelId);
    expect(ends.every((c) => !c.broken)).toBe(true);
    // 5. P chooses Board (even after Standing board was used); P again switches to Standing board, and back
    await page.getByTestId('tool-select').click();
    await page.keyboard.press('p');
    await expect(main).toHaveAttribute('aria-checked', 'true');
    await expect(fly).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('p');
    await expect(fly).toHaveAttribute('aria-checked', 'true');
    await expect(main).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('p');
    await expect(main).toHaveAttribute('aria-checked', 'true');
    // 6. a click without a drag makes nothing; Esc during a drag makes nothing
    await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
    await page.waitForTimeout(300);
    const n0 = (await st()).n;
    const empty = await world(-150, 0, 100);
    await page.mouse.click(empty.x, empty.y);
    expect((await st()).n).toBe(n0);
    expect((await st()).tool).toBe('panel');
    const e1 = await world(-200, 0, 100), e2 = await world(-120, 0, 100);
    await page.mouse.move(e1.x, e1.y);
    await page.mouse.down();
    await page.mouse.move(e2.x, e2.y, { steps: 5 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect((await st()).n).toBe(n0);
    expect(errors).toEqual([]);
  });

  test('Standing is beside Flat on the Shapes card, in both languages', async ({ page }) => {
    await start(page, 'ply-3');
    for (const lang of ['en', 'he']) {
      await S(page, (l: string) => (window as any).__cutforge.store.getState().setLang(l), lang);
      await boardTool(page, 'rect');
      const main = page.getByTestId('pose-flat'), fly = page.getByTestId('pose-standing');
      await expect(fly).toBeVisible();
      const m = (await main.boundingBox())!, f = (await fly.boundingBox())!;
      expect(Math.abs(f.y - m.y)).toBeLessThan(1);
      await fly.click();
      expect(await S(page, () => { const s = (window as any).__cutforge.store.getState(); return [s.tool, s.panelPose]; })).toEqual(['panel', 'standing']);
      await main.click();
      expect(await S(page, () => { const s = (window as any).__cutforge.store.getState(); return [s.tool, s.panelPose]; })).toEqual(['panel', 'flat']);
      await page.getByTestId('tool-select').click();
    }
  });

  // above the arrow, clear of it, since 6 December 2026: below the top edge it lay on the wall and, on a low wall, on
  // the angle's label at its foot
  test('the grow ghost’s ✓ sits above its height arrow, off the wall', async ({ page }) => {
    await start(page, 'ply-3');
    const { base } = await plyBox(page);
    await S(page, () => (window as any).__cutforge.store.getState().apply((d: any) => void (window as any).__cutforge.ops.addRootPanel(d, 80, 30, 80, 60)));
    const free = await S<string>(page, () => (window as any).__cutforge.store.getState().design.order.at(-1));
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'edge', panelId: id, edge: 'e0' }), free);
    await page.getByTestId('fit-view').click();
    await page.waitForTimeout(400);
    const arrow = await S<{ x: number; y: number }>(page, () => (window as any).__cutforge.handleAt('ghost-height'));
    const bar = (await page.getByTestId('grow-ghost-bar').boundingBox())!;
    expect(bar.y + bar.height).toBeLessThan(arrow.y - 40);
    void base;
  });

  test('a tab-and-slot joint’s label offers how its tabs hold: self-locking, bolts', async ({ page }) => {
    await start(page, 'ply-3');
    const div = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let id = '';
      cf.store.getState().apply((d: any) => {
        const b = cf.ops.addRootPanel(d, -80, 50, 160, 100);
        cf.ops.addTray(d, b, 50);
        id = cf.ops.addDivider(d, b, 'e3', 70, 40);
      });
      cf.store.getState().select({ kind: 'panel', id });
      return id;
    });
    await page.getByTestId('fit-view').click();
    await page.getByTestId('toggle-joints').click();
    await page.getByTestId('seam-pill-tabslot').first().click();
    await expect(page.getByTestId('joint-tablen-snap')).toBeVisible();
    await expect(page.getByTestId('joint-tablen-bolt')).toBeVisible();
    await page.getByTestId('joint-tablen-snap').click();
    await expect.poll(async () => Object.values((await design(page)).connections).filter((c: any) => c.tabLen === 'snap' && (c.a.panelId === div || c.b.panelId === div)).length).toBe(1);
    // the card's list says the same, and offers bolts on plywood
    await page.getByTestId('seam-pill-tabslot').first().click();
    await page.getByTestId('joint-more').click();
    await expect(page.getByTestId('conn-tablen')).toBeVisible();
  });
});
