// The owner, 22 December 2026: duplicate a board, move the copy once, and duplicating again repeats the step, each copy
// joined; and the stage's measures are drawn from the edges they are of, not floating beside them.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const boards = (page: Page) => S<{ id: string; y: number; joined: number }[]>(page, () => {
  const d = (window as any).__cutforge.store.getState().design;
  return d.order.filter((id: string) => d.panels[id].place).map((id: string) => ({ id, y: Math.round(d.panels[id].place.y), joined: Object.values(d.connections).filter((c: any) => c.a.panelId === id || c.b.panelId === id).length }));
});

/** A 200 × 160 base with a wall at its right, and a shelf standing on the base against that wall, selected. */
async function start(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const ids = await S<{ base: string; wall: string; shelf: string }>(page, () => {
    const cf = (window as any).__cutforge, o: any = {};
    cf.store.getState().apply((d: any) => {
      o.base = cf.ops.addRootPanel(d, -100, 80, 200, 160);
      o.wall = cf.ops.growPanel(d, o.base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' }).panelId;
      o.shelf = cf.ops.addPlacedPanel(d, { host: o.base, face: 1, x: 97, y: 20, rot: 0, pose: 'standing', side: 1 }, 100, 40);
    });
    cf.store.getState().select({ kind: 'panel', id: o.shelf });
    return o;
  });
  await S(page, () => (window as any).__cutforge.setCamera([-160, 260, 330], [0, 10, 0]));
  await settle(page);
  return ids;
}

test('a shelf duplicated, moved once, then repeated: an even row, every one joined, one step back each', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { wall } = await start(page);
  await page.getByTestId('duplicate-panel').click();
  let b = await boards(page);
  expect(b).toHaveLength(2);
  expect(b[1].joined).toBe(b[0].joined);
  await expect(page.getByTestId('copy-hint')).toContainText('Move, turn or resize the copy');
  // the copy is what is selected: its place typed as a drag would leave it
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState(), id = s.selection.id;
    s.apply((d: any) => (window as any).__cutforge.ops.movePlaced(d, id, 0, 60 - d.panels[id].place.y));
  });
  await expect(page.getByTestId('copy-hint')).toContainText('repeats the same step');
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Control+d');
  b = await boards(page);
  expect(b.map((x) => x.y)).toEqual([20, 60, 100, 140]);
  expect(new Set(b.map((x) => x.joined))).toEqual(new Set([b[0].joined]));
  await page.screenshot({ path: 'test-results/copies.png' });
  await page.keyboard.press('ControlOrMeta+z');
  expect(await boards(page)).toHaveLength(3);
  // a grown wall belongs to its edge: the button says so
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), wall);
  await expect(page.getByTestId('duplicate-panel')).toBeDisabled();
  await expect(page.getByTestId('duplicate-panel')).toHaveAttribute('title', /joined to the edge it grew from/);
  expect(errors).toEqual([]);
});

test('a board’s measures stand on lines drawn from its edges, and can be typed', async ({ page }) => {
  const { base, shelf } = await start(page);
  for (const k of ['dim-w', 'dim-h']) await expect(page.getByTestId(k)).toHaveClass(/on-line/);
  await page.screenshot({ path: 'test-results/dims-shelf.png' });
  await page.getByTestId('dim-h').click();
  await page.getByTestId('dim-h-input').fill('50');
  await page.getByTestId('dim-h-input').press('Enter');
  expect(await S(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].h, shelf)).toBe(50);
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), base);
  await settle(page);
  await expect(page.getByTestId('dim-w')).toContainText('200');
  await page.getByTestId('dim-w').hover();
  await settle(page);
  await page.screenshot({ path: 'test-results/dims-base.png' });
});
