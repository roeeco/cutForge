// Gizmo, joints, flaps and settings (milestones 21–24).
import { test, expect, type Page } from '@playwright/test';
import { openSettings, pickMaterial, setNum } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState())));
const design = async (page: Page) => (await state(page)).design;
const panelPt = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, ([i, a, b]: [string, number, number]) => (window as any).__cutforge.project(i, a, b), [id, x, y]);

async function start(page: Page, mat: string) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
}

/** Press at a, move to b in `steps` pointer moves, release. */
async function dragSteps(page: Page, a: { x: number; y: number }, b: { x: number; y: number }, steps: number) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) await page.mouse.move(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps);
  await page.mouse.up();
}

async function wallWithShape(page: Page, shapes: [number, number][] = [[60, 35]]) {
  const ids = await S<{ base: string; wall: string; shapes: string[] }>(
    page,
    (pts: [number, number][]) => {
      const cf = (window as any).__cutforge;
      const out: any = { shapes: [] };
      cf.store.getState().apply((d: any) => {
        out.base = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        out.wall = cf.ops.growPanel(d, out.base, 'e0', { height: 70, angle: 90, dir: 'up', kind: 'finger' }).panelId;
        for (const [x, y] of pts) out.shapes.push(cf.ops.addDetail(d, out.wall, 'rect', 'cut', x, y, 16, 10));
      });
      cf.store.getState().select({ kind: 'detail', id: out.shapes[0], ids: out.shapes });
      return out;
    },
    shapes,
  );
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(400);
  return ids;
}

const shapeAt = async (page: Page, wall: string, k = 0) => {
  const dt = (await design(page)).panels[wall].details[k];
  return { x: dt.cx, y: dt.cy, rot: dt.rot ?? 0 };
};

test('milestone 21: the gizmo pad and arrows land in the same place in 1, 5 and 30 steps', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const ids = await wallWithShape(page);
  const c = await panelPt(page, ids.wall, 60, 35);
  // screen directions of the wall's u and v axes at the shape
  const pu = await panelPt(page, ids.wall, 70, 35), pv = await panelPt(page, ids.wall, 60, 45);
  const unit = (p: { x: number; y: number }) => {
    const L = Math.hypot(p.x - c.x, p.y - c.y);
    return { x: (p.x - c.x) / L, y: (p.y - c.y) / L, pxPerMm: L / 10 };
  };
  const U = unit(pu), V = unit(pv);
  // the pad: 15 mm right and 10 mm up (on the wall), grid snapped
  const target = { x: c.x + U.x * 15 * U.pxPerMm + V.x * 10 * V.pxPerMm, y: c.y + U.y * 15 * U.pxPerMm + V.y * 10 * V.pxPerMm };
  const ends: { x: number; y: number }[] = [];
  for (const steps of [1, 5, 30]) {
    await dragSteps(page, c, target, steps);
    ends.push(await shapeAt(page, ids.wall));
    await page.keyboard.press('ControlOrMeta+z');
    expect(await shapeAt(page, ids.wall)).toMatchObject({ x: 60, y: 35 });
  }
  for (const e of ends) {
    expect(e.x).toBeCloseTo(75, 0);
    expect(e.y).toBeCloseTo(45, 0);
  }
  expect(ends[1]).toEqual(ends[0]);
  expect(ends[2]).toEqual(ends[0]);

  // each arrow, grabbed on its shaft (the wide hit zone), 20 mm along its axis with the pointer pushed 30 px aside.
  // The arrow moves the shape to the point of its axis nearest the pointer's ray, so the grab and drop points are
  // where the axis is drawn: through the gizmo at mid-thickness, 20 mm apart along it (in perspective the pixels per
  // mm change along the drag), and the push is at right angles to the arrow on screen (not along the other axis:
  // on this view the two are 97° apart on screen, and 30 px along the other axis is 1 mm back along the arrow)
  const mid = async (x: number, y: number) => {
    const a = await panelPt(page, ids.wall, x, y);
    const b = await S<{ x: number; y: number }>(page, ([i, u, v]: [string, number, number]) => (window as any).__cutforge.project(i, u, v, false), [ids.wall, x, y]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  for (const [m, A, B] of [
    ['x', U, V],
    ['y', V, U],
  ] as const) {
    const g = 26 / A.pxPerMm;
    const along = (mm: number) => (m === 'x' ? mid(60 + mm, 35) : mid(60, 35 + mm));
    const grab = await along(g), end = await along(g + 20);
    const push = { x: -A.y * 30, y: A.x * 30 }, toB = push.x * B.x + push.y * B.y < 0 ? -1 : 1;
    const to = { x: end.x + push.x * toB, y: end.y + push.y * toB };
    const got: { x: number; y: number }[] = [];
    for (const steps of [1, 5, 30]) {
      await dragSteps(page, grab, to, steps);
      got.push(await shapeAt(page, ids.wall));
      await page.keyboard.press('ControlOrMeta+z');
    }
    for (const e of got) {
      // 20 mm on the 1 mm grid; the other coordinate does not move
      if (m === 'x') {
        expect(e.x).toBe(80);
        expect(e.y).toBe(35);
      } else {
        expect(e.x).toBe(60);
        expect(e.y).toBe(55);
      }
    }
    expect(got[1]).toEqual(got[0]);
    expect(got[2]).toEqual(got[0]);
  }
  expect(errors).toEqual([]);
});

test('milestone 21: turning two shapes keeps the pivot where the turn started', async ({ page }) => {
  await start(page, 'ply-3');
  const ids = await wallWithShape(page, [
    [40, 35],
    [80, 35],
  ]);
  await page.keyboard.press('2'); // Turn (WORKSHOP_CONTROLS_PLAN.md: one job's handles at a time)
  const c = await panelPt(page, ids.wall, 60, 35);
  const ringAt = (deg: number) => ({ x: c.x + 64 * Math.cos((deg * Math.PI) / 180), y: c.y - 64 * Math.sin((deg * Math.PI) / 180) });
  await page.mouse.move(ringAt(0).x, ringAt(0).y);
  await page.mouse.down();
  for (let k = 1; k <= 30; k++) await page.mouse.move(ringAt((92 * k) / 30).x, ringAt((92 * k) / 30).y);
  await page.mouse.up();
  const a = await shapeAt(page, ids.wall, 0), b = await shapeAt(page, ids.wall, 1);
  // 90° about (60, 35): (40, 35) → (60, 15), (80, 35) → (60, 55)
  expect(a.rot).toBe(90);
  expect(a.x).toBeCloseTo(60, 6);
  expect(a.y).toBeCloseTo(15, 6);
  expect(b.x).toBeCloseTo(60, 6);
  expect(b.y).toBeCloseTo(55, 6);
});

test('milestone 25: seen 5° from edge-on, the ring is a screen-facing ring: 32° around it turns 30°', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const ids = await wallWithShape(page);
  // the wall stands on the base's front edge (world z = 40), facing +z; look along it from the side, 5° in front
  const target = await S<[number, number, number]>(page, (id: string) => {
    const cf = (window as any).__cutforge;
    const p = cf.store.getState().design.panels[id];
    const f = p.frame;
    return [0, 1, 2].map((k) => f.o[k] + f.u[k] * 60 + f.v[k] * 35) as [number, number, number];
  }, ids.wall);
  await S(page, (t: [number, number, number]) => (window as any).__cutforge.setCamera([t[0] + 400 * Math.cos((5 * Math.PI) / 180), t[1], t[2] + 400 * Math.sin((5 * Math.PI) / 180)], t), target);
  await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/ring-edge-on.png' });
  await page.keyboard.press('2'); // Turn
  const c = await panelPt(page, ids.wall, 60, 35);
  const ringAt = (deg: number) => ({ x: c.x + 64 * Math.cos((deg * Math.PI) / 180), y: c.y - 64 * Math.sin((deg * Math.PI) / 180) });
  await page.mouse.move(ringAt(0).x, ringAt(0).y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(ringAt((32 * k) / 8).x, ringAt((32 * k) / 8).y);
  await page.mouse.up();
  expect(Math.abs((await shapeAt(page, ids.wall)).rot)).toBe(30);
  expect(errors).toEqual([]);
});

test('milestone 25: a turn that passes over the centre does not flip by 180°', async ({ page }) => {
  await start(page, 'ply-3');
  const ids = await wallWithShape(page);
  // the gizmo sits at mid-thickness: halfway between the two faces on screen
  await page.keyboard.press('2'); // Turn
  const top = await panelPt(page, ids.wall, 60, 35);
  const bottom = await S<{ x: number; y: number }>(page, (id: string) => (window as any).__cutforge.project(id, 60, 35, false), ids.wall);
  const c = { x: (top.x + bottom.x) / 2, y: (top.y + bottom.y) / 2 };
  const ringAt = (deg: number, r = 64) => ({ x: c.x + r * Math.cos((deg * Math.PI) / 180), y: c.y - r * Math.sin((deg * Math.PI) / 180) });
  // grab the ring on the right, cross straight over the centre to the left: no turn
  await page.mouse.move(ringAt(0).x, ringAt(0).y);
  await page.mouse.down();
  for (let k = 1; k <= 16; k++) await page.mouse.move(c.x + 64 - (128 * k) / 16, c.y);
  expect(Math.abs((await shapeAt(page, ids.wall)).rot % 360)).toBe(0);
  // then 47° on around the ring from there: 45°, not 225°
  for (let k = 1; k <= 6; k++) await page.mouse.move(ringAt(180 + (47 * k) / 6).x, ringAt(180 + (47 * k) / 6).y);
  await page.mouse.up();
  expect(Math.abs((await shapeAt(page, ids.wall)).rot)).toBe(45);
});

test('milestone 21: a floor panel seen almost edge-on moves by screen distance, not by tens of millimetres', async ({ page }) => {
  await start(page, 'ply-3');
  const base = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => (id = cf.ops.addRootPanel(d, -60, 40, 120, 80)));
    cf.store.getState().select({ kind: 'panel', id });
    return id;
  });
  // look along the floor, 5° above it
  await S(page, () => (window as any).__cutforge.setCamera([0, 400 * Math.sin((5 * Math.PI) / 180), 400 * Math.cos((5 * Math.PI) / 180)], [0, 0, 0]));
  await page.waitForTimeout(300);
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/edge-on.png' });
  await page.keyboard.press('1'); // Move: the pad
  const d0 = await design(page);
  const o0 = d0.panels[base].frame.o;
  const c = await panelPt(page, base, 60, 40);
  // 12 px up the screen: a small move away from the camera, not a leap
  for (const steps of [1, 5, 30]) {
    await dragSteps(page, c, { x: c.x, y: c.y - 12 }, steps);
    const o = (await design(page)).panels[base].frame.o;
    const moved = Math.hypot(o[0] - o0[0], o[2] - o0[2]);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(40);
    expect(o[2]).toBeLessThan(o0[2]);
    await page.keyboard.press('ControlOrMeta+z');
  }
});

test('milestone 22: in the fold view a glue flap moves with the panel it is cut from', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'corr-1.6');
  await S(page, () => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -40, 30, 80, 60);
      for (const e of [0, 1, 2, 3]) cf.ops.growPanel(d, b, e, { height: 40, angle: 90, dir: 'up', kind: 'fold' });
    });
  });
  // the corners are joined automatically; make them glue flaps
  await S(page, () => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((d: any) => {
      for (const c of Object.values(d.connections) as any[]) if (!c.grown) cf.ops.setConnection(d, c.id, { kind: 'glue' });
    });
  });
  await page.getByTestId('fit-view').click();
  const boxes = async (t: number) => {
    await S(page, (x: number) => (window as any).__cutforge.store.getState().set({ foldT: x }), t);
    await page.waitForTimeout(150);
    return S<any>(page, () => (window as any).__cutforge.stageBoxes());
  };
  const th = 1.6;
  const gapXZ = (a: number[], b: number[]) => Math.max(0, a[0] - b[3], b[0] - a[3]) + Math.max(0, a[2] - b[5], b[2] - a[5]);
  const overlapXZ = (a: number[], b: number[]) => Math.max(0, Math.min(a[3], b[3]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[5], b[5]) - Math.max(a[2], b[2]));
  const flat = await boxes(0);
  expect(flat.flaps).toHaveLength(4);
  for (const f of flat.flaps) {
    expect(f.owner).not.toBe(f.on);
    // flat on the floor, beside its own wall (as in the cut net), not on the wall it glues to
    expect(f.box[4]).toBeLessThanOrEqual(th + 0.01);
    expect(gapXZ(f.box, flat.panels[f.owner])).toBeLessThan(0.01);
    expect(overlapXZ(f.box, flat.panels[f.on])).toBeLessThan(0.01);
  }
  // folded, it stands against the wall it glues to
  const shut = await boxes(1);
  for (const f of shut.flaps) {
    expect(f.box[4]).toBeGreaterThan(30);
    expect(gapXZ(f.box, shut.panels[f.on])).toBeLessThan(0.01);
  }
  // half way it has left the floor with its wall, as the wall has
  const half = await boxes(0.5);
  for (const f of half.flaps) {
    expect(f.box[4]).toBeGreaterThan(5);
    expect(Math.abs(f.box[4] - half.panels[f.owner][4])).toBeLessThan(15);
  }
  expect(errors).toEqual([]);
});

test('milestones 23–24: the settings card changes every joint, shows the kept count, edits fit values and snapping', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'card-0.5');
  const ids = await S<{ base: string; lean: string }>(page, () => {
    const cf = (window as any).__cutforge;
    const out: any = {};
    cf.store.getState().apply((d: any) => {
      out.base = cf.ops.addRootPanel(d, -40, 30, 80, 60);
      for (const e of [1, 2, 3]) cf.ops.growPanel(d, out.base, e, { height: 40, angle: 90, dir: 'up', kind: 'fold' });
      out.lean = cf.ops.growPanel(d, out.base, 0, { height: 30, angle: 70, dir: 'up', kind: 'fold' }).connectionId;
    });
    cf.store.getState().select(null);
    return out;
  });
  await expect(page.getByTestId('inspector-design')).toBeVisible();
  await openSettings(page, 'joints');
  // wall to base is every grown wall and every edge on a face (DECISIONS.md, joint groups): the four folds, and the 70°
  // wall's two ends standing on the side walls' faces, which card glues with flaps (the owner, 6 December).
  // The list shows what they are (milestone 135): mixed
  const list = page.getByTestId('joints-base');
  await expect(list).toHaveAttribute('data-mixed', 'true');
  await expect(list).toHaveValue('');
  await expect(list.locator('option[value=""]')).toHaveText('Mixed (4 Fold, 2 Glue flap)');
  // tabs and slots fit the three square walls, not the one at 70°
  await list.selectOption('tabslot');
  // the side walls now stand in from the base's edge and the 70° wall stays joined to them (below): nothing runs into
  // anything, so the change is made as asked, with no note
  await expect(page.getByTestId('edit-note')).toHaveCount(0);
  const res = page.getByTestId('joints-base-result');
  // changed: the three square walls and the 70° wall's two glued edge-on-face seams
  await expect(res).toHaveAttribute('data-changed', '5');
  // kept: the wall at 70° itself
  await expect(res).toHaveAttribute('data-kept', '1');
  await expect(res).toContainText('5');
  // the 70° wall stays joined to the side walls, which now stand in: its two seams stay, cut back to their faces
  await expect(list).toHaveAttribute('data-mixed', 'true');
  await expect(list.locator('option[value=""]')).toHaveText('Mixed (5 Tabs, 1 Fold)');
  let d = await design(page);
  expect(Object.values(d.connections).filter((c: any) => c.grown && c.kind === 'tabslot')).toHaveLength(3);
  expect(Object.values(d.connections).filter((c: any) => !c.grown && c.kind === 'tabslot')).toHaveLength(2);
  expect(d.connections[ids.lean].kind).toBe('fold');
  expect(d.joints).toEqual({ card: { base: 'tabslot' } });
  // one undo step
  await page.keyboard.press('ControlOrMeta+z');
  d = await design(page);
  expect(Object.values(d.connections).filter((c: any) => c.grown && c.kind === 'fold')).toHaveLength(4);
  expect(d.joints).toBeUndefined();
  await expect(list.locator('option[value=""]')).toHaveText('Mixed (4 Fold, 2 Glue flap)');
  // the glue flap width default
  await setNum(page, 'settings-flap', '14');
  expect((await design(page)).joints.card.flap).toBe(14);
  await page.getByTestId('settings-flap-auto').click();
  expect((await design(page)).joints).toBeUndefined();

  // material and fit: the same values as the drawer
  await page.getByTestId('settings-head-material').click();
  await setNum(page, 'settings-clearance', '0.15');
  expect((await design(page)).material.clearance).toBe(0.15);
  await page.getByTestId('open-drawer').click();
  await expect(page.getByTestId('material-drawer')).toBeVisible();
  await page.getByTestId('drawer-calibration-head').click();
  await expect(page.getByTestId('mat-clearance')).toHaveValue('0.15');
  await page.getByTestId('drawer-close').click();

  // snapping: smart snapping off (it would pull the shape's edge onto the wall's centre line), a 5 mm grid and a 10° turn step, saved per viewer
  await page.getByTestId('settings-head-snapping').click();
  await page.getByTestId('settings-snap').click();
  await expect(page.getByTestId('settings-snap')).toHaveAttribute('aria-pressed', 'false');
  await setNum(page, 'settings-grid', '5');
  await setNum(page, 'settings-turn', '10');
  const shape = await S<string>(page, (wall: string) => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => (id = cf.ops.addDetail(d, wall, 'rect', 'cut', 40, 20, 16, 10)));
    cf.store.getState().select({ kind: 'detail', id, ids: [id] });
    return id;
  }, (Object.values((await design(page)).connections) as any[]).find((c: any) => c.grown && c.angle === 90 && c.a.edge === "e2")!.b.panelId);
  const w = await S<string>(page, (id: string) => Object.values((window as any).__cutforge.store.getState().design.panels as Record<string, any>).find((p: any) => p.details.some((x: any) => x.id === id))!.id, shape);
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(400);
  const c = await panelPt(page, w, 40, 20);
  await page.keyboard.press('2'); // Turn
  const p7 = await panelPt(page, w, 47, 20);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let k = 1; k <= 5; k++) await page.mouse.move(c.x + ((p7.x - c.x) * k) / 5, c.y + ((p7.y - c.y) * k) / 5);
  await page.mouse.up();
  const dt = (await design(page)).panels[w].details[0];
  expect(dt.cx % 5, JSON.stringify(dt)).toBe(0);
  expect(dt.cx).not.toBe(48);
  expect(dt.cy).toBe(20);
  // ring: 32° on screen → 30° with a 10° step
  const cc = await panelPt(page, w, dt.cx, dt.cy);
  const ringAt = (deg: number) => ({ x: cc.x + 64 * Math.cos((deg * Math.PI) / 180), y: cc.y - 64 * Math.sin((deg * Math.PI) / 180) });
  await page.mouse.move(ringAt(0).x, ringAt(0).y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(ringAt((34 * k) / 8).x, ringAt((34 * k) / 8).y);
  await page.mouse.up();
  expect(Math.abs((await design(page)).panels[w].details[0].rot)).toBe(30);
  // kept for this viewer
  const prefs = await S<any>(page, () => JSON.parse(localStorage.getItem('cutforge.viewPrefs')!));
  expect(prefs).toMatchObject({ snap: false, gridStep: 5, turnStep: 10 });
  expect(errors).toEqual([]);
});

test('snapping toggles: grid and smart snapping each turn off; Alt frees a drag from both', async ({ page }) => {
  await start(page, 'ply-3');
  const ids = await wallWithShape(page);
  const c = await panelPt(page, ids.wall, 60, 35);
  // a drop point clear of every smart target (the wall's centre lines, corners and edges)
  const to = await panelPt(page, ids.wall, 73.37, 22.3);
  // both on: on the 1 mm grid
  await dragSteps(page, c, to, 5);
  let s = await shapeAt(page, ids.wall);
  expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  // Alt: neither grid nor smart targets
  await page.keyboard.down('Alt');
  await dragSteps(page, c, to, 5);
  await page.keyboard.up('Alt');
  s = await shapeAt(page, ids.wall);
  expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(false);
  await page.keyboard.press('ControlOrMeta+z');
  // grid off in the settings card: off the grid too
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  await page.getByTestId('settings-head-snapping').click();
  await page.getByTestId('settings-grid-snap').click();
  await expect(page.getByTestId('settings-grid-snap')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('settings-grid')).toBeDisabled();
  await expect(page.getByTestId('settings-snap')).toHaveAttribute('aria-pressed', 'true');
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'detail', id, ids: [id] }), ids.shapes[0]);
  await dragSteps(page, c, to, 5);
  s = await shapeAt(page, ids.wall);
  expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(false);
  // smart snapping still on: next to the wall's centre line (60) it snaps there
  await page.keyboard.press('ControlOrMeta+z');
  const near = await panelPt(page, ids.wall, 60.4 + 8, 35);
  await dragSteps(page, c, near, 5);
  expect((await shapeAt(page, ids.wall)).x).toBe(68);
});

test('outline editing: a point snaps to a neighbouring panel corner and edge; a selected point becomes a curve', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const ids = await S<{ a: string; b: string }>(page, () => {
    const cf = (window as any).__cutforge;
    const out: any = {};
    cf.store.getState().apply((d: any) => {
      out.a = cf.ops.addRootPanel(d, -60, 40, 100, 60);
      out.b = cf.ops.addRootPanel(d, 50, 40, 50, 40);
    });
    cf.store.getState().select({ kind: 'panel', id: out.a });
    return out;
  });
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(400);
  await page.getByTestId('edit-outline').click();
  await expect(page.locator('aside.inspector')).toContainText('Select a point');
  const d0 = await design(page);
  const A = d0.panels[ids.a], B = d0.panels[ids.b];
  // B's corners in A's local coordinates (both lie on the floor, same axes)
  const bl = { x: B.frame.o[0] - A.frame.o[0], y: A.frame.o[2] - B.frame.o[2] };
  const pts = A.sketch.pts as { x: number; y: number }[];
  const i = pts.findIndex((q) => q.x === 100 && q.y === 0);
  const from = await panelPt(page, ids.a, 100, 0);
  // drag A's corner (100, 0) to just off B's corner (110, 0): it lands exactly on it
  const nearB = await panelPt(page, ids.a, bl.x + 0.7, bl.y - 0.6);
  await dragSteps(page, from, nearB, 6);
  let p = (await design(page)).panels[ids.a].sketch.pts[i];
  expect([p.x, p.y]).toEqual([bl.x, bl.y]);
  await page.keyboard.press('ControlOrMeta+z');
  // onto B's left edge, between its corners
  const onEdge = await panelPt(page, ids.a, bl.x - 0.8, bl.y + 17.3);
  await dragSteps(page, from, onEdge, 6);
  p = (await design(page)).panels[ids.a].sketch.pts[i];
  expect(p.x).toBeCloseTo(bl.x, 6);
  expect(p.y).toBeGreaterThan(15);
  await page.keyboard.press('ControlOrMeta+z');

  // select the point (click it), make it a curve
  const at = await panelPt(page, ids.a, 100, 60);
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('point-curve')).toBeVisible();
  await page.getByTestId('point-curve-auto').click();
  let d = await design(page);
  const j = (d.panels[ids.a].sketch.pts as any[]).findIndex((q) => q.curve === 'auto');
  expect(j).toBeGreaterThanOrEqual(0);
  // back to a corner
  await page.getByTestId('point-corner').click();
  d = await design(page);
  expect((d.panels[ids.a].sketch.pts as any[]).some((q) => q.curve)).toBe(false);
  expect(errors).toEqual([]);
});
