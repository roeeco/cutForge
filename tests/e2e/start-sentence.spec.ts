// Milestone 98 (SENTENCE_BUILDER_PLAN.md S5): the welcome screen's step 2 is Blank design or the sentence.
import { test, expect, type Page } from '@playwright/test';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const MATS = ['card-0.5', 'corr-1.6', 'corr-4', 'ply-3'];
/** The welcome screen in a browser with no saved design (a design started before would open instead). */
async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
}

test('Blank design still gives an empty design in each material', async ({ page }) => {
  for (const m of MATS) {
    await fresh(page);
    await page.getByTestId(`mat-${m}`).click();
    await page.getByTestId('start-go').click();
    const d = await design(page);
    expect(d.material.id).toBe(m);
    expect(d.order).toEqual([]);
  }
});

// The Workshop brief, milestone 1 (5 December 2026): Start blank opens an empty board workspace on the 3D stage, with
// the Select tool and the first board's card, from a fresh launch, from the cut plan with a tool in use, and from a
// Shapes design; the design open before is kept and opens again
test('Start blank opens the 3D stage with the first board’s card from any starting view, and keeps the design before', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const S = <T,>(fn: () => T) => page.evaluate(fn) as Promise<T>;
  const state = () => S(() => { const s = (window as any).__cutforge.store.getState(); return { view: s.view, tool: s.tool, kind: s.design.kind ?? null, boards: s.design.order.length, ghost: !!s.panelGhost, sel: s.selection, name: s.design.name }; });
  const blank = async () => {
    await expect(page.getByTestId('view3d')).toBeVisible();
    await expect(page.getByTestId('first-board')).toBeVisible();
    await expect(page.getByTestId('first-board-draw')).toHaveText('Draw your first board');
    await expect(page.getByTestId('first-board')).toContainText('Drag on the grid to set the size');
    expect(await state()).toMatchObject({ view: '3d', tool: 'select', kind: null, boards: 0, ghost: false, sel: null });
  };
  // a fresh launch, in card: the material shows in the top bar's material control and on the card
  await fresh(page);
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('start-go').click();
  await blank();
  await expect(page.getByTestId('material-pill')).toContainText('Thick paper / card');
  await expect(page.getByTestId('first-board-material')).toContainText('Thick paper / card');
  // a board, named, then the cut plan with the Board tool's Standing set and a shape tool in use
  await S(() => {
    const cf = (window as any).__cutforge;
    const st = cf.store.getState();
    st.apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -50, 30, 100, 60);
      d.name = 'Before blank';
      return b;
    });
    st.setBoardPose('standing');
  });
  // the autosave keeps it
  await expect.poll(() => S(() => (window as any).__cutforge.store.getState().saveState)).toBe('saved');
  await page.getByTestId('view-2d').click();
  await S(() => (window as any).__cutforge.store.getState().setTool('rect'));
  await page.getByTestId('project-menu').click();
  await page.getByTestId('new-design').click();
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await blank();
  await expect(page.getByTestId('material-pill')).toContainText('Plywood 3 mm');
  // *Draw your first board* draws a flat board, though Standing was chosen before
  await page.getByTestId('first-board-draw').click();
  expect(await S(() => { const s = (window as any).__cutforge.store.getState(); return [s.tool, s.panelPose, s.shapeBoard, s.shapeFoot]; })).toEqual(['panel', 'flat', true, 'rect']);
  await expect(page.getByTestId('first-board-bar')).toHaveAttribute('data-stage', 'drawing');
  // a Shapes design behind the welcome screen: Start blank is a design of boards
  await page.getByTestId('project-menu').click();
  await page.getByTestId('new-design').click();
  await page.getByTestId('tpl-shapes').click();
  expect((await state()).kind).toBe('waffle');
  await expect(page.getByTestId('first-board')).toHaveCount(0);
  await page.getByTestId('project-menu').click();
  await page.getByTestId('new-design').click();
  await page.getByTestId('start-go').click();
  await blank();
  // the design before is kept, and opens again with its board
  await page.getByTestId('project-menu').click();
  await page.getByTestId('menu-designs').click();
  const card = page.locator('.lib-card', { hasText: 'Before blank' });
  await expect(card).toHaveCount(1);
  await card.locator('[data-testid^="lib-open-"]').click();
  await expect.poll(async () => (await state()).name).toBe('Before blank');
  expect((await state()).boards).toBe(1);
  await expect(page.getByTestId('first-board')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ONE_FRAME_PLAN.md U1, T1: Build from shapes opened on an empty Cut plan when the design before it was left there. It
// opens its workbench on the 3D stage with the Select tool, as Start blank opens the boards' stage.
test('Build from shapes opens the workbench on the 3D stage with Select, from the cut plan with a tool in use', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const state = () => page.evaluate(() => { const s = (window as any).__cutforge.store.getState(); return { view: s.view, tool: s.tool, kind: s.design.kind ?? null, sel: s.selection }; });
  await fresh(page);
  await page.getByTestId('mat-ply-3').click();
  await page.getByTestId('start-go').click();
  await page.evaluate(() => {
    const cf = (window as any).__cutforge;
    cf.store.getState().apply((d: any) => cf.ops.addRootPanel(d, -50, 30, 100, 60));
  });
  await page.getByTestId('view-2d').click();
  await page.evaluate(() => (window as any).__cutforge.store.getState().setTool('rect'));
  await page.getByTestId('project-menu').click();
  await page.getByTestId('new-design').click();
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-view')).toBeVisible();
  expect(await state()).toMatchObject({ view: '3d', tool: 'select', kind: 'waffle', sel: null });
  await expect(page.getByTestId('stage-shape')).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

// milestone 185: one test per board (about seventy structures since milestones 171–184, each started on a fresh page)
for (const m of MATS)
test(`every structure the sentence lists starts, in every material that lists it (${m})`, async ({ page }) => {
  test.setTimeout(1_200_000);
  {
    await fresh(page);
    await page.getByTestId(`mat-${m}`).click();
    // the sentence checks its words again for the material first (a click while it does was lost, under load)
    await expect(page.getByTestId('sen-out')).not.toHaveText(/Checking/, { timeout: 15_000 });
    await page.getByTestId('sen-structure').click();
    await expect(page.getByTestId('sen-structure-list').locator('[role=option]').nth(1)).toBeVisible();
    const ids = await page.getByTestId('sen-structure-list').locator('[role=option]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('sen-structure-opt-', '')));
    await page.keyboard.press('Escape');
    expect(ids.length).toBeGreaterThan(1);
    if (m === 'ply-3') expect(ids).not.toContain('carton');
    for (const id of ids) {
      await fresh(page);
      await page.getByTestId(`mat-${m}`).click();
      await page.getByTestId('sen-structure').click();
      await page.getByTestId(`sen-structure-opt-${id}`).click();
      // a named style (milestone C1) is a structure with some of its words set
      const want = await page.getByTestId('sentence').getAttribute('data-structure');
      if (!id.startsWith('style:')) expect(want).toBe(id);
      await page.getByTestId('start-sentence').click();
      const d = await design(page);
      expect(d.template?.id, `${id} on ${m}`).toBe(want);
      expect(d.material.id).toBe(m);
      expect(await page.evaluate(() => (window as any).__cutforge.issues().filter((k: string) => k !== 'val.split')), `${id} on ${m}`).toEqual([]);
    }
  }
});

test('a change of material after the sentence is filled in keeps what it can and notes the rest', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('mat-card-0.5').click();
  await page.getByTestId('sen-structure').click();
  // milestone 146: on card a carton at its own words is the snap-lock style, listed once under that name
  await expect(page.getByTestId('sen-structure-opt-carton')).toHaveCount(0);
  await page.getByTestId('sen-structure-opt-style:tuckSnap').click();
  await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'carton');
  await page.getByTestId('sen-width').fill('90');
  await page.getByTestId('sen-width').press('Enter');
  await expect(page.getByTestId('sen-width')).toHaveValue('90');
  await page.getByTestId('mat-ply-3').click();
  await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'box');
  await expect(page.getByTestId('sen-width')).toHaveValue('90');
  await expect(page.getByTestId('sen-clause-lid')).toBeVisible();
  await expect(page.getByTestId('sen-note')).toBeVisible();
  await page.getByTestId('start-sentence').click();
  const d = await design(page);
  expect(d.template.id).toBe('box');
  expect(d.template.params.lid).toBe('liftoff');
});
