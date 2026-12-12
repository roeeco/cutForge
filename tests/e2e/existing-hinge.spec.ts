// M2 (mech_and_optimise plan), First and Second: a card flap swings on its own fold, a pinned lid opens on its own
// pins. Make it move adds the record only (one Undo); Test motion turns them on the stage, never the design.
import { test, expect, type Page } from '@playwright/test';
import { settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const past = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
const design = (page: Page) => S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));

test('a card flap swings on its fold: nothing to buy, its angle untouched', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; flap: string; conn: string }>(page, () => {
    const cf = (window as any).__cutforge;
    let out: any;
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, -50, -40, 100, 80);
      const g = cf.ops.growPanel(d, base, 'e0', { height: 50, angle: 90, dir: 'up', kind: 'fold' });
      out = { base, flap: g.panelId, conn: g.connectionId };
    });
    cf.store.getState().select({ kind: 'panel', id: out.flap });
    return out;
  });
  await settle(page);
  const before = await past(page);
  await page.getByTestId('motion-make').click();
  await expect(page.getByTestId('motion-offer')).toContainText('Swing on its fold');
  await page.getByTestId('motion-apply').click();
  expect(await past(page)).toBe(before + 1);
  await expect(page.getByTestId('motion-hardware')).toContainText('Nothing to buy');
  const scrub = page.getByTestId('motion-scrub');
  await expect(scrub).toHaveAttribute('min', '-88');
  await expect(scrub).toHaveAttribute('max', '268');
  const d0 = await design(page), svg0 = await S<string>(page, () => (window as any).__cutforge.svg());
  await scrub.fill('90');
  await expect(page.getByTestId('motion-angle')).toHaveText('90°');
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('crease-90.png') });
  expect(await design(page)).toBe(d0);
  expect(await S<string>(page, () => (window as any).__cutforge.svg())).toBe(svg0);
  expect(await S<number>(page, (a: any) => (window as any).__cutforge.store.getState().design.connections[a.conn].angle, ids)).toBe(90);
  await page.getByTestId('motion-reset').click();
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.motions)).toBeUndefined();
  await expect(page.getByTestId('motion-make')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a wall glued at its corners says why it cannot swing', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    let wall = '';
    cf.store.getState().apply((d: any) => {
      const base = cf.ops.addRootPanel(d, 0, 0, 120, 80);
      cf.ops.addTray(d, base, 50);
      cf.ops.autoConnect(d);
      wall = Object.values<any>(d.connections).find((c) => c.grown && c.a.panelId === base).b.panelId;
    });
    cf.store.getState().select({ kind: 'panel', id: wall });
  });
  await settle(page);
  await page.getByTestId('motion-make').click();
  await expect(page.getByTestId('motion-refused')).toContainText('joined to');
});

test('a pinned lid opens on its own pins, shut while it is tried', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    let base = '';
    store.getState().apply((d: any) => {
      base = ops.addRootPanel(d, 0, 0, 120, 80);
      ops.addTray(d, base, 60);
      ops.autoConnect(d);
    });
    store.getState().select({ kind: 'panel', id: base });
  });
  await page.getByTestId('lid-hinged').click();
  await expect(page.getByTestId('lid-hinge-pins')).toHaveAttribute('aria-checked', 'true');
  const lid = await S<string>(page, () => {
    const { store } = (window as any).__cutforge;
    const d = store.getState().design;
    const id = d.order.find((x: string) => d.panels[x].pinLid);
    store.getState().select({ kind: 'panel', id });
    return id;
  });
  await settle(page);
  const pins = await S<number>(page, () => Object.values<any>((window as any).__cutforge.store.getState().design.panels).filter((p) => p.knuckle).length);
  await page.getByTestId('motion-make').click();
  await expect(page.getByTestId('motion-offer')).toContainText('Open on its pins');
  await page.getByTestId('motion-apply').click();
  await expect(page.getByTestId('motion-hardware')).toContainText('own pins');
  expect(await S<number>(page, () => Object.values<any>((window as any).__cutforge.store.getState().design.panels).filter((p) => p.knuckle).length)).toBe(pins);
  const scrub = page.getByTestId('motion-scrub');
  await expect(scrub).toHaveAttribute('min', '0');
  const max = Number(await scrub.getAttribute('max'));
  expect(max).toBeGreaterThan(80);
  expect(max).toBeLessThanOrEqual(105);
  // deselect: the lid would be shown opened back on its own; under the trial it stays where the trial puts it
  await scrub.fill('45');
  await expect(page.getByTestId('motion-angle')).toHaveText('45°');
  await settle(page);
  await page.screenshot({ path: test.info().outputPath('pinlid-45.png') });
  expect(lid).toBeTruthy();
  expect(errors).toEqual([]);
});
