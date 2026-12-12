// A0–A1 (mech_and_optimise plan): pick a feature on two boards by mouse, by Shift-click and by the keyboard list; the
// preview moves nothing in the design; Escape cancels; Apply is one undo step for each outcome.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) =>
  S<any>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    return { past: s.past.length, sel: s.selection, design: JSON.parse(JSON.stringify(s.design)) };
  });

async function setup(page: Page) {
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; wheel: string; hole: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -80, 40, 120, 80);
      const wheel = cf.ops.addRootPanel(d, 60, 20, 40, 40);
      const hole = cf.ops.addDetail(d, wheel, 'circle', 'cut', 20, 20, 4, 4);
      out = { base, wheel, hole };
    });
    cf.store.getState().select({ kind: 'panel', id: out.base });
    cf.setCamera([0, 420, 1], [0, 0, 0]);
    return out;
  });
  await settle(page);
  return ids;
}
/** Screen point of a board's local point (on its material side). */
const at = (page: Page, id: string, x: number, y: number) =>
  S<{ x: number; y: number }>(page, (a: any) => {
    const cf = (window as any).__cutforge;
    const p = cf.store.getState().design.panels[a.id];
    const f = p.frame, t = 0.5;
    const n = [f.u[1] * f.v[2] - f.u[2] * f.v[1], f.u[2] * f.v[0] - f.u[0] * f.v[2], f.u[0] * f.v[1] - f.u[1] * f.v[0]].map((c: number) => c * f.side);
    const w = [0, 1, 2].map((i) => f.o[i] + f.u[i] * a.x + f.v[i] * a.y + n[i] * t);
    return cf.projectWorld(w[0], w[1], w[2]);
  }, { id, x, y });

test('connect by mouse: the wheel\'s hole onto the base\'s centre, previewed, cancelled, then pinned in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { base, wheel } = await setup(page);
  const s0 = await state(page);
  await page.getByTestId('mate-start').click();
  await expect(page.getByTestId('mate-pick')).toBeVisible();
  // a click on the wheel's hole picks it; the wheel is shown on the base, the design unchanged
  const p = await at(page, wheel, 21, 20);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('mate-who')).toBeVisible();
  const s1 = await state(page);
  expect(s1.past).toBe(s0.past);
  expect(s1.design).toEqual(s0.design);
  // Escape: nothing changed, the base selected again
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mate-pick')).toHaveCount(0);
  expect((await state(page)).sel).toEqual({ kind: 'panel', id: base });
  // again, then Moving part and Apply: one step, a pin, the wheel on the base
  await page.getByTestId('mate-start').click();
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('mate-mode-moving').click();
  await expect(page.getByTestId('mate-outcome-note')).toContainText('3.5');
  await page.getByTestId('mate-apply').click();
  const s2 = await state(page);
  expect(s2.past).toBe(s0.past + 1);
  expect(s2.design.panels[wheel].mate).toMatchObject({ mode: 'moving', fixed: { panel: base, kind: 'face' }, moving: { panel: wheel, kind: 'hole' } });
  expect(Object.keys(s2.design.motions)).toHaveLength(1);
  expect(s2.sel).toEqual({ kind: 'panel', id: wheel });
  await expect(page.getByTestId('mate-summary')).toBeVisible();
  await expect(page.getByTestId('motion-scrub')).toBeVisible();
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  const s3 = await state(page);
  expect(s3.design.panels[wheel].mate).toBeUndefined();
  expect(s3.design.motions).toBeUndefined();
  expect(errors).toEqual([]);
});

test('Shift-click two boards: Connect these; the keyboard list; two boards still get the align tools', async ({ page }) => {
  const { base, wheel, hole } = await setup(page);
  // the plain board, then Shift and the wheel
  const a = await at(page, base, 20, 20), b = await at(page, wheel, 5, 5);
  await page.mouse.click(a.x, a.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(b.x, b.y);
  await page.keyboard.up('Shift');
  const s0 = await state(page);
  expect(s0.sel.ids?.sort()).toEqual([base, wheel].sort());
  await expect(page.getByTestId('multi-panel-align')).toBeVisible();
  await page.getByTestId('mate-start-two').click();
  // the wheel's only hole is offered first; the base's centre stays
  await expect(page.getByTestId('mate-who')).toBeVisible();
  expect(await page.getByTestId('mate-second').inputValue()).toBe(`${wheel}:h:${hole}:0`);
  // keyboard: the list picks the wheel's centre instead
  await page.getByTestId('mate-second').selectOption(`${wheel}:c`);
  await page.getByTestId('mate-flip').click();
  await page.getByTestId('mate-apply').click();
  const s1 = await state(page);
  expect(s1.past).toBe(s0.past + 1);
  expect(s1.design.panels[wheel].mate).toMatchObject({ mode: 'align', flip: true, moving: { kind: 'face' } });
  // align only: nothing cut, no joint
  expect(Object.keys(s1.design.connections)).toEqual([]);
  expect(s1.design.panels[base].details).toEqual([]);
  // Swap fixed part from the connected board's card, then Flip
  await page.getByTestId('mated-swap').click();
  const s2 = await state(page);
  expect(s2.design.panels[base].mate?.fixed.panel).toBe(wheel);
  expect(s2.design.panels[wheel].mate).toBeUndefined();
});

test('edges: click a board\'s edge and another\'s, fold it up, glue it with the joint the corner takes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const { base, wall } = await S<{ base: string; wall: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      out = { base: cf.ops.addRootPanel(d, -80, 40, 120, 80), wall: cf.ops.addRootPanel(d, 60, 40, 60, 50) };
    });
    cf.store.getState().select({ kind: 'panel', id: out.base });
    cf.setCamera([0, 420, 1], [0, 0, 0]);
    return out;
  });
  await settle(page);
  const s0 = await state(page);
  await page.getByTestId('mate-start').click();
  // the base's right edge (e1), then the wall's left edge (e3): each within 3 mm of the click
  const a = await at(page, base, 119, 40);
  await page.mouse.click(a.x, a.y);
  expect(await page.getByTestId('mate-first').inputValue()).toBe(`${base}:e:e1:0.5`);
  const b = await at(page, wall, 1, 25);
  await page.mouse.click(b.x, b.y);
  expect(await page.getByTestId('mate-second').inputValue()).toBe(`${wall}:e:e3:0.5`);
  await expect(page.getByTestId('mate-who')).toBeVisible();
  // side by side there is no joint to make; a hinge along the edges is offered
  await expect(page.getByTestId('mate-mode-fixed')).toBeDisabled();
  await expect(page.getByTestId('mate-mode-moving')).toBeEnabled();
  // folded down through the base's edge (the corner overlaps): the corner joint is offered
  await page.getByTestId('mate-turn').fill('-90');
  await page.getByTestId('mate-turn').press('Enter');
  await expect(page.getByTestId('mate-mode-fixed')).toBeEnabled();
  await page.getByTestId('mate-mode-fixed').click();
  await page.getByTestId('mate-apply').click();
  const s1 = await state(page);
  expect(s1.past).toBe(s0.past + 1);
  expect(s1.design.panels[wall].mate).toMatchObject({ mode: 'fixed', turnDeg: -90, fixed: { kind: 'edge', edge: 'e1' }, moving: { kind: 'edge', edge: 'e3' } });
  const joined = Object.values(s1.design.connections as Record<string, any>).filter((c) => [c.a.panelId, c.b.panelId].sort().join() === [base, wall].sort().join());
  expect(joined).toHaveLength(1);
  await expect(page.getByTestId('mate-summary')).toBeVisible();
  expect(errors).toEqual([]);
});

test('edge hinge: two edges, Moving part, Apply makes the knuckles in one step; Test motion swings the lid on the stage only', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const { base, lid } = await S<{ base: string; lid: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      out = { base: cf.ops.addRootPanel(d, -80, 40, 120, 80), lid: cf.ops.addRootPanel(d, 60, 40, 120, 60) };
    });
    cf.store.getState().select({ kind: 'panel', id: out.base });
    cf.setCamera([0, 420, 1], [0, 0, 0]);
    return out;
  });
  await settle(page);
  const s0 = await state(page);
  await page.getByTestId('mate-start').click();
  // the base's back edge (e2, local y = 80), then the lid's front edge (e0, y = 0)
  const a = await at(page, base, 30, 79);
  await page.mouse.click(a.x, a.y);
  const b = await at(page, lid, 30, 1);
  await page.mouse.click(b.x, b.y);
  expect(await page.getByTestId('mate-second').inputValue()).toBe(`${lid}:e:e0:0.5`);
  await expect(page.getByTestId('mate-mode-moving')).toBeEnabled();
  await page.getByTestId('mate-mode-moving').click();
  await expect(page.getByTestId('mate-outcome-note')).toContainText('split pin');
  expect((await state(page)).past).toBe(s0.past);
  await page.getByTestId('mate-apply').click();
  const s1 = await state(page);
  expect(s1.past).toBe(s0.past + 1);
  const m = Object.values(s1.design.motions as Record<string, any>)[0];
  expect(m.kind).toBe('swing');
  expect(m.knuckles).toHaveLength(6);
  await expect(page.getByTestId('motion-hardware')).toContainText('2 split pins');
  // Test motion: the stage only
  const design1 = JSON.stringify(s1.design);
  await page.getByTestId('motion-scrub').focus();
  const key = (await page.getByTestId('motion-scrub').getAttribute('max')) !== '0' ? 'ArrowRight' : 'ArrowLeft';
  for (let i = 0; i < 60; i++) await page.keyboard.press(key);
  await expect(page.getByTestId('motion-angle')).not.toHaveText('0°');
  expect(JSON.stringify((await state(page)).design)).toBe(design1);
  await page.getByTestId('motion-reset').click();
  // one Undo takes the hinge and its knuckles away
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  const s2 = await state(page);
  expect(s2.design.motions).toBeUndefined();
  expect(s2.design.order).toEqual(s0.design.order);
  expect(errors).toEqual([]);
});
