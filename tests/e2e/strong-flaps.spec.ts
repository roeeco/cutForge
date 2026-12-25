// STRONG_FLAPS.md: the switch for the whole design and the one on a joint's card.
import { expect, test, type Page } from '@playwright/test';
import { answerDialog, openSettings, startTemplate } from './util';

const squares = (page: Page) =>
  page.evaluate(() => {
    const d = (window as any).__cutforge.store.getState().design;
    return Object.values(d.connections).filter((c: any) => c.kind === 'glue' && c.geom?.square).length;
  });
const pickJoint = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__cutforge.store.getState();
    const c: any = Object.values(s.design.connections).find((x: any) => x.kind === 'glue' && x.geom?.flaps3d.length && x.geom.square);
    s.select({ kind: 'panel', id: c.a.panelId });
    s.set({ openJoint: c.id });
  });

test.setTimeout(60_000);
test('strong glue flaps: off and on for the design and for one joint', async ({ page }) => {
  await page.goto('/');
  await startTemplate(page, 'organiser', 'corr-1.6');
  const all = await squares(page);
  expect(all).toBeGreaterThan(3);

  await pickJoint(page);
  if (!(await page.getByTestId('inspector-connection').count())) await page.getByRole('button', { name: /Joints/ }).first().click();
  const one = page.getByTestId('conn-strong').first();
  await expect(one).toBeChecked();

  // (a joint of a ready-made design: the app asks before it is changed by hand)
  await one.click();
  await answerDialog(page);
  await expect.poll(() => squares(page)).toBe(all - 1);
  await one.check();
  expect(await squares(page)).toBe(all);

  await page.evaluate(() => (window as any).__cutforge.store.getState().select(null));
  await openSettings(page, 'joints');
  const sw = page.getByTestId('settings-strong-flaps');
  await expect(sw).toBeChecked();

  await sw.uncheck();
  expect(await squares(page)).toBe(0);
  await sw.check();
  expect(await squares(page)).toBe(all);
});
