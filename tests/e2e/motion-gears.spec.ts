// M4 (mech_and_optimise plan): a gear turning on its pin offers Add gear at half speed; the new gear meshes, Test motion
// turns both (the second the other way at half the angle) on the stage only, and one Undo takes the new gear away.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('a gear train: pin a gear, add one at half speed, turn them', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    let g = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -100, -70, 200, 140);
      g = cf.gears.addGearOn(d, base, 1, { x: 50, y: 70 }, { module: 2, teeth: 18, angle: 20, backlash: 0.2 });
    });
    cf.store.getState().select({ kind: 'panel', id: g });
  });
  await settle(page);
  await page.getByTestId('motion-make').click();
  await page.getByTestId('motion-apply').click();
  await expect(page.getByTestId('gear-section')).toBeVisible();
  const past = () => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const before = await past();
  await page.getByTestId('gear-add-half').click();
  expect(await past()).toBe(before + 1);
  await expect(page.getByTestId('gear-link')).toContainText('0.5');
  const d0 = await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));
  await page.getByTestId('motion-scrub').fill('40');
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('gears-40.png') });
  expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(d0);
  await expect(page.getByTestId('motion-clearance')).toHaveAttribute('data-status', 'clear');
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.couplings)).toBeUndefined();
  expect(await S<number>(page, () => Object.values<any>((window as any).__cutforge.store.getState().design.panels).filter((p) => p.gear).length)).toBe(1);
  expect(errors).toEqual([]);
});
