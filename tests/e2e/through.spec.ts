// Milestone 12: through-cuts drawn on the stage, with the live "Cuts N panels" preview.
import { shapeTool, opPick, pickMaterial } from './util';
import { test, expect, type Page } from '@playwright/test';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const state = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState())));
const panelPt = (page: Page, id: string, x: number, y: number, top = true) => S<{ x: number; y: number }>(page, ([i, a, b, tp]: [string, number, number, boolean]) => (window as any).__cutforge.project(i, a, b, tp), [id, x, y, top]);

async function start(page: Page) {
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-go').click();
}

test('a through-cut chamfer: live count while drawing, every panel updates, linked selection', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
  const walls = await S<string[]>(page, () => {
    const cf = (window as any).__cutforge;
    let ws: string[] = [];
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -60, 40, 120, 80);
      ws = [0, 1, 2, 3].map((e: number) => cf.ops.growPanel(d, b, e, { height: 50, angle: 90, dir: 'up', kind: 'finger' }).panelId);
    });
    return ws;
  });
  const [front, , back, left] = walls;

  // Cut + Cut through, then a rectangle over the front wall's top-left corner
  await opPick(page, 'cut');
  await expect(page.getByTestId('op-through')).toBeVisible();
  await page.getByTestId('op-through').click();
  await expect(page.getByTestId('op-through')).toBeChecked();
  await shapeTool(page, 'rect');
  // the Shapes card stands over the stage's lower left: *Fit view* frames the design clear of it
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(300);
  const a = await panelPt(page, front, 12, 38, false), b = await panelPt(page, front, -6, 56, false);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  // before letting go: the panels it will cut are counted
  await expect(page.getByTestId('through-count')).toContainText('Cuts 2 panels');
  await page.mouse.up();
  let d = await design(page);
  const cut = d.panels[front].details[0];
  expect(cut.through).toBe(true);
  // the shape card says so too; the choice beside the tool is the drawn shape's while it waits for its ✓
  await expect(page.getByTestId('op-through')).toBeChecked();
  await expect(page.getByTestId('detail-through-count')).toHaveText('Cuts 2 panels');

  // the op row: Engrave hides the through toggle
  await opPick(page, 'engrave');
  await expect(page.getByTestId('op-through')).toHaveCount(0);
  expect((await design(page)).panels[front].details[0].op).toBe('engrave');
  await opPick(page, 'cut');
  if (!(await page.getByTestId('op-through').isChecked())) await page.getByTestId('op-through').click();
  expect((await design(page)).panels[front].details[0]).toMatchObject({ op: 'cut', through: true });
  // ✓ keeps the cut and goes back to Select (milestone 30)
  await page.getByTestId('ghost-ok').click();

  // linked selection: clicking where it cut the back wall selects the source shape
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  // under load the camera may still be settling: project the point again and retry the click until it lands
  await expect(async () => {
    // the middle of the notch it left (x 108-120, y 38-50): its top edge's pick band takes the strip just under it
    const onBack = await panelPt(page, back, 120 - 6, 43, false);
    await page.mouse.click(onBack.x, onBack.y);
    const sel = (await state(page)).selection;
    expect(sel?.kind === 'detail' ? sel.id : null).toBe(cut.id);
  }).toPass({ timeout: 10_000 });

  // switching it off restores the other panels
  await page.getByTestId('detail-through').uncheck();
  d = await design(page);
  expect(d.panels[front].details[0].through).toBeUndefined();
  await expect(page.getByTestId('through-count')).toHaveCount(0);
  expect(left).toBeTruthy();
  expect(errors).toEqual([]);
});

test('a through-hole in a base shows that it will slot the divider before commit', async ({ page }) => {
  await start(page);
  const [base, div] = await S<string[]>(page, () => {
    const cf = (window as any).__cutforge;
    let out: string[] = [];
    cf.store.getState().apply((d: any) => {
      const b = cf.ops.addRootPanel(d, -60, 40, 120, 80);
      // no front wall and a low divider, so the base under it can be seen from the default camera
      for (const e of [1, 2, 3]) cf.ops.growPanel(d, b, e, { height: 50, angle: 90, dir: 'up', kind: 'finger' });
      out = [b, cf.ops.addDivider(d, b, 3, 60, 12)];
    });
    return out;
  });
  await page.getByTestId('fit-view').click();
  await page.waitForTimeout(300);
  await opPick(page, 'cut');
  await page.getByTestId('op-through').click();
  await shapeTool(page, 'circle');
  // a circle across the divider (parallel to the left edge, 60 mm in)
  const a = await panelPt(page, base, 54, 20), b = await panelPt(page, base, 66, 32);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  expect((await design(page)).panels[base].details).toHaveLength(1);
  await expect(page.getByTestId('through-count')).toContainText('Cuts 1 panel');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const d = await design(page);
  expect(d.panels[base].details).toHaveLength(0);
  expect(div).toBeTruthy();
});

for (const lang of ['en', 'he'] as const)
  test(`the boards a through-cut goes through are listed, and one unticked is left whole (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await start(page);
    const [front, right, back, left, div] = await S<string[]>(page, (l: string) => {
      const cf = (window as any).__cutforge, st = cf.store.getState();
      st.setLang?.(l);
      let out: string[] = [];
      st.apply((d: any) => {
        const b = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        out = [0, 1, 2, 3].map((e: number) => cf.ops.growPanel(d, b, e, { height: 50, angle: 90, dir: 'up', kind: 'finger' }).panelId);
        out.push(cf.ops.addDivider(d, b, 0, 40, 40));
      });
      return out;
    }, lang);
    const cut = await S<string>(page, (f: string) => {
      const cf = (window as any).__cutforge;
      let id = '';
      cf.store.getState().apply((d: any) => void (id = cf.ops.addDetail(d, f, 'rect', 'cut', 60, 20, 24, 14)));
      cf.store.getState().select({ kind: 'detail', id, ids: [id] });
      return id;
    }, front);
    await expect(page.getByTestId('through-boards')).toHaveCount(0);
    await page.getByTestId('detail-through').check();
    const list = page.getByTestId('through-boards');
    await expect(list.getByRole('checkbox')).toHaveCount(2);
    await expect(page.getByTestId(`through-board-${div}`)).toBeChecked();
    await expect(page.getByTestId(`through-board-${back}`)).toBeChecked();
    // pointing at a row shows its board
    await page.getByTestId(`through-board-${div}`).hover();
    expect((await state(page)).hoverPart).toBe(div);
    await page.getByTestId('detail-through').hover();
    expect((await state(page)).hoverPart).toBeNull();
    // unticked: the divider is whole, still listed; the wall behind is cut
    await page.getByTestId(`through-board-${div}`).uncheck();
    expect((await design(page)).panels[front].details[0]).toMatchObject({ id: cut, through: true, spare: [div] });
    await expect(page.getByTestId(`through-board-${div}`)).not.toBeChecked();
    await expect(page.getByTestId('through-count')).toContainText(lang === 'he' ? 'לוח אחד' : 'Cuts 1 panel');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/through-${lang}.png` });
    // by keyboard too, and undone in one step
    await page.getByTestId(`through-board-${back}`).focus();
    await page.keyboard.press('Space');
    expect((await design(page)).panels[front].details[0].spare).toEqual([div, back]);
    await S(page, () => (window as any).__cutforge.store.getState().undo());
    expect((await design(page)).panels[front].details[0].spare).toEqual([div]);
    // switched off, the list goes, and what was left whole with it
    await page.getByTestId('detail-through').uncheck();
    await expect(list).toHaveCount(0);
    expect((await design(page)).panels[front].details[0].spare).toBeUndefined();
    expect([right, left]).toHaveLength(2);
    expect(errors).toEqual([]);
  });
