// WORKSHOP_CONTROLS_PLAN.md: a tool's options open beside the tool; Move, Turn and Size show one job's handles at a
// time, and only those that belong to what is selected; a shape just drawn has one place that says what it does.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);
const has = async (page: Page, ids: string[]) => Object.fromEntries(await Promise.all(ids.map(async (k) => [k, !!(await handle(page, k))])));
const detail = (page: Page, id: string) => S<any>(page, (k: string) => {
  const d = (window as any).__cutforge.store.getState().design;
  return d.order.flatMap((p: string) => d.panels[p].details).find((x: any) => x.id === k);
}, id);

/** A 160 × 110 plywood box with 45 mm walls and a rectangle cut in its base; nothing selected. */
async function box(page: Page, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; wall: string; rect: string; circle: string }>(page, () => {
    const cf = (window as any).__cutforge;
    const o: any = {};
    cf.store.getState().apply((d: any) => {
      o.base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, o.base, 45);
      o.wall = (Object.values(d.connections) as any[]).find((c) => c.grown && c.a.panelId === o.base).b.panelId;
      o.rect = cf.ops.addDetail(d, o.base, 'rect', 'cut', 50, 55, 30, 20);
      o.circle = cf.ops.addDetail(d, o.base, 'circle', 'cut', 115, 55, 20, 20);
    });
    cf.store.getState().select(null);
    return o;
  });
  await S(page, () => (window as any).__cutforge.setCamera([120, 420, 300], [0, 0, 0]));
  await settle(page);
  return ids;
}
const pick = (page: Page, id: string) => S(page, (k: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: k }), id);
const pickShape = (page: Page, id: string) => S(page, (k: string) => (window as any).__cutforge.store.getState().select({ kind: 'detail', id: k, ids: [k] }), id);

const BOARD = ['pp-width', 'pp-height', 'pp-left', 'pp-bottom', 'panel-hinge', 'floor-gizmo-ring', 'floor-gizmo-pad'];

test('a grown wall has its own height arrow and its angle, never the arrows of the board it stands on; Move all is the box', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { base, wall } = await box(page);
  await expect(page.getByTestId('select-strip')).toHaveCount(0);
  await pick(page, wall);
  await expect(page.getByTestId('xform-size')).toHaveAttribute('aria-checked', 'true');
  const none = Object.fromEntries(BOARD.map((k) => [k, false]));
  // its hoop is there whichever job is on (the owner, 25 December 2026)
  await expect.poll(() => has(page, BOARD)).toEqual({ ...none, 'pp-height': true, 'panel-hinge': true });
  await page.keyboard.press('2');
  await expect.poll(() => has(page, BOARD)).toEqual({ ...none, 'panel-hinge': true });
  // Move all: a joined wall moves with its box, so the box's base is picked up, ready to move
  await expect(page.getByTestId('xform-move')).toContainText('Move all');
  await page.getByTestId('xform-move').click();
  expect(await S(page, () => (window as any).__cutforge.store.getState().selection)).toMatchObject({ kind: 'panel', id: base });
  await expect(page.getByTestId('xform-move')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => has(page, BOARD)).toEqual({ ...none, 'floor-gizmo-pad': true });
  // the base's own size: its four sides
  await page.keyboard.press('3');
  await expect.poll(() => has(page, BOARD)).toEqual({ ...none, 'pp-width': true, 'pp-height': true, 'pp-left': true, 'pp-bottom': true });
  expect(errors).toEqual([]);
});

test('a shape on a board: what it does is on its card; its job stays from shape to shape and its handles are that job’s', async ({ page }) => {
  const { rect, circle } = await box(page);
  await pickShape(page, rect);
  const G = ['gizmo-pad', 'gizmo-ring', 'tcorner-0-0'];
  await expect.poll(() => has(page, G)).toEqual({ 'gizmo-pad': true, 'gizmo-ring': false, 'tcorner-0-0': false });
  await page.keyboard.press('3');
  await expect.poll(() => has(page, G)).toEqual({ 'gizmo-pad': false, 'gizmo-ring': false, 'tcorner-0-0': true });
  await pickShape(page, circle);
  await expect(page.getByTestId('xform-size')).toHaveAttribute('aria-checked', 'true');
  // a circle turned looks the same: no Turn, and 2 leaves the job alone
  await expect(page.getByTestId('xform-turn')).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(page.getByTestId('xform-size')).toHaveAttribute('aria-checked', 'true');
  // what it does to its board is on its card with its other features (the owner, 22 December 2026), one step back each,
  // and not beside the rail a second time
  await expect(page.locator('aside.inspector').getByTestId('detail-op')).toBeVisible();
  await expect(page.getByTestId('detail-through')).toBeVisible();
  await page.getByTestId('detail-op-engrave').click();
  expect((await detail(page, circle)).op).toBe('engrave');
  await expect(page.getByTestId('detail-through')).toHaveCount(0);
  await expect(page.getByTestId('select-strip').getByTestId('detail-op')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await detail(page, circle)).op).toBe('cut');
});

for (const lang of ['en', 'he'] as const)
  test(`the Shapes tool’s options open beside it; a drawn shape is changed there or on its card (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const { base } = await box(page, lang);
    await pick(page, base);
    await page.getByTestId('tool-shapes').click();
    const fly = page.getByTestId('tool-fly');
    await expect(fly).toBeVisible();
    await expect(page.getByTestId('select-strip')).toHaveCount(0);
    // beside the rail, on its stage side; the box's card is still the box's
    const rail = (await page.locator('nav.rail').boundingBox())!, at = (await fly.boundingBox())!;
    // one piece with it: each level begins where the one before it ends, from the rail's own top
    const feet = (await page.getByTestId('shape-feet').boundingBox())!, card = (await fly.locator('.fly-card').boundingBox())!;
    const gap = (from: typeof rail, to: typeof rail) => Math.abs(lang === 'en' ? to.x - (from.x + from.width) : from.x - (to.x + to.width));
    expect(gap(rail, at)).toBeLessThan(1);
    expect(gap(rail, feet)).toBeLessThan(1);
    expect(gap(feet, card)).toBeLessThan(1);
    expect(Math.abs(at.y - rail.y)).toBeLessThan(1);
    expect(at.y + at.height).toBeGreaterThan(rail.y + rail.height);
    await expect(page.getByTestId('box-title')).toBeVisible();
    // a choice's own options are under it, and only while it is chosen
    await page.getByTestId('foot-rect').click();
    await page.getByTestId('op-board').click();
    await expect(page.getByTestId('board-pose')).toBeVisible();
    await page.getByTestId('op-cut').click();
    await expect(page.getByTestId('board-pose')).toHaveCount(0);
    await expect(page.getByTestId('op-through')).toBeVisible();
    // drawn: the menu's choice is still the new shape's (and the next ones'), and its card says the same
    const a = await S<{ x: number; y: number }>(page, (id: string) => (window as any).__cutforge.projectFace(id, 80, 20, 1), base);
    const b = await S<{ x: number; y: number }>(page, (id: string) => (window as any).__cutforge.projectFace(id, 100, 35, 1), base);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up();
    const id = await S<string>(page, () => (window as any).__cutforge.store.getState().selection.id);
    expect((await detail(page, id)).op).toBe('cut');
    await expect(page.getByTestId('detail-op-cut')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('op-engrave').click();
    expect((await detail(page, id)).op).toBe('engrave');
    await expect(page.getByTestId('detail-op-engrave')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('ghost-ok').click();
    // kept: the tool's choice no longer reaches it
    await expect(fly).toHaveCount(0);
    await page.getByTestId('tool-shapes').click();
    await page.getByTestId('op-score').click();
    expect((await detail(page, id)).op).toBe('engrave');
    await page.getByTestId('draw-tool-done').click();
    await expect(fly).toHaveCount(0);
  });

test('on the cut plan the choices are a narrow column clear of the plan’s own bar', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const { rect } = await box(page);
  await page.getByTestId('view-2d').click();
  await page.keyboard.press('r');
  const strip = page.locator('[data-testid=tool-fly] .fly-card');
  await expect(strip).toBeVisible();
  // nothing to press lies under it: the plan's zoom and sheet buttons above all
  const s = (await strip.boundingBox())!;
  expect(s.width).toBeLessThan(140);
  const covered = await S<string[]>(page, () => {
    const el = document.querySelector('[data-testid=tool-fly] .fly-card')!.getBoundingClientRect();
    return [...document.querySelectorAll('button')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && !b.closest('nav.rail') && r.left < el.right && r.right > el.left && r.top < el.bottom && r.bottom > el.top;
    }).map((b) => b.textContent ?? '');
  });
  expect(covered).toEqual([]);
  // and the sheet stands clear of it, back where it was once the menu is put away
  const sheet = () => page.locator('[data-testid=cutplan] rect.sheet').first().boundingBox();
  const beside = (await sheet())!;
  expect(beside.x).toBeGreaterThanOrEqual(s.x + s.width);
  await page.screenshot({ path: test.info().outputPath('beside.png') });
  await page.getByTestId('draw-tool-done').click();
  expect((await sheet())!.x).toBeLessThan(beside.x);
  await pickShape(page, rect);
  await page.getByTestId('detail-op-score').click();
  expect((await detail(page, rect)).op).toBe('score');
});

for (const lang of ['en', 'he'] as const)
  test(`the rail’s compact switch: pictures only and the short Shapes menu, kept for next time (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const { base } = await box(page, lang);
    await S(page, () => (window as any).__cutforge.store.getState().select(null));
    const rail = page.locator('nav.rail'), sw = page.getByTestId('rail-compact'), fly = page.getByTestId('tool-fly');
    // there is a board: a shape drawn now is cut out of it. The full menu explains itself
    await page.getByTestId('tool-shapes').click();
    await expect(page.getByTestId('op-cut')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('draw-op-caption')).toBeVisible();
    const wide = (await rail.boundingBox())!.width, full = (await fly.boundingBox())!.width;
    // the switch comes after Picture
    expect((await sw.boundingBox())!.y).toBeGreaterThan((await page.getByTestId('tool-picture').boundingBox())!.y);
    await page.screenshot({ path: test.info().outputPath(`rail-full-${lang}.png`) });
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await expect(rail.locator('.rail-word:visible')).toHaveCount(0);
    await expect(page.getByTestId('draw-op-caption')).toHaveCount(0);
    expect((await rail.boundingBox())!.width).toBeLessThan(wide);
    expect((await fly.boundingBox())!.width).toBeLessThan(full - 80);
    // everything is still there: a board and its pose, a polygon's sides, the lists that need their room
    await page.getByTestId('op-board').click();
    await page.getByTestId('pose-standing').click();
    expect(await S(page, () => (window as any).__cutforge.store.getState().panelPose)).toBe('standing');
    await page.waitForTimeout(250);
    await page.screenshot({ path: test.info().outputPath(`rail-board-${lang}.png`) });
    for (const foot of ['regular', 'circle', 'rounded', 'polygon', 'part', 'line', 'svg']) {
      await page.getByTestId(`foot-${foot}`).click();
      const over = await fly.locator('.fly-card').evaluate((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('button, input:not([hidden]), p, span')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 1 && (q.left < r.left - 1 || q.right > r.right + 1); }).map((e) => e.outerHTML.slice(0, 90)); });
      expect(over, foot).toEqual([]);
      // nothing to scroll for in the short menu
      if (!['part', 'line', 'svg'].includes(foot)) expect(await fly.locator('.fly-card').evaluate((c) => c.scrollHeight - c.clientHeight), foot).toBeLessThanOrEqual(1);
      await page.screenshot({ path: test.info().outputPath(`rail-${foot}-${lang}.png`), clip: { x: lang === 'en' ? 0 : 916, y: 60, width: 450, height: 560 } });
    }
    await page.getByTestId('tool-select').click();
    await pick(page, base);
    await page.waitForTimeout(250);
    await page.screenshot({ path: test.info().outputPath(`rail-strip-${lang}.png`) });
    // kept in this browser, and the same over the sheets
    expect(await S(page, () => JSON.parse(localStorage.getItem('cutforge.viewPrefs')!).railCompact)).toBe(true);
    await page.getByTestId('view-2d').click();
    await page.getByTestId('tool-shapes').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: test.info().outputPath(`rail-2d-${lang}.png`) });
    await sw.click();
    await expect(rail.locator('.rail-word:visible').first()).toBeVisible();
  });

for (const lang of ['en', 'he'] as const)
  test(`in a narrow window too, the sheet stands clear of the Shapes menu and the card (${lang})`, async ({ page }) => {
    await page.goto('/');
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    await page.evaluate((l) => {
      const { store, ops } = (window as any).__cutforge;
      store.getState().apply((d: any) => void ops.addRootPanel(d, 0, 0, 160, 110));
      store.getState().setLang(l);
    }, lang);
    await page.getByTestId('view-2d').click();
    const box = async (q: string) => (await page.locator(q).first().boundingBox())!;
    const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    for (const width of [1366, 1024, 940, 860, 768, 640]) {
      await page.setViewportSize({ width, height: 768 });
      await page.keyboard.press('r');
      await expect(page.locator('.rail-fly.flat')).toBeVisible();
      const sheet = '[data-testid=cutplan] rect.sheet';
      await expect.poll(async () => apart(await box(sheet), await box('.rail-fly.flat')), { message: `the menu at ${width}` }).toBe(true);
      expect(apart(await box(sheet), await box('.card-dock > *')), `the card at ${width}`).toBe(true);
      expect((await box(sheet)).width).toBeGreaterThan(190);
      await page.screenshot({ path: test.info().outputPath(`narrow-${width}.png`) });
      await page.getByTestId('tool-select').click();
      await expect(page.locator('.rail-fly.flat')).toHaveCount(0);
    }
  });
