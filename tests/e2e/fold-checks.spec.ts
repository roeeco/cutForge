// PACXIO_PORT_PLAN.md §3 step 4: fold checks in the export check. A hole cut where a carton's side seam flap is glued
// is named in the export dialog, with the boards by their names; Fix narrows the flap and the problem goes.
import { test, expect, type Page } from '@playwright/test';
import { answerDialog, startTemplate } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const SAYS = { en: 'Once folded, the glue flap from', he: 'אחרי הקיפול, דש ההדבקה של' };

for (const lang of ['en', 'he'] as const)
  test(`a hole under a carton's glue flap: named in the export check, Fix narrows the flap (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await startTemplate(page, 'carton', 'card-0.5');
    // a small hole in the middle of where the side seam's flap lies once folded
    const flap = await S<number>(page, () => {
      const cf = (window as any).__cutforge;
      let w = 0;
      cf.store.getState().apply((d: any) => {
        const c = (Object.values(d.connections) as any[]).find((x) => x.kind === 'glue' && !x.grown && x.geom?.flaps3d?.length);
        const f = c.geom.flaps3d[0];
        const cx = f.poly.reduce((s: number, q: any) => s + q.x, 0) / f.poly.length, cy = f.poly.reduce((s: number, q: any) => s + q.y, 0) / f.poly.length;
        cf.ops.addDetail(d, f.panelId, 'circle', 'cut', cx, cy, 4, 4);
        w = c.flap ?? 15;
      });
      return w;
    });
    // a change by hand: kept (the carton is the student's own from here)
    await answerDialog(page);
    await page.getByTestId('open-export').click();
    const issues = page.getByTestId('export-issues');
    await expect(issues).toContainText(SAYS[lang]);
    const row = issues.locator('li', { hasText: SAYS[lang] });
    // the boards by the names the student sees, not their ids
    await expect(row).not.toContainText('t:');
    await page.screenshot({ path: test.info().outputPath(`fold-check-${lang}.png`) });
    await row.getByTestId('export-fix').click();
    await expect(page.getByTestId('export-dialog')).not.toContainText(SAYS[lang]);
    const now = await S<number>(page, () => {
      const d = (window as any).__cutforge.store.getState().design;
      return (Object.values(d.connections) as any[]).find((x) => x.kind === 'glue' && !x.grown && x.geom?.flaps3d?.length).flap;
    });
    expect(now).toBeLessThan(flap);
    expect(now).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
  });
