// Build from shapes, Turn: a hoop round the shape for each direction, with an arrow to drag; the one in use stays alone.
import { test, expect, type Page } from '@playwright/test';

const handle = (page: Page, id: string) => page.evaluate((i) => (window as any).__cutforge.handleSculpt(i) as { x: number; y: number } | null, id);

/** Points at a hoop's arrow once the view has come to rest, and says where it is. */
async function pointAt(page: Page, ring: string, name: string) {
  let at = { x: 0, y: 0 };
  await expect(async () => {
    at = (await handle(page, `${ring}-arrow`))!;
    await page.waitForTimeout(250);
    const later = (await handle(page, `${ring}-arrow`))!;
    expect(Math.hypot(at.x - later.x, at.y - later.y)).toBeLessThan(0.5);
    await page.mouse.move(at.x + 1, at.y);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId('turn-hint')).toHaveText(name, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
  return at;
}

test('each hoop is named, turns the shape its own way, and is alone while in use', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  const id: string = await page.evaluate(async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let sid = '';
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
    return sid;
  });
  await page.getByTestId('fit-view').click();
  await page.keyboard.press('2');
  const q = () => page.evaluate((i) => (window as any).__cutforge.store.getState().design.sculpt.shapes[i].q as number[], id);
  const rings = { 'shape-lift-ring': ['Tilt · X', 0], 'shape-gizmo-ring': ['Turn · Y', 1], 'shape-turn-z-ring': ['Side tilt · Z', 2] } as const;
  for (const [ring, [name, k]] of Object.entries(rings)) {
    const last = await pointAt(page, ring, name);
    await page.mouse.down();
    // along the hoop, whichever way it runs on screen: until it has turned
    for (const [dx, dy] of [[0, 110], [110, 0], [80, 80]]) {
      await page.mouse.move(last.x + dx, last.y + dy, { steps: 6 });
      if ((await page.getByTestId('rotate-readout').locator('b').textContent())?.match(/[1-9]/)) break;
    }
    await expect(page.getByTestId('rotate-readout')).toHaveText(/[+-]\d+°/);
    for (const other of Object.keys(rings)) if (other !== ring) expect(await handle(page, other)).toBeNull();
    await page.mouse.up();
    const v = await q();
    const at = v.slice(0, 3).map(Math.abs);
    expect(at[k], `${name}: ${v}`).toBeGreaterThan(0.1);
    at.forEach((a, i) => i !== k && expect(a).toBeLessThan(1e-3));
    await page.keyboard.press('Control+z');
    await expect.poll(async () => Math.abs((await q())[3])).toBeCloseTo(1, 5);
  }
  // from straight above the tilt hoop is a line, its arrow over the middle: the shape still turns with the pointer
  await page.mouse.move(330, 600);
  await page.mouse.down();
  await page.mouse.move(330, 1020, { steps: 8 });
  await page.mouse.up();
  const h = await pointAt(page, 'shape-lift-ring', 'Tilt · X');
  const mid = (await handle(page, 'shape-lift-ring'))!;
  expect(Math.hypot(h.x - mid.x, h.y - mid.y)).toBeLessThan(25);
  await page.mouse.down();
  await page.mouse.move(h.x, h.y - 70, { steps: 6 });
  const deg = Math.abs(parseFloat((await page.getByTestId('rotate-readout').locator('b').textContent())!));
  expect(deg).toBeGreaterThanOrEqual(15);
  expect(deg).toBeLessThanOrEqual(45);
  await page.mouse.up();
  expect(errors).toEqual([]);
});
