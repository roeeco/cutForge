// The Divider tool beyond the Board tool (the owner, 5 December 2026: "automatic parallel line snapping to other
// dividers, easy copy and paste and so on … explore what else"): a click splits a compartment and the tool stays;
// *Divide box…* over a box shows rows × columns before ✓; a divider's card makes its row N equal compartments and
// repeats it; Ctrl+D, Ctrl+C / Ctrl+V and the arrow keys work on a selected divider.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, unfold } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const onFace = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });
const dividers = (d: any, base: string) => (Object.values(d.panels) as any[]).filter((p) => p.divider && p.place?.host === base);
const past = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().past.length);

/** A 160 × 110 plywood tray, seen from above. */
async function tray(page: Page, lang: 'en' | 'he' = 'en'): Promise<string> {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
  const base = await S<string>(page, () => {
    const cf = (window as any).__cutforge;
    let b = '';
    cf.store.getState().apply((d: any) => {
      b = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, b, 45);
    });
    cf.store.getState().select(null);
    return b;
  });
  await S(page, () => (window as any).__cutforge.setCamera([0, 420, 1], [0, 0, 0]));
  await page.waitForTimeout(300);
  return base;
}

for (const lang of ['en', 'he'] as const)
  test(`a click splits a compartment and the tool stays; Divide box… makes rows × columns in one step (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const base = await tray(page, lang);
    await page.getByTestId('tool-divider').click();
    // over the box: the button to divide it all at once
    const p = await onFace(page, base, 40, 30);
    await page.mouse.move(p.x, p.y);
    await expect(page.getByTestId('divide-box')).toBeVisible();
    // a click: the box split across its length, in the middle; the Divider tool stays, the new divider selected
    let before = await past(page);
    await page.mouse.click(p.x, p.y);
    let d = await design(page);
    expect(dividers(d, base)).toHaveLength(1);
    expect(await past(page)).toBe(before + 1);
    const [a] = dividers(d, base);
    expect(a.divider.at.x).toBeCloseTo(80, 0);
    let s = await S<any>(page, () => {
      const st = (window as any).__cutforge.store.getState();
      return { tool: st.tool, sel: st.selection };
    });
    expect(s.tool).toBe('divider');
    expect(s.sel).toEqual({ kind: 'panel', id: a.id });
    // again in the left half (about 75 × 104): split across its depth now
    await page.mouse.click(p.x, p.y);
    d = await design(page);
    expect(dividers(d, base)).toHaveLength(2);
    // Divide box…: 2 × 2 to start, shown before ✓, replacing the two there
    await page.mouse.move(p.x, p.y);
    await page.getByTestId('divide-box').click();
    await expect(page.getByTestId('divide-bar')).toBeVisible();
    await expect(page.getByTestId('divide-rows')).toHaveText('2');
    await expect(page.getByTestId('divide-cols')).toHaveText('2');
    await expect(page.getByTestId('divide-replaces')).toBeVisible();
    if (lang === 'en') {
      await expect(page.getByTestId('divide-makes')).toHaveText('Compartments: 4');
      await expect(page.getByTestId('divide-replaces')).toHaveText('Replaces the 2 dividers there.');
    }
    await page.getByTestId('divide-cols-more').click();
    await expect(page.getByTestId('divide-cols')).toHaveText('3');
    if (lang === 'en') await expect(page.getByTestId('divide-makes')).toHaveText('Compartments: 6');
    // nothing made until ✓
    expect(dividers(await design(page), base)).toHaveLength(2);
    before = await past(page);
    await page.screenshot({ path: test.info().outputPath(`divide-${lang}.png`) });
    await page.getByTestId('divide-go').click();
    d = await design(page);
    expect(dividers(d, base)).toHaveLength(3);
    expect(await past(page)).toBe(before + 1);
    await expect(page.getByTestId('divide-bar')).toHaveCount(0);
    // Esc on an open Divide box closes it and keeps the tool
    await page.mouse.move(p.x, p.y);
    await page.getByTestId('divide-box').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('divide-bar')).toHaveCount(0);
    s = await S<any>(page, () => ({ tool: (window as any).__cutforge.store.getState().tool }));
    expect(s.tool).toBe('divider');
    expect(errors).toEqual([]);
  });

test("a divider's card and keys: N compartments in its row, Repeat, Ctrl+D, Ctrl+C / Ctrl+V, the arrows", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const base = await tray(page);
  const a = await S<string>(
    page,
    (b: string) => {
      const cf = (window as any).__cutforge;
      let id = '';
      cf.store.getState().apply((d: any) => void (id = cf.ops.addDividerLine(d, b, { x: 40, y: 10 }, { x: 40, y: 100 }, 35)));
      cf.store.getState().select({ kind: 'panel', id });
      return id;
    },
    base,
  );
  await expect(page.getByTestId('div-row-n')).toHaveText('2');
  await expect(page.getByTestId('div-row-less')).toBeDisabled();
  await page.getByTestId('div-row-more').click();
  await expect(page.getByTestId('div-row-n')).toHaveText('3');
  let d = await design(page);
  expect(dividers(d, base)).toHaveLength(2);
  await page.getByTestId('div-row-more').click();
  await expect(page.getByTestId('div-row-n')).toHaveText('4');
  await page.getByTestId('div-row-less').click();
  await expect(page.getByTestId('div-row-n')).toHaveText('3');
  expect(dividers(await design(page), base)).toHaveLength(2);
  // Repeat: a copy beside it, selected
  await unfold(page, 'divider-more-head');
  await page.getByTestId('div-repeat').click();
  d = await design(page);
  expect(dividers(d, base)).toHaveLength(3);
  // Ctrl+D on the copy, then Ctrl+C / Ctrl+V
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), a);
  await page.keyboard.press('Control+d');
  expect(dividers(await design(page), base)).toHaveLength(4);
  const sel = await S<any>(page, () => (window as any).__cutforge.store.getState().selection);
  expect(sel.id).not.toBe(a);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  expect(dividers(await design(page), base).length).toBeGreaterThanOrEqual(4);
  // the arrows move the selected divider across its row, 1 mm (Shift: 10 mm)
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), a);
  const x0 = (await design(page)).panels[a].divider.at.x;
  await page.keyboard.press('ArrowLeft');
  const x1 = (await design(page)).panels[a].divider.at.x;
  expect(Math.abs(x1 - x0)).toBeCloseTo(1, 3);
  await page.keyboard.press('Shift+ArrowRight');
  const x2 = (await design(page)).panels[a].divider.at.x;
  expect(Math.abs(x2 - x1)).toBeCloseTo(10, 3);
  // along it: nothing
  await page.keyboard.press('ArrowUp');
  expect((await design(page)).panels[a].divider.at.x).toBeCloseTo(x2, 6);
  await expect(page.getByTestId('div-keys')).toBeVisible();
  expect(errors).toEqual([]);
});
