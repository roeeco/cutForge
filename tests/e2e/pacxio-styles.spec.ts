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

// PACXIO_PORT_PLAN.md §3.3.2: a hang tab on a tuck carton, from the start sentence, then changed on the tray's card
const HANGING = { en: 'hanging snap-lock carton', he: 'קרטון עם נעילה מהירה לתלייה' };
for (const lang of ['en', 'he'] as const)
  test(`a hang tab names the hanging carton; the tab stands on the back, the tuck folds off the front; its card changes the hole and height (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:tuckSnap').click();
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-hanger').click();
    await expect(page.getByTestId('sen-hanger')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-hanger').click();
    await page.getByTestId('sen-hanger-opt-euro').click();
    await expect(page.getByTestId('sen-structure')).toContainText(HANGING[lang]);
    await page.getByTestId('start-sentence').click();
    let d = await design(page);
    expect(d.template.params).toMatchObject({ top: 'tuck', bottom: 'snap', hanger: 'euro' });
    const tray = Object.values(d.trays)[0] as any;
    expect(tray.hanger).toEqual({ h: 35, hole: 'euro' });
    const tab = d.panels[`${tray.id}/hanger`];
    expect(tab.details.map((x: any) => x.shape)).toEqual(['polygon']);
    // the tab on the back wall, the lid on the one opposite
    const lidOn = d.connections[`${tray.id}/top/c`].a.panelId, tabOn = d.connections[`${tray.id}/hanger/c`].a.panelId;
    expect(lidOn).not.toBe(tabOn);
    // its card: a round hole, a taller tab
    await page.evaluate((id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), tray.baseId);
    await expect(page.getByTestId('tray-hanger')).toHaveValue('euro');
    await expect(page.getByTestId('tray-hanger-note')).toBeVisible();
    await page.getByTestId('tray-hanger').selectOption('round');
    await page.getByTestId('tray-hanger-h').fill('50');
    await page.getByTestId('tray-hanger-h').press('Enter');
    await expect.poll(async () => (await design(page)).trays[tray.id].hanger).toEqual({ h: 50, hole: 'round' });
    d = await design(page);
    expect(d.panels[`${tray.id}/hanger`].h).toBe(50);
    expect(d.panels[`${tray.id}/hanger`].details.map((x: any) => x.shape)).toEqual(['circle']);
    await page.screenshot({ path: test.info().outputPath(`hanger-${lang}.png`) });
    // none: the tab goes, the lid folds off the back again
    await page.getByTestId('tray-hanger').selectOption('off');
    await expect.poll(async () => !!(await design(page)).panels[`${tray.id}/hanger`]).toBe(false);
    expect((await design(page)).connections[`${tray.id}/top/c`].a.panelId).toBe(tabOn);
    expect(errors).toEqual([]);
  });
