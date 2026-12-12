// Moving boards, M1 (mech_and_optimise plan): Make it move on a wheel lying on a base, Apply as one undo step,
// Test motion turns it on the stage only (the design and its cut file stay as they are), Reset and Remove.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('a number wheel: make it move, test it, undo, remove', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; disc: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -60, 40, 120, 80);
      const disc = cf.ops.addPlacedOutline(d, base, 1, { kind: 'round', x: 36, y: 16, w: 48, h: 48, round: { shape: 'circle' } });
      out = { base, disc };
    });
    cf.store.getState().select({ kind: 'panel', id: out.disc });
    return out;
  });
  await settle(page);
  const past = () => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  const before = await past();
  // the offer, before anything changes
  await page.getByTestId('motion-make').click();
  await expect(page.getByTestId('motion-pin')).toContainText('3.5');
  await expect(page.getByTestId('motion-holes')).toContainText('3.7');
  await expect(page.getByTestId('motion-holes')).toContainText('4');
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.motions)).toBeUndefined();
  await page.getByTestId('motion-apply').click();
  expect(await past()).toBe(before + 1);
  await expect(page.getByTestId('motion-clearance')).toHaveAttribute('data-status', 'clear');
  await expect(page.getByTestId('motion-hardware')).toContainText('split pin');
  // Test motion: the stage turns, the design does not
  const svg0 = await S<string>(page, () => (window as any).__cutforge.svg());
  const design0 = await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));
  const scrub = page.getByTestId('motion-scrub');
  await scrub.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('motion-angle')).toHaveText('10°');
  await scrub.fill('90');
  await expect(page.getByTestId('motion-angle')).toHaveText('90°');
  expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(design0);
  expect(await S<string>(page, () => (window as any).__cutforge.svg())).toBe(svg0);
  expect(await past()).toBe(before + 1);
  await page.getByTestId('motion-play').click();
  await expect(page.getByTestId('motion-play')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('motion-play').click();
  await page.getByTestId('motion-reset').click();
  await expect(page.getByTestId('motion-angle')).toHaveText('0°');
  // an edit puts it back at rest; one Undo removes the motion and its holes
  await scrub.fill('45');
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.motions)).toBeUndefined();
  await expect(page.getByTestId('motion-make')).toBeVisible();
  // made again, then removed from Details: no holes left
  await page.getByTestId('motion-make').click();
  await page.getByTestId('motion-apply').click();
  await page.getByTestId('motion-details').locator('summary').click();
  await page.getByTestId('motion-remove').click();
  const holes = await S<number>(page, (a: any) => {
    const d = (window as any).__cutforge.store.getState().design;
    return [a.base, a.disc].flatMap((id: string) => d.panels[id].details).filter((x: any) => x.shape === 'circle').length;
  }, ids);
  expect(holes).toBe(0);
  expect(errors).toEqual([]);
});
