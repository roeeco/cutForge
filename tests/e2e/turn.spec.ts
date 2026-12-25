// A board on a board turned about all three axes (the owner, 5 December 2026: "rotate added boards and dividers in all
// axes (gizmo needs an update as well)"): beside the ring that turns it on its host, a red ring tilts it and a blue one
// lifts one end (the rings are the Turn job's, WORKSHOP_CONTROLS_PLAN.md: 2); the card has both as numbers; a divider only leans, and one crossing another not at all.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);
const past = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
async function setNum(page: Page, id: string, v: string) {
  const f = page.getByTestId(id);
  await f.fill(v);
  await f.press('Enter');
}

/** A 200 × 150 plywood board with a 60 × 40 board lying on it, selected. */
async function boards(page: Page, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  return S<{ base: string; id: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let base = '', id = '';
    cf.store.getState().apply((d: any) => {
      base = cf.ops.addRootPanel(d, -100, 75, 200, 150);
      cf.ops.solve(d);
      id = cf.ops.addPlacedPanel(d, { host: base, face: 1, x: 70, y: 55, rot: 0, pose: 'flat', side: 1 }, 60, 40);
    });
    cf.store.getState().select({ kind: 'panel', id });
    return { base, id };
  });
}

/** Grab a ring `r` px from its centre at its upper left (clear of the board's arrows) and turn it `deg` counter-clockwise on screen. */
async function turnRing(page: Page, testId: string, r: number, deg: number) {
  const c = (await handle(page, testId))!;
  expect(c).not.toBeNull();
  const at = (a: number) => ({ x: c.x + r * Math.cos(((120 + a) * Math.PI) / 180), y: c.y - r * Math.sin(((120 + a) * Math.PI) / 180) });
  await page.mouse.move(at(0).x, at(0).y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(at((deg * k) / 12).x, at((deg * k) / 12).y);
  await page.mouse.up();
}

for (const lang of ['en', 'he'] as const)
  test(`a board on a board: a red ring tilts it, a blue one lifts its side, and the card has both (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const { id } = await boards(page, lang);
    // it opens on its size; 2 is Turn: seen at a slant, three rings
    expect(await handle(page, 'placed-tilt-ring')).toBeNull();
    await page.keyboard.press('2');
    await expect(page.getByTestId('xform-turn')).toHaveAttribute('aria-checked', 'true');
    await S(page, () => (window as any).__cutforge.setCamera([260, 300, 320], [0, 0, 0]));
    await page.waitForTimeout(300);
    for (const k of ['placed-gizmo-ring', 'placed-tilt-ring', 'placed-roll-ring']) await expect.poll(() => handle(page, k)).not.toBeNull();
    // seen along its line (world x): the red ring faces the camera; turned about 30° counter-clockwise, it tilts up
    await S(page, () => (window as any).__cutforge.setCamera([520, 40, -15], [0, 0, -15]));
    await page.waitForTimeout(300);
    let before = await past(page);
    await turnRing(page, 'placed-tilt-ring', 80, 32);
    let d = await design(page);
    expect(await past(page)).toBe(before + 1);
    expect(d.panels[id].place.tilt).toBeGreaterThan(20);
    expect(d.panels[id].place.tilt).toBeLessThan(40);
    expect(d.panels[id].place.roll).toBeUndefined();
    await page.getByTestId('base-connect-head').click(); // Connect & align: its angles are folded away until asked for
    await expect(page.getByTestId('turn-help')).toBeVisible();
    // seen across it (world z): the blue ring; its side lifts
    await S(page, () => (window as any).__cutforge.setCamera([0, 40, 520], [0, 0, 0]));
    await page.waitForTimeout(300);
    before = await past(page);
    await turnRing(page, 'placed-roll-ring', 94, 22);
    d = await design(page);
    expect(await past(page)).toBe(before + 1);
    expect(d.panels[id].place.roll).toBeGreaterThan(10);
    expect(d.panels[id].place.roll).toBeLessThan(30);
    // the card: both as numbers, typed back to level
    await expect(page.getByTestId('panel-tilt')).toHaveValue(String(d.panels[id].place.tilt));
    await setNum(page, 'panel-tilt', '0');
    await setNum(page, 'panel-roll', '-15');
    d = await design(page);
    expect(d.panels[id].place.tilt).toBeUndefined();
    expect(d.panels[id].place.roll).toBe(-15);
    if (lang === 'en') await expect(page.getByTestId('turn-help')).toContainText('Side tilt lifts its right side');
    await page.screenshot({ path: test.info().outputPath(`turn-${lang}.png`) });
    expect(errors).toEqual([]);
  });

test('a divider leans, from its card or its red ring; it has no blue ring; in plywood one crossing another leans too', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ a: string; b: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let a = '', b = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 45);
      a = cf.ops.addDividerLine(d, base, { x: 50, y: 10 }, { x: 50, y: 100 }, 35);
      b = cf.ops.addDividerLine(d, base, { x: 110, y: 10 }, { x: 110, y: 100 }, 35);
    });
    cf.store.getState().select({ kind: 'panel', id: a });
    return { a, b };
  });
  await S(page, () => (window as any).__cutforge.setCamera([260, 300, 320], [0, 0, 0]));
  await page.getByTestId('xform-turn').click();
  await page.waitForTimeout(300);
  await expect.poll(() => handle(page, 'placed-tilt-ring')).not.toBeNull();
  expect(await handle(page, 'placed-roll-ring')).toBeNull();
  await page.getByTestId('divider-more-head').click();
  await setNum(page, 'div-tilt', '12');
  let d = await design(page);
  expect(d.panels[ids.a].place.tilt).toBe(12);
  // a divider across both: the first leans already and keeps its lean; the second, upright, cannot lean now
  await S(page, (b: string) => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((dd: any) => {
      const base = dd.panels[b].place.host;
      cf.ops.addDividerLine(dd, base, { x: 5, y: 55 }, { x: 155, y: 55 }, 35);
    });
    cf.store.getState().select({ kind: 'panel', id: b });
  }, ids.b);
  // plywood is stiff enough to slot across a lean (7a): the new one is made at once, half-slotted with both
  await expect(page.getByTestId('edit-note')).toHaveCount(0);
  const laps = Object.values((await design(page)).connections as Record<string, any>).filter((c) => c.kind === 'halflap' && c.geom);
  expect(laps).toHaveLength(2);
  // and the upright one it also crosses may lean too, from its card or its ring
  await expect(page.getByTestId('div-tilt-crossing')).toHaveCount(0);
  await expect.poll(() => handle(page, 'placed-tilt-ring')).not.toBeNull();
  await setNum(page, 'div-tilt', '-10');
  d = await design(page);
  expect(d.panels[ids.b].place.tilt).toBe(-10);
  await expect(page.getByTestId('edit-note')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('card: a divider across a leaning one runs into it; the edit is refused, and made anyway when asked', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  const base = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let base = '';
    cf.store.getState().apply((d: any) => {
      base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 45);
      const a = cf.ops.addDividerLine(d, base, { x: 50, y: 10 }, { x: 50, y: 100 }, 35);
      cf.ops.setPlacedTurn(d, a, { tilt: 12 });
    });
    return base;
  });
  const boards = async () => (await design(page)).order.length;
  const had = await boards();
  await S(page, (b: string) => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((d: any) => void cf.ops.addDividerLine(d, b, { x: 5, y: 55 }, { x: 155, y: 55 }, 35));
  }, base);
  await expect(page.getByTestId('edit-note')).toHaveAttribute('data-kind', 'refused');
  await expect(page.getByTestId('edit-note')).toContainText('run into each other');
  expect(await boards()).toBe(had);
  await page.getByTestId('edit-keep').click();
  await expect.poll(boards).toBe(had + 1);
});

test('card: one crossing another stands upright, and its card says why', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    let a = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 45);
      a = cf.ops.addDividerLine(d, base, { x: 50, y: 10 }, { x: 50, y: 100 }, 35);
      cf.ops.addDividerLine(d, base, { x: 5, y: 55 }, { x: 155, y: 55 }, 35);
    });
    cf.store.getState().select({ kind: 'panel', id: a });
  });
  await S(page, () => (window as any).__cutforge.setCamera([260, 300, 320], [0, 0, 0]));
  await page.getByTestId('xform-turn').click();
  await expect(page.getByTestId('div-tilt-crossing')).toContainText('too thin');
  await page.getByTestId('divider-more-head').click();
  await expect(page.getByTestId('div-tilt')).toBeDisabled();
  expect(await handle(page, 'placed-tilt-ring')).toBeNull();
});
