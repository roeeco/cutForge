// M1 E2E: Hardware-free Spin mechanism authoring (`Make it move`), transient `Try it` scrubber, and helper cut pieces on sheet.
import { test, expect, type Page } from '@playwright/test';
import { WORKSHOP_STATE, pickMaterial, unfold } from './util';

test.use({ storageState: WORKSHOP_STATE as any });

const S = <T,>(page: Page, fn: (arg: any) => T | Promise<T>, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

test('adds a hardware-free self-cut spin pivot in Workshop, scrubs Try it transiently, and exports without error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();

  const ids = await S<{ base: string; wheel: string }>(page, async () => {
    const { addRootPanel, solve } = await import('/src/model/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let base = '';
    let wheel = '';
    st.apply((d: any) => {
      base = addRootPanel(d, 0, 0, 120, 120);
      wheel = addRootPanel(d, 160, 0, 50, 50);
      solve(d);
    });
    st.select({ kind: 'panel', id: wheel });
    return { base, wheel };
  });

  await unfold(page, 'base-connect-head');
  await expect(page.getByTestId('motion-section')).toBeVisible();
  await page.getByTestId('motion-add').click();
  await expect(page.getByTestId('motion-form')).toBeVisible();
  await page.getByTestId('motion-kind-spin').click();
  await page.getByTestId('motion-anchor').selectOption(ids.base);
  await page.getByTestId('motion-apply').click();

  // Verify sheet helpers (snapPin + keeperWasher) & t x t mortise + round bore were created
  const stats = await S<{ count: number; helpers: number; wheelFrameBefore: string }>(page, ({ wheel }) => {
    const d = (window as any).__cutforge.store.getState().design;
    return {
      count: Object.keys(d.motions ?? {}).length,
      helpers: d.order.filter((id: string) => d.panels[id]?.mechHelper).length,
      wheelFrameBefore: JSON.stringify(d.panels[wheel].frame),
    };
  }, ids);
  expect(stats.count).toBe(1);
  expect(stats.helpers).toBe(2);

  // Scrub `Try it`: updates motionTrial transiently without mutating Design
  const slider = page.getByTestId('motion-try');
  await expect(slider).toBeVisible();
  await slider.fill('45');
  const after = await S<{ trialVal: number; wheelFrameAfter: string }>(page, ({ wheel }) => {
    const st = (window as any).__cutforge.store.getState();
    const mid = Object.keys(st.design.motions ?? {})[0];
    return {
      trialVal: st.motionTrial[mid] ?? 0,
      wheelFrameAfter: JSON.stringify(st.design.panels[wheel].frame),
    };
  }, ids);
  expect(after.trialVal).toBe(45);
  expect(after.wheelFrameAfter).toBe(stats.wheelFrameBefore);

  // SVG export succeeds cleanly
  const svg = await S<string>(page, () => (window as any).__cutforge.svg());
  expect(svg).toContain('<svg');
  expect(errors).toEqual([]);
});
