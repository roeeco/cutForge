import { expect, test, type Page } from '@playwright/test';
import { MISSIONS_OFFERED, OFFERED_LEVELS } from '../../src/easy/offered';

/**
 * This test, group or file is about a level the desktop may hide (Guided, Quick build: the owner, 21 December 2026).
 * It is skipped while the level is hidden, and runs again when `OFFERED_LEVELS` offers it.
 */
export function needsLevel(level: 'guided' | 'quick') {
  test.skip(!OFFERED_LEVELS.includes(level), `${level === 'guided' ? 'Guided' : 'Quick build'} is hidden (src/easy/offered.ts)`);
}

/** This test is about *Follow a mission*, which is hidden (the owner, 26 December 2026); it runs again when `MISSIONS_OFFERED` is true. */
export function needsMissions() {
  test.skip(!MISSIONS_OFFERED, 'Follow a mission is hidden (src/easy/offered.ts)');
}

/** Type an exact value into a numeric field and commit it (Enter), then check it took. */
export async function setNum(page: Page, testId: string, value: string) {
  const f = page.getByTestId(testId);
  await f.click();
  await f.press('ControlOrMeta+a');
  await f.pressSequentially(value);
  await expect(f).toHaveValue(value);
  await f.press('Enter');
  await expect(f).toHaveValue(String(Number(value)));
}

/** A browser that has used CutForge before: it opens in the Workshop (milestone 37), the grow card's More… and the settings card open (milestone 78). */
export const WORKSHOP_STATE = {
  cookies: [],
  origins: ['http://localhost:5199', 'http://localhost:5299', 'http://127.0.0.1:8787', 'http://localhost:8787'].map((origin) => ({ origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.viewPrefs', value: JSON.stringify({ mode: 'workshop', growMore: true, settingsOpen: true, edgesOpen: true, partMore: true }) }] })),
};

/** Open the Shapes tool (milestone 75) if its menu is not showing. */
export async function openShapes(page: Page) {
  if (!(await page.getByTestId('shape-feet').isVisible().catch(() => false))) await page.getByTestId('tool-shapes').click();
  await expect(page.getByTestId('shape-feet')).toBeVisible();
}

/** The Shapes tool with a footprint and the operator Board (what the Board, Round, Rounded and Polygon buttons were). */
export async function boardTool(page: Page, foot: 'rect' | 'rounded' | 'circle' | 'polygon' | 'regular', opts: { standing?: boolean } = {}) {
  await openShapes(page);
  await page.getByTestId(`foot-${foot}`).click();
  if ((await page.getByTestId('op-board').getAttribute('aria-checked')) !== 'true') await page.getByTestId('op-board').click();
  if (foot === 'rect') await page.getByTestId(opts.standing ? 'pose-standing' : 'pose-flat').click();
}

/**
 * The Board tool in one drag (milestone 42; milestone 75: the Shapes tool's
 * rectangle as a board, flat or standing), then drag from one screen point to
 * the other; release makes the board.
 */
export async function drawBoard(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, opts: { standing?: boolean; steps?: number } = {}) {
  await boardTool(page, 'rect', opts);
  await expect(page.getByTestId(opts.standing ? 'pose-standing' : 'pose-flat')).toHaveAttribute('aria-checked', 'true');
  const n = opts.steps ?? 8;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= n; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n);
  await page.mouse.up();
}

/** A shape that works on a board: the Shapes tool's footprint with an operator other than Board (cut, unless one was chosen). */
export async function shapeTool(page: Page, shape: 'rect' | 'roundrect' | 'circle') {
  await openShapes(page);
  await page.getByTestId(`foot-${shape === 'roundrect' ? 'rounded' : shape}`).click();
  const board = page.getByTestId('op-board');
  if ((await board.count()) && (await board.getAttribute('aria-checked')) === 'true') await page.getByTestId('op-cut').click();
}

/** The operation for new shapes: on the shape card, which shows while the Shapes tool is in use. */
export async function opPick(page: Page, op: 'add' | 'cut' | 'engrave' | 'score') {
  if (!(await page.getByTestId(`op-${op}`).isVisible())) await openShapes(page);
  await page.getByTestId(`op-${op}`).click();
}

/** A browser that chose Quick build (a new browser starts in the Workshop). */
export const QUICK_STATE = {
  cookies: [],
  origins: ['http://localhost:5199', 'http://localhost:5299', 'http://127.0.0.1:8787', 'http://localhost:8787'].map((origin) => ({ origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.viewPrefs', value: JSON.stringify({ mode: 'quick', settingsOpen: true, edgesOpen: true, partMore: true }) }] })),
};

/**
 * Wait until the 3D camera has stopped moving (after fit-view or setCamera): a projected point stays
 * put over a few frames. Clicks at projected points made before that can miss (BUGFIX_PLAN U4). On the shapes' stage it is
 * that stage's camera: the boards' own hook stays behind, on a camera that no longer moves.
 */
export async function settle(page: Page) {
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const cf = (window as any).__cutforge;
        const project = cf?.projectSculpt ?? cf?.projectWorld;
        if (!project) return resolve(false);
        const at = () => JSON.stringify(project(0, 0, 0));
        const first = at(), since = performance.now();
        let n = 0;
        const tick = () => {
          if (at() !== first) return resolve(false);
          if (++n >= 6 && performance.now() - since >= 150) return resolve(true);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    undefined,
    { polling: 50, timeout: 10_000 },
  );
}

/** Start a preset the welcome screen no longer lists (the organiser, milestone 98), as its card did. */
export async function startTemplate(page: Page, id: string, matId: string) {
  await page.evaluate(([i, m]) => (window as any).__cutforge.startTemplate(i, m), [id, matId]);
  await expect(page.getByTestId('material-dialog')).toHaveCount(0);
  await expect(page.getByTestId('view3d')).toBeVisible();
}

/** Answer the app's own dialog (milestone 143: it replaced the browser's confirm, alert and prompt): type `text` into a
 * prompt, then OK (or Cancel with `ok: false`). Returns the dialog's message. */
export async function answerDialog(page: import('@playwright/test').Page, o: { text?: string; ok?: boolean } = {}): Promise<string> {
  const dlg = page.getByTestId('app-dialog');
  await dlg.waitFor();
  const msg = (await dlg.locator('p').first().textContent()) ?? '';
  if (o.text !== undefined) await page.getByTestId('app-dialog-input').fill(o.text);
  await page.getByTestId(o.ok === false ? 'app-dialog-cancel' : 'app-dialog-ok').click();
  return msg;
}

/** Choose a level from the top bar (ONE_FRAME_PLAN.md U6): its three segments on a wide window, else its menu. */
export async function pickLevel(page: Page, mode: 'guided' | 'quick' | 'workshop') {
  const toggle = page.getByTestId('mode-toggle');
  if ((await toggle.getAttribute('data-kind')) === 'menu') await toggle.click();
  await page.getByTestId(`mode-${mode}`).click();
}

/** Open the export dialog's *More options* (ONE_FRAME_PLAN.md U10: format, kerf, sizes and names are folded there). */
export async function exportOptions(page: Page) {
  const more = page.getByTestId('export-more');
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
}

/** Open a section of the nothing-selected card (ONE_FRAME_PLAN.md U7: all but the template's sizes start folded). */
export async function openSettings(page: Page, k: 'joints' | 'material' | 'snapping' | 'template' | 'sizes') {
  const toggle = page.getByTestId('settings-toggle');
  if ((await toggle.count()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  const head = page.getByTestId(`settings-head-${k}`);
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
}

/**
 * Quick build's Details step tools (LEAN_LEVELS_PLAN.md): the rail's Hole and Text became the Details step's bar,
 * Rectangle · Rounded · Circle · Text · Sticker with Cut out · Engrave. Goes to Details when needed, then picks one.
 */
export async function quickShape(page: Page, tool: 'rect' | 'rounded' | 'circle' | 'text' | 'sticker') {
  // the face-on view shows Details' shapes whatever the step; the 3D view needs the Details step
  if (!(await page.getByTestId(`add-${tool}`).isVisible().catch(() => false))) await page.getByTestId('step-details').click();
  await page.getByTestId(`add-${tool}`).click();
}

/** Select a material from the Welcome screen material dropdown (opening it if closed). */
export async function pickMaterial(page: Page, id: string) {
  const opt = page.getByTestId(`mat-${id}`);
  if (!(await opt.isVisible().catch(() => false))) {
    await page.getByTestId('mat-dropdown-trigger').click();
    await expect(opt).toBeVisible();
  }
  await opt.click();
}

/**
 * Choose a word's option on the start screen's spec sheet (DESKTOP_SPEC_PLAN.md): its row opened (unless it is open
 * already, as a row is when *Add* has just put it on), then the option's card. `ids`: the settings card's `tp`.
 */
export async function chooseWord(page: Page, key: string, value: string, ids = 'sen') {
  const row = page.getByTestId(`${ids}-${key}`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  await page.getByTestId(`${ids}-${key}-opt-${value}`).click();
}

/** Open a folding section of a card by its header's test id (they start folded since 20 December 2026: *Walls*, *Lid*, a
 * divider's *Settings*…). One already open stays open. */
export async function unfold(page: Page, head: string) {
  const h = page.getByTestId(head);
  await expect(h).toBeVisible();
  if ((await h.getAttribute('aria-expanded')) !== 'true') await h.click();
  await expect(h).toHaveAttribute('aria-expanded', 'true');
}

/** Open a joint menu (`JointMenu.tsx`) if it is folded: `id` is its button's test id, each tile's is that and its kind. */
export async function openJointMenu(page: Page, id: string) {
  const b = page.getByTestId(id).first();
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}

/** Choose a joint kind from its menu. */
export async function pickJoint(page: Page, id: string, kind: string) {
  await openJointMenu(page, id);
  await page.getByTestId(`${id}-${kind}`).first().click();
}
