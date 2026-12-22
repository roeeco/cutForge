// Fabrication checks (Workshop M5, the owner's brief, 6 December 2026): the export check and the ready badge list the
// same rows. Each names the boards it is about, says what the problem does, shows them where they can be seen (*Show on
// sheet* for what is on the sheets, *Show in 3D* for the rest), and names its fix by what it does, saying what it will
// change before it is made. The cut plan tells arranging the pieces apart from changing the folds.
import { test, expect, type Page } from '@playwright/test';
import { startTemplate, pickMaterial } from './util';

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) =>
  S<any>(page, () => JSON.parse(JSON.stringify((({ selection, view }) => ({ selection, view }))((window as any).__cutforge.store.getState()))));

/** A carton opened with a hole where its side seam's glue flap lies (not an edit, so nothing mends it). */
function holeUnderFlap() {
  const cf = (window as any).__cutforge;
  const s = cf.store.getState();
  const d = JSON.parse(JSON.stringify(s.design));
  const c = (Object.values(d.connections) as any[]).find((x) => x.kind === 'glue' && !x.grown && x.geom?.flaps3d?.length);
  const f = c.geom.flaps3d[0];
  const cx = f.poly.reduce((a: number, q: any) => a + q.x, 0) / f.poly.length,
    cy = f.poly.reduce((a: number, q: any) => a + q.y, 0) / f.poly.length;
  cf.ops.addDetail(d, f.panelId, 'circle', 'cut', cx, cy, 4, 4);
  s.replaceDesign(d);
}

const T = {
  en: {
    says: 'Once folded, the glue flap from',
    effect: 'show through the hole',
    fix: 'Narrow the flap',
    will: /glue flap between .+ becomes [\d.]+ mm wide/,
    show3d: 'Show in 3D',
  },
  he: { says: 'אחרי הקיפול, דש ההדבקה של', effect: 'ייראה דרך החור', fix: 'הצרו את הדש', will: /דש ההדבקה בין .+ יהיה ברוחב/, show3d: 'הציגו בתלת־ממד' },
};

for (const lang of ['en', 'he'] as const)
  test(`the export check's row: the boards named, what it does, Show in 3D, and what Narrow the flap will change (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await startTemplate(page, 'carton', 'card-0.5');
    await S(page, holeUnderFlap);
    await page.getByTestId('open-export').click();
    const row = page.getByTestId('export-issue').filter({ hasText: T[lang].says });
    await expect(row).toHaveCount(1);
    // the two boards by the names the student sees
    const parts = row.getByTestId('issue-parts');
    await expect(parts).toBeVisible();
    expect((await parts.innerText()).split(' · ')).toHaveLength(2);
    await expect(parts).not.toContainText('t:');
    await expect(row.getByTestId('issue-effect')).toContainText(T[lang].effect);
    // the fix by what it does, and what it will change, before it is made
    await expect(row.getByTestId('export-fix')).toHaveText(T[lang].fix);
    await expect(row.getByTestId('fix-preview')).toContainText(T[lang].will);
    await page.screenshot({ path: test.info().outputPath(`issue-row-${lang}.png`) });
    // Show in 3D: the dialog closes and the boards are picked on the stage
    await expect(row.getByTestId('export-show')).toHaveText(T[lang].show3d);
    await row.getByTestId('export-show').click();
    await expect(page.getByTestId('export-dialog')).toHaveCount(0);
    const st = await state(page);
    expect(st.view).toBe('3d');
    expect(st.selection).not.toBeNull();
    // and the fix does what it said
    await page.getByTestId('open-export').click();
    await page.getByTestId('export-issue').filter({ hasText: T[lang].says }).getByTestId('export-fix').click();
    await expect(page.getByTestId('export-dialog')).not.toContainText(T[lang].says);
    expect(errors).toEqual([]);
  });

test(`a piece placed by hand off its sheet: the badge's row shows it on the sheet; Repack sheets says hand placements go; the cut plan's two savings`, async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    const s = cf.store.getState();
    const d = JSON.parse(JSON.stringify(s.design));
    const a = cf.ops.addRootPanel(d, 0, 0, 100, 60);
    cf.ops.addRootPanel(d, 200, 0, 80, 50);
    cf.ops.solve(d);
    d.placements[`${a}#0`] = { sheet: 0, x: -40, y: 10, rot: 0, manual: true };
    s.replaceDesign(d);
  });
  // Workshop's badge, shown while something stops the cut
  await page.getByTestId('ready-badge').click();
  const row = page.getByTestId('ready-issue').filter({ hasText: /off the sheet|outside the sheet|margin/i });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('issue-effect')).toContainText('run off the material');
  await expect(row.getByTestId('ready-fix')).toHaveText('Repack sheets');
  await expect(row.getByTestId('fix-preview')).toContainText('the design does not change');
  await expect(row.getByTestId('fix-preview')).toContainText('1 piece you placed by hand is placed again too.');
  await expect(row.getByTestId('ready-show')).toHaveText('Show on sheet');
  await page.screenshot({ path: test.info().outputPath('issue-row-sheet.png') });
  await row.getByTestId('ready-show').click();
  await expect.poll(async () => (await state(page)).view).toBe('2d');
  await expect(page.locator('.piece.sel')).toHaveCount(1);
  // the cut plan: Repack says what it does; arranging the pieces, apart from changing the folds
  await expect(page.getByTestId('repack')).toHaveAttribute('title', /pieces you placed by hand are placed again too/);
  // the two kinds of saving are Use less board's steps, under Step by step (6 December 2026)
  await page.getByTestId('yield-steps').locator('summary').click();
  await expect(page.getByTestId('yield-arrange')).toContainText('Arrange cut pieces:');
  await expect(page.getByTestId('yield-arrange').getByTestId('nest')).toBeVisible();
  await expect(page.getByTestId('yield-change')).toContainText('Change folds to use less material:');
  await expect(page.getByTestId('yield-change').getByTestId('save-material')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('cut-plan-savings.png') });
  expect(errors).toEqual([]);
});
