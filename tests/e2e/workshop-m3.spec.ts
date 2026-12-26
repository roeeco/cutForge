// The Workshop brief, milestone 3 ("Show the active tool, target and edit state"): the board card's action row opens
// the rail's tools for that board; over a board the stage's hint says what the next drag or click does there, naming
// the board; the card's name and the tool at work stay pinned while it scrolls, a new selection opens it at the top,
// and a tray wall says before its height is changed that every wall changes; a sketch on a face names its board, with
// Apply to … and Cancel sketch.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) => S<any>(page, () => {
  const s = (window as any).__cutforge.store.getState();
  return { tool: s.tool, shapeOp: s.shapeOp, view: s.view, hoverPart: s.hoverPart, sketch: s.sketch ? { side: s.sketch.board?.side, panelId: s.sketch.board?.panelId } : null };
});
const onFace = (page: Page, id: string, x: number, y: number, face: 1 | -1 = 1) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, a.face), { id, x, y, face });

/** A 160 × 110 plywood box with 45 mm walls; its base selected (by itself, not the whole box), seen from above. */
async function box(page: Page, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; walls: string[] }>(page, () => {
    const cf = (window as any).__cutforge;
    let base = '';
    let walls: string[] = [];
    cf.store.getState().apply((d: any) => {
      base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 45);
      walls = (Object.values(d.connections) as any[]).filter((c) => c.grown && c.a.panelId === base).map((c) => c.b.panelId);
    });
    cf.store.getState().select({ kind: 'panel', id: base, alone: true });
    return { base, walls };
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 520, 1], [0, 0, 0]));
  await page.waitForTimeout(400);
  return ids;
}

for (const lang of ['en', 'he'] as const)
  test(`a box's base: a hole from the rail, the hint names the board under the pointer, the card names the tool (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const { base } = await box(page, lang);
    const name = (await page.getByTestId('panel-title').innerText()).trim();
    // LEAN_LEVELS_PLAN.md: the card keeps only what no other place has; holes, text, dividers and *Sketch on a face* are
    // the rail's, *Outlines* is under the card (25 December 2026)
    for (const k of ['part-tools', 'part-cut-hole', 'part-add-text', 'part-add-divider', 'part-sketch', 'edit-outline']) await expect(page.getByTestId(k)).toHaveCount(0);
    await expect(page.getByTestId('tool-sketch')).toBeVisible();
    await expect(page.getByTestId('toggle-outline')).toBeVisible();
    await page.getByTestId('tool-shapes').click();
    await page.getByTestId('foot-circle').click();
    await page.getByTestId('op-cut').click();
    let s = await state(page);
    expect([s.tool, s.shapeOp]).toEqual(['circle', 'cut']);
    // the tool and what it makes are beside its button (WORKSHOP_CONTROLS_PLAN.md), not on the board's card
    await expect(page.getByTestId('tool-fly')).toBeVisible();
    await expect(page.getByTestId('op-cut')).toHaveAttribute('aria-checked', 'true');
    if (lang === 'en') await expect(page.getByTestId('tool-fly')).toContainText('Circle');
    await expect(page.locator('aside.inspector').getByTestId('shape-card')).toHaveCount(0);
    // over the base: what a drag does, and where
    const mid = await onFace(page, base, 80, 55);
    await page.mouse.move(mid.x, mid.y);
    await expect.poll(async () => (await state(page)).hoverPart).toBe(base);
    await expect(page.getByTestId('next-gesture')).toBeVisible();
    await expect(page.getByTestId('next-gesture')).toContainText(name);
    if (lang === 'en') await expect(page.getByTestId('next-gesture')).toHaveText(`Cut a circle out of ${name}: drag here.`);
    await page.screenshot({ path: test.info().outputPath(`m3-cut-${lang}.png`) });
    // the drag does what the hint said: a circle cut out of the base
    const n0 = await S<number>(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].details.length, base);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(mid.x + 4 * k, mid.y + 3 * k);
    await page.mouse.up();
    const made = await S<any[]>(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].details, base);
    expect(made.length).toBe(n0 + 1);
    expect(made[made.length - 1].shape).toBe('circle');
    expect(made[made.length - 1].op).toBe('cut');
    // off the box: the tool's own help again (what to point at)
    const box3d = (await page.getByTestId('view3d').boundingBox())!;
    await page.mouse.move(box3d.x + box3d.width * 0.5, box3d.y + 40);
    await expect(page.getByTestId('next-gesture')).toHaveCount(0);
    await expect(page.locator('.view-hint')).toBeVisible();
    // Done: back to Select
    await page.getByTestId('draw-tool-done').click();
    s = await state(page);
    expect(s.tool).toBe('select');
    await expect(page.getByTestId('tool-fly')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test('the rail\'s Text and Divider; the hint says what a click does on the board', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { base, walls } = await box(page);
  const name = (await page.getByTestId('panel-title').innerText()).trim();
  await page.getByTestId('tool-text').click();
  expect((await state(page)).tool).toBe('text');
  await expect(page.getByTestId('tool-fly')).toContainText('Text');
  const mid = await onFace(page, base, 80, 55);
  await page.mouse.move(mid.x, mid.y);
  await expect(page.getByTestId('next-gesture')).toHaveText(`Put text on ${name}: click where it goes.`);
  await page.getByTestId('tool-divider').click();
  expect((await state(page)).tool).toBe('divider');
  await expect(page.getByTestId('active-action')).toContainText('Tool: Divider');
  // a wall's card has no row of tools either
  await S(page, (w: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: w }), walls[0]);
  await expect(page.getByTestId('panel-title')).toBeVisible();
  await expect(page.getByTestId('part-tools')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the card's name stays pinned while it scrolls; a new selection opens at the top; a tray wall's height names every wall", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 640 });
  const { walls } = await box(page);
  await S(page, (w: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: w }), walls[0]);
  // the grouped effect, right under the height it is about
  await expect(page.getByTestId('group-effect')).toHaveText('Part of a tray: a new height changes all 4 walls.');
  const order = await S<boolean>(page, () => {
    const h = document.querySelector('[data-testid="panel-h"]')!, g = document.querySelector('[data-testid="group-effect"]')!;
    return !!(h.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
  const aside = page.locator('aside.inspector');
  const scroll = () => aside.evaluate((a) => a.scrollTop);
  expect(await aside.evaluate((a) => a.scrollHeight > a.clientHeight + 40)).toBe(true);
  await aside.evaluate((a) => (a.scrollTop = a.scrollHeight));
  const down = await scroll();
  expect(down).toBeGreaterThan(40);
  // the title is still in view, at the card's top
  const pin = (await page.getByTestId('card-pin').boundingBox())!, card = (await aside.boundingBox())!;
  expect(Math.abs(pin.y - card.y)).toBeLessThan(3);
  await expect(page.getByTestId('panel-title')).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('m3-pinned.png') });
  // an edit to the same board keeps the card where it was
  await S(page, (w: string) => (window as any).__cutforge.store.getState().apply((d: any) => void (d.panels[w].name = 'Front panel')), walls[0]);
  await expect(page.getByTestId('panel-title')).toHaveText('Front panel');
  expect(Math.abs((await scroll()) - down)).toBeLessThan(2);
  // another board opens at the top
  await S(page, (w: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: w }), walls[1]);
  await expect.poll(scroll).toBe(0);
  expect(errors).toEqual([]);
});

test('Sketch on a face opens on the face clicked; the sketch names its board, with Apply to … and Cancel sketch', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { base } = await box(page);
  const name = (await page.getByTestId('panel-title').innerText()).trim();
  await page.getByTestId('tool-sketch').click();
  const mid = await onFace(page, base, 80, 55);
  await page.mouse.click(mid.x, mid.y);
  let s = await state(page);
  expect(s.view).toBe('sketch');
  expect(s.sketch).toEqual({ side: 1, panelId: base });
  await expect(page.getByTestId('sketch-title')).toContainText(name);
  await expect(page.getByTestId('sketch-finish')).toHaveText(`Apply to ${name}`);
  await expect(page.getByTestId('sketch-cancel')).toHaveText('Cancel sketch');
  await page.getByTestId('sketch-cancel').click();
  s = await state(page);
  expect(s.view).toBe('3d');
  expect(errors).toEqual([]);
});

// a side wall (across world x), seen and clicked from either side: the face toward the camera
for (const [x, face] of [[520, -1], [-520, 1]] as const)
  test(`Sketch on a face, a side wall seen from x = ${x}: its face toward the camera`, async ({ page }) => {
    const { walls } = await box(page);
    const side = await S<string>(page, (ws: string[]) => {
      const d = (window as any).__cutforge.store.getState().design;
      return ws.find((w) => {
        const f = d.panels[w].frame;
        const n = [f.u[1] * f.v[2] - f.u[2] * f.v[1], f.u[2] * f.v[0] - f.u[0] * f.v[2], f.u[0] * f.v[1] - f.u[1] * f.v[0]];
        return Math.abs(n[0]) > 0.9 && f.o[0] > 0;
      })!;
    }, walls);
    await S(page, (w: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: w }), side);
    await S(page, (cx: number) => (window as any).__cutforge.setCamera([cx, 300, 1], [0, 20, 0]), x);
    await page.waitForTimeout(300);
    await page.getByTestId('tool-sketch').click();
    const at = await onFace(page, side, 55, 25, face);
    await page.mouse.click(at.x, at.y);
    // the wall on the right (x = 80) has its material inward: from outside (x = 520) its outer face, −1
    expect((await state(page)).sketch).toEqual({ side: face, panelId: side });
  });

test('a board drawn from blank: Add from an edge and Add walls all around each take the card\'s full width', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    let base = '';
    cf.store.getState().apply((d: any) => void (base = cf.ops.addRootPanel(d, -80, 55, 160, 110)));
    cf.store.getState().select({ kind: 'panel', id: base });
  });
  const row = (await page.getByTestId('part-actions').boundingBox())!;
  const edge = (await page.getByTestId('add-from-edge').boundingBox())!, walls = (await page.getByTestId('extrude').boundingBox())!;
  for (const b of [edge, walls]) expect(Math.abs(b.width - row.width)).toBeLessThan(1);
  expect(walls.y).toBeGreaterThanOrEqual(edge.y + edge.height);
});
