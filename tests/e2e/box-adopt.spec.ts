// Walls added one by one all around a board (the owner, 6 December 2026: "make boxes that their walls are joined one by
// one recognised"): the last one makes them one box, as *Add walls all around* would have, and the note beside the
// ready badge says so. *Show the box* selects its base (whose card has the box's height, joints and lid); *Keep as
// separate boards* takes the box away again as one undo step, the boards staying as they are.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const st = (page: Page) =>
  S<any>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    return JSON.parse(JSON.stringify({ n: s.design.order.length, past: s.past.length, sel: s.selection, design: s.design, note: s.editNote }));
  });

async function start(page: Page, mat: string, lang: 'en' | 'he') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
}

async function firstBoard(page: Page): Promise<string> {
  await page.getByTestId('first-board-exact').click();
  await page.getByTestId('first-w').fill('120');
  await page.getByTestId('first-h').fill('85');
  await page.getByTestId('first-board-add').click();
  return (await st(page)).sel.id;
}

/** A 35 mm wall on one of the board's edges, chosen on the stage. */
async function wallOn(page: Page, base: string, edge: string) {
  await S(page, (id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), base);
  await page.getByTestId('add-from-edge').click();
  await page.getByTestId(`edge-tag-${edge}`).click();
  await page.getByTestId('grow-height').fill('35');
  await page.getByTestId('grow-height').press('Tab');
  await page.getByTestId('grow-go').click();
}

for (const lang of ['en', 'he'] as const)
  test(`four walls added one by one on card are one box; Keep as separate boards takes it away (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, 'card-0.5', lang);
    const base = await firstBoard(page);
    for (const e of ['e0', 'e1', 'e2']) await wallOn(page, base, e);
    // three walls are not a box yet
    let s = await st(page);
    expect(Object.keys(s.design.trays ?? {})).toEqual([]);
    await wallOn(page, base, 'e3');
    const note = page.getByTestId('edit-note');
    await expect(note).toHaveAttribute('data-kind', 'boxed');
    s = await st(page);
    const trays = Object.values(s.design.trays ?? {}) as { baseId: string; height: number }[];
    expect(trays.map((t) => t.baseId)).toEqual([base]);
    expect(trays[0].height).toBeCloseTo(35.5, 6);
    // the walls kept their height
    for (const id of s.design.order.filter((x: string) => x !== base)) expect(s.design.panels[id].h).toBeCloseTo(35, 6);
    if (lang === 'en') {
      await expect(note).toContainText('are now one box');
      await expect(page.getByTestId('edit-unbox')).toHaveText('Keep as separate boards');
    } else await expect(page.getByTestId('edit-unbox')).toHaveText('השאירו כלוחות נפרדים');
    await page.screenshot({ path: test.info().outputPath(`boxed-${lang}.png`) });
    // Show the box: its base, whose card has the box's settings
    await page.getByTestId('edit-show-box').click();
    s = await st(page);
    expect(s.sel).toEqual({ kind: 'panel', id: base });
    // Keep as separate boards: one undo step, the boards as they were
    const past = s.past;
    await page.getByTestId('edit-unbox').click();
    await expect(note).toHaveCount(0);
    s = await st(page);
    expect(Object.keys(s.design.trays ?? {})).toEqual([]);
    expect(s.past).toBe(past + 1);
    expect(s.n).toBe(5);
    // and the next edit leaves them separate
    await S(page, (id) => (window as any).__cutforge.store.getState().apply((d: any) => void (d.panels[id].name = 'floor')), base);
    s = await st(page);
    expect(Object.keys(s.design.trays ?? {})).toEqual([]);
    expect(errors).toEqual([]);
  });
