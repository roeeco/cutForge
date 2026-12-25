// The grow tutorial (the owner, 25 December 2026): the first time in the Workshop, and once more on the other kind
// of board when it was finished, on a practice board; its walls are grown by clicking edges on the stage; the design it came over is there again afterwards.
import { expect, test, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: any, arg?: any) => page.evaluate(fn, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
async function start(page: Page, mat: string) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
}

// a browser that was never in the Workshop
test.use({ viewport: { width: 1366, height: 768 }, storageState: { cookies: [], origins: [] } });

const at = (page: Page, id: string) => expect(page.getByTestId('tour-card')).toHaveAttribute('data-step', id, { timeout: 15_000 });
/** The ring is on this thing (its middle). */
async function ringOn(page: Page, q: ReturnType<Page['locator']>) {
  await expect
    .poll(async () => {
      const r = await page.getByTestId('tour-ring').boundingBox(), b = await q.first().boundingBox();
      return !!r && !!b && b.x >= r.x - 1 && b.y >= r.y - 1 && b.x + b.width <= r.x + r.width + 1 && b.y + b.height <= r.y + r.height + 1;
    })
    .toBe(true);
}
/** A click on the stage where the ring is, on a lit edge; then ✓, where the ring goes. No card is used. */
async function growOn(page: Page, shot?: string) {
  await expect(page.getByTestId('add-from-edge')).toHaveCount(0);
  const mid = async () => {
    const r = (await page.getByTestId('tour-ring').boundingBox())!;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  // once the view stands still
  await expect(page.getByTestId('tour-ring')).toBeVisible();
  let q = await mid();
  await expect
    .poll(async () => {
      const was = q;
      await page.waitForTimeout(150);
      q = await mid();
      return Math.hypot(q.x - was.x, q.y - was.y);
    })
    .toBeLessThan(0.5);
  // (moved about a little, as a hand does: under load the first move can come before the stage answers)
  let k = 0;
  await expect
    .poll(async () => {
      await page.mouse.move(q.x + (k++ % 2), q.y);
      await page.waitForTimeout(100);
      return page.getByTestId('grow-pill').count();
    }, { timeout: 10_000 })
    .toBe(1);
  // the view was set as the step came up, and has not moved since
  const now = await mid();
  expect(Math.hypot(now.x - q.x, now.y - q.y)).toBeLessThan(1);
  if (shot && process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/${shot}.png` });
  await page.mouse.click(q.x, q.y);
  await ringOn(page, page.getByTestId('grow-go'));
  await expect(page.getByTestId('tour-card')).toContainText('press ✓');
  if (shot && process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/${shot}-pull.png` });
  await page.getByTestId('grow-go').click();
}
const shoot = async (page: Page, name: string) => {
  if (process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/${name}.png` });
};
/** Where the ring is, once the view stands still. */
async function ringAt(page: Page) {
  await settle(page);
  const r = (await page.getByTestId('tour-ring').boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
async function drag(page: Page, a: { x: number; y: number }, b: { x: number; y: number }) {
  await page.mouse.move(a.x, a.y);
  await page.waitForTimeout(150);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

for (const [mat, corner] of [['ply-3', 'finger'], ['card-0.5', 'glue']] as const)
  test(`${mat}: a wall, a hole, another wall, their joint, Joints, Outlines, a divider, then the own design again`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, mat);
    await S(page, () => {
      const cf = (window as any).__cutforge;
      cf.store.getState().apply((d: any) => void cf.ops.addRootPanel(d, 0, 0, 77, 55));
      cf.store.getState().select(null);
    });
    const own = await design(page);
    await at(page, 'grow-welcome');
    await page.getByTestId('tour-go').click();
    // a practice board of the same material; the design kept is still the student's
    await at(page, 'grow-first');
    expect((await design(page)).material.id).toBe(mat);
    expect((await design(page)).id).not.toBe(own.id);
    await growOn(page, `${mat}-1`);
    // a hole in it: Details, a shape, a drag on the wall, ✓
    await at(page, 'grow-hole');
    await shoot(page, `${mat}-hole`);
    await ringOn(page, page.getByTestId('tool-shapes'));
    await page.getByTestId('tool-shapes').click();
    await page.getByTestId('foot-circle').click();
    if ((await page.getByTestId('op-cut').getAttribute('aria-checked')) !== 'true') {
      await ringOn(page, page.getByTestId('op-cut'));
      await page.getByTestId('op-cut').click();
    }
    await expect(page.getByTestId('tour-card')).toContainText('Drag on the wall');
    let q = await ringAt(page);
    await shoot(page, `${mat}-hole-draw`);
    await drag(page, { x: q.x - 20, y: q.y - 18 }, { x: q.x + 20, y: q.y + 18 });
    await ringOn(page, page.getByTestId('ghost-ok'));
    await shoot(page, `${mat}-hole-keep`);
    await page.getByTestId('ghost-ok').click();
    // the ringed edge is one beside the first wall
    await at(page, 'grow-second');
    await growOn(page, `${mat}-2`);
    await at(page, 'grow-joint');
    const kinds = Object.values((await design(page)).connections as Record<string, any>);
    expect(kinds.filter((c) => c.grown)).toHaveLength(2);
    expect(kinds.filter((c) => !c.grown).map((c) => c.kind)).toEqual([corner]);
    await settle(page);
    await shoot(page, `${mat}-joint`);
    await page.getByTestId('tour-next').click();
    // Joints, a label, another joint, all on the stage
    await at(page, 'grow-joints-mode');
    await ringOn(page, page.getByTestId('toggle-joints'));
    await page.getByTestId('toggle-joints').click();
    const pill = page.locator('[data-testid^="seam-pill-"]').first();
    await ringOn(page, pill);
    await shoot(page, `${mat}-joints`);
    await pill.click();
    await ringOn(page, page.getByTestId('joint-menu'));
    await shoot(page, `${mat}-joints-menu`);
    await page.getByTestId('joint-menu').locator('button[aria-checked="false"]:not([aria-disabled])').first().click();
    // Outlines, the ringed corner pulled down
    await at(page, 'grow-outline');
    await ringOn(page, page.getByTestId('toggle-outline'));
    await page.getByTestId('toggle-outline').click();
    await expect(page.getByTestId('tour-ring')).toHaveClass(/stage/);
    q = await ringAt(page);
    await page.mouse.move(q.x + 25, q.y + 25);
    await page.waitForTimeout(200);
    await shoot(page, `${mat}-outline`);
    await drag(page, q, { x: q.x, y: q.y + 40 });
    // the other walls are up; the Divider tool, a click in the box
    await at(page, 'grow-divider');
    await ringOn(page, page.getByTestId('tool-divider'));
    expect((await design(page)).order).toHaveLength(5);
    await page.getByTestId('tool-divider').click();
    await expect(page.getByTestId('tour-ring')).toHaveClass(/stage/);
    q = await ringAt(page);
    await page.mouse.move(q.x + 20, q.y);
    await page.waitForTimeout(200);
    await shoot(page, `${mat}-divider`);
    await page.mouse.click(q.x + 20, q.y);
    await at(page, 'grow-finish');
    await ringOn(page, page.getByTestId('open-export'));
    await settle(page);
    await shoot(page, `${mat}-finish`);
    // pressed, the dialog has the screen to itself, and the card is there again after it
    await page.getByTestId('open-export').click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByTestId('tour-card')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await at(page, 'grow-finish');
    await page.getByTestId('tour-done').click();
    await expect(page.getByTestId('tour-card')).toHaveCount(0);
    const back = await design(page);
    expect(back).toEqual(own);
    // the step before the tutorial can still be undone
    await page.getByTestId('undo').click();
    expect((await design(page)).order).toHaveLength(0);
    // not again on this board, nor after a reload
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('tour-card')).toHaveCount(0);
    expect(await S(page, () => localStorage.getItem('cutforge.growTour'))).toBe(mat === 'ply-3' ? 'plywood' : 'foldable');
    expect(errors).toEqual([]);
  });

test('left by a reload in the middle, it does not come back', async ({ page }) => {
  await start(page, 'ply-3');
  await at(page, 'grow-welcome');
  await page.getByTestId('tour-go').click();
  await at(page, 'grow-first');
  await page.reload();
  await page.waitForTimeout(3500);
  await expect(page.getByTestId('tour-card')).toHaveCount(0);
});

test('Not now is an answer, for every kind of board; the menu has it again', async ({ page }) => {
  await start(page, 'card-0.5');
  await at(page, 'grow-welcome');
  await page.getByTestId('tour-not-now').click();
  await expect(page.getByTestId('tour-card')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('tour-card')).toHaveCount(0);
  // corrugated is foldable too; plywood is not
  const to = async (id: string) => {
    await page.getByTestId('material-pill').click();
    await page.getByTestId(`drawer-mat-${id}`).click();
    await page.getByTestId('drawer-close').click();
  };
  await to('corr-4');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('tour-card')).toHaveCount(0);
  await to('ply-3');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('tour-card')).toHaveCount(0);
  await page.getByTestId('top-more').click();
  await page.getByTestId('menu-grow-tour').click();
  await at(page, 'grow-welcome');
  await page.getByTestId('tour-go').click();
  await at(page, 'grow-first');
  // skipped through, every step still makes sense
  for (const next of ['grow-hole', 'grow-second', 'grow-joint']) {
    await page.getByTestId('tour-skip').click();
    await at(page, next);
  }
  await page.getByTestId('tour-end').click();
  expect((await design(page)).order).toHaveLength(0);
});
