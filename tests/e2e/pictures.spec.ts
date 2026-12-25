// The rail's *Picture* and the card's *Pictures* (the owner, 25 December 2026: "reimplement image on dieline … make sure
// it functions with all changes made in the engine"): over the whole dieline with nothing selected, on the board with one,
// and on the optimised dieline, where it is moved and dropped as on the design's own.
import { test, expect, type Page } from '@playwright/test';
import { WORKSHOP_STATE, pickMaterial } from './util';

test.use({ storageState: WORKSHOP_STATE as any });

const S = <T,>(page: Page, fn: (arg: any) => T | Promise<T>, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAYAAAAECAIAAAAiZtkUAAAAFElEQVR4nGN8ZuPGgAqYGDAAcUIAaiwBcD7bLIEAAAAASUVORK5CYII=', 'base64');
const prints = (page: Page) =>
  S<any[]>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return d.order.flatMap((id: string) => (d.panels[id].prints ?? []).map((p: any) => ({ ...p, panelId: id })));
  });

/** An open card box, 90 × 70 × 45. */
async function box(page: Page): Promise<string> {
  await page.goto('/');
  await pickMaterial(page, 'card-0.5');
  await page.getByTestId('start-go').click();
  return S<string>(page, async () => {
    const { addRootPanel, addTray, solve } = await import('/src/model/ops.ts' as string);
    let base = '';
    (window as any).__cutforge.store.getState().apply((d: any) => {
      base = addRootPanel(d, 0, 0, 90, 70);
      addTray(d, base, 45);
      solve(d);
    });
    (window as any).__cutforge.store.getState().select(null);
    return base;
  });
}

async function choose(page: Page, testId: string) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId(testId).click()]);
  await fc.setFiles({ name: 'dots.png', mimeType: 'image/png', buffer: PNG });
}

test('Picture with nothing selected goes over the whole dieline, outside; with a board selected, on that board', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const base = await box(page);
  await choose(page, 'tool-picture');
  await expect.poll(() => prints(page)).toHaveLength(1);
  const [all] = await prints(page);
  expect(all).toMatchObject({ face: 'back', name: 'dots.png' });
  expect(all.only).toBeUndefined();
  // it covers the net: 90 + 2 × 45 across
  expect(all.w).toBeGreaterThan(178);
  // its card is open at it, and says outside
  await expect(page.getByTestId('print-row-0')).toBeVisible();
  await expect(page.getByTestId('print-face-back')).toHaveText('Outside');
  await page.getByTestId('print-face-front').click();
  expect((await prints(page))[0].face).toBeUndefined();

  const wall = await S<string>(page, (b) => {
    const s = (window as any).__cutforge.store.getState();
    const w = s.design.order.find((id: string) => id !== b);
    s.select({ kind: 'panel', id: w });
    return w;
  }, base);
  // the section is in sight on a board with no picture, folded until it is wanted
  await page.getByTestId('prints-head').click();
  await choose(page, 'print-add');
  await expect.poll(() => prints(page)).toHaveLength(2);
  const mine = (await prints(page)).find((x) => x.panelId === wall);
  expect(mine.w).toBeLessThan(91);
  expect(errors).toEqual([]);
});

test('on the optimised dieline it is drawn on every board, moved there, and dropped there; the file has it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await box(page);
  await choose(page, 'tool-picture');
  await expect.poll(() => prints(page)).toHaveLength(1);
  const was = (await prints(page))[0];
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    s.apply((d: any) => void (d.dieline = { use: 'optimised', form: 'strip' }));
    s.setView('2d');
  });
  const plan = page.getByTestId('optimised-plan');
  await expect(plan).toBeVisible();
  // four walls, and the bottom's part under each
  await expect(plan.locator('[data-only]')).toHaveCount(8);
  const frame = page.getByTestId('print-gizmo').locator('polygon');
  const b = (await frame.boundingBox())!;
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 30, at.y + 12, { steps: 4 });
  await page.mouse.up();
  const now = (await prints(page))[0];
  expect(Math.hypot(now.cx - was.cx, now.cy - was.cy)).toBeGreaterThan(5);
  // the frame went with the pointer
  const b2 = (await frame.boundingBox())!;
  expect(b2.x - b.x).toBeCloseTo(30, -1);
  expect(b2.y - b.y).toBeCloseTo(12, -1);
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect((await prints(page))[0].cx).toBeCloseTo(was.cx, 5);

  // a file dropped on a wall here is on that wall alone
  const wall = plan.locator('[data-testid^="opt-board-"]').first();
  const id = (await wall.getAttribute('data-from'))!;
  const wb = (await wall.boundingBox())!;
  const dt = await page.evaluateHandle((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const t = new DataTransfer();
    t.items.add(new File([bytes], 'drop.png', { type: 'image/png' }));
    return t;
  }, PNG.toString('base64'));
  await plan.locator('svg').first().dispatchEvent('drop', { clientX: wb.x + wb.width / 2, clientY: wb.y + wb.height / 2, dataTransfer: dt });
  await expect.poll(() => prints(page)).toHaveLength(2);
  expect((await prints(page)).find((x) => x.name === 'drop.png')).toMatchObject({ panelId: id, only: true, face: 'back' });
  await expect(plan.locator('[data-only]')).toHaveCount(9);

  // off and on again
  await page.getByTestId('plan-prints-toggle').click();
  await expect(plan.locator('[data-only]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
