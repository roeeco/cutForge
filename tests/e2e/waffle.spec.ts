// The waffle (SHAPES_STUDIO_PLAN.md W0; first WAFFLE_MODE.md milestone 54 on `claude/waffle-mode`): a box with a
// cylinder hole, grouped, sliced with *Slice it*, its steps walked, exported as SVG with the parts counted in the file,
// and the design reopened from its autosave as the same waffle.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';
import { readFileSync } from 'node:fs';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const shapes = (page: Page) => S<{ id: string; kind: string; hole?: boolean }[]>(page, () => Object.values((window as any).__cutforge.store.getState().design.sculpt?.shapes ?? {}).map((s: any) => ({ id: s.id, kind: s.kind, hole: s.hole })));

/** Parts in an SVG: cut paths whose box no other cut path's box contains (holes and slots sit inside their part). */
function partsInSvg(svg: string): number {
  const cut = svg.split('<g id="CUT')[1]?.split('</g>')[0] ?? '';
  const boxes = [...cut.matchAll(/<path d="([^"]+)"/g)].map((m) => {
    const nums = [...m[1].matchAll(/([ML])\s*(-?[\d.]+) (-?[\d.]+)|A[\d.]+ [\d.]+ 0 [01] [01] (-?[\d.]+) (-?[\d.]+)/g)].map((x) => (x[1] ? [Number(x[2]), Number(x[3])] : [Number(x[4]), Number(x[5])]));
    const xs = nums.map((p) => p[0]), ys = nums.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const inside = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => a !== b && a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.y0 >= b.y0 - 1e-6 && a.y1 <= b.y1 + 1e-6;
  return boxes.filter((a) => !boxes.some((b) => inside(a, b))).length;
}

test('the waffle: a box with a cylinder hole, grouped, sliced and exported', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 30_000 });

  // a box, and a cylinder hole through its middle, taller than it
  await S(page, async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    st.apply((d: any) => {
      addShape(d, primitiveShape('box', { x: 0, z: 0, w: 120, d: 120 }, 50));
      addShape(d, { ...primitiveShape('cylinder', { x: 0, z: 0, w: 50, d: 50 }, 80), hole: true });
    });
    st.select(null);
  });
  const made = await shapes(page);
  expect(made.map((s) => [s.kind, !!s.hole])).toEqual([
    ['box', false],
    ['cylinder', true],
  ]);

  // until it is grouped the hole cuts nothing, and the waffle's check says so
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-waffle').click();
  await expect(page.getByTestId('waffle-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('waffle-issue').first()).toContainText(/hole/i);

  // back to the shapes: both selected, then Ctrl+G
  await S(page, () => (window as any).__cutforge.store.getState().setSculpt({ stage: 'shape' }));
  await S(page, (ids: string[]) => (window as any).__cutforge.store.getState().select({ kind: 'shape', id: ids[1], ids }), made.map((s) => s.id));
  await page.keyboard.press('Control+g');
  expect((await shapes(page)).filter((s) => s.kind === 'group').length).toBe(1);

  // Slice it again: the shown waffle follows the shapes; nothing to fix
  await page.getByTestId('make-open').click();
  await page.getByTestId('make-waffle').click();
  await expect(page.getByTestId('waffle-card')).toBeVisible();
  await expect(page.getByTestId('waffle-ok')).toBeVisible();
  const expected = await page.evaluate(async () => {
    const m = await import('/src/waffle/pieces.ts' as string);
    return m.wafflePieces((window as any).__cutforge.store.getState().design).length;
  });
  expect(expected).toBeGreaterThanOrEqual(6);

  // W2: a slice turned by hand is recut on the spot, then stood straight again
  const first = await S(page, () => {
    const st = (window as any).__cutforge.store.getState();
    const id = st.design.waffle?.a?.slices?.[0]?.id ?? 'a1';
    st.select({ kind: 'slice', family: 'a', id });
    return id;
  });
  await expect(page.getByTestId('slice-card')).toBeVisible();
  await page.getByTestId('slice-tilt-field').fill('15');
  await page.getByTestId('slice-tilt-field').press('Enter');
  await expect
    .poll(() => S(page, (id: string) => (window as any).__cutforge.store.getState().design.waffle.a.slices.find((s: { id: string }) => s.id === id)?.tilt, first))
    .toBe(15);
  await page.getByTestId('slice-straighten').click();
  await expect(page.getByTestId('slice-straighten')).toHaveCount(0);
  await expect(page.getByTestId('waffle-ok')).toBeVisible();
  await S(page, () => (window as any).__cutforge.store.getState().select(null));

  // W2: ring windows keep every part whole and held; then solid again, so the parts counted below are the plain ones
  await page.getByTestId('slice-finish').getByRole('button').first().click();
  await page.getByTestId('windows-ring').click();
  await expect(page.getByTestId('waffle-ok')).toBeVisible();
  await page.getByTestId('windows-none').click();

  // the steps view walks through every slice
  await page.getByTestId('steps-open').click();
  await expect(page.getByTestId('steps-count')).toContainText('1');
  await page.getByTestId('steps-next').click();
  await page.getByTestId('steps-close').click();

  // export SVG and count the parts in the file
  await page.getByTestId('open-export').click();
  if (!(await page.getByTestId('fmt-svg').isVisible())) await page.getByTestId('export-more').click();
  await page.getByTestId('fmt-svg').check();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-go').click()]);
  const svg = readFileSync((await dl.path())!, 'utf8');
  expect(svg).toContain('ENGRAVE');
  expect(partsInSvg(svg)).toBe(expected);

  // the design reopens from its autosave as the same waffle
  await expect.poll(() => S(page, () => (window as any).__cutforge.store.getState().saveState), { timeout: 10_000 }).toBe('saved');
  await page.reload();
  await expect.poll(async () => (await shapes(page)).map((s) => s.kind).sort().join(','), { timeout: 10_000 }).toBe('box,cylinder,group');
  expect(await S(page, () => (window as any).__cutforge.store.getState().design.outcome)).toBe('waffle');
  expect(errors).toEqual([]);
});
