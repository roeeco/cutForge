// ONE_FRAME_PLAN.md U8: one question on an edge. A picked free edge shows its pictures on the stage: the app's choice
// marked with why, Wall and Lid as the grow preview (its ✓ makes the board), Flap's own row, More… to the card; Quick
// build has three, Guided none; a joint's card shows its kinds as drawings.
import { test, expect, type Page } from '@playwright/test';
import { pickLevel, pickMaterial, needsLevel, answerDialog } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

async function boxEdge(page: Page, mat: string) {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  return S<string>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const t = Object.values(s.design.trays)[0] as any;
    const wall = s.design.order.find((id: string) => id !== t.baseId);
    s.select({ kind: 'edge', panelId: wall, edge: 'e2' });
    return wall;
  });
}

test('Workshop, card: a wall’s top edge offers four pictures; Lid is chosen and its ✓ makes the lid; Flap ends the edge', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  const wall = await boxEdge(page, 'card-0.5');
  const menu = page.getByTestId('edge-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('data-chosen', 'lid');
  for (const k of ['wall', 'lid', 'flap', 'more']) await expect(page.getByTestId(`edge-menu-${k}`)).toBeVisible();
  await expect(page.getByTestId('edge-menu-why')).toContainText('Chosen for you');
  await expect(page.getByTestId('edge-menu-why')).toContainText('closes the box');
  // Wall: the preview stands up and the card says so; no undo step
  const past = await S<number>(page, () => (window as any).__cutforge.store.getState().past.length);
  await page.getByTestId('edge-menu-wall').click();
  await expect(page.getByTestId('grow-summary')).toHaveAttribute('data-result', 'wall');
  await expect(page.getByTestId('edge-menu-wall')).toHaveAttribute('aria-checked', 'true');
  // Lid: the preview across, then its ✓
  await page.getByTestId('edge-menu-lid').click();
  await expect(page.getByTestId('grow-summary')).toHaveAttribute('data-result', 'lid');
  expect(await S<number>(page, () => (window as any).__cutforge.store.getState().past.length)).toBe(past);
  // More…: the card's own More
  await page.getByTestId('edge-menu-more').click();
  await expect(page.getByTestId('grow-kind')).toBeVisible();
  // Flap: its row, the tuck chosen for a top; a press is one edit
  await page.getByTestId('edge-menu-flap').click();
  await expect(page.getByTestId('edge-flap-pics')).toBeVisible();
  await expect(page.getByTestId('edge-menu-why')).toContainText('tuck');
  await page.getByTestId('edge-flap-tuck').click();
  // Workshop's first hand edit to a template's design asks whether to keep it (as every edit does)
  await page.getByRole('button', { name: 'Change by hand' }).click();
  await expect.poll(() => S(page, (w: string) => (window as any).__cutforge.store.getState().design.panels[w].edgeFlaps?.[0]?.shape, wall)).toBe('tuck');
  await page.getByTestId('edge-flap-more').click();
  await expect(page.getByTestId('edge-flap-hang')).toBeVisible();
  await page.getByTestId('edge-menu-back').click();
  await page.getByTestId('edge-menu-back').click();
  await expect(page.getByTestId('edge-menu-pics')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Workshop, plywood: Lid’s ✓ makes the box’s lid', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await boxEdge(page, 'ply-3');
  await expect(page.getByTestId('edge-menu-flap')).toHaveCount(0);
  const n = await S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length);
  await page.getByTestId('edge-menu-lid').click();
  await page.getByTestId('grow-go').click();
  await expect.poll(() => S(page, () => (window as any).__cutforge.store.getState().design.order.length)).toBeGreaterThan(n);
  await expect(page.getByTestId('edge-menu')).toHaveCount(0);
});

test('Quick build has Wall, Lid and Flap; Guided has none', async ({ page }) => {
  needsLevel('quick');
  await page.setViewportSize({ width: 1366, height: 768 });
  await boxEdge(page, 'card-0.5');
  await pickLevel(page, 'quick');
  await S(page, () => {
    const s = (window as any).__cutforge.store.getState();
    const t = Object.values(s.design.trays)[0] as any;
    s.select({ kind: 'edge', panelId: s.design.order.find((id: string) => id !== t.baseId), edge: 'e2' });
  });
  await expect(page.getByTestId('edge-menu')).toBeVisible();
  for (const k of ['wall', 'lid', 'flap']) await expect(page.getByTestId(`edge-menu-${k}`)).toBeVisible();
  await expect(page.getByTestId('edge-menu-more')).toHaveCount(0);
  // the lid preview it starts with is the picture marked
  await expect(page.getByTestId('edge-menu-lid')).toHaveAttribute('aria-checked', 'true');
  await pickLevel(page, 'guided');
  await expect(page.getByTestId('edge-menu')).toHaveCount(0);
});

test('a joint’s card shows its kinds as pictures, what each is good for, and a picture changes it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const wall = await boxEdge(page, 'ply-3');
  await S(page, (w: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: w }), wall);
  await page.getByTestId('joints-advanced').click();
  // a grown wall's card opens its joint to the board it grew from; open the first one if it is not
  const row = page.getByTestId('joint-row-finger').first();
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  const tiles = page.getByTestId('conn-kind-tiles');
  await expect(tiles).toBeVisible();
  await expect(page.getByTestId('conn-kind-finger')).toHaveAttribute('aria-checked', 'true');
  // every kind it can take has its picture, and each picture is there
  await expect(tiles.locator('img')).toHaveCount(await tiles.locator('button').count());
  await expect.poll(() => tiles.locator('img').evaluateAll((is) => is.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
  // resting on one tells what it is good for and what it costs
  await page.getByTestId('conn-kind-tabslot').hover();
  const tip = page.getByTestId('joint-tip');
  await expect(tip).toHaveAttribute('data-kind', 'tabslot');
  await expect(tip).toContainText('Good');
  await expect(tip).toContainText('Less good');
  await page.getByTestId('conn-kind-tabslot').click();
  // (the first change by hand of a made box asks whether to keep it)
  expect(await answerDialog(page)).toContain('Change this design by hand?');
  await expect(page.getByTestId('conn-kind')).toHaveAttribute('data-value', 'tabslot');
  await page.mouse.move(5, 5);
  await expect(tip).toHaveCount(0);
  // folded, it stays folded for the next board's joint, and says the kind
  await page.getByTestId('conn-kind').click();
  await expect(tiles).toHaveCount(0);
  await expect(page.getByTestId('conn-kind')).toContainText('Tabs and slots');
});
