// Visual overhaul: start screen, material drawer, stage widgets (angle dial,
// flip badge, in-place dimensions), seam pills and the fold slider.
import { pickJoint, answerDialog, setNum, startTemplate, pickMaterial } from './util';
import { test, expect, type Page } from '@playwright/test';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const state = (page: Page) => S(page, () => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState())));
const design = async (page: Page) => (await state(page)).design;

test('start screen, drawer, stage widgets, seam pills and folding', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');

  // start screen: material first, then a template drawn by the renderer
  await pickMaterial(page, 'corr-1.6');
  await expect(page.getByTestId('mat-dropdown-trigger')).toContainText('1.6');
  // the sentence's picture is the design on the editor's 3D stage; the organiser starts as its card did
  await expect(page.getByTestId('sen-picture').locator('canvas')).toBeVisible({ timeout: 15_000 });
  await startTemplate(page, 'organiser', 'corr-1.6');
  let d = await design(page);
  expect(d.material.id).toBe('corr-1.6');
  expect(d.template.id).toBe('organiser');

  // role names instead of numbers
  await S(page, () => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: 't:wall0' }));
  await expect(page.getByTestId('inspector-panel').locator('h3')).toHaveText('Front wall');

  // fold slider (view only): unfold flat and back; the model does not change
  await page.getByTestId('fold-play').click();
  await expect.poll(async () => (await state(page)).foldT).toBe(0);
  await expect(page.locator('.view-hint')).toContainText('unfolded');
  expect((await design(page)).panels['t:wall0']).toEqual(d.panels['t:wall0']);
  await page.getByTestId('fold-play').click();
  await expect.poll(async () => (await state(page)).foldT).toBe(1);

  // material & sheet drawer: the only place for calibration values
  await S(page, () => (window as any).__cutforge.store.getState().select(null));
  await expect(page.getByTestId('mat-kerf')).toHaveCount(0);
  await page.getByTestId('material-pill').click();
  await expect(page.getByTestId('material-drawer')).toBeVisible();
  await page.getByTestId('drawer-mat-ply-3').click();
  // the kerf: Default or Custom, a slider of ten stops committed when let go (18 December 2026)
  await page.getByTestId('drawer-calibration-head').click();
  await page.getByTestId('mat-kerf-custom').click();
  await page.getByTestId('mat-kerf-slider').fill('0.2');
  await page.getByTestId('mat-kerf-slider').press('Tab');
  // Esc leaves the number field Tab went to, then closes the drawer
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=material-drawer] input:focus')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('material-drawer')).toHaveCount(0);
  d = await design(page);
  expect(d.material.kind).toBe('plywood');
  expect(d.material.kerf).toBe(0.2);

  // in-place dimension on the selected panel
  await S(page, () => (window as any).__cutforge.store.getState().select({ kind: 'panel', id: 't:base' }));
  await page.getByTestId('dim-w').click();
  await page.getByTestId('dim-w-input').fill('200');
  await page.getByTestId('dim-w-input').press('Enter');
  // Workshop: the first change by hand of a template's design asks whether to keep it (23 November 2026)
  expect(await answerDialog(page)).toContain('Change this design by hand?');
  await expect.poll(async () => (await design(page)).panels['t:base'].w).toBe(200);

  // joints are hidden on the stage until turned on; a pill opens the joint's menu: its kinds, and all its settings in the card
  await expect(page.getByTestId('seam-pill-finger')).toHaveCount(0);
  await page.getByTestId('toggle-joints').click();
  // the joints view hides the move and grow handles
  await expect(page.getByTestId('dim-w')).toHaveCount(0);
  await page.getByTestId('seam-pill-finger').first().click();
  await expect(page.getByTestId('joint-menu')).toBeVisible();
  await expect(page.getByTestId('joint-kind-tabslot')).toBeVisible();
  await page.getByTestId('joint-more').click();
  await expect.poll(async () => (await state(page)).openJoint).toBeTruthy();
  await expect(page.getByTestId('conn-fingers')).toBeVisible();
  // change a joint from its label
  const fingers = Object.values((await design(page)).connections).filter((c: any) => c.kind === 'finger').length;
  await page.getByTestId('seam-pill-finger').first().click();
  await page.getByTestId('joint-kind-tabslot').click();
  await expect.poll(async () => Object.values((await design(page)).connections).filter((c: any) => c.kind === 'finger').length).toBeLessThan(fingers);
  await page.getByTestId('undo').click();
  await page.getByTestId('toggle-joints').click();

  // grow card: 360° hinge dial (ticks, arrow keys, typing), zones, ghost height label
  await S(page, () => (window as any).__cutforge.store.getState().select({ kind: 'edge', panelId: 't:wall0', edge: 2 }));
  await expect(page.getByTestId('edgebar')).toBeVisible();
  await page.getByTestId('grow-angle-60').click();
  expect((await state(page)).grow.angle).toBe(60);
  await page.getByTestId('grow-angle-60').press('ArrowDown');
  expect((await state(page)).grow.angle).toBe(55);
  // (it takes tabs and slots at this angle, which need no walls; held in their slots it does: 25 December 2026)
  await expect(page.getByTestId('lean-needs-walls')).toHaveCount(0);
  await pickJoint(page, 'grow-kind', 'lean');
  await expect(page.getByTestId('lean-needs-walls')).toBeVisible();
  await page.getByTestId('grow-angle-270').click();
  expect((await state(page)).grow.angle).toBe(270);
  await page.getByTestId('grow-angle-value').click();
  await page.getByTestId('grow-angle-input').fill('160');
  await page.getByTestId('grow-angle-input').press('Enter');
  expect((await state(page)).grow.angle).toBe(160);
  await expect(page.getByTestId('grow-angle-msg')).toContainText('only a glued edge');
  await expect(page.getByTestId('grow-go')).toBeEnabled();
  await page.getByTestId('grow-angle-0').click();
  await expect(page.getByTestId('grow-go')).toBeDisabled();
  await page.getByTestId('grow-angle-90').click();
  await page.getByTestId('ghost-dim-h').click();
  await page.getByTestId('ghost-dim-h-input').fill('75');
  await page.getByTestId('ghost-dim-h-input').press('Enter');
  expect((await state(page)).grow.height).toBe(75);

  // view settings: outlines and quality are per-browser preferences
  await page.getByTestId('open-view-settings').click();
  await page.getByTestId('pref-outlines').uncheck();
  await page.getByTestId('pref-quality-simple').click();
  const prefs = (await state(page)).viewPrefs;
  expect(prefs).toMatchObject({ outlines: false, quality: 'simple' });
  await expect(page.getByTestId('quality')).toHaveAttribute('data-quality', 'simple');

  // project menu holds the file actions
  await page.getByTestId('project-menu').click();
  await expect(page.getByTestId('save-project')).toBeVisible();
  await expect(page.getByTestId('open-teacher')).toBeVisible();
  await page.keyboard.press('Escape');

  expect(errors).toEqual([]);
});
