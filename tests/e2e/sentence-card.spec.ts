// Milestone 99 (SENTENCE_BUILDER_PLAN.md S6): after Start, the preset card follows the sentence's rules.
import { test, expect, type Page } from '@playwright/test';
import { setNum, chooseWord, pickMaterial } from './util';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));

test('the card hides what does not apply, says what a change dropped, and refuses past the end', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await chooseWord(page, 'more', 'spacesBy');
  await expect(page.getByTestId('sen-nx')).toBeVisible({ timeout: 15_000 });
  // nine spaces (the range says 11, but past 9 the pieces would not cut cleanly at this size)
  await page.getByTestId('sen-nx').fill('9');
  await page.getByTestId('sen-nx').press('Enter');
  await expect(page.getByTestId('sen-nx')).toHaveValue('9', { timeout: 15_000 });
  await page.getByTestId('start-sentence').click();
  let d = await design(page);
  expect(d.template.params.nx).toBe(9);
  await expect(page.getByTestId('template-section')).toBeVisible();
  // words a count does not use are not on the card
  await expect(page.getByTestId('tp-sx')).toHaveCount(0);
  await expect(page.getByTestId('tp-sides')).toHaveCount(0);
  // a narrower box: fewer spaces, and the card says so
  await setNum(page, 'tp-width', '60');
  await expect(page.getByTestId('template-notes')).toBeVisible({ timeout: 15_000 });
  d = await design(page);
  expect(d.template.params.width).toBe(60);
  expect(d.template.params.nx).toBeLessThan(9);
  // past its end: refused, with the range
  // (the field's own bound is 11, ten dividers; the box holds fewer)
  // the count is in the spaces' row, opened in place
  await page.getByTestId('tp-spacesBy').click();
  await page.getByTestId('tp-nx').click();
  await page.getByTestId('tp-nx').press('ControlOrMeta+a');
  await page.getByTestId('tp-nx').pressSequentially('20');
  await page.getByTestId('tp-nx').press('Enter');
  await expect(page.getByTestId('template-refused')).toBeVisible({ timeout: 15_000 });
  expect((await design(page)).template.params.nx).toBe(d.template.params.nx);
});
