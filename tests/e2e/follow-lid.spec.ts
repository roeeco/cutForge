// A lid that follows the walls, and the best-fit lid (the owner, 5 December 2026). Grown off a box wall's top edge where
// the walls beside it slope, the grow card offers a lid that lies on their tops, with the ways it can close on this
// material; ✓ makes it in one undo step. The box's Lid section offers the lid that fits it best, and says why.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const st = (page: Page) =>
  S<any>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    return JSON.parse(JSON.stringify({ past: s.past.length, sel: s.selection, design: s.design }));
  });
const followLids = (d: any) => Object.values(d.panels).filter((p: any) => p.followLid) as any[];

type Box = { base: string; tray: string; front: string; back: string };

/** A box 120 × 85 × 40 whose side walls slope down to 25 mm at the front (or, `level`, a round plywood box). */
async function start(page: Page, mat: string, shape: 'sloped' | 'circle', lang: 'en' | 'he' = 'en'): Promise<Box> {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
  return S<Box>(
    page,
    (shape: string) => {
      const { store, ops } = (window as any).__cutforge;
      let out = {} as Box;
      store.getState().apply((d: any) => {
        const base = shape === 'circle' ? ops.addRoundPanel(d, 0, 0, 100, 100, { shape: 'circle' }) : ops.addRootPanel(d, 0, 0, 120, 85);
        ops.solve(d);
        const tray = ops.addTray(d, base, 40);
        ops.solve(d);
        const w = (e: string) => (Object.values(d.connections) as any[]).find((c) => c.grown && c.trayId === tray && c.a.panelId === base && c.a.edge === e)?.b.panelId;
        out = { base, tray, front: w('e0'), back: w('e2') };
        if (shape === 'sloped') {
          ops.setWallCorner(d, w('e1'), 'tl', { dx: 0, dy: -15 });
          ops.setWallCorner(d, w('e3'), 'tr', { dx: 0, dy: -15 });
          ops.setWallCorner(d, out.front, 'tl', { dx: 0, dy: -15 });
          ops.setWallCorner(d, out.front, 'tr', { dx: 0, dy: -15 });
          ops.solve(d);
        }
      });
      return out;
    },
    shape,
  );
}

for (const lang of ['en', 'he'] as const) {
  test(`card: the grow card's lid that follows sloped walls, locked with a tab through a slot (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const B = await start(page, 'card-0.5', 'sloped', lang);
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'edge', panelId: id, edge: 'e2' }), B.back);
    // the walls beside the back wall's top are not level with it: the lid that follows them is on, with a tab first
    const sec = page.getByTestId('grow-follow-section');
    await expect(sec).toBeVisible();
    await expect(page.getByTestId('grow-follow')).toBeChecked();
    await expect(sec).toHaveAttribute('data-follow', 'tab');
    await expect(page.getByTestId('grow-summary')).toHaveAttribute('data-join', 'follow');
    // its size comes from the walls: no size field, no closing choices
    await expect(page.getByTestId('grow-height')).toHaveCount(0);
    await expect(page.getByTestId('grow-closes')).toHaveCount(0);
    // the back wall goes up a little so the lid lies on the walls beside it, and the card says so
    await expect(page.getByTestId('grow-follow-raised')).toBeVisible();
    if (lang === 'en') {
      await expect(page.getByTestId('grow-result')).toHaveText('Lid following the walls\' tops, one board');
      await expect(page.getByTestId('grow-go')).toHaveText('Add lid');
    }
    await page.screenshot({ path: test.info().outputPath(`grow-card-${lang}.png`) });
    // another lock, and back
    await page.getByTestId('grow-follow-lock-tuck').click();
    await expect(sec).toHaveAttribute('data-follow', 'tuck');
    await page.getByTestId('grow-follow-lock-tab').click();
    await expect(sec).toHaveAttribute('data-follow', 'tab');
    // a preview makes nothing; ✓ makes the lid in one undo step and selects it
    const before = await st(page);
    expect(followLids(before.design)).toHaveLength(0);
    await page.getByTestId('grow-card-go').click();
    const s = await st(page);
    expect(s.past).toBe(before.past + 1);
    const [lid] = followLids(s.design);
    expect(lid.followLid).toMatchObject({ tray: B.tray, lock: 'tab', slot: { wall: B.front } });
    expect(s.sel).toEqual({ kind: 'panel', id: lid.id });
    // the box's Lid section names it, and Best fit says the box has it
    await expect(page.getByTestId('lid-section')).toHaveAttribute('data-lid', 'follow');
    // on the lid's own card the kinds are behind *Change kind*
    await page.getByTestId('lid-change-type').click();
    await expect(page.getByTestId('lid-follow')).toBeVisible();
    await expect(page.getByTestId('lid-best')).toHaveAttribute('data-have', 'true');
    await expect(page.getByTestId('lid-best-have')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`made-${lang}.png`) });
    // undo: no lid, the back wall as it was
    await S(page, () => (window as any).__cutforge.store.getState().undo());
    const u = await st(page);
    expect(followLids(u.design)).toHaveLength(0);
    expect(u.design.panels[B.back].sketch.corners?.tl?.dy ?? 0).toBe(before.design.panels[B.back].sketch.corners?.tl?.dy ?? 0);
    expect(errors).toEqual([]);
  });
}

test('plywood: Best fit on a sloped box makes a lid that follows the walls, with a lip inside the front wall', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = await start(page, 'ply-3', 'sloped');
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), B.base);
  await expect(page.getByTestId('lid-section')).toHaveAttribute('data-lid', 'none');
  await unfold(page, 'lid-head');
  await expect(page.getByTestId('lid-best')).toHaveAttribute('data-best', 'follow');
  await expect(page.getByTestId('lid-best-why')).toContainText('Best fit would make a lid that follows the walls:');
  await expect(page.getByTestId('lid-best-why')).toContainText('not level');
  await page.screenshot({ path: test.info().outputPath('best-offer.png') });
  const past = (await st(page)).past;
  await page.getByTestId('lid-best-go').click();
  const s = await st(page);
  expect(s.past).toBe(past + 1);
  const [lid] = followLids(s.design);
  expect(lid.followLid).toMatchObject({ tray: B.tray, lock: 'lip' });
  expect(s.design.panels[lid.followLid.lip]).toBeTruthy();
  // the lid is selected; its card's Lid section says the box has its best lid
  expect(s.sel).toEqual({ kind: 'panel', id: lid.id });
  await expect(page.getByTestId('lid-section')).toHaveAttribute('data-lid', 'follow');
  await page.getByTestId('lid-change-type').click();
  await expect(page.getByTestId('lid-best-have')).toBeVisible();
  await expect(page.getByTestId('lid-best-go')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('best-made.png') });
  expect(errors).toEqual([]);
});

test('plywood: Best fit on a round box makes a plug lid', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = await start(page, 'ply-3', 'circle');
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), B.base);
  await unfold(page, 'lid-head');
  await expect(page.getByTestId('lid-best')).toHaveAttribute('data-best', 'plug');
  await expect(page.getByTestId('lid-best-why')).toContainText('Best fit would make a plug lid:');
  await page.getByTestId('lid-best-go').click();
  await expect(page.getByTestId('lid-section')).toHaveAttribute('data-lid', 'liftoff');
  await expect(page.getByTestId('lid-style')).toBeVisible();
  await expect(page.getByTestId('lid-best')).toHaveAttribute('data-have', 'true');
  expect(errors).toEqual([]);
});
