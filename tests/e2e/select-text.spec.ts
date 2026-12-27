import { expect, test, type Page } from '@playwright/test';

const picked = (page: Page) => page.evaluate(() => getSelection()!.toString().trim());
/** Drag from one corner of the window to the other, over whatever words are there. */
async function sweep(page: Page, y0 = 8, y1 = 700) {
  await page.mouse.move(300, y0);
  await page.mouse.down();
  await page.mouse.move(700, (y0 + y1) / 2, { steps: 4 });
  await page.mouse.move(1000, y1, { steps: 4 });
  await page.mouse.up();
}

test('the words of the interface cannot be selected; Ctrl+A selects the boards, and a field keeps its own', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
  const title = (await page.locator('#start-title').boundingBox())!;
  await page.mouse.move(title.x + 2, title.y + 4);
  await page.mouse.down();
  await page.mouse.move(title.x + 400, title.y + 300, { steps: 5 });
  await page.mouse.up();
  expect(await picked(page)).toBe('');
  await page.locator('#start-title').dblclick();
  expect(await picked(page)).toBe('');
  await page.keyboard.press('ControlOrMeta+a');
  expect(await picked(page)).toBe('');

  await page.getByTestId('start-sentence').click();
  await expect(page.getByTestId('topbar')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByTestId('inspector-multi-panel')).toBeVisible();
  expect(await picked(page)).toBe('');

  const name = page.locator('input.design-name');
  await name.fill('Tea box');
  await name.press('ControlOrMeta+a');
  await page.keyboard.type('Pen box');
  await expect(name).toHaveValue('Pen box');
});

test('the automata and the pop-up book: no words selected by a drag or by Ctrl+A', async ({ page }) => {
  for (const at of ['automata', 'popup']) {
    await page.goto(`/#/${at}`);
    await page.waitForTimeout(1200);
    const h = page.locator('h1, h2, h3').first();
    await h.dblclick({ force: true });
    expect(await picked(page), at).toBe('');
    await page.keyboard.press('ControlOrMeta+a');
    expect(await picked(page), at).toBe('');
    await sweep(page);
    expect(await picked(page), at).toBe('');
  }
});
