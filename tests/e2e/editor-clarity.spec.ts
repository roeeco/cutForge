// Permanent editor clarity, dock hit-test, tablet layout, P0 output protection, and Pop-up Book checks
// (EDITOR_CLARITY_PLAN.md §7).
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

async function hitCheck(page: Page, testId: string) {
  const el = page.getByTestId(testId);
  await expect(el).toBeVisible();
  const box = await el.boundingBox();
  expect(box, `${testId} boundingBox`).not.toBeNull();
  const b = box!;
  const points = [
    { x: b.x + b.width / 2, y: b.y + b.height / 2 },
    { x: b.x + Math.min(8, b.width * 0.2), y: b.y + b.height / 2 },
    { x: b.x + b.width - Math.min(8, b.width * 0.2), y: b.y + b.height / 2 },
  ];
  for (const pt of points) {
    const ok = await page.evaluate(
      ({ x, y, id }) => {
        const hit = document.elementFromPoint(x, y);
        const target = document.querySelector(`[data-testid="${id}"]`);
        return !!(hit && target && (hit === target || target.contains(hit)));
      },
      { ...pt, id: testId },
    );
    expect(ok, `${testId} hit at (${Math.round(pt.x)}, ${Math.round(pt.y)})`).toBe(true);
  }
}

for (const lang of ['en', 'he'] as const) {
  for (const width of [1024, 1152] as const) {
    test(`dock hit-tests and Make chooser at ${width}x768 (${lang})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 768 });
      await page.goto('/');
      await page.evaluate((l) => (window as any).__cutforge.store.getState().setLang(l), lang);
      await pickMaterial(page, 'card-0.5');
      await page.getByTestId('tpl-shapes').click();
      await expect(page.getByTestId('sculpt-view')).toBeVisible();

      // Add a box via the real UI so Make is enabled
      await page.getByTestId('first-shape-add').click();
      await page.getByTestId('shape-tile-box').click();
      await page.keyboard.press('Escape');

      await hitCheck(page, 'make-open');
      await page.getByTestId('make-open').click();
      await expect(page.getByTestId('make-chooser')).toBeVisible();

      for (const id of ['make-fold', 'make-boards', 'make-waffle', 'make-chooser-back']) {
        await hitCheck(page, id);
      }
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('make-chooser')).toHaveCount(0);
    });
  }
}

test('tablet 1024x768: TopBar never clips Download/More and mission never overlaps FirstShape', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await page.getByTestId('start-shapes-missions').click();
  await page.getByTestId('start-shapes-mission').click();
  await expect(page.getByTestId('sculpt-view')).toBeVisible();

  const dl = await page.getByTestId('open-export').boundingBox();
  const more = await page.getByTestId('top-more').boundingBox();
  expect(dl).not.toBeNull();
  expect(more).not.toBeNull();
  expect(dl!.x + dl!.width).toBeLessThanOrEqual(1024);
  expect(more!.x + more!.width).toBeLessThanOrEqual(1024);

  const mission = await page.getByTestId('shapes-mission-card').boundingBox();
  const first = await page.getByTestId('first-shape').boundingBox();
  if (mission && first) {
    const overlapX = Math.max(0, Math.min(mission.x + mission.width, first.x + first.width) - Math.max(mission.x, first.x));
    const overlapY = Math.max(0, Math.min(mission.y + mission.height, first.y + first.height) - Math.max(mission.y, first.y));
    expect(overlapX * overlapY, 'mission/first-shape overlap area').toBe(0);
  }
});

test('P0: unmade and stale Cut requests return to 3D MakeChooser instead of stale sheet', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-view')).toBeVisible();

  // Add box via the real UI and press Cut before making
  await page.getByTestId('first-shape-add').click();
  await page.getByTestId('shape-tile-box').click();
  await page.keyboard.press('Escape');
  await page.getByTestId('view-2d').click();
  await expect(page.getByTestId('make-chooser')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__cutforge.store.getState().view)).toBe('3d');
});

test('Workshop 1366x768: single Done button on Circle tool & clean Base/Wall cards', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => localStorage.removeItem('cutforge.viewPrefs'));
  await page.goto('/');
  await page.evaluate(() => (window as any).__cutforge.startTemplate('box', 'ply-3'));
  await expect(page.getByTestId('view3d')).toBeVisible();

  await page.evaluate(() => {
    const s = (window as any).__cutforge.store.getState();
    const base = Object.values(s.design.trays ?? {})[0] as any;
    s.select({ kind: 'panel', id: base.baseId });
  });
  await page.waitForTimeout(200);
  const metrics = await page.evaluate(() => {
    const el = document.querySelector('.card.inspector') as HTMLElement | null;
    return el ? { scrollH: el.scrollHeight, clientH: el.clientHeight } : null;
  });
  expect(metrics).not.toBeNull();
  expect(metrics!.scrollH / Math.max(1, metrics!.clientH)).toBeLessThanOrEqual(1.35);

  // Rail -> Circle: only one Done button
  await page.getByTestId('tool-shapes').click();
  await page.getByTestId('foot-circle').click();
  await expect(page.getByTestId('draw-tool-done')).toHaveCount(1);
  await expect(page.getByTestId('active-action-done')).toHaveCount(0);
});

test('Pop-up 1024x768: Layers footer dock sits cleanly outside scrolling body & V-Slot Mounting disclosure starts closed', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => {
    localStorage.setItem('cutforge.popup.book.v1', JSON.stringify({
      version: 3,
      title: 'Clarity test',
      mode: 'vslot',
      orientation: 'vertical',
      mechanisms: [],
      layers: [{
        id: 'picture',
        art: { id: 'sample:pine', name: 'Pine', w: 100, h: 100 },
        surface: 'vslot',
        x: 50,
        depth: 0,
        lift: 0,
        w: 34,
        h: 34,
      }],
    }));
  });
  await page.goto('/#/popup');
  await expect(page.getByTestId('popup-layers-toggle')).toBeVisible({ timeout: 10_000 });
  const pos = await page.evaluate(() => {
    const el = document.querySelector('.popup-layers-dock');
    return el ? getComputedStyle(el).position : null;
  });
  expect(pos).not.toBe('sticky');

  await page.getByTestId('popup-layers-toggle').click();
  await page.getByRole('button', { name: 'Pine', exact: true }).click();
  const mounting = page.getByTestId('popup-mounting-section');
  await expect(mounting).toBeVisible();
  await expect(mounting.locator('button.section-head')).toHaveAttribute('aria-expanded', 'false');
});

test('Build from shapes: Face Edit toggle underneath card gates face editing and highlights selected face', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByTestId('tpl-shapes').click();
  await expect(page.getByTestId('sculpt-loading')).toBeHidden({ timeout: 20_000 });
  const id: string = await page.evaluate(async () => {
    const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts' as string);
    const st = (window as any).__cutforge.store.getState();
    let sid = '';
    st.apply((d: any) => void (sid = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 70, d: 50 }, 50))));
    st.select({ kind: 'shape', id: sid, ids: [sid] });
    return sid;
  });
  await page.getByTestId('fit-view').click();
  await expect.poll(() => page.evaluate(() => typeof (window as any).__cutforge.projectSculpt)).toBe('function');
  await settle(page);

  // One job's handles at a time (WORKSHOP_CONTROLS_PLAN.md): 1 Move, 2 Turn, 3 Size, as the strip beside the rail says
  const shown = () => page.evaluate(() => {
    const h = (window as any).__cutforge.handleSculpt;
    return {
      pad: !!h('shape-gizmo-pad'),
      lift: !!h('shape-lift-y'),
      scaleTop: !!h('scale-top'),
      scaleX: !!h('scale-xx'),
      rotY: !!h('shape-gizmo-ring'),
    };
  });
  const none = { pad: false, lift: false, scaleTop: false, scaleX: false, rotY: false };
  for (const [key, job, on] of [['2', 'turn', { rotY: true }], ['3', 'size', { scaleTop: true, scaleX: true }], ['1', 'move', { pad: true, lift: true }]] as const) {
    await page.keyboard.press(key);
    await expect(page.getByTestId(`xform-${job}`)).toHaveAttribute('aria-checked', 'true');
    await expect.poll(shown).toEqual({ ...none, ...on });
  }

  // Toggle sits underneath the context card and starts OFF
  const modesBar = page.getByTestId('sculpt-card-modes');
  const toggleFaces = page.getByTestId('toggle-faces');
  await expect(modesBar).toBeVisible();
  await expect(toggleFaces).toHaveAttribute('aria-pressed', 'false');

  // Face edit is blocked while toggle is OFF
  const at = await page.evaluate(() => (window as any).__cutforge.projectSculpt(5, 50, 5));
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('face-card')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__cutforge.store.getState().sculpt.facePick ?? null)).toBeNull();

  // Turn on Face Edit mode -> banner visible, clicking top face selects & highlights it
  await toggleFaces.click();
  await expect(toggleFaces).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('face-pick-banner')).toBeVisible();
  await page.mouse.click(at.x, at.y);
  const faceCard = page.getByTestId('face-card');
  await expect(faceCard).toBeVisible();
  await expect(faceCard.locator('.face-sel-dot')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__cutforge.store.getState().sculpt.facePick?.key)).toBe(`${id}:top`);

  // Lid operation works and keeps Face Edit mode active
  await page.getByTestId('face-lid').click();
  await expect(faceCard).toHaveAttribute('data-lid', `${id}:-z`);
  await expect(toggleFaces).toHaveAttribute('aria-pressed', 'true');

  // First Escape closes FaceCard while keeping Face Edit mode ON; second Escape exits Face Edit mode
  await page.keyboard.press('Escape');
  await expect(faceCard).toHaveCount(0);
  await expect(toggleFaces).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(toggleFaces).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('face-pick-banner')).toHaveCount(0);
});
