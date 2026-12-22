// Resizing a board from any of its sides (the owner, 5 December 2026: "i should also have the possibility to change
// its size from all edges (can be overridden with shift)"): a board lying on another has an arrow on each side; pulled
// from the left, its right side stays where it is; the side pulled snaps to the host's edge, and with Shift it does not.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const onFace = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);
const past = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);

/** A 200 × 150 plywood board with a 60 × 40 board lying on it at (50, 40), selected, seen from above. */
async function boards(page: Page, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; id: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let base = '', id = '';
    cf.store.getState().apply((d: any) => {
      base = cf.ops.addRootPanel(d, -100, 75, 200, 150);
      cf.ops.solve(d);
      id = cf.ops.addPlacedPanel(d, { host: base, face: 1, x: 50, y: 40, rot: 0, pose: 'flat', side: 1 }, 60, 40);
    });
    cf.store.getState().select({ kind: 'panel', id });
    return { base, id };
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 520, 1], [0, 0, 0]));
  await page.waitForTimeout(400);
  return ids;
}

/** The board's sides on its host: left, right, front (low y) and back (high y). */
async function sides(page: Page, id: string) {
  const p = (await design(page)).panels[id];
  return { left: p.place.x, right: p.place.x + p.w, front: p.place.y, back: p.place.y + p.h, w: p.w, h: p.h };
}

/** Drag the push-pull arrow `testId` by grabbing it on its shaft and moving to the host point (x, y). */
async function pull(page: Page, testId: string, base: string, dir: { x: number; y: number }, to: { x: number; y: number }, shift = false) {
  const at = (await handle(page, testId))!;
  expect(at).not.toBeNull();
  // the arrow runs out from its anchor along the side's outward direction on screen: grab it on its shaft
  const a = await onFace(page, base, 0, 0), b = await onFace(page, base, dir.x, dir.y);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const grab = { x: at.x + ((b.x - a.x) / L) * 22, y: at.y + ((b.y - a.y) / L) * 22 };
  const end = await onFace(page, base, to.x, to.y);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  if (shift) await page.keyboard.down('Shift');
  // the grab sits 22 px past the side: so does the drop
  const drop = { x: end.x + ((b.x - a.x) / L) * 22, y: end.y + ((b.y - a.y) / L) * 22 };
  for (let k = 1; k <= 8; k++) await page.mouse.move(grab.x + ((drop.x - grab.x) * k) / 8, grab.y + ((drop.y - grab.y) * k) / 8);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

for (const lang of ['en', 'he'] as const)
  test(`a board on a board: an arrow on every side; from the left its right side stays; the side snaps to the host's edge (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const { base, id } = await boards(page, lang);
    for (const k of ['pp-width', 'pp-height', 'pp-left', 'pp-bottom']) await expect.poll(() => handle(page, k)).not.toBeNull();
    // the left side out to 2 mm from the host's edge: snapped onto it, the right side where it was
    const s0 = await sides(page, id);
    let before = await past(page);
    await pull(page, 'pp-left', base, { x: -1, y: 0 }, { x: 2, y: 60 });
    let s = await sides(page, id);
    expect(await past(page)).toBe(before + 1);
    expect(s.right).toBeCloseTo(s0.right, 3);
    expect(s.left).toBeCloseTo(0, 3);
    expect(s.w).toBeCloseTo(s0.right, 3);
    // the front in to y = 52 with Shift: no snap, the back stays
    before = await past(page);
    await pull(page, 'pp-bottom', base, { x: 0, y: -1 }, { x: 80, y: 52 }, true);
    s = await sides(page, id);
    expect(await past(page)).toBe(before + 1);
    expect(s.back).toBeCloseTo(s0.back, 3);
    expect(Math.abs(s.front - 52)).toBeLessThan(2);
    // the right side out near the host's right edge, snapped onto it; the left stays at 0
    await pull(page, 'pp-width', base, { x: 1, y: 0 }, { x: 197, y: 60 });
    s = await sides(page, id);
    expect(s.left).toBeCloseTo(0, 3);
    expect(s.right).toBeCloseTo(200, 3);
    // one step back: the right side where it was before
    await page.keyboard.press('Control+z');
    expect((await sides(page, id)).right).toBeCloseTo(s0.right, 3);
    await page.screenshot({ path: test.info().outputPath(`resize-sides-${lang}.png`) });
    expect(errors).toEqual([]);
  });

test("a box's wall has the arrow of its own height only: its width is the box's", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const wall = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let w = '';
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, b, 45);
      w = (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === b).b.panelId;
    });
    cf.store.getState().select({ kind: 'panel', id: w });
    return w;
  });
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(400);
  await expect.poll(() => handle(page, 'pp-height')).not.toBeNull();
  expect(await handle(page, 'pp-width')).toBeNull();
  expect(await handle(page, 'pp-left')).toBeNull();
  expect(await handle(page, 'pp-bottom')).toBeNull();
  void wall;
  expect(errors).toEqual([]);
});

// The owner, 22 December 2026, with a picture of a board run through two walls, its top a little under theirs: "resizing
// should snap to edges even when board is crossing snapping point from one axis"
test('a board crossing a wall: its height arrow snaps to the wall’s top, and with Shift it does not', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const id = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -100, 75, 200, 150);
      cf.ops.solve(d);
      cf.ops.addPlacedPanel(d, { host: base, face: 1, x: 100, y: 0, rot: 90, pose: 'standing', side: 1 }, 150, 90);
      id = cf.ops.addPlacedPanel(d, { host: base, face: 1, x: 30, y: 70, rot: 0, pose: 'standing', side: 1 }, 120, 60);
    });
    cf.store.getState().select({ kind: 'panel', id });
    return id;
  });
  await S(page, () => (window as any).__cutforge.setCamera([60, 120, 420], [0, 45, 0]));
  await page.waitForTimeout(400);
  await page.keyboard.press('3');
  const height = async () => (await design(page)).panels[id].h as number;
  /** Drag the height arrow until the board would be `to` high. */
  const pullTo = async (to: number, shift: boolean) => {
    await expect.poll(() => handle(page, 'pp-height')).not.toBeNull();
    const h = await height();
    const at = (await handle(page, 'pp-height'))!;
    // on screen, a millimetre of its height
    const a = await onFace(page, id, 60, 0), b = await onFace(page, id, 60, h);
    const mm = { x: (b.x - a.x) / h, y: (b.y - a.y) / h }, L = Math.hypot(mm.x, mm.y);
    const grab = { x: at.x + (mm.x / L) * 22, y: at.y + (mm.y / L) * 22 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    if (shift) await page.keyboard.down('Shift');
    for (let k = 1; k <= 8; k++) await page.mouse.move(grab.x + (mm.x * (to - h) * k) / 8, grab.y + (mm.y * (to - h) * k) / 8);
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  };
  await pullTo(88, true);
  expect(await height()).not.toBeCloseTo(90, 3);
  expect(Math.abs((await height()) - 88)).toBeLessThan(1.8);
  await page.keyboard.press('Control+z');
  expect(await height()).toBeCloseTo(60, 6);
  await pullTo(88, false);
  expect(await height()).toBeCloseTo(90, 6);
  expect(errors).toEqual([]);
});
