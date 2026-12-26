// The bar over the 2D layout: the size of the sheets: typed, a preset, and a preset of one's own.
import { expect, test, type Page } from '@playwright/test';
import { pickMaterial, setNum } from './util';

test.setTimeout(60_000);

const S = <T,>(page: Page, fn: (a: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const sheet = (page: Page) => S<number[]>(page, () => { const m = (window as any).__cutforge.store.getState().design.material; return [m.sheetW, m.sheetH]; });

async function open(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  await S(page, () => {
    const { store, ops } = (window as any).__cutforge;
    store.getState().apply((d: any) => ops.addTray(d, ops.addRootPanel(d, 0, 0, 160, 110), 60));
    store.getState().select(null);
  });
  await page.getByTestId('view-2d').click();
  await openSize(page);
}
async function openSize(page: Page) {
  await page.getByTestId('sheet-button').click();
  await expect(page.getByTestId('sheet-pop')).toBeVisible();
}

test('the sheet’s size: a preset, typed, saved under a name, used again and removed', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await expect(page.getByTestId('sheet-600x400')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sheet-save')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('1-preset.png') });

  await page.getByTestId('sheet-688x488').click();
  expect(await sheet(page)).toEqual([688, 488]);

  await setNum(page, 'sheet-w', '900');
  await setNum(page, 'sheet-h', '600');
  expect(await sheet(page)).toEqual([900, 600]);
  await expect(page.getByTestId('sheet-688x488')).toHaveAttribute('aria-pressed', 'false');
  // the view fits the larger sheet: clear of the card
  await expect.poll(async () => { const s = (await page.locator('rect.sheet').first().boundingBox())!, c = (await page.locator('.inspector').boundingBox())!; return s.x + s.width <= c.x && s.y + s.height <= 850; }).toBe(true);
  await page.screenshot({ path: test.info().outputPath('2-typed.png') });
  await page.getByTestId('sheet-save').click();
  await page.getByTestId('sheet-name').fill('Big laser');
  await page.screenshot({ path: test.info().outputPath('3-name.png') });
  await page.getByTestId('sheet-name').press('Enter');
  await expect(page.getByTestId('sheet-own')).toContainText('Big laser');
  await expect(page.getByTestId('sheet-save')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('4-saved.png') });

  // Escape puts the panel away; the bar says the size
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sheet-pop')).toHaveCount(0);
  await expect(page.getByTestId('sheet-button')).toContainText('900 × 600');
  await openSize(page);
  // one undo step each
  await page.getByTestId('sheet-600x400').click();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await sheet(page)).toEqual([900, 600]);

  // it is there after a reload, and in the material drawer
  await page.getByTestId('sheet-600x400').click();
  await page.waitForTimeout(1500); // autosave
  await page.reload();
  await page.getByTestId('view-2d').click();
  await openSize(page);
  await page.getByTestId('sheet-own-use').click();
  expect(await sheet(page)).toEqual([900, 600]);
  await S(page, () => (window as any).__cutforge.store.getState().set({ drawerOpen: true }));
  await page.getByTestId('drawer-sheet-head').click();
  const drawer = page.getByTestId('material-drawer');
  await expect(drawer.getByTestId('sheet-own')).toHaveCount(1);
  await drawer.getByTestId('sheet-size').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('5-drawer.png') });
  await drawer.getByTestId('sheet-own-remove').click();
  await expect(page.getByTestId('sheet-own')).toHaveCount(0);
  // removing the preset leaves the design's sheet as it is
  expect(await sheet(page)).toEqual([900, 600]);
  expect(errors).toEqual([]);
});

test('the sheet’s size in Hebrew', async ({ page }) => {
  await open(page);
  await S(page, () => {
    localStorage.setItem('cutforge.sheetPresets.v1', JSON.stringify([{ id: 'a', w: 900, h: 600, name: 'המכונה הגדולה בסדנה של בית הספר' }]));
    (window as any).__cutforge.store.getState().setLang('he');
  });
  await setNum(page, 'sheet-w', '500');
  await expect(page.getByTestId('sheet-own')).toBeVisible();
  const card = (await page.getByTestId('sheet-pop').boundingBox())!;
  const own = (await page.getByTestId('sheet-own').boundingBox())!;
  expect(own.x).toBeGreaterThanOrEqual(card.x - 1);
  await page.screenshot({ path: test.info().outputPath('6-hebrew.png') });
});

test('one bar over the sheet, and a pinch or Ctrl with the wheel zooms the sheet, never the page', async ({ page }) => {
  await open(page);
  const hs = await page.locator('.plan-bar .bar-group > button, .yield-bar > button, .left-wrap > button, .sheet-wrap > button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(hs.length).toBeGreaterThan(6);
  expect(new Set(hs)).toEqual(new Set([32]));
  await page.keyboard.press('Escape');
  const bar = (await page.getByTestId('plan-bar').boundingBox())!;
  expect(bar.height).toBeLessThan(90);

  const width = () => page.locator('.cutplan > svg').evaluate((e) => (e as SVGSVGElement).viewBox.baseVal.width);
  await S(page, () => {
    (window as any).__let = 0;
    window.addEventListener('wheel', (e) => { if (!e.defaultPrevented) (window as any).__let++; });
  });
  let was = await width();
  const zooms = async (dy: number) => {
    await page.mouse.wheel(0, dy);
    await expect.poll(async () => (await width()) !== was).toBe(true);
    const now = await width(), k = now / was;
    was = now;
    return k;
  };
  // over the sheet: the wheel alone, then with Ctrl (a pinch)
  await page.mouse.move(500, 500);
  expect(await zooms(-100)).toBeLessThan(1);
  await page.keyboard.down('Control');
  expect(await zooms(-20)).toBeLessThan(1);
  expect(await zooms(20)).toBeGreaterThan(1);
  // over the bar and over the card, too
  await page.mouse.move(bar.x + 200, bar.y + 20);
  expect(await zooms(-20)).toBeLessThan(1);
  const card = (await page.locator('.inspector').boundingBox())!;
  await page.mouse.move(card.x + 60, card.y + 10);
  expect(await zooms(-20)).toBeLessThan(1);
  await page.keyboard.up('Control');
  expect(await S(page, () => (window as any).__let)).toBe(0);
  // without Ctrl the wheel over the card is the card's own
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(200);
  expect(await width()).toBe(was);
});

test('Sketch is on the rail over the sheets too: a board is clicked, and closing goes back to where it was opened', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Escape');
  const st = () => S<{ view: string; board: string | null; solo: string | null }>(page, () => { const s = (window as any).__cutforge.store.getState(); return { view: s.view, board: s.sketch?.board?.panelId ?? null, solo: s.soloPanel }; });
  await page.getByTestId('tool-sketch').click();
  await expect(page.locator('.view-hint')).toContainText('sketch');
  await page.locator('path.piece').first().click();
  const at = await st();
  expect(at.view).toBe('sketch');
  expect(at.board).toBeTruthy();
  await S(page, () => (window as any).__cutforge.store.getState().cancelSketch());
  expect((await st()).view).toBe('2d');
  // face-on the board is chosen already
  await S(page, (id: string) => (window as any).__cutforge.store.getState().openSolo(id), at.board);
  await page.getByTestId('tool-sketch').click();
  expect(await st()).toMatchObject({ view: 'sketch', board: at.board });
  await S(page, () => (window as any).__cutforge.store.getState().cancelSketch());
  expect(await st()).toMatchObject({ view: 'solo', solo: at.board });
});
