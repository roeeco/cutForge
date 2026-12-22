// The shapes menu of Build from shapes (the owner, 22 December 2026): larger shapes whose faces can be told apart, a shape
// that grows under the press and pops when it is clicked, and a tooltip that says it can be dragged into the scene.
import { test, expect, type Page } from '@playwright/test';

const count = (page: Page) => page.evaluate(() => (window as any).__cutforge.store.getState().design.sculpt?.order.length ?? 0);
const scaleOf = (page: Page, id: string) => page.getByTestId(id).locator('img').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
const openTiles = async (page: Page) => {
  await page.evaluate(() => (window as any).__cutforge.store.getState().setTool('shapes'));
  await expect(page.getByTestId('shape-tile-box').locator('img')).toBeVisible({ timeout: 30_000 });
};

test('the shapes menu: big clear tiles, a tooltip that says to drag, a shape that grows when pressed', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('first-shape-add')).toBeVisible();
  await openTiles(page);
  // the whole menu fits a small laptop's screen
  expect(await page.locator('.fly-card').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  // each shape fills its picture one way or the other, and the box's top, front and side are three clear tones
  for (const k of ['box', 'torus', 'gem']) {
    const m = await page.getByTestId(`shape-tile-${k}`).locator('img').evaluate((img: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
      const tones = new Map<number, number>();
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++) {
          const i = (y * c.width + x) * 4;
          if (px[i + 3] < 250) continue;
          x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
          const l = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
          tones.set(l, (tones.get(l) ?? 0) + 1);
        }
      return { fill: Math.max((x1 - x0) / c.width, (y1 - y0) / c.height), tones: [...tones].sort((a, b) => b[1] - a[1]).slice(0, 3).map((t) => t[0]).sort((a, b) => a - b) };
    });
    expect(m.fill).toBeGreaterThan(0.85);
    if (k === 'box') {
      expect(m.tones[1] - m.tones[0]).toBeGreaterThan(25);
      expect(m.tones[2] - m.tones[1]).toBeGreaterThan(25);
    }
  }
  // pointed at: the tooltip
  const cone = page.getByTestId('shape-tile-cone');
  await cone.hover();
  await expect(page.getByTestId('shape-tile-tooltip')).toContainText('Cone');
  await expect(page.getByTestId('shape-tip-drag')).toHaveText('Drag it into the scene');
  // pressed: it grows; let go: it pops over the page while its shape goes on the stage
  await page.mouse.down();
  await expect.poll(() => scaleOf(page, 'shape-tile-cone')).toBeGreaterThan(1.2);
  await page.evaluate(() => {
    const w = window as any;
    w.__pops = 0;
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => (n as Element).classList?.contains('shape-tile-pop') && w.__pops++))).observe(document.body, { childList: true });
  });
  await page.mouse.up();
  expect(await count(page)).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as any).__pops)).toBe(1);
  await expect(page.locator('.shape-tile-pop')).toHaveCount(0);
  // dragged into the scene: the tile stays grown while it is out, and the shape lands
  await openTiles(page);
  const b = (await cone.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 120, b.y + 60, { steps: 4 });
  await page.mouse.move(760, 520, { steps: 6 });
  await expect(cone).toHaveClass(/held/);
  await page.mouse.up();
  await expect.poll(() => count(page)).toBe(2);
  expect(errors).toEqual([]);
});
