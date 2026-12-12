// M5 (mech_and_optimise plan): a gear turning on its pin offers Add rack; the rack meshes and slides in its own slot,
// Test motion turns the pinion and moves the rack on the stage only (the scrub stops before the rack runs off), and one
// Undo takes the rack, its slide and the link away.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('a rack and pinion: pin a gear, add a rack, turn it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    let g = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -110, -80, 220, 160);
      g = cf.gears.addGearOn(d, base, 1, { x: 110, y: 80 }, { module: 2, teeth: 20, angle: 20, backlash: 0.2 });
    });
    cf.store.getState().select({ kind: 'panel', id: g });
  });
  await settle(page);
  await page.getByTestId('motion-make').click();
  await page.getByTestId('motion-apply').click();
  await expect(page.getByTestId('gear-add-rack')).toBeEnabled();
  const past = () => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const before = await past();
  await page.getByTestId('gear-add-rack').click();
  expect(await past()).toBe(before + 1);
  await expect(page.getByTestId('rack-link')).toContainText('125.7');
  const scrub = page.getByTestId('motion-scrub');
  const lo = Number(await scrub.getAttribute('min')), hi = Number(await scrub.getAttribute('max'));
  expect(lo).toBeLessThan(0);
  expect(hi).toBeGreaterThan(0);
  expect(hi - lo).toBeLessThan(360);
  const d0 = await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));
  await scrub.fill(String(Math.min(30, hi)));
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('rack-30.png') });
  expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(d0);
  await expect(page.getByTestId('motion-clearance')).toHaveAttribute('data-status', 'clear');
  expect(await S(page, () => (window as any).__cutforge.issues().filter((i: any) => i.severity === 'error'))).toEqual([]);
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  const d = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  expect(d.couplings).toBeUndefined();
  expect(Object.values<any>(d.motions).map((m) => m.kind)).toEqual(['pivot']);
  expect(Object.values<any>(d.panels).filter((p) => p.rack)).toHaveLength(0);
  expect(errors).toEqual([]);
});
