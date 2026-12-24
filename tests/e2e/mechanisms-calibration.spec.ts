import { expect, test } from '@playwright/test';
import { pickMaterial, unfold } from './util';

test('a Book wheel owns its artwork and trial turning stays out of the saved Book', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'cutforge.popup.book.v1';
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: 2, title: 'Wheel trial', mechanisms: [],
      layers: [{ id: 'picture', art: { id: 'sample:pine', name: 'Pine', w: 100, h: 100 }, surface: 'back', x: 50, depth: 35, lift: 0, w: 34, h: 34 }],
    }));
  });
  await page.goto('/#/popup');
  await page.getByTestId('popup-layers-toggle').click();
  await page.getByRole('button', { name: 'Pine', exact: true }).click();
  await page.getByTestId('popup-moving-section').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Make it turn' }).click();
  await page.getByRole('button', { name: 'Place wheel' }).click();
  const saved = () => page.evaluate(() => localStorage.getItem('cutforge.popup.book.v1'));
  await expect.poll(async () => JSON.parse((await saved())!).attachments?.length).toBe(1);
  const original = await saved();
  await page.getByRole('spinbutton', { name: 'Wheel angle in degrees' }).fill('90');
  expect(await saved()).toBe(original);
  await page.getByRole('button', { name: /test closing/i }).click();
  await expect(page.getByText(/pin head and legs/)).toBeVisible();
  await page.reload();
  await page.getByTestId('popup-layers-toggle').click();
  await page.getByRole('button', { name: 'Pine', exact: true }).click();
  await expect(page.getByRole('spinbutton', { name: 'Wheel angle in degrees' })).toHaveValue('0');
  await page.getByRole('button', { name: 'Make', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download DXF cutting lines/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.dxf$/);
});

test('calibration downloads a numbered test, previews a snapshot and applies it in one undo', async ({ page }) => {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await page.evaluate(() => {
    const app = (window as any).__cutforge;
    app.store.getState().apply((design: any) => app.ops.addRootPanel(design, 0, 0, 60, 40));
  });
  await page.getByTestId('material-pill').click();
  await unfold(page, 'drawer-calibration-head');
  await page.getByRole('button', { name: 'Calibrate material' }).click();
  const dialog = page.getByRole('dialog', { name: 'Calibrate material' });
  await dialog.getByLabel('Thickness 1', { exact: true }).fill('3');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await dialog.getByLabel('Use a measured kerf').check();
  await dialog.getByLabel('Where and how kerf was measured').fill('Plug pair on test sheet');
  await dialog.getByLabel('Laser kerf', { exact: true }).fill('0.15');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download fit coupon' }).click();
  expect((await download).suggestedFilename()).toMatch(/cutforge-compensated\.svg$/);
  await dialog.getByRole('radio', { name: /^3 · gap 0.1 mm/ }).check();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await dialog.getByLabel('Profile name').fill('Measured ply');
  await dialog.getByRole('button', { name: 'Save to local library' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Saved in this browser.');
  const state = () => page.evaluate(() => {
    const s = (window as any).__cutforge.store.getState();
    return { profile: s.design.material, history: s.past.length };
  });
  const before = await state();
  await dialog.getByRole('button', { name: 'Preview project changes' }).click();
  expect(await state()).toEqual(before);
  await dialog.getByRole('button', { name: 'Apply to design' }).click();
  expect(await state()).toMatchObject({ profile: { nameKey: 'Measured ply', kerf: 0.15, clearance: 0.1 }, history: before.history + 1 });
  await page.evaluate(() => (window as any).__cutforge.store.getState().undo());
  expect(await state()).toEqual(before);
});
