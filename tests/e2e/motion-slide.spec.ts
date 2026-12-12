// M3 (mech_and_optimise plan): Make it move → Slide on a board lying on another: the offer, Apply in one step, Test
// motion in mm between the slot's ends on the stage only, Remove takes the slot and the pins' holes.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('a slider: two pins in a slot, test it, remove it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; car: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -100, -30, 200, 60);
      const car = cf.ops.addPlacedOutline(d, base, 1, { kind: 'poly', pts: [{ x: 80, y: 15 }, { x: 120, y: 15 }, { x: 120, y: 45 }, { x: 80, y: 45 }] });
      out = { base, car };
    });
    cf.store.getState().select({ kind: 'panel', id: out.car });
    return out;
  });
  await settle(page);
  const past = () => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const before = await past();
  await page.getByTestId('motion-make').click();
  await page.getByTestId('motion-kind-slide').click();
  await expect(page.getByTestId('motion-offer')).toContainText('Slide in a slot');
  await expect(page.getByTestId('slide-travel')).toContainText('mm');
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.motions)).toBeUndefined();
  await page.getByTestId('motion-apply').click();
  expect(await past()).toBe(before + 1);
  await expect(page.getByTestId('motion-hardware')).toContainText('2 split pins');
  await expect(page.getByTestId('motion-clearance')).toHaveAttribute('data-status', 'clear');
  const scrub = page.getByTestId('motion-scrub');
  expect(Number(await scrub.getAttribute('min'))).toBeLessThan(-70);
  expect(Number(await scrub.getAttribute('max'))).toBeGreaterThan(70);
  const d0 = await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));
  await scrub.fill('40');
  await expect(page.getByTestId('motion-angle')).toHaveText('40 mm');
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('slide-40.png') });
  expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(d0);
  await page.getByTestId('motion-reset').click();
  await page.getByTestId('motion-remove').click();
  const left = await S<number>(page, (a: any) => {
    const d = (window as any).__cutforge.store.getState().design;
    return [a.base, a.car].flatMap((id: string) => d.panels[id].details).length;
  }, ids);
  expect(left).toBe(0);
  expect(errors).toEqual([]);
});
