// A grown wall is bent by the hoop round the edge it stands on (the owner, 25 December 2026): there whenever the wall is
// selected, unless the joints or the outlines are being looked at; the wall follows it and stops where it cannot go.
import { test, expect, type Page } from '@playwright/test';
import { pickJoint, pickMaterial, settle, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);

/** A 160 × 110 box with 60 mm walls, its wall on edge `e` selected, seen from above one corner. */
async function box(page: Page, mat: string, e: string, cam = [200, 260, 320]) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
  const wall = await S<string>(page, (edge: string) => {
    const cf = (window as any).__cutforge;
    let id = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 60);
      id = (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === base && c.a.edge === edge).b.panelId;
    });
    cf.store.getState().select({ kind: 'panel', id });
    return id;
  }, e);
  await S(page, (c: number[]) => (window as any).__cutforge.setCamera(c, [0, 20, 0]), cam);
  await settle(page);
  return wall;
}
const angle = (page: Page, wall: string) => S<number>(page, (id: string) => {
  const c = (Object.values((window as any).__cutforge.store.getState().design.connections) as any[]).find((x) => x.grown && x.b.panelId === id);
  return c.dir === 'up' ? c.angle : 360 - c.angle;
}, wall);
const steps = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);

/** The hoop's arrow once it has come to rest, with the pointer on it. */
async function onArrow(page: Page) {
  let at = { x: 0, y: 0 };
  await expect(async () => {
    at = (await handle(page, 'panel-hinge-arrow'))!;
    await page.mouse.move(at.x + 1, at.y);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId('panel-hinge-angle').locator('.why')).toBeVisible({ timeout: 500 });
    const later = (await handle(page, 'panel-hinge-arrow'))!;
    expect(Math.hypot(at.x - later.x, at.y - later.y)).toBeLessThan(0.5);
  }).toPass({ timeout: 15_000 });
  return at;
}

test('the hoop shows with every job, and not with the joints or the outlines', async ({ page }) => {
  await box(page, 'ply-3', 'e0');
  const there = () => handle(page, 'panel-hinge').then((x) => !!x);
  for (const key of ['2', '3']) {
    await page.keyboard.press(key);
    await expect.poll(there).toBe(true);
  }
  for (const pref of ['joints', 'outlineMode']) {
    await S(page, (k: string) => (window as any).__cutforge.store.getState().setPrefs({ [k]: true }), pref);
    await expect.poll(there, pref).toBe(false);
    await S(page, (k: string) => (window as any).__cutforge.store.getState().setPrefs({ [k]: false }), pref);
    await expect.poll(there, pref).toBe(true);
  }
  // this wall's own outline
  await S(page, () => (window as any).__cutforge.store.getState().set({ editOutline: (window as any).__cutforge.store.getState().selection.id }));
  await expect.poll(there).toBe(false);
});

test('dragging it turns the wall, in steps of the wall’s own angle, and stops short of the board and the floor', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const wall = await box(page, 'card-0.5', 'e0');
  const label = page.getByTestId('panel-hinge-angle').locator('b');
  await expect(label).toHaveText('90°');
  const n = await steps(page);
  const a = await onArrow(page);
  await page.mouse.down();
  // outward and down, on the hoop: 105°, 120° …
  await page.mouse.move(a.x - 10, a.y + 40, { steps: 6 });
  await expect.poll(() => angle(page, wall)).toBeGreaterThan(90);
  expect((await angle(page, wall)) % 15).toBe(0);
  await expect(label).toHaveText(`${await angle(page, wall)}°`);
  // on past flat, under the floor: it stays flat, and says why
  await page.mouse.move(a.x - 15, a.y + 120, { steps: 6 });
  await page.mouse.move(a.x + 60, a.y + 170, { steps: 6 });
  await expect.poll(() => angle(page, wall)).toBe(180);
  await expect(page.getByTestId('panel-hinge-angle')).toContainText('through the floor');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await angle(page, wall)).toBe(90);
  expect(await steps(page)).toBe(n);
  // inward: down to the board, and no further; one step to undo
  const b = await onArrow(page);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y - 120, { steps: 8 });
  await page.mouse.move(b.x + 300, b.y, { steps: 8 });
  await expect.poll(() => angle(page, wall)).toBe(10);
  await expect(page.getByTestId('panel-hinge-angle')).toHaveClass(/zone-bad/);
  await page.mouse.up();
  expect(await angle(page, wall)).toBe(10);
  expect(await steps(page)).toBe(n + 1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await angle(page, wall)).toBe(90);
  expect(errors).toEqual([]);
});

test('an angle can be typed: on the hoop, while dragging, and on the card; one it cannot have is refused with why', async ({ page }) => {
  const wall = await box(page, 'card-0.5', 'e1');
  // a click on the arrow opens the figure
  await onArrow(page);
  await page.mouse.down();
  await page.mouse.up();
  const input = page.getByTestId('panel-hinge-input');
  await input.fill('72.5');
  await input.press('Enter');
  expect(await angle(page, wall)).toBe(72.5);
  // so does a click on the figure
  await page.getByTestId('panel-hinge-angle').click();
  await input.fill('200');
  await input.press('Enter');
  expect(await angle(page, wall)).toBe(72.5);
  await expect(page.getByTestId('panel-hinge-angle')).toContainText('through the floor');
  // typed while dragging
  const a = await onArrow(page);
  await page.mouse.down();
  await page.mouse.move(a.x + 20, a.y + 30, { steps: 4 });
  await page.keyboard.type('110');
  await page.keyboard.press('Enter');
  await page.mouse.up();
  await expect.poll(() => angle(page, wall)).toBe(110);
  // the card has the same angle, as a figure and no second dial
  await unfold(page, 'angles-head');
  const field = page.getByTestId('panel-hinge-num');
  await expect(field).toHaveValue('110');
  await field.fill('60');
  await field.press('Enter');
  expect(await angle(page, wall)).toBe(60);
  await field.fill('300');
  await field.press('Enter');
  expect(await angle(page, wall)).toBe(60);
  await expect(page.getByTestId('panel-hinge-note')).toContainText('through the floor');
});

test('seen straight on, the hoop is a line and still bends the wall', async ({ page }) => {
  const wall = await box(page, 'card-0.5', 'e0', [0, 60, 420]);
  const a = await onArrow(page);
  await page.mouse.down();
  await page.mouse.move(a.x, a.y + 40, { steps: 6 });
  await expect.poll(() => angle(page, wall)).toBeGreaterThan(90);
  await page.mouse.move(a.x, a.y - 60, { steps: 6 });
  await expect.poll(() => angle(page, wall)).toBeLessThan(90);
  await page.mouse.up();
});

test('on plywood the turned wall keeps its fingers, takes tabs further over, and its neighbours meet it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const wall = await box(page, 'ply-3', 'e0');
  const joints = () => S<{ base: string; sides: string[]; broken: number }>(page, (id: string) => {
    const cs = Object.values((window as any).__cutforge.store.getState().design.connections) as any[];
    const mine = cs.filter((c) => [c.a.panelId, c.b.panelId].includes(id));
    return { base: mine.find((c) => c.grown).kind, sides: mine.filter((c) => !c.grown).map((c) => c.kind), broken: cs.filter((c) => c.broken).length };
  }, wall);
  await unfold(page, 'angles-head');
  const turn = async (deg: string) => {
    const f = page.getByTestId('panel-hinge-num');
    await f.fill(deg);
    await f.press('Enter');
    await expect.poll(() => angle(page, wall)).toBe(Number(deg));
  };
  await turn('60');
  expect(await joints()).toEqual({ base: 'finger', sides: ['finger', 'finger'], broken: 0 });
  await turn('45');
  expect(await joints()).toEqual({ base: 'tabslot', sides: ['finger', 'finger'], broken: 0 });
  await turn('120');
  expect(await joints()).toEqual({ base: 'finger', sides: ['finger', 'finger'], broken: 0 });
  expect(await S(page, () => (window as any).__cutforge.issues())).toEqual([]);
  expect(errors).toEqual([]);
});

test('a plywood lid is hinged on pins from the joint menu, sunk or with ears, and the hoop opens it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await box(page, 'ply-3', 'e0');
  const lid = await S<string>(page, () => {
    const cf = (window as any).__cutforge, st = () => cf.store.getState();
    const back = (Object.values(st().design.connections) as any[]).find((c) => c.grown && c.a.edge === 'e2').b.panelId;
    let id = '';
    st().apply((d: any) => void (id = cf.ops.growPanel(d, back, 'e2', { height: 110, angle: 90, dir: 'up', kind: 'finger' }).panelId));
    st().select({ kind: 'panel', id });
    return id;
  });
  const now = () => S<{ kinds: string[]; ears: number; issues: string[] }>(page, (id: string) => {
    const cf = (window as any).__cutforge, d = cf.store.getState().design;
    const cs = (Object.values(d.connections) as any[]).filter((c) => [c.a.panelId, c.b.panelId].includes(id));
    return { kinds: cs.map((c) => c.kind), ears: (Object.values(d.panels) as any[]).filter((p) => p.id !== id && p.hinge?.adds.length).length, issues: cf.issues() };
  }, lid);
  expect((await now()).kinds.length).toBeGreaterThan(1);
  await page.getByTestId('joints-advanced').click();
  // (the joint with the wall it stands on is the open one)
  await pickJoint(page, 'conn-kind', 'pins');
  // its other edges are joined to nothing now
  await expect.poll(now).toEqual({ kinds: ['pins'], ears: 0, issues: [] });
  await expect(page.getByTestId('conn-pin-note')).toContainText('between its side walls');
  await page.getByTestId('conn-pinside-out').click();
  await expect.poll(now).toEqual({ kinds: ['pins'], ears: 2, issues: [] });
  await expect(page.getByTestId('conn-pin-note')).toContainText('ears');
  await expect(page.getByTestId('lid-section')).toContainText('opens on pins of its own');
  // it opens to flat, and does not fold in
  await unfold(page, 'angles-head');
  const f = page.getByTestId('panel-hinge-num');
  await f.fill('130');
  await f.press('Enter');
  await expect.poll(() => angle(page, lid)).toBe(130);
  await f.fill('60');
  await f.press('Enter');
  expect(await angle(page, lid)).toBe(130);
  await expect(page.getByTestId('panel-hinge-note')).toContainText('from 90° to 180°');
  expect((await now()).issues).toEqual([]);
  expect(errors).toEqual([]);
});
