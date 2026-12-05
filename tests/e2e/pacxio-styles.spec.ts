// PACXIO_PORT_PLAN.md §3.3.1: the slotted boxes ported from pacxio, from the start sentence on 4 mm corrugated:
// overlapping flaps (FEFCO 0202) name the overlap shipping box, an open top on shipping flaps (0200) the open-top one.
import { test, expect, type Page } from '@playwright/test';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
async function fresh(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.evaluate((l) => (window as any).__cutforge.store.getState().setLang(l), lang);
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
}

/** A slotted box on 4 mm corrugated, from the sentence's first word. */
async function slottedBox(page: Page, lang: 'en' | 'he') {
  await fresh(page, lang);
  await page.getByTestId('mat-corr-4').click();
  await page.getByTestId('sen-structure').click();
  const list = page.getByTestId('sen-structure-list');
  await list.locator('[data-testid^="sen-structure-opt-style:"]').filter({ hasText: /RSC|OSC|HSC|FOL|\(/ }).first().click();
  await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'carton');
}

const NAMES = {
  en: { osc: 'overlap shipping box', hsc: 'open-top shipping box' },
  he: { osc: 'קרטון משלוח בחפיפה', hsc: 'קרטון משלוח פתוח למעלה' },
};

for (const lang of ['en', 'he'] as const) {
  test(`overlapping flaps name the overlap shipping box, and build four flaps at each end (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await slottedBox(page, lang);
    for (const end of ['top', 'bottom']) {
      await page.getByTestId(`sen-${end}`).click();
      await page.getByTestId(`sen-${end}-opt-overlap`).click();
    }
    await expect(page.getByTestId('sen-structure')).toContainText(NAMES[lang].osc);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'carton', params: { top: 'overlap', bottom: 'overlap' } });
    const tray = Object.values(d.trays)[0] as any;
    expect([tray.top, tray.bottom]).toEqual(['overlap', 'overlap']);
    expect(Object.keys(d.connections).filter((k) => k.startsWith('end:')).sort()).toEqual([`end:${tray.id}:bottom`, `end:${tray.id}:top`]);
    expect(errors).toEqual([]);
  });

  test(`an open top on shipping flaps names the open-top shipping box (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await slottedBox(page, lang);
    await page.getByTestId('sen-top').click();
    await page.getByTestId('sen-top-opt-open').click();
    await page.getByTestId('sen-bottom').click();
    await page.getByTestId('sen-bottom-opt-rsc').click();
    await expect(page.getByTestId('sen-structure')).toContainText(NAMES[lang].hsc);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'carton', params: { top: 'open', bottom: 'rsc' } });
    const tray = Object.values(d.trays)[0] as any;
    expect(tray.top ?? null).toBeNull();
    expect(Object.keys(d.connections).filter((k) => k.startsWith('end:'))).toEqual([`end:${tray.id}:bottom`]);
    expect(errors).toEqual([]);
  });
}
