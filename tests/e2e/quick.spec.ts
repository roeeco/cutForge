// Quick build (milestones 37–41): a browser that chose Quick build, with
// five actions and no joint controls; Workshop is today's editor; parts made
// with Workshop tools show read-only in Quick build.
import { test, expect, type Page } from '@playwright/test';
import { drawBoard, QUICK_STATE, pickLevel, quickShape, pickMaterial, needsLevel, needsMissions } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));

// a browser in Quick build (a new one starts in the Workshop: see the last test)
test.use({ storageState: QUICK_STATE });

test('Quick build: five actions, no joint controls, Workshop parts read-only', async ({ page }) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await expect(page.getByTestId('mode-quick')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('tour-nudge')).toHaveCount(0);
  await expect(page.getByTestId('quick-guide')).toBeVisible();
  // LEAN_LEVELS_PLAN.md: the bar is Quick build's toolbar: Build's tools, then Details' shapes
  for (const a of ['box', 'board', 'wall', 'divider-tool', 'lid']) await expect(page.getByTestId(`add-${a}`)).toBeVisible();
  await expect(page.getByTestId('tool-shapes')).toHaveCount(0);
  await expect(page.getByTestId('op-cut')).toHaveCount(0);

  // the settings card: no joints or snapping, material read-only
  await expect(page.getByTestId('inspector-design')).toBeVisible();
  // the joints can be chosen in Quick build too: wall to base and corners
  await expect(page.getByTestId('settings-joints')).toBeVisible();
  await expect(page.getByTestId('settings-snapping')).toHaveCount(0);
  await expect(page.getByTestId('settings-material')).toBeVisible();

  // a box, and a board with a leaning wall (made in Workshop)
  const ids = await S<{ walls: string[]; lean: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -60, 45, 120, 90);
      const walls = [0, 1, 2, 3].map((e) => cf.ops.growPanel(d, b, e, { height: 45, angle: 90, dir: 'up' }).panelId);
      cf.ops.autoConnect(d);
      const b2 = cf.ops.addRootPanel(d, 120, 45, 80, 60);
      const lean = cf.ops.growPanel(d, b2, 0, { height: 40, angle: 70, dir: 'up' }).panelId;
      out = { walls, lean };
    });
    return out;
  });
  const before = await design(page);
  await page.getByTestId('fit-view').click();
  // the joints view's button is on the card (milestone 140), named by its words: Quick build's are "How it's built"
  await expect(page.getByTestId('toggle-joints')).toHaveAccessibleName("How it's built");

  // a wall: no joint list, no hinge; More… shows the Workshop card
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), ids.walls[0]);
  await expect(page.getByTestId('inspector-panel')).toBeVisible();
  await expect(page.getByTestId('joints-advanced')).toHaveCount(0);
  await expect(page.getByTestId('panel-hinge-field')).toHaveCount(0);
  await page.getByTestId('quick-more').click();
  await expect(page.getByTestId('joints-advanced')).toBeVisible();
  await expect(page.getByTestId('panel-hinge-field')).toBeVisible();
  // … until the selection changes
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), ids.walls[1]);
  await expect(page.getByTestId('joints-advanced')).toHaveCount(0);

  // the leaning wall is shown read-only
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), ids.lean);
  await expect(page.getByTestId('inspector-readonly')).toBeVisible();
  await expect(page.getByTestId('readonly-why')).toContainText('angle');
  await expect(page.getByTestId('panel-w')).toHaveCount(0);

  // a key starts an action: H is a hole, cut out
  await page.locator('body').click({ position: { x: 5, y: 400 } }).catch(() => {});
  await page.keyboard.press('h');
  expect(await S(page, () => { const s = (window as any).__cutforge.store.getState(); return [s.tool, s.shapeOp]; })).toEqual(['circle', 'cut']);
  await page.keyboard.press('v');

  // Open in Workshop: today's editor, the same design
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), ids.lean);
  await page.getByTestId('quick-open-workshop').click();
  await expect(page.getByTestId('mode-workshop')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('tool-divider')).toBeVisible();
  await expect(page.getByTestId('tool-shapes')).toBeVisible();
  await expect(page.getByTestId('panel-hinge-field')).toBeVisible();
  await expect(page.getByTestId('add-bar')).toHaveCount(0);
  expect(await design(page)).toBe(before);
  // the choice is kept for this browser
  await page.reload();
  await expect(page.getByTestId('mode-workshop')).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

const pt = (page: Page, x: number, y: number, z: number) => S<{ x: number; y: number }>(page, (a: number[]) => (window as any).__cutforge.projectWorld(a[0], a[1], a[2]), [x, y, z]);
const onFace = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });
async function drag(page: Page, a: { x: number; y: number }, b: { x: number; y: number }) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}
const st = (page: Page) => S<any>(page, () => { const s = (window as any).__cutforge.store.getState(); return { tool: s.tool, past: s.past.length, order: s.design.order, sel: s.selection }; });

test('the five actions: Box, two Dividers, Lid, Hole, Text and a Sticker, each one ✓ and one undo step', async ({ page }) => {
  needsLevel('quick');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => (window as any).__cutforge.setCamera([0, 300, 260], [0, 0, 0]));
  await page.waitForTimeout(300);

  // Box: drag the footprint on the floor; the walls rise at 45 mm; ✓
  await page.getByTestId('add-box').click();
  await expect(page.getByTestId('quick-card-box')).toBeVisible();
  await drag(page, await pt(page, -60, 0, -45), await pt(page, 60, 0, 45));
  await expect(page.getByTestId('extrude-go')).toBeVisible();
  await page.getByTestId('extrude-go').click();
  let s = await st(page);
  expect(s.past).toBe(1);
  expect(s.tool).toBe('select');
  const d0 = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  const base = d0.order[0];
  expect(d0.order).toHaveLength(5);
  const wallAt = (d: any, e: string) => (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === base && c.a.edge === e).b.panelId;
  const back = wallAt(d0, 'e2'), front = wallAt(d0, 'e0');
  expect(d0.panels[front].h).toBeGreaterThan(40);

  // two Dividers: lines across the base from the front wall to the back one (seen from above)
  await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
  await page.waitForTimeout(300);
  for (const x of [40, 80]) {
    await page.getByTestId('add-divider-tool').click();
    await drag(page, await onFace(page, base, x, 6), await onFace(page, base, x, 84));
    await expect(page.getByTestId('divider-makes')).toHaveAttribute('data-kind', 'divider');
    await page.getByTestId('ghost-ok').click();
  }
  s = await st(page);
  expect(s.past).toBe(3);
  expect(s.order).toHaveLength(7);
  const d1 = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  // milestone 44: dividers stand on the base, drawn as lines
  const divs = (Object.values(d1.panels) as any[]).filter((p) => p.divider && p.place?.host === base);
  expect(divs).toHaveLength(2);

  // Lid: the Wall tool, click the back wall's top edge: on plywood the ghost closes the box with a lid that
  // lifts off (milestone 73: never a board finger-jointed shut), ✓
  await S(page, () => (window as any).__cutforge.setCamera([0, 300, 260], [0, 0, 0]));
  await page.waitForTimeout(300);
  await page.getByTestId('add-wall').click();
  const bw = d0.panels[back];
  const e2 = await S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.project(a.id, a.x, a.y), { id: back, x: bw.w * 0.2, y: bw.h });
  await page.mouse.move(e2.x, e2.y, { steps: 3 });
  await page.mouse.click(e2.x, e2.y);
  await expect(page.getByTestId('grow-go')).toBeVisible();
  // Quick build: no angle dial on the ghost
  await expect(page.getByTestId('ghost-hinge')).toHaveCount(0);
  await expect(page.getByTestId('grow-closes')).toHaveAttribute('data-lid', 'liftoff');
  await page.getByTestId('grow-go').click();
  s = await st(page);
  expect(s.past).toBe(4);
  // plywood's lid that lifts off (milestone 79): a Flat lid, one board
  expect(s.order).toHaveLength(8);
  expect(s.tool).toBe('select');
  const dl = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  expect((Object.values(dl.panels) as any[]).filter((p) => p.lidOf?.kind === 'flat')).toHaveLength(1);
  expect((Object.values(dl.connections) as any[]).some((c) => c.grown && c.a.panelId === back && c.a.edge === 'e2')).toBe(false);
  await expect(page.getByTestId('lid-section')).toHaveAttribute('data-lid', 'liftoff');

  // Hole on the front wall (seen from the front), then Text and a Sticker
  await S(page, () => (window as any).__cutforge.setCamera([0, 60, 320], [0, 20, 0]));
  await page.waitForTimeout(300);
  const fw = dl.panels[front];
  await quickShape(page, 'circle');
  await drag(page, await onFace(page, front, fw.w * 0.2, fw.h * 0.4), await onFace(page, front, fw.w * 0.2 + 12, fw.h * 0.4 + 12));
  await page.getByTestId('ghost-ok').click();
  await quickShape(page, 'text');
  const tp = await onFace(page, front, fw.w * 0.55, fw.h * 0.5);
  await page.mouse.click(tp.x, tp.y);
  await page.getByTestId('ghost-ok').click();
  await quickShape(page, 'sticker');
  await page.getByTestId('sticker-heart').click();
  const sp = await onFace(page, front, fw.w * 0.85, fw.h * 0.5);
  await page.mouse.click(sp.x, sp.y);
  await page.getByTestId('ghost-ok').click();
  s = await st(page);
  expect(s.past).toBe(7);
  expect(s.tool).toBe('select');
  const d2 = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  const ops = d2.panels[front].details.map((x: any) => [x.shape, x.op]);
  expect(ops).toEqual([['circle', 'cut'], ['text', 'engrave'], ['path', 'engrave']]);

  // seven actions, seven undos: back to the empty design
  for (let i = 0; i < 7; i++) await page.getByTestId('undo').click();
  expect((await st(page)).order).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe('Workshop', () => {
  test.use({ storageState: { cookies: [], origins: ['http://localhost:5199'].map((origin) => ({ origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.viewPrefs', value: JSON.stringify({ mode: 'workshop' }) }] })) } });
  test('on a box’s base: the Board tool’s standing line is a standing board; the Divider tool’s line is a divider (milestone 44)', async ({ page }) => {
    await page.goto('/');
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    const base = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let b = '';
      cf.store.getState().apply((d: any) => {
        b = cf.ops.addRootPanel(d, -60, 45, 120, 90);
        cf.ops.addTray(d, b, 45);
      });
      cf.store.getState().select(null);
      return b;
    });
    await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
    await page.waitForTimeout(300);
    // perpendicular on: a line from wall to wall is a standing board, made on release (milestone 44: never a divider)
    await drawBoard(page, await onFace(page, base, 70, 6), await onFace(page, base, 70, 84), { standing: true });
    let d = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
    const on = (dd: any) => (Object.values(dd.panels) as any[]).filter((p) => p.place?.host === base);
    expect(on(d).map((p) => !!p.divider)).toEqual([false]);
    expect((await st(page)).tool).toBe('select');
    // the Divider tool: a short line across, then ✓, makes a divider from wall to wall
    await page.getByTestId('tool-divider').click();
    await drag(page, await onFace(page, base, 30, 30), await onFace(page, base, 30, 60));
    await expect(page.getByTestId('divider-makes')).toHaveAttribute('data-kind', 'divider');
    await page.getByTestId('ghost-ok').click();
    d = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
    const div = on(d).find((p) => p.divider);
    expect(div).toBeTruthy();
    expect(div.w).toBeCloseTo(90, 3);
    expect((await st(page)).tool).toBe('select');
  });
});

test('guardrails: a circle dragged toward the edge stops at the keep-out zone, says why, and the badge stays green (milestone 39)', async ({ page }) => {
  needsLevel('quick');
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const { p, c } = await S<{ p: string; c: string }>(page, () => {
    const cf = (window as any).__cutforge;
    const out: any = {};
    cf.store.getState().apply((d: any) => {
      out.p = cf.ops.addRootPanel(d, -60, 40, 120, 80);
      out.c = cf.ops.addDetail(d, out.p, 'circle', 'cut', 60, 40, 12, 12);
    });
    cf.store.getState().select({ kind: 'detail', id: out.c, ids: [out.c] });
    return out;
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 300, 1], [0, 0, 0]));
  await page.waitForTimeout(300);
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('sheet-meter')).toHaveAttribute('data-sheets', '1');
  const a = await onFace(page, p, 60, 40), b = await onFace(page, p, 140, 40);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await expect(page.getByTestId('guard-tip')).toBeVisible();
  await expect(page.getByTestId('guard-tip')).toContainText('from the edge');
  await page.mouse.up();
  const cx = await S<number>(page, (id: string) => (window as any).__cutforge.store.getState().design.order.flatMap((k: string) => (window as any).__cutforge.store.getState().design.panels[k].details).find((x: any) => x.id === id).cx, c);
  expect(cx).toBeGreaterThan(100);
  expect(cx).toBeLessThanOrEqual(120 - 2 - 6 + 1e-6);
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
});

test.describe('Workshop to Quick build', () => {
  test.use({ storageState: { cookies: [], origins: ['http://localhost:5199'].map((origin) => ({ origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.viewPrefs', value: JSON.stringify({ mode: 'workshop' }) }] })) } });
  test('a panel resized under its shape in Workshop: Quick build says 1 thing to fix, and the fix clears it (milestone 39)', async ({ page }) => {
    needsLevel('quick');
    await page.goto('/');
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    const p = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let id = '';
      cf.store.getState().apply((d: any) => {
        id = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        cf.ops.addDetail(d, id, 'circle', 'cut', 85, 40, 12, 12);
      });
      cf.store.getState().select({ kind: 'panel', id });
      return id;
    });
    await page.getByTestId('panel-w').fill('92');
    await page.getByTestId('panel-w').press('Enter');
    await expect.poll(() => S<number>(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].w, p)).toBe(92);
    await pickLevel(page, 'quick');
    await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-n', '1');
    await expect(page.getByTestId('ready-badge')).toHaveText('1 thing to fix');
    await page.getByTestId('ready-badge').click();
    await page.getByTestId('ready-fix').click();
    await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
    await expect(page.getByTestId('ready-badge')).toHaveText('Ready to cut ✓');
  });
});

for (const lang of ['en', 'he'])
test(`mission (${lang}): Pencil box — size the compartments until the pencils fit, engrave a name: the checklist completes and the badge is green (milestones 40–41)`, async ({ page }) => {
  needsLevel('quick');
  needsMissions();
  const t0 = Date.now();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  if (lang === 'he') await page.getByTestId('lang-toggle-dialog').click();
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-missions').click();
  await page.getByTestId('mission-pencil-box').click();
  await page.getByTestId('start-mission').click();
  await expect(page.getByTestId('mission-panel')).toBeVisible();
  await expect(page.getByTestId('goal-fits-pencil')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('goal-compartments-3')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('goal-name')).toHaveAttribute('data-ok', 'false');
  await expect(page.getByTestId('content-tag')).toHaveAttribute('data-ok', 'false');
  await S(page, () => (window as any).__cutforge.setCamera([0, 330, 60], [0, 0, 0]));
  await page.waitForTimeout(300);
  // where a divider's slab starts across the box (milestone 44: from the line it is drawn as)
  const offset = (id: string) => S<number>(page, (k: string) => { const d = (window as any).__cutforge.store.getState().design; return d.panels[k].divider.at.y - d.material.thickness / 2; }, id);
  // a divider's compartment sizes are on the stage: type the size wanted
  async function compartment(id: string, label: number, size: number) {
    await S(page, (k: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: k }), id);
    await page.getByTestId(`div-comp-${label}`).click();
    await page.getByTestId(`div-comp-${label}-input`).fill(String(size));
    await page.getByTestId(`div-comp-${label}-input`).press('Enter');
  }
  // version 2 of the mission (milestone 106): its two dividers, front to back, and its front wall (on the base's first edge)
  const [div1, div2, front] = await S<string[]>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    const divs = d.order.filter((k: string) => d.panels[k].divider).sort((a: string, b: string) => d.panels[a].divider.at.y - d.panels[b].divider.at.y);
    const base = d.order.find((k: string) => !d.panels[k].divider && Object.values(d.connections).some((c: any) => c.grown && c.a.panelId === k));
    const fw = (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === base && c.a.edge === 'e0').b.panelId;
    return [...divs, fw];
  });
  // the back compartment 10 mm, then the front one 34 mm: room for 12 pencils
  await compartment(div2, 2, 10);
  await compartment(div1, 0, 34);
  expect(await offset(div1)).toBeGreaterThan(33);
  await expect(page.getByTestId('goal-fits-pencil')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('content-tag')).toHaveAttribute('data-ok', 'true');
  // a name engraved on the front wall
  await S(page, () => (window as any).__cutforge.setCamera([0, 90, 300], [0, 15, 0]));
  await page.waitForTimeout(300);
  await quickShape(page, 'text');
  const fw = await S<any>(page, (k: string) => (window as any).__cutforge.store.getState().design.panels[k], front);
  const p = await onFace(page, front, fw.w / 2, fw.h / 2);
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('ghost-ok').click();
  await page.getByTestId('text-value').fill(lang === 'he' ? 'מאיה' : 'Maya');
  await page.getByTestId('text-value').blur();
  await expect(page.getByTestId('goal-name')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('mission-panel')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('mission-panel')).toHaveAttribute('data-stars', '3');
  await expect(page.getByTestId('ready-badge')).toHaveAttribute('data-ok', 'true');
  // the mission and the objects survive a reload
  await expect(page.getByTestId('save-state')).toHaveAttribute('class', /\bsaved\b/);
  await page.reload();
  await expect(page.getByTestId('mission-panel')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('content-tag')).toHaveAttribute('data-ok', 'true');
  expect(errors).toEqual([]);
  // a classroom run-through: well inside a lesson (milestone 41)
  expect(Date.now() - t0).toBeLessThan(20 * 60_000);
});

test('Quick build: the material can be changed (its kerf and clearance stay read-only)', async ({ page }) => {
  needsLevel('quick');
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await page.getByTestId('material-pill').click();
  await page.getByTestId('drawer-mat-card-0.5').click();
  await expect.poll(() => S<string>(page, () => (window as any).__cutforge.store.getState().design.material.id)).toBe('card-0.5');
  await page.getByTestId('drawer-close').click();
  await page.getByTestId('settings-head-material').click();
  await expect(page.getByTestId('settings-kerf-default')).toBeDisabled();
  await expect(page.getByTestId('settings-kerf-custom')).toBeDisabled();
});

test.describe('a new browser', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('starts in the Workshop; Quick build is one click away', async ({ page }) => {
    needsLevel('quick');
    await page.goto('/');
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    await expect(page.getByTestId('mode-workshop')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('tool-divider')).toBeVisible();
    await pickLevel(page, 'quick');
    await expect(page.getByTestId('add-bar')).toBeVisible();
  });
});

test('Quick build: a joint’s menu changes it, and the joints view shows only the selected panel’s joints', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; walls: string[] }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -60, 45, 120, 90);
      const walls = [0, 1, 2, 3].map((e) => cf.ops.growPanel(d, b, e, { height: 45, angle: 90, dir: 'up', kind: 'finger' }).panelId);
      cf.ops.autoConnect(d);
      out = { base: b, walls };
    });
    cf.store.getState().select(null);
    return out;
  });
  await page.getByTestId('fit-view').click();
  await page.getByTestId('toggle-joints').click();
  // nothing selected: no labels, and the hint says to select a panel
  await expect(page.locator('[data-testid^=seam-pill-]')).toHaveCount(0);
  await expect(page.locator('.view-hint')).toContainText('select a panel');
  // a wall: only its joints
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), ids.walls[0]);
  const mine = await S<number>(page, (id: string) => (Object.values((window as any).__cutforge.store.getState().design.connections) as any[]).filter((c) => c.a.panelId === id || c.b.panelId === id).length, ids.walls[0]);
  await expect(page.locator('[data-testid^=seam-pill-]')).toHaveCount(mine);
  // the menu works in Quick build
  await page.locator('[data-testid^=seam-pill-]').first().click();
  await expect(page.getByTestId('joint-kind-tabslot')).toBeEnabled();
  await page.getByTestId('joint-kind-tabslot').click();
  await expect.poll(() => S<number>(page, () => (Object.values((window as any).__cutforge.store.getState().design.connections) as any[]).filter((c) => c.kind === 'tabslot').length)).toBeGreaterThan(0);
});
