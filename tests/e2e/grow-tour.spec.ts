// The grow tutorial (the owner, 25 December 2026): the first time in the Workshop, once on foldable board and once on
// plywood, on a practice board; the design it came over is there again afterwards.
import { expect, test, type Page } from '@playwright/test';
import { openJointMenu, pickMaterial } from './util';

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
async function growOn(page: Page, pick: () => ReturnType<Page['locator']>) {
  await ringOn(page, page.getByTestId('add-from-edge'));
  await page.getByTestId('add-from-edge').click();
  await expect(page.getByTestId('edge-chooser')).toBeVisible();
  await pick().click();
  await ringOn(page, page.getByTestId('grow-go'));
  await page.getByTestId('grow-go').click();
}
/** Joints on the card, the first joint if none is open, then another picture. */
async function otherJoint(page: Page) {
  await ringOn(page, page.getByTestId('joints-advanced'));
  await page.getByTestId('joints-advanced').click();
  if (!(await page.getByTestId('conn-kind').count())) await page.locator('[data-testid="inspector-connection"] .conn-row').first().click();
  await openJointMenu(page, 'conn-kind');
  await ringOn(page, page.getByTestId('conn-kind-tiles'));
  await page.getByTestId('conn-kind-tiles').locator('button[aria-checked="false"]:not([aria-disabled])').first().click();
}

for (const [mat, corner] of [['ply-3', 'finger'], ['card-0.5', 'glue']] as const)
  test(`${mat}: two walls, their joint, another from the wall and from the base, then the own design again`, async ({ page }) => {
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
    await growOn(page, () => page.getByTestId('edge-chooser').locator('[data-testid^="edge-choice-"]').first());
    await at(page, 'grow-second');
    // the ringed edge is one beside the first wall
    await growOn(page, () => page.getByTestId('edge-choice-e1'));
    await at(page, 'grow-joint');
    const kinds = Object.values((await design(page)).connections as Record<string, any>);
    expect(kinds.filter((c) => c.grown)).toHaveLength(2);
    expect(kinds.filter((c) => !c.grown).map((c) => c.kind)).toEqual([corner]);
    await expect(page.locator('[data-testid^="seam-pill-"]').first()).toBeVisible();
    await page.getByTestId('tour-next').click();
    await at(page, 'grow-wall-card');
    await otherJoint(page);
    await at(page, 'grow-base-card');
    await otherJoint(page);
    await at(page, 'grow-finish');
    await ringOn(page, page.getByTestId('panel-hinge-angle'));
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

test('Not now is an answer; the other kind of board asks once more, and the menu has it again', async ({ page }) => {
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
  await at(page, 'grow-welcome');
  await expect(page.getByTestId('tour-card')).toContainText('On plywood');
  await page.getByTestId('tour-go').click();
  await at(page, 'grow-first');
  // skipped through, every step still makes sense
  for (const next of ['grow-second', 'grow-joint']) {
    await page.getByTestId('tour-skip').click();
    await at(page, next);
  }
  await page.getByTestId('tour-end').click();
  expect((await design(page)).order).toHaveLength(0);
  await page.getByTestId('top-more').click();
  await page.getByTestId('menu-grow-tour').click();
  await at(page, 'grow-welcome');
});
