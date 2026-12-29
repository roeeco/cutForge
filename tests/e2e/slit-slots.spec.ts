// The owner, 29 December 2026: slit slots for plywood, first in a blank design and in the customisable box preset, and
// after Cuttle's hinge box a lid turning in ears, a finger and tab width and a corner radius on the box's card.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, setNum, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const halflaps = (page: Page) => S<number>(page, () => (Object.values((window as any).__cutforge.store.getState().design.connections) as any[]).filter((c) => !c.grown && c.kind === 'halflap').length);
const issues = (page: Page) => S<string[]>(page, () => (window as any).__cutforge.issues());
const NAME = { en: 'Slit slots', he: 'חריצי השחלה' };

for (const lang of ['en', 'he'] as const)
  test(`a blank box's corners as slit slots, its lid in ears, its two numbers (${lang})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    await S(page, () => {
      const cf = (window as any).__cutforge;
      let base = '';
      cf.store.getState().apply((d: any) => {
        base = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        cf.ops.addTray(d, base, 50, { wallKind: 'tabslot' });
      });
      cf.store.getState().select({ kind: 'panel', id: base });
    });
    await unfold(page, 'tray-head');
    const corners = page.getByTestId('tray-corner-kind');
    await expect(page.getByTestId('tray-corner-kind-halflap')).toHaveText(NAME[lang]);
    await expect(page.getByTestId('tray-corner-kind-halflap')).toBeEnabled({ timeout: 20_000 });
    await corners.selectOption('halflap');
    await expect(corners).toHaveValue('halflap');
    await expect(page.getByTestId('tray-corner-kind-result')).toHaveAttribute('data-changed', '4');
    expect(await halflaps(page)).toBe(4);
    await setNum(page, 'tray-slot-reach', '14');
    await setNum(page, 'tray-tabwidth', '16');
    await setNum(page, 'tray-radius', '3');
    // the lid: hinged, in ears
    await unfold(page, 'lid-head');
    await page.getByTestId('lid-hinged').click();
    await expect(page.getByTestId('lid-hinge-ears')).toBeVisible({ timeout: 20_000 });
    if ((await page.getByTestId('lid-hinge-ears').getAttribute('aria-checked')) !== 'true') await page.getByTestId('lid-hinge-ears').click();
    await expect.poll(() => S(page, () => (window as any).__cutforge.store.getState().design.order.some((id: string) => (window as any).__cutforge.store.getState().design.panels[id].pinLid?.style === 'ears'))).toBe(true);
    expect(await issues(page)).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/blank-${lang}.png` });
    expect(errors).toEqual([]);
  });

test('the settings card slots every corner of a blank design', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((d: any) => void cf.ops.addTray(d, cf.ops.addRootPanel(d, -60, 40, 120, 80), 50));
    cf.store.getState().select(null);
  });
  await unfold(page, 'settings-head-joints');
  await page.getByTestId('joints-corner').click();
  const slit = page.getByTestId('joints-corner-halflap');
  await expect(slit).toContainText(NAME.en);
  await slit.click();
  await expect.poll(() => halflaps(page)).toBe(4);
  expect(await issues(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings.png` });
});

test('the customisable box preset offers slit slots, the ears, a tab width and a radius', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__cutforge);
  await S(page, () => (window as any).__cutforge.startTemplate('box', 'ply-3'));
  await unfold(page, 'settings-head-preset');
  const pick = async (slot: string, v: string | number) => {
    await unfold(page, `preset-head-${slot}`);
    const o = page.getByTestId(`preset-opt-${slot}-${v}`);
    await expect(o).toHaveAttribute('data-ok', 'true', { timeout: 40_000 });
    await o.click();
    await expect(o).toHaveAttribute('aria-checked', 'true', { timeout: 30_000 });
  };
  await pick('corner', 'halflap');
  expect(await halflaps(page)).toBe(4);
  await pick('lid', 'ears');
  // a word changed after the corners keeps them
  expect(await halflaps(page)).toBe(4);
  await pick('tabWidth', 16);
  await pick('cornerRadius', 6);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/preset.png` });
  expect(await issues(page)).toEqual([]);
  await expect(page.getByTestId('preset-name')).toHaveAttribute('data-same', 'false');
});
