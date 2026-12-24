// The Workshop brief, milestone 2 (5 December 2026): *Add from an edge* and *Add walls all around* beside a board's
// title; the edge chooser (a list on the card, with the keyboard, and tags on the stage); the Grow preview's summary
// (where from, what and how big, how it joins), its closing choices, and the same ✓ on the card and on the stage.
// A preview makes no history; ✓ is one undo step.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const st = (page: Page) =>
  S<any>(page, () => {
    const s = (window as any).__cutforge.store.getState();
    return JSON.parse(JSON.stringify({ n: s.design.order.length, past: s.past.length, sel: s.selection, pick: s.edgePick, extrude: s.extrude, design: s.design }));
  });

async function start(page: Page, mat: string, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
}

/** The first board, 120 × 85 mm, typed (milestone 1): selected, its card showing. */
async function firstBoard(page: Page): Promise<string> {
  await page.getByTestId('first-board-exact').click();
  await page.getByTestId('first-w').fill('120');
  await page.getByTestId('first-h').fill('85');
  await page.getByTestId('first-board-add').click();
  const s = await st(page);
  expect(s.sel?.kind).toBe('panel');
  return s.sel.id;
}

/** The pieces on the cut plan. */
async function sheetPieces(page: Page): Promise<number> {
  await page.getByTestId('view-2d').click();
  await page.getByTestId('plan-mode-sheets').click();
  await expect(page.locator('[data-piece]').first()).toBeVisible();
  const n = await page.locator('[data-piece]').count();
  await page.getByTestId('view-3d').click();
  return n;
}

for (const lang of ['en', 'he'] as const) {
  test(`one wall in plywood, chosen with the keyboard from the card's edge list (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page, 'ply-3', lang);
    const base = await firstBoard(page);
    // beside the title and sizes: the two ways to add boards from this one
    await expect(page.getByTestId('add-from-edge')).toBeVisible();
    await expect(page.getByTestId('extrude')).toBeVisible();
    await page.getByTestId('add-from-edge').click();
    await expect(page.getByTestId('edge-chooser')).toBeVisible();
    // the list takes focus; its rows and the stage's tags name the four edges
    await expect(page.getByTestId('edge-choice-e0')).toBeFocused();
    for (const e of ['e0', 'e1', 'e2', 'e3']) await expect(page.getByTestId(`edge-tag-${e}`)).toBeVisible();
    if (lang === 'en') {
      await expect(page.getByTestId('edge-choice-e2')).toHaveText('back edge');
      await expect(page.locator('.view-hint')).toContainText('Choose an edge to add a board');
    }
    // arrows move along the list, lighting the edge on the stage
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('edge-choice-e1')).toBeFocused();
    expect((await st(page)).pick).toEqual({ panelId: base, focus: 'e1' });
    await expect(page.getByTestId('edge-tag-e1')).toHaveClass(/lit/);
    // Esc: back to the board, still selected, focus on Add from an edge
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('edge-chooser')).toHaveCount(0);
    let s = await st(page);
    expect(s.pick).toBeNull();
    expect(s.sel).toEqual({ kind: 'panel', id: base });
    await expect(page.getByTestId('add-from-edge')).toBeFocused();
    // again, and Enter on the front edge: the Grow preview, focus on its size; nothing made yet
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('edge-choice-e0')).toBeFocused();
    await page.keyboard.press('Enter');
    s = await st(page);
    expect(s.sel).toEqual({ kind: 'edge', panelId: base, edge: 'e0' });
    expect(s.n).toBe(1);
    const past = s.past;
    await expect(page.getByTestId('grow-height')).toBeFocused();
    await page.getByTestId('grow-height').fill('35');
    await page.getByTestId('grow-height').press('Tab');
    // what ✓ makes, before it is pressed: from where, a 35 mm wall, a separate piece with a finger joint
    const summary = page.getByTestId('grow-summary');
    await expect(summary).toHaveAttribute('data-result', 'wall');
    await expect(summary).toHaveAttribute('data-join', 'finger');
    if (lang === 'en') {
      await expect(page.getByTestId('grow-source')).toContainText('Base · front edge');
      await expect(page.getByTestId('grow-result')).toHaveText('35 mm wall');
      await expect(page.getByTestId('grow-join')).toContainText('Separate piece with a finger joint');
      await expect(page.locator('.field', { has: page.getByTestId('grow-height') })).toContainText('Height');
      await expect(page.getByTestId('grow-card-go')).toHaveText('Add wall');
      await expect(page.getByTestId('grow-go')).toHaveText('Add wall');
    } else {
      await expect(page.getByTestId('grow-card-go')).toHaveText('הוספת קיר');
      await expect(page.getByTestId('grow-result')).toContainText('35');
    }
    expect((await st(page)).past).toBe(past);
    // the card's ✓: one undo step, the new wall selected; it cuts as its own piece
    await page.getByTestId('grow-card-go').click();
    s = await st(page);
    expect(s.past).toBe(past + 1);
    expect(s.n).toBe(2);
    expect(s.design.panels[s.sel.id].h).toBe(35);
    expect(await sheetPieces(page)).toBe(2);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await st(page)).n).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('one wall in card, chosen on the stage: one piece with a fold, and the stage ✓ does what the card says', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'card-0.5');
  const base = await firstBoard(page);
  await page.getByTestId('add-from-edge').click();
  await page.getByTestId('edge-tag-e2').click();
  let s = await st(page);
  expect(s.sel).toEqual({ kind: 'edge', panelId: base, edge: 'e2' });
  expect(s.pick).toBeNull();
  await page.getByTestId('grow-height').fill('35');
  await page.getByTestId('grow-height').press('Tab');
  await expect(page.getByTestId('grow-summary')).toHaveAttribute('data-join', 'fold');
  await expect(page.getByTestId('grow-join')).toContainText('One piece with a fold');
  await expect(page.getByTestId('grow-source')).toContainText('back edge');
  const past = s.past;
  await page.getByTestId('grow-go').click();
  s = await st(page);
  expect(s.past).toBe(past + 1);
  expect(s.n).toBe(2);
  // folded: the board and the wall are one cut piece
  expect(await sheetPieces(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('walls all around, then a lid from the back wall: the summary and the buttons say what each makes; cancel leaves nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'ply-3');
  const base = await firstBoard(page);
  let s = await st(page);
  const before = JSON.stringify(s.design);
  const past = s.past;
  // Add walls all around: the count, height and joints, before Add walls; Cancel leaves the design as it was
  await page.getByTestId('extrude').click();
  await expect(page.getByTestId('extrude-summary')).toContainText('4 walls, the box 40 mm high outside');
  await expect(page.getByTestId('extrude-card-go')).toHaveText('Add walls');
  await expect(page.getByTestId('extrude-go')).toHaveText('Add walls');
  await page.getByTestId('extrude-card-cancel').click();
  s = await st(page);
  expect(s.extrude).toBeNull();
  expect(JSON.stringify(s.design)).toBe(before);
  expect(s.past).toBe(past);
  await page.getByTestId('extrude').click();
  await page.getByTestId('extrude-card-go').click();
  s = await st(page);
  expect(s.n).toBe(5);
  expect(s.past).toBe(past + 1);
  expect(s.sel).toEqual({ kind: 'panel', id: base });
  // the back wall: Add from an edge, its top edge
  const back = Object.values<any>(s.design.connections).find((c) => c.grown && c.a.panelId === base && c.a.edge === 'e2').b.panelId;
  await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), back);
  await page.getByTestId('add-from-edge').click();
  await expect(page.getByTestId('edge-choice-e2')).toHaveText('top edge');
  await page.getByTestId('edge-choice-e2').click();
  await page.getByTestId('grow-height').fill('85');
  await page.getByTestId('grow-height').press('Tab');
  // it reaches the front wall: a lid, its depth, the closing choices, and the buttons say Add lid
  const summary = page.getByTestId('grow-summary');
  await expect(summary).toHaveAttribute('data-result', 'lid');
  await expect(page.getByTestId('grow-result')).toHaveText('85 mm lid depth');
  await expect(page.locator('.field', { has: page.getByTestId('grow-height') })).toContainText('Depth');
  await expect(page.getByTestId('grow-closes')).toBeVisible();
  await expect(page.getByTestId('grow-card-go')).toHaveText('Add lid');
  await expect(page.getByTestId('grow-go')).toHaveText('Add lid');
  await page.getByTestId('grow-close-liftoff').click();
  await expect(summary).toHaveAttribute('data-join', 'liftoff');
  await expect(page.getByTestId('grow-join')).toContainText('A separate lid that lifts off');
  // Cancel: back to the wall, nothing made
  const mid = await st(page);
  await page.getByTestId('grow-card-cancel').click();
  s = await st(page);
  expect(s.sel).toEqual({ kind: 'panel', id: back });
  expect(JSON.stringify(s.design)).toBe(JSON.stringify(mid.design));
  expect(s.past).toBe(mid.past);
  // and again, through the stage's tag, then ✓: the box's lid, one undo step
  await page.getByTestId('add-from-edge').click();
  await page.getByTestId('edge-tag-e2').click();
  // ONE_FRAME_PLAN.md U1, T6: a grow starts no taller than its board (the wall is 40 mm), so the depth is typed again
  await expect(page.getByTestId('grow-height')).toHaveValue('40');
  await page.getByTestId('grow-height').fill('85');
  await page.getByTestId('grow-height').press('Tab');
  await expect(page.getByTestId('grow-card-go')).toHaveText('Add lid');
  await page.getByTestId('grow-card-go').click();
  s = await st(page);
  expect(s.past).toBe(mid.past + 1);
  expect(Object.values<any>(s.design.panels).some((p) => p.lidOf)).toBe(true);
  expect(errors).toEqual([]);
});
