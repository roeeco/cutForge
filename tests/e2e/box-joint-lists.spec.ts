// A box's own joint lists on its base's card (6 December 2026, the owner: "many times joints cannot be changed globally
// and user doesn't get any feedback why the change didn't happen although the option is still there"): a choice says
// what it did, and a kind the box cannot take is greyed with why under the list instead of changing nothing.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

const TEXT = {
  en: { all: '4 joints are Tabs and slots now.', notHere: 'Not offered for this design:' },
  he: { all: '4 חיבורים הם לשוניות וחריצים עכשיו.', notHere: 'לא מוצע בעיצוב הזה:' },
};

for (const lang of ['en', 'he'] as const)
  test(`a box's Corners list says what a choice did, and greys a kind its corners cannot take (${lang})`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await pickMaterial(page, 'card-0.5');
    await page.getByTestId('start-go').click();
    // a card box built by hand: glue flaps at its corners by default
    const base = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let base = '';
      cf.store.getState().apply((d: any) => {
        base = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        cf.ops.addTray(d, base, 50);
      });
      cf.store.getState().select({ kind: 'panel', id: base });
      return base;
    });
    const corners = page.getByTestId('tray-corner-kind');
    await unfold(page, 'tray-head');
    await expect(corners).toHaveValue('glue');
    await corners.selectOption('tabslot');
    const res = page.getByTestId('tray-corner-kind-result');
    await expect(res).toBeVisible();
    await expect(res).toHaveAttribute('data-changed', '4');
    await expect(res).toHaveAttribute('data-total', '4');
    await expect(res).toHaveText(TEXT[lang].all);
    await expect(corners).toHaveValue('tabslot');
    // a hexagonal box: its corners cannot be gussets (a gusset is a square corner), so the kind is greyed and the
    // list says why, rather than offered to change nothing
    await S(page, () => {
      const cf = (window as any).__cutforge;
      cf.store.getState().apply((d: any) => {
        const pts = [...Array(6)].map((_, i) => ({ x: 50 + 50 * Math.cos((i * Math.PI) / 3), y: 50 + 50 * Math.sin((i * Math.PI) / 3) }));
        const hex = cf.ops.addPolygonPanel(d, 200, 40, pts);
        cf.ops.addTray(d, hex, 50);
        (window as any).__hex = hex;
      });
      cf.store.getState().select({ kind: 'panel', id: (window as any).__hex });
    });
    const gusset = page.getByTestId('tray-corner-kind-gusset');
    await expect(gusset).toBeDisabled({ timeout: 20_000 });
    await expect(page.getByTestId('tray-corner-kind-why')).toContainText(TEXT[lang].notHere);
    expect(base).toBeTruthy();
    expect(errors).toEqual([]);
  });
