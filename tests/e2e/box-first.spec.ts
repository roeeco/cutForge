// CASCADING_WORKSHOP_PLAN.md: a click selects the box, the next one the wall; the box's card and a wall's; a mission
// started from the welcome screen, made to fit and ready to cut without opening anything deeper.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const sel = (page: Page) => S<any>(page, () => (window as any).__cutforge.store.getState().selection);
const boards = (page: Page) => S<number>(page, () => (window as any).__cutforge.store.getState().design.order.length);
/** The screen point of a board's face: its middle, or `along` its width. */
const at = (page: Page, id: string, along = 0.5) => S<{ x: number; y: number }>(page, ([k, u]: [string, number]) => {
  const cf = (window as any).__cutforge, p = cf.store.getState().design.panels[k];
  return cf.project(k, p.w * u, p.h / 2);
}, [id, along]);
const click = async (page: Page, id: string, along?: number) => {
  const q = await at(page, id, along);
  await page.mouse.click(q.x, q.y);
};

async function box(page: Page, material = 'ply-3') {
  await page.goto('/');
  await pickMaterial(page, material);
  await page.getByTestId('start-go').click();
  const o = await S<{ base: string; walls: string[] }>(page, () => {
    const cf = (window as any).__cutforge;
    let base = '';
    cf.store.getState().apply((d: any) => {
      base = cf.ops.addRootPanel(d, -80, 55, 160, 110);
      cf.ops.addTray(d, base, 60);
    });
    cf.store.getState().select(null);
    const d = cf.store.getState().design;
    return { base, walls: (Object.values(d.connections) as any[]).filter((c) => c.grown && c.a.panelId === base).map((c) => c.b.panelId) };
  });
  // from the front and the right, a little above
  await S(page, () => (window as any).__cutforge.setCamera([260, 240, 420], [0, 20, 0]));
  await settle(page);
  return o;
}

for (const material of ['ply-3', 'corr-4', 'card-0.5'])
  test(`the box first, then its wall, and back with Esc (${material})`, async ({ page }) => {
    const { base, walls } = await box(page, material);
    const front = walls[0], right = walls[1];
    await click(page, front);
    expect(await sel(page)).toEqual({ kind: 'panel', id: base });
    await expect(page.getByTestId('box-title')).toBeVisible();
    // turning the view from a wall is not a click on it
    const q = await at(page, front);
    await page.mouse.move(q.x, q.y);
    await page.mouse.down();
    await page.mouse.move(q.x + 60, q.y, { steps: 5 });
    await page.mouse.up();
    expect(await sel(page)).toEqual({ kind: 'panel', id: base });
    await S(page, () => (window as any).__cutforge.setCamera([260, 240, 420], [0, 20, 0]));
    await settle(page);

    await click(page, front);
    expect(await sel(page)).toMatchObject({ kind: 'panel', id: front });
    // one of the box's walls selected: another is a click away
    // (clear of the first one's arrows)
    await click(page, right, 0.75);
    expect(await sel(page)).toMatchObject({ kind: 'panel', id: right });
    await page.keyboard.press('Escape');
    expect(await sel(page)).toEqual({ kind: 'panel', id: base });
    await page.keyboard.press('Escape');
    expect(await sel(page)).toBeNull();

    // the card's first line goes back to the box
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), front);
    await page.getByTestId('box-link').click();
    expect(await sel(page)).toEqual({ kind: 'panel', id: base });
  });

test('a whole box is dragged, copied and deleted as one, each one undo', async ({ page }) => {
  const { base, walls } = await box(page);
  await click(page, walls[0]);
  await page.keyboard.press('1');
  const o0 = await S<number[]>(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].frame.o, base);
  const q = await at(page, walls[0]);
  await page.mouse.move(q.x, q.y);
  await page.mouse.down();
  await page.mouse.move(q.x + 90, q.y + 20, { steps: 6 });
  await page.mouse.up();
  const o1 = await S<number[]>(page, (id: string) => (window as any).__cutforge.store.getState().design.panels[id].frame.o, base);
  expect(Math.abs(o1[0] - o0[0])).toBeGreaterThan(10);
  expect(await sel(page)).toEqual({ kind: 'panel', id: base });
  await page.getByTestId('duplicate-panel').click();
  expect(await boards(page)).toBe(10);
  await page.keyboard.press('Delete');
  expect(await boards(page)).toBe(5);
  await page.keyboard.press('Control+z');
  expect(await boards(page)).toBe(10);
});

test('two layers: every section of a box’s and a wall’s card is closed, and holds no closed section', async ({ page }) => {
  const { base, walls } = await box(page);
  for (const [id, heads] of [[base, ['lid-section', 'spaces-section', 'inside-section', 'tray-card', 'base-connect-section']], [walls[0], ['joints-section', 'angles-section', 'base-connect-section', 'prints-section', 'base-surface-section']]] as const) {
    await S(page, (k: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: k }), id);
    for (const h of heads) {
      const s = page.getByTestId(h);
      await expect(s).toHaveAttribute('data-open', 'false');
      const head = s.locator('.section-head').first();
      await head.click();
      await expect(s).toHaveAttribute('data-open', 'true');
      await expect(s.locator('[data-open=false]')).toHaveCount(0);
      await head.click();
    }
  }
});

for (const lang of ['en', 'he'] as const)
  test(`the pencil box: made to fit, ready to cut (${lang})`, async ({ page }) => {
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('lang-toggle-dialog').click();
    // *Follow a mission* is hidden (MISSIONS_OFFERED, src/easy/offered.ts): its pencil box is started as its card did
    await expect(page.getByTestId('start-ways-main')).toBeVisible();
    await expect(page.getByTestId('start-missions')).toHaveCount(0);
    await expect(page.getByTestId('start-shapes-missions')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('welcome.png'), fullPage: true });
    await page.evaluate(async () => {
      const { startWay } = await import('/src/ui/startWay.ts' as string);
      startWay('mission:pencil-box', (window as any).__cutforge.store.getState().design.material, { id: 'box', params: {} });
    });
    // its box is selected, and says that the pencils do not fit
    await expect(page.getByTestId('box-title')).toBeVisible();
    await expect(page.getByTestId('inside-warn')).toBeVisible();
    await page.getByTestId('inside-head').click();
    await page.getByTestId('inside-make-fit').click();
    await expect(page.getByTestId('inside-warn')).toHaveCount(0);
    // a design from a mission opens as any other: no goals on the stage
    await expect(page.getByTestId('mission-panel')).toHaveCount(0);
    // one more space
    const n = await boards(page);
    await page.getByTestId('spaces-head').click();
    await page.getByTestId('spaces-frontToBack').click();
    expect(await boards(page)).toBe(n + 1);
    // every tool has its word, and the Compact switch
    await expect(page.locator('.rail .rail-word')).toHaveCount(8);
  });
