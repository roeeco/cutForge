// The parts list (Workshop M4, the owner's brief, 6 December 2026): every board by name at the stage's bottom corner.
// A row picks the board as the stage does (Shift adds), *Show only these* leaves the others out of the 3D view with
// *Show all parts* to bring them back, and neither is an undo step. *Show on sheet* goes to the cut plan's sheets with
// the board's pieces picked out; there one board cut twice lists its two copies, and a copy picked is the one the card
// turns on the sheet. *Show in 3D* comes back. Each view says what it shows.
import { test, expect, type Page } from '@playwright/test';
import { startTemplate } from './util';

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) =>
  S<any>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    return JSON.parse(JSON.stringify({ sel: s.selection, past: s.past.length, view: s.view, iso: s.isolated, copy: s.sheetCopy, order: s.design.order }));
  });
/** The boards and flaps the 3D stage draws now. */
const onStage = (page: Page) =>
  S<{ panels: string[]; owners: string[] }>(page, () => {
    const b = (window as any).__cutforge.stageBoxes();
    return { panels: Object.keys(b.panels).sort(), owners: [...new Set(b.flaps.map((f: any) => f.owner))].sort() as string[] };
  });
const WHY = {
  en: { '3d': 'Every board of the design, once each', sheets: 'The sheets show what the laser cuts', nets: 'Each net is one piece that folds up' },
  he: { '3d': 'כל לוח בעיצוב, פעם אחת', sheets: 'הגיליונות מראים מה הלייזר חותך', nets: 'כל פריסה היא חתיכה אחת שמתקפלת' },
};

for (const lang of ['en', 'he'] as const)
  test(`the parts list: pick, show only these, show on sheet with a board's copies, back to 3D (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await startTemplate(page, 'organiser', 'ply-3');
    // the first divider is cut twice
    await S(page, () => {
      const s = (window as any).__cutforge.store.getState();
      const d = JSON.parse(JSON.stringify(s.design));
      d.pieces['t:divX1'] = { ...(d.pieces['t:divX1'] ?? {}), quantity: 2 };
      s.replaceDesign(d);
    });
    const nav = page.getByTestId('parts-nav');
    await expect(nav).toBeVisible();
    await expect(page.getByTestId('parts-why')).toHaveCount(0);
    await page.getByTestId('parts-toggle').click();
    await expect(page.getByTestId('parts-why')).toContainText(WHY[lang]['3d']);
    const s0 = await state(page);
    await expect(nav.locator('[data-testid^="part-row-"]')).toHaveCount(s0.order.length);

    // a row picks its board; Shift adds the next
    await page.getByTestId('part-row-t:wall0').click();
    expect((await state(page)).sel).toEqual({ kind: 'panel', id: 't:wall0' });
    await page.getByTestId('part-row-t:wall2').click({ modifiers: ['Shift'] });
    expect([...(await state(page)).sel.ids].sort()).toEqual(['t:wall0', 't:wall2']);
    await expect(page.getByTestId('part-row-t:wall2')).toHaveAttribute('aria-pressed', 'true');

    // Show only these: the other boards leave the stage; no undo step
    await page.getByTestId('parts-isolate').click();
    await expect(page.getByTestId('parts-isolated')).toBeVisible();
    await S(page, () => (window as any).__cutforge.store.getState().select(null));
    await expect.poll(async () => (await onStage(page)).panels).toEqual(['t:wall0', 't:wall2']);
    expect((await state(page)).past).toBe(s0.past);
    await page.screenshot({ path: test.info().outputPath(`parts-3d-${lang}.png`) });
    // a board picked in the list while left out shows while it is picked
    await page.getByTestId('part-row-t:base').click();
    await expect.poll(async () => (await onStage(page)).panels).toContain('t:base');
    // and Show all parts brings every board back
    await page.getByTestId('parts-show-all').click();
    await expect(page.getByTestId('parts-isolated')).toHaveCount(0);
    await expect.poll(async () => (await onStage(page)).panels.length).toBe(s0.order.length);

    // Show on sheet: the cut plan's sheets, the divider's pieces picked out
    await page.getByTestId('part-row-t:divX1').click();
    await page.getByTestId('parts-show-sheet').click();
    await expect.poll(async () => (await state(page)).view).toBe('2d');
    await expect(page.getByTestId('parts-why')).toContainText(WHY[lang].sheets);
    await expect(page.locator('.piece.sel')).toHaveCount(2);
    // one board in the design, two copies on the sheet; the copy picked is the one the card turns
    const copies = page.getByTestId('part-copies');
    await expect(copies.locator('button')).toHaveCount(2);
    await page.getByTestId('part-copy-1').click();
    expect((await state(page)).copy).toBe('t:divX1#1');
    await expect(page.getByTestId('part-copy-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('rotate-copy')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`parts-sheets-${lang}.png`) });

    // the nets say what they are
    await page.getByTestId('plan-mode-nets').click();
    await expect(page.getByTestId('parts-why')).toContainText(WHY[lang].nets);

    // Show in 3D: back on the stage, the divider still picked
    await page.getByTestId('parts-show-3d').click();
    await expect.poll(async () => (await state(page)).view).toBe('3d');
    expect((await state(page)).sel).toEqual({ kind: 'panel', id: 't:divX1' });
    expect((await state(page)).past).toBe(s0.past);
    expect(errors).toEqual([]);
  });

test(`a carton's boards shown on their own: the flaps of those left out go with them`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await startTemplate(page, 'carton', 'card-0.5');
  await expect.poll(() => S<boolean>(page, () => typeof (window as any).__cutforge.stageBoxes === 'function')).toBe(true);
  const all = await onStage(page);
  expect(all.owners.length).toBeGreaterThan(1);
  const keep = all.owners[0];
  await page.getByTestId('parts-toggle').click();
  await page.getByTestId(`part-row-${keep}`).click();
  await page.getByTestId('parts-isolate').click();
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  await expect.poll(async () => (await onStage(page)).panels).toEqual([keep]);
  const now = await onStage(page);
  expect(now.owners.every((o) => o === keep)).toBe(true);
  expect(errors).toEqual([]);
});
