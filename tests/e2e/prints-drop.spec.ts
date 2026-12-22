// A picture dragged onto the 3D stage (LEAN_LEVELS_PLAN.md, the owner, 8 December 2026): the face under it glows; dropped,
// it is printed on that face, kept to that board's outline, and set in the face-on view or on the cut plan. A picture
// dropped on the cut plan lands as before, at every level.
import { test, expect, type Page, type JSHandle } from '@playwright/test';
import { pickLevel, QUICK_STATE, pickMaterial, needsLevel, answerDialog, unfold } from './util';

test.use({ storageState: QUICK_STATE });

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

/** A DataTransfer holding a small PNG, as a dragged picture file carries. */
const picture = (page: Page) =>
  page.evaluateHandle(async () => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e63946';
    g.fillRect(0, 0, 400, 300);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'red.png', { type: 'image/png' }));
    return dt;
  });

const fire = (page: Page, sel: string, type: string, at: { x: number; y: number }, dt: JSHandle) =>
  page.evaluate(
    ({ sel, type, x, y, dt }) => document.querySelector(sel)!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt as DataTransfer })),
    { sel, type, x: at.x, y: at.y, dt },
  );

const prints = (page: Page) =>
  S<{ panelId: string; only?: boolean; face?: string; id: string }[]>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return d.order.flatMap((id: string) => (d.panels[id].prints ?? []).map((p: any) => ({ panelId: id, only: p.only, face: p.face, id: p.id })));
  });

for (const lang of ['en', 'he'] as const)
  test(`a picture dropped on a face in 3D: it glows, lands on that face only, and is set face-on and on the plan (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((l) => localStorage.setItem('cutforge.lang', l), lang);
    await page.setViewportSize({ width: 1366, height: 820 });
    await page.goto('/');
    await page.waitForFunction(() => !!(window as any).__cutforge?.stage);
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-sentence').click();
    await expect(page.getByTestId('view3d')).toBeVisible();
    await page.waitForTimeout(800);
    // the front wall's outside, the face turned to the camera
    const at = await S<{ x: number; y: number }>(page, () => {
      const d = (window as any).__cutforge.store.getState().design;
      const p = d.panels['t:wall-e0'];
      return (window as any).__cutforge.project('t:wall-e0', p.w / 2, p.h / 2, true);
    });
    const dt = await picture(page);
    const canvas = '[data-testid=view3d] canvas';
    await fire(page, canvas, 'dragover', at, dt);
    expect(await S(page, () => (window as any).__cutforge.store.getState().dropFace)).toEqual({ panelId: 't:wall-e0', top: true });
    // the face glows
    expect(await S(page, () => (window as any).__cutforge.handleAt('drop-glow'))).not.toBeNull();
    // off the stage: no glow
    await fire(page, canvas, 'dragover', { x: 5, y: 400 }, dt);
    expect(await S(page, () => (window as any).__cutforge.store.getState().dropFace)).toBeNull();
    await fire(page, canvas, 'dragover', at, dt);
    await fire(page, canvas, 'drop', at, dt);
    await expect.poll(() => prints(page)).toHaveLength(1);
    // a preset's design changed by hand for the first time: Workshop asks whether to keep it (23 November 2026)
    expect(await answerDialog(page)).toBeTruthy();
    const [pr] = await prints(page);
    expect(pr).toMatchObject({ panelId: 't:wall-e0', only: true });
    expect(await S(page, () => (window as any).__cutforge.store.getState().dropFace)).toBeNull();
    expect(await S(page, () => (window as any).__cutforge.store.getState().printSel)).toBe(pr.id);
    // its card: kept to this board, and set face-on
    await expect(page.getByTestId('print-only')).toBeChecked();
    await page.getByTestId('print-face-on').click();
    await expect(page.getByTestId('solo')).toBeVisible();
    await expect(page.locator(`[data-testid=solo] [data-only="${pr.id}"]`)).toHaveCount(1);
    await page.keyboard.press('Escape');
    // on the cut plan: cut to its board's outline as well as its piece's
    await S(page, () => (window as any).__cutforge.store.getState().setView('2d'));
    await expect(page.locator(`[data-testid=cutplan] [data-only="${pr.id}"]`)).toHaveCount(1);
    // spread over its piece again: no longer kept
    await S(page, () => (window as any).__cutforge.store.getState().setView('3d'));
    await S(page, () => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: 't:wall-e0' }));
    await unfold(page, 'base-surface-head');
    await page.getByTestId('print-select-0').click();
    await page.getByTestId('print-only').uncheck();
    expect((await prints(page))[0].only).toBeUndefined();
    expect(errors).toEqual([]);
  });

test('a picture dropped on the cut plan lands in Guided too', async ({ page }) => {
  needsLevel('guided');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__cutforge?.stage);
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('view3d')).toBeVisible();
  await pickLevel(page, 'guided');
  await S(page, () => (window as any).__cutforge.store.getState().setView('2d'));
  const piece = page.locator('[data-testid=cutplan] path.piece').first();
  await expect(piece).toBeVisible();
  const b = (await piece.boundingBox())!;
  const dt = await picture(page);
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await fire(page, '[data-testid=cutplan] svg', 'dragover', at, dt);
  await fire(page, '[data-testid=cutplan] svg', 'drop', at, dt);
  await expect.poll(() => prints(page)).toHaveLength(1);
  // on the net: over its piece, as before
  expect((await prints(page))[0].only).toBeUndefined();
  expect(errors).toEqual([]);
});
