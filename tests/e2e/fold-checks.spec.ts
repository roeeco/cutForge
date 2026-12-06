// PACXIO_PORT_PLAN.md §3 step 4: fold checks in the export check. A hole cut where a carton's side seam flap is glued
// is named in the export dialog, with the boards by their names; Fix narrows the flap and the problem goes.
// Since the edit check (DECISIONS.md, "Edits that would break the box"), a hole cut there by an edit narrows the flap as
// part of the same edit, and the note beside the ready badge says so, with Undo; the export check names one that the
// design already had (a design opened so).
import { test, expect, type Page } from '@playwright/test';
import { answerDialog, startTemplate } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const SAYS = { en: 'Once folded, the glue flap from', he: 'אחרי הקיפול, דש ההדבקה של' };
const MENDED = { en: 'is narrower, clear of the hole in', he: 'צר יותר, הרחק מהחור ב־' };

/** The width of the carton's side seam flap. */
const flapOf = (page: Page) =>
  S<number>(page, () => {
    const d = (window as any).__cutforge.store.getState().design;
    return (Object.values(d.connections) as any[]).find((x) => x.kind === 'glue' && !x.grown && x.geom?.flaps3d?.length).flap ?? 15;
  });

/** A small hole in the middle of where the side seam's flap lies once folded, on `d`. */
function holeUnderFlap(arg: { asEdit: boolean }) {
  const cf = (window as any).__cutforge;
  const put = (d: any) => {
    const c = (Object.values(d.connections) as any[]).find((x) => x.kind === 'glue' && !x.grown && x.geom?.flaps3d?.length);
    const f = c.geom.flaps3d[0];
    const cx = f.poly.reduce((s: number, q: any) => s + q.x, 0) / f.poly.length, cy = f.poly.reduce((s: number, q: any) => s + q.y, 0) / f.poly.length;
    cf.ops.addDetail(d, f.panelId, 'circle', 'cut', cx, cy, 4, 4);
  };
  const s = cf.store.getState();
  if (arg.asEdit) return s.apply(put);
  // a design opened with the hole there already: not an edit's
  const d = JSON.parse(JSON.stringify(s.design));
  put(d);
  s.replaceDesign(d);
}

for (const lang of ['en', 'he'] as const) {
  test(`a hole cut under a carton's glue flap: the flap is narrowed with it, said beside the badge, Undo takes both back (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await startTemplate(page, 'carton', 'card-0.5');
    const flap = await flapOf(page);
    await S(page, holeUnderFlap, { asEdit: true });
    // a change by hand: kept (the carton is the student's own from here)
    await answerDialog(page);
    const note = page.getByTestId('edit-note');
    await expect(note).toHaveAttribute('data-kind', 'mended');
    await expect(note).toContainText(MENDED[lang]);
    await expect(note).not.toContainText('t:');
    const now = await flapOf(page);
    expect(now).toBeLessThan(flap);
    expect(now).toBeGreaterThanOrEqual(3);
    // nothing left for the export check
    await page.getByTestId('open-export').click();
    await expect(page.getByTestId('export-dialog')).not.toContainText(SAYS[lang]);
    await page.getByTestId('export-cancel').click();
    // Undo: the hole and the narrower flap, as one step
    await page.getByTestId('edit-undo').click();
    await expect.poll(() => flapOf(page)).toBe(flap);
    expect(errors).toEqual([]);
  });

  test(`a hole a design already has under a carton's glue flap: named in the export check, Fix narrows the flap (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await startTemplate(page, 'carton', 'card-0.5');
    const flap = await flapOf(page);
    await S(page, holeUnderFlap, { asEdit: false });
    await page.getByTestId('open-export').click();
    const issues = page.getByTestId('export-issues');
    await expect(issues).toContainText(SAYS[lang]);
    const row = issues.locator('li', { hasText: SAYS[lang] });
    // the boards by the names the student sees, not their ids
    await expect(row).not.toContainText('t:');
    await page.screenshot({ path: test.info().outputPath(`fold-check-${lang}.png`) });
    await row.getByTestId('export-fix').click();
    await expect(page.getByTestId('export-dialog')).not.toContainText(SAYS[lang]);
    const now = await flapOf(page);
    expect(now).toBeLessThan(flap);
    expect(now).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
  });
}
