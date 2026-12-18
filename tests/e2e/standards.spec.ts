// STANDARD_LIBRARY_PLAN.md L3: the library of standard packages, the welcome screen's fourth way (Workshop). Filter to
// *no glue* and *corrugated*, pick FEFCO 0427, set 200 × 150 × 60, open: a hinged lid over rolled sides, no issues.
import { test, expect, type Page } from '@playwright/test';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
async function fresh(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.evaluate((l) => (window as any).__cutforge.store.getState().setLang(l), lang);
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
}

async function typeSize(page: Page, key: string, v: number) {
  const f = page.getByTestId(`std-size-${key}`);
  await f.fill(String(v));
  await f.press('Enter');
}

for (const lang of ['en', 'he'] as const) {
  test(`from the welcome screen to a 0427 mailer in Workshop (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('start-standards').click();
    await expect(page.getByTestId('standards')).toBeVisible();
    // every package listed, twelve drawn
    await expect(page.locator('[data-testid^="std-card-"]')).toHaveCount(12);
    await page.getByTestId('std-head-traits').click();
    await page.getByTestId('std-chip-traits-noGlue').click();
    await page.getByTestId('std-head-kinds').click();
    await page.getByTestId('std-chip-kinds-corrugated').click();
    // ECMA (card only) cannot be ticked with corrugated: greyed with its count at 0, kept in its place
    await page.getByTestId('std-head-catalogues').click();
    await expect(page.getByTestId('std-chip-catalogues-ECMA')).toBeDisabled();
    // the filters ticked, as tags to remove
    await expect(page.locator('[data-testid^="std-tag-"]')).toHaveCount(2);
    await page.getByTestId('std-card-fefco-0427').click();
    await expect(page.getByTestId('std-detail')).toHaveAttribute('data-entry', 'fefco-0427');
    await expect(page.getByTestId('std-detail-code')).toHaveText('FEFCO 0427');
    // 200 × 150 with its hinged lid lies on one sheet of 4 mm board (on 1.6 mm its net leaves the sheet)
    await page.getByTestId('std-board-corr-4').click();
    await typeSize(page, 'width', 200);
    await typeSize(page, 'depth', 150);
    await typeSize(page, 'height', 60);
    await expect(page.getByTestId('std-refused')).toHaveCount(0);
    await page.getByTestId('std-open').click();
    await expect(page.getByTestId('material-dialog')).toHaveCount(0);
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'box', params: { lid: 'hinged', double: 'sides', close: 'roll', width: 200, depth: 150, height: 60 } });
    expect(d.material.kind).toBe('corrugated');
    expect(await page.evaluate(() => (window as any).__cutforge.issues())).toEqual([]);
    const st = await page.evaluate(() => { const s = (window as any).__cutforge.store.getState(); return { view: s.view, tool: s.tool }; });
    expect(st).toEqual({ view: '3d', tool: 'select' });
    expect(errors).toEqual([]);
  });
}

test('a size the board cannot make is refused with its range; search finds a code without its dots', async ({ page }) => {
  await fresh(page, 'en');
  await page.getByTestId('start-standards').click();
  await page.getByTestId('std-search').fill('a20200301');
  await expect(page.locator('[data-testid^="std-card-"]')).toHaveCount(1);
  await page.getByTestId('std-card-ecma-a20-20-03-01').click();
  await typeSize(page, 'width', 900);
  await expect(page.getByTestId('std-refused')).toBeVisible();
  // Escape closes the package's sheet
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('std-panel')).toHaveCount(0);
  // the back link returns to the ways in
  await page.getByTestId('std-back').click();
  await expect(page.getByTestId('start-standards')).toBeVisible();
});
