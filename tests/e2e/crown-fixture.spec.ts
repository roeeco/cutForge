// M6 (mech_and_optimise plan), experimental: with ?experimental the project menu offers the right-angle test pair. It
// adds a base, a crown wheel pinned on it, an upright with the pinion pinned on it and the two coupled, in one edit;
// Test motion on the pinion turns the wheel a third as far, on the stage only. Without the flag it is not offered.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('the right-angle test pair, behind the experimental flag', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await page.getByTestId('project-menu').click();
  await expect(page.getByTestId('menu-crown-fixture')).toHaveCount(0);
  await page.goto('/?experimental');
  await settle(page);
  if (await page.getByTestId('start-go').isVisible().catch(() => false)) {
    await page.getByTestId('mat-ply-3').click();
    await page.getByTestId('start-go').click();
  }
  const past = () => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const before = await past();
  await page.getByTestId('project-menu').click();
  await page.getByTestId('menu-crown-fixture').click();
  await settle(page);
  expect(await past()).toBe(before + 1);
  const d = await S<any>(page, () => (window as any).__cutforge.store.getState().design);
  expect(Object.values<any>(d.couplings).map((c) => c.kind)).toEqual(['crown']);
  expect(Object.values<any>(d.panels).filter((p) => p.crown)).toHaveLength(1);
  await expect(page.getByTestId('gear-link')).toBeVisible();
  const d0 = JSON.stringify(d);
  await page.getByTestId('motion-scrub').fill('45');
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('crown-45.png') });
  expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(d0);
  await expect(page.getByTestId('motion-clearance')).toHaveAttribute('data-status', 'clear');
  expect(await S<string[]>(page, () => (window as any).__cutforge.issues())).not.toContain('val.crownOff');
  expect(errors).toEqual([]);
});
