// PACXIO_PORT_PLAN.md §3 step 2: each end's automatic sizes with their reason on the card. A card box made by hand,
// opened at the base: a tuck top and a snap-lock bottom each say how their flaps are sized; an open end says nothing.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const SAYS = {
  en: { tuck: 'the tuck flap is a fifth of the box', snap: 'the big flaps reach three quarters of the depth' },
  he: { tuck: 'לשונית התחיבה היא חמישית מעומק הקופסה', snap: 'הדשים הגדולים מגיעים לשלושה רבעים מהעומק' },
};

test.use({ storageState: { cookies: [], origins: ['http://localhost:5199'].map((origin) => ({ origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.viewPrefs', value: JSON.stringify({ mode: 'workshop' }) }] })) } });

for (const lang of ['en', 'he'] as const)
  test(`a carton's ends say how their flaps are sized (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await pickMaterial(page, 'card-0.5');
    await page.getByTestId('start-go').click();
    await S(page, () => {
      const cf = (window as any).__cutforge;
      let b = '';
      cf.store.getState().apply((d: any) => {
        b = cf.ops.addRootPanel(d, -40, 30, 80, 60);
        cf.ops.addTray(d, b, 100);
        cf.ops.autoConnect(d);
      });
      cf.store.getState().select({ kind: 'panel', id: b });
    });
    const why = page.getByTestId('tray-ends-why');
    await unfold(page, 'tray-head');
    await expect(page.getByTestId('tray-ends')).toBeVisible();
    await expect(why).toHaveCount(0);
    await page.getByTestId('tray-base').selectOption('open');
    await page.getByTestId('tray-top').selectOption('tuck');
    await expect(why).toHaveCount(1);
    await expect(why.first()).toContainText(SAYS[lang].tuck);
    await page.getByTestId('tray-bottom').selectOption('snap');
    await expect(why).toHaveCount(2);
    await expect(page.getByTestId('tray-ends')).toContainText(SAYS[lang].snap);
    await page.getByTestId('tray-top').selectOption('open');
    await expect(why).toHaveCount(1);
    await expect(why.first()).toContainText(SAYS[lang].snap);
    expect(errors).toEqual([]);
  });
