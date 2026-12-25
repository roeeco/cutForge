// *Make it move* (src/ui/MotionUI.tsx, src/views/motionStage.tsx): a board turns on a pin or slides in a slot, chosen
// from pictures, tried by dragging it, and set by the handles on the stage. The pieces it needs are on the sheet.
import { test, expect, type Page } from '@playwright/test';
import { WORKSHOP_STATE, pickMaterial } from './util';

test.use({ storageState: WORKSHOP_STATE as any });

const S = <T,>(page: Page, fn: (arg: any) => T | Promise<T>, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const design = (page: Page) => S<any>(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const trial = (page: Page) => S<number>(page, () => (Object.values((window as any).__cutforge.store.getState().motionTrial)[0] as number) ?? 0);
const motion = async (page: Page) => Object.values((await design(page)).motions ?? {})[0] as any;

/** Loose boards on the floor (x, y, w, h), the last one selected. */
async function boards(page: Page, mat: string, sizes: number[][]): Promise<string[]> {
  await page.goto('/');
  await pickMaterial(page, mat);
  await page.getByTestId('start-go').click();
  return S<string[]>(page, async (sizes) => {
    const { addRootPanel, solve } = await import('/src/model/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    const ids: string[] = [];
    st.apply((d: any) => {
      for (const [x, y, w, h] of sizes) ids.push(addRootPanel(d, x, y, w, h));
      solve(d);
    });
    st.select({ kind: 'panel', id: ids[ids.length - 1] });
    return ids;
  }, sizes);
}

const at = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, ({ id, x, y }) => (window as any).__cutforge.project(id, x, y), { id, x, y });
const handle = (page: Page, testId: string) => S<{ x: number; y: number }>(page, (h) => (window as any).__cutforge.handleAt(h), testId);

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

/** It plays once through by itself when it is made: wait for that to end. */
const played = (page: Page) => expect(page.getByTestId('motion-play')).toHaveAttribute('aria-pressed', 'false', { timeout: 15000 });

test('turns: a picture makes it, it plays, the board is dragged to try it and the pin to move it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [base, wheel] = await boards(page, 'ply-3', [[0, 0, 120, 120], [160, 0, 70, 50]]);
  await expect(page.getByTestId('motion-kinds')).toBeVisible();
  await expect(page.getByTestId('motion-kinds').getByRole('radio')).toHaveCount(2);
  await page.getByTestId('motion-kind-spin').hover();
  await expect(page.getByTestId('joint-tip')).toBeVisible();
  // one other board: made at once
  await page.getByTestId('motion-kind-spin').click();
  await played(page);
  let d = await design(page);
  expect(d.order.filter((id: string) => d.panels[id].mechHelper)).toHaveLength(2);
  expect(await motion(page)).toMatchObject({ kind: 'spin', anchorId: base, moverId: wheel, at: { x: 60, y: 60 } });
  await expect(page.getByTestId('motion-kind-spin')).toHaveAttribute('aria-checked', 'true');

  // dragging the board tries it: the design stays
  const frame = JSON.stringify(d.panels[wheel].frame);
  await drag(page, await at(page, wheel, 62, 25), await at(page, wheel, 35, 48));
  expect(Math.abs(await trial(page))).toBeGreaterThan(40);
  expect(JSON.stringify((await design(page)).panels[wheel].frame)).toBe(frame);
  await page.getByTestId('motion-reset').click();
  expect(await trial(page)).toBe(0);

  // the pin's handle: through another place, and the boards stay
  await drag(page, await handle(page, 'motion-pin'), await at(page, wheel, 12, 25));
  const m = await motion(page);
  expect(m.moverAt.x).toBeCloseTo(12, 0);
  expect(m.at.x).toBeCloseTo(37, 0);
  d = await design(page);
  expect(d.panels[wheel].frame.o[0]).toBeCloseTo(JSON.parse(frame).o[0], 1);
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect((await motion(page)).at).toEqual({ x: 60, y: 60 });

  // the arrows move the board with its pin
  await page.keyboard.press('1');
  const g = await handle(page, 'motion-gizmo-pad');
  await drag(page, g, { x: g.x + 60, y: g.y });
  expect((await motion(page)).at.x).toBeGreaterThan(65);
  expect((await motion(page)).moverAt).toEqual({ x: 35, y: 25 });

  expect(await S<string>(page, () => (window as any).__cutforge.svg())).toContain('<svg');
  await page.getByTestId('motion-remove').click();
  expect(Object.keys((await design(page)).motions)).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('slides: which of several boards is clicked on the stage; its slot is set by its ends; it changes to turning', async ({ page }) => {
  const [a, b, on] = await boards(page, 'card-0.5', [[0, 0, 140, 70], [0, -100, 140, 70], [170, 0, 40, 40]]);
  await page.getByTestId('motion-kind-slide').click();
  await expect(page.getByTestId('motion-hosts')).toBeVisible();
  await expect(page.getByTestId(`motion-host-${a}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('motion-hosts')).toBeHidden();
  await page.getByTestId('motion-kind-slide').click();
  const p = await at(page, b, 30, 20);
  await page.mouse.click(p.x, p.y);
  await played(page);
  expect(await motion(page)).toMatchObject({ kind: 'slide', style: 'slot', anchorId: b, moverId: on, axis: { x: 1, y: 0 } });

  await drag(page, await at(page, on, 8, 32), await at(page, on, 33, 32));
  expect(await trial(page)).toBeGreaterThan(15);
  const was = (await motion(page)).travel;
  const end = await handle(page, 'motion-slot-1');
  await drag(page, end, { x: end.x - 40, y: end.y });
  const now = (await motion(page)).travel;
  expect(now[1]).toBeLessThan(was[1]);
  expect(now[0]).toBe(was[0]);

  await page.getByTestId('motion-length').fill('20');
  await page.keyboard.press('Enter');
  const len = (await motion(page)).travel;
  expect(len[1] - len[0]).toBeCloseTo(20, 1);
  await page.getByTestId('motion-fastener-self').click();
  expect(await motion(page)).toMatchObject({ fastener: 'self' });
  await page.getByTestId('motion-kind-spin').click();
  expect(await motion(page)).toMatchObject({ kind: 'spin', anchorId: b, moverId: on });
});

test('with no other board the pictures are greyed and say why; a hinge or a gear is not offered', async ({ page }) => {
  await boards(page, 'ply-3', [[0, 0, 120, 120]]);
  await page.getByTestId('motion-head').click();
  await expect(page.getByTestId('motion-why')).toBeVisible();
  await expect(page.getByTestId('motion-kind-spin')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('motion-kind-swing')).toHaveCount(0);
  await page.getByTestId('motion-kind-spin').click({ force: true });
  expect(await motion(page)).toBeUndefined();
});

test('Move, Turn and Size put a slider elsewhere, turn it with its slot and set how far it goes', async ({ page }) => {
  const [base, on] = await boards(page, 'card-0.5', [[0, 0, 200, 160], [230, 0, 60, 56]]);
  await page.getByTestId('motion-kind-slide').click();
  await played(page);
  const first = await motion(page);
  // lying on the other board is not a joint left open
  await expect(page.getByTestId('seams-pending')).toHaveCount(0);

  // Move: the board itself is dragged, and its slot comes along
  await page.keyboard.press('1');
  await expect(page.getByTestId('xform-mode')).toBeVisible();
  const from = await at(page, on, 14, 12), to = await at(page, on, 34, 32);
  await drag(page, from, to);
  const moved = await motion(page);
  expect(moved.origin.x - first.origin.x).toBeGreaterThan(12);
  expect(moved.origin.y - first.origin.y).toBeGreaterThan(12);
  expect(await trial(page)).toBe(0);
  await expect.poll(() => handle(page, 'motion-slot-1')).toBeNull();

  // Turn: the board and its slot go round together, to any angle
  await page.keyboard.press('2');
  await drag(page, await at(page, on, 48, 28), await at(page, on, 44, 42));
  const turned = await motion(page);
  expect(Math.abs(turned.axis.y)).toBeGreaterThan(0.3);
  expect(Math.abs(turned.axis.x)).toBeGreaterThan(0.3);
  const d = await design(page);
  const slot = d.panels[base].details.find((x: any) => x.id.endsWith(':slot'));
  expect(slot).toBeTruthy();

  // Size: the slot's ends
  await page.keyboard.press('3');
  const h0 = await handle(page, 'motion-slot-0'), h1 = await handle(page, 'motion-slot-1');
  await drag(page, h1, { x: h1.x + (h0.x - h1.x) * 0.2, y: h1.y + (h0.y - h1.y) * 0.2 });
  const sized = await motion(page);
  expect(sized.travel[1]).toBeLessThan(turned.travel[1]);
  expect(sized.travel[0]).toBe(turned.travel[0]);
  // one step back at a time
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect((await motion(page)).travel).toEqual(turned.travel);
  await S(page, () => (window as any).__cutforge.store.getState().undo());
  expect((await motion(page)).axis).toEqual(moved.axis);
});

test('Move and Turn put a board on a pin elsewhere', async ({ page }) => {
  const [, on] = await boards(page, 'ply-3', [[0, 0, 160, 140], [190, 0, 70, 40]]);
  await page.getByTestId('motion-kind-spin').click();
  await played(page);
  await page.keyboard.press('1');
  await drag(page, await at(page, on, 8, 8), await at(page, on, 30, 8));
  const moved = await motion(page);
  expect(moved.at.x).toBeGreaterThan(92);
  expect(moved.moverAt).toEqual({ x: 35, y: 20 });
  await page.keyboard.press('2');
  await drag(page, await at(page, on, 62, 20), await at(page, on, 50, 44));
  const angle = (await design(page)).panels[on].mate.angleDeg;
  expect(Math.abs(angle)).toBeGreaterThan(20);
  expect((await motion(page)).at).toEqual(moved.at);
  expect(await trial(page)).toBe(0);
});
