// PACXIO_PORT_PLAN.md §3.3.1: the slotted boxes ported from pacxio, from the start sentence on 4 mm corrugated:
// overlapping flaps (FEFCO 0202) name the overlap shipping box, an open top on shipping flaps (0200) the open-top one.
import { test, expect, type Page } from '@playwright/test';

const design = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__cutforge.store.getState().design)));
const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
async function fresh(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('cutforge'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.evaluate((l) => (window as any).__cutforge.store.getState().setLang(l), lang);
  await page.goto('/');
  await expect(page.getByTestId('material-dialog')).toBeVisible();
}

/** A slotted box on 4 mm corrugated, from the sentence's first word. */
async function slottedBox(page: Page, lang: 'en' | 'he') {
  await fresh(page, lang);
  await page.getByTestId('mat-corr-4').click();
  await page.getByTestId('sen-structure').click();
  const list = page.getByTestId('sen-structure-list');
  await list.locator('[data-testid^="sen-structure-opt-style:"]').filter({ hasText: /RSC|OSC|HSC|FOL|\(/ }).first().click();
  await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'carton');
}

const NAMES = {
  en: { osc: 'overlap shipping box', hsc: 'open-top shipping box' },
  he: { osc: 'קרטון משלוח בחפיפה', hsc: 'קרטון משלוח פתוח למעלה' },
};

for (const lang of ['en', 'he'] as const) {
  test(`overlapping flaps name the overlap shipping box, and build four flaps at each end (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await slottedBox(page, lang);
    for (const end of ['top', 'bottom']) {
      await page.getByTestId(`sen-${end}`).click();
      await page.getByTestId(`sen-${end}-opt-overlap`).click();
    }
    await expect(page.getByTestId('sen-structure')).toContainText(NAMES[lang].osc);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'carton', params: { top: 'overlap', bottom: 'overlap' } });
    const tray = Object.values(d.trays)[0] as any;
    expect([tray.top, tray.bottom]).toEqual(['overlap', 'overlap']);
    expect(Object.keys(d.connections).filter((k) => k.startsWith('end:')).sort()).toEqual([`end:${tray.id}:bottom`, `end:${tray.id}:top`]);
    expect(errors).toEqual([]);
  });

  test(`an open top on shipping flaps names the open-top shipping box (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await slottedBox(page, lang);
    await page.getByTestId('sen-top').click();
    await page.getByTestId('sen-top-opt-open').click();
    await page.getByTestId('sen-bottom').click();
    await page.getByTestId('sen-bottom-opt-rsc').click();
    await expect(page.getByTestId('sen-structure')).toContainText(NAMES[lang].hsc);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'carton', params: { top: 'open', bottom: 'rsc' } });
    const tray = Object.values(d.trays)[0] as any;
    expect(tray.top ?? null).toBeNull();
    expect(Object.keys(d.connections).filter((k) => k.startsWith('end:'))).toEqual([`end:${tray.id}:bottom`]);
    expect(errors).toEqual([]);
  });
}

// PACXIO_PORT_PLAN.md §3.3.2: a hang tab on a tuck carton, from the start sentence, then changed on the tray's card
const HANGING = { en: 'hanging snap-lock carton', he: 'קרטון עם נעילה מהירה לתלייה' };
for (const lang of ['en', 'he'] as const)
  test(`a hang tab names the hanging carton; the tab stands on the back, the tuck folds off the front; its card changes the hole and height (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:tuckSnap').click();
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-hanger').click();
    await expect(page.getByTestId('sen-hanger')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-hanger').click();
    await page.getByTestId('sen-hanger-opt-euro').click();
    await expect(page.getByTestId('sen-structure')).toContainText(HANGING[lang]);
    await page.getByTestId('start-sentence').click();
    let d = await design(page);
    expect(d.template.params).toMatchObject({ top: 'tuck', bottom: 'snap', hanger: 'euro' });
    const tray = Object.values(d.trays)[0] as any;
    expect(tray.hanger).toEqual({ h: 35, hole: 'euro' });
    const tab = d.panels[`${tray.id}/hanger`];
    expect(tab.details.map((x: any) => x.shape)).toEqual(['polygon']);
    // the tab on the back wall, the lid on the one opposite
    const lidOn = d.connections[`${tray.id}/top/c`].a.panelId, tabOn = d.connections[`${tray.id}/hanger/c`].a.panelId;
    expect(lidOn).not.toBe(tabOn);
    // its card: a round hole, a taller tab
    await page.evaluate((id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), tray.baseId);
    await expect(page.getByTestId('tray-hanger')).toHaveValue('euro');
    await expect(page.getByTestId('tray-hanger-note')).toBeVisible();
    await page.getByTestId('tray-hanger').selectOption('round');
    await page.getByTestId('tray-hanger-h').fill('50');
    await page.getByTestId('tray-hanger-h').press('Enter');
    await expect.poll(async () => (await design(page)).trays[tray.id].hanger).toEqual({ h: 50, hole: 'round' });
    d = await design(page);
    expect(d.panels[`${tray.id}/hanger`].h).toBe(50);
    expect(d.panels[`${tray.id}/hanger`].details.map((x: any) => x.shape)).toEqual(['circle']);
    await page.screenshot({ path: test.info().outputPath(`hanger-${lang}.png`) });
    // none: the tab goes, the lid folds off the back again
    await page.getByTestId('tray-hanger').selectOption('off');
    await expect.poll(async () => !!(await design(page)).panels[`${tray.id}/hanger`]).toBe(false);
    expect((await design(page)).connections[`${tray.id}/top/c`].a.panelId).toBe(tabOn);
    expect(errors).toEqual([]);
  });

// PACXIO_PORT_PLAN.md §3.3.2: a tear strip, from the start sentence's add-on words, then changed on the tray's card
for (const lang of ['en', 'he'] as const)
  test(`a tear strip perforates every wall and starts at a pull tab on the front; its card moves it and takes it away (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:tuckSnap').click();
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-tear').click();
    await expect(page.getByTestId('sen-tear')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-tear').click();
    await page.getByTestId('sen-tear-opt-strip').click();
    await expect(page.getByTestId('sen-tear')).toContainText(lang === 'en' ? 'a tear strip' : 'רצועת קריעה');
    await page.getByTestId('start-sentence').click();
    let d = await design(page);
    expect(d.template.params).toMatchObject({ top: 'tuck', bottom: 'snap', tear: 'strip' });
    const tray = Object.values(d.trays)[0] as any;
    expect(tray.tear).toEqual({ w: 8 });
    const walls = Object.values(d.connections).filter((c: any) => c.grown && c.trayId === tray.id && c.a.panelId === tray.baseId).map((c: any) => c.b.panelId);
    expect(walls).toHaveLength(4);
    const tears = (id: string) => (d.panels[id].lines ?? []).filter((l: any) => l.id.startsWith('tear:')).map((l: any) => l.id).sort();
    expect(walls.map(tears).filter((x) => x.includes('tear:tab'))).toEqual([['tear:hi', 'tear:lo', 'tear:tab']]);
    for (const w of walls) expect(tears(w)).toEqual(expect.arrayContaining(['tear:hi', 'tear:lo']));
    // its card: a wider strip, lower down
    await page.evaluate((id) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), tray.baseId);
    await expect(page.getByTestId('tray-tear')).toHaveValue('on');
    await expect(page.getByTestId('tray-tear-note')).toBeVisible();
    await page.getByTestId('tray-tear-w').fill('12');
    await page.getByTestId('tray-tear-w').press('Enter');
    await expect.poll(async () => (await design(page)).trays[tray.id].tear?.w).toBe(12);
    const front = walls.find((w) => tears(w).includes('tear:tab'))!;
    // a little below half way (this carton is short: the 12 mm strip keeps 15 clear of each end)
    const y = Math.round(d.panels[front].h / 2 - 1);
    await page.getByTestId('tray-tear-y').fill(String(y));
    await page.getByTestId('tray-tear-y').press('Enter');
    await expect.poll(async () => (await design(page)).trays[tray.id].tear?.y).toBe(y);
    d = await design(page);
    const ys = d.panels[front].lines.filter((l: any) => l.type === 'perf' && l.id.startsWith('tear:')).map((l: any) => l.pts[0].y).sort((a: number, b: number) => a - b);
    expect(ys).toEqual([y - 6, y + 6]);
    await page.screenshot({ path: test.info().outputPath(`tear-${lang}.png`) });
    // off: the lines go
    await page.getByTestId('tray-tear').selectOption('off');
    await expect.poll(async () => (await design(page)).trays[tray.id].tear).toBeUndefined();
    d = await design(page);
    for (const w of walls) expect(tears(w)).toEqual([]);
    expect(errors).toEqual([]);
  });

// PACXIO_PORT_PLAN.md §3.3.3: the four-corner locking tray (pacxio's tray_lock), from the start sentence on card
const LOCKING = { en: 'locking tray', he: 'מגש עם פינות ננעלות' };
for (const lang of ['en', 'he'] as const)
  test(`corners that lock name the locking tray: every corner a tongue through a slot, no glue (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-box').click();
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-cornerLock').click();
    await expect(page.getByTestId('sen-cornerLock')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-cornerLock').click();
    await page.getByTestId('sen-cornerLock-opt-lock').click();
    await expect(page.getByTestId('sen-structure')).toContainText(LOCKING[lang]);
    // and listed as a first word of its own
    await page.getByTestId('sen-structure').click();
    await expect(page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:lockTray')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'box', params: { lid: 'none', cornerLock: 'lock' } });
    const corners = Object.values(d.connections).filter((c: any) => !c.grown && c.trayId);
    expect(corners.length).toBe(4);
    expect(corners.map((c: any) => c.kind)).toEqual(['lock', 'lock', 'lock', 'lock']);
    for (const c of corners as any[]) expect(c.geom.holes.length).toBeGreaterThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath(`lock-tray-${lang}.png`) });
    expect(errors).toEqual([]);
  });

// PACXIO_PORT_PLAN.md §3.3.4: the roll-end mailer (pacxio's fefco_0427), from the start sentence on 1.6 mm corrugated
const ROLL_END = { en: 'roll-end mailer', he: 'קופסת משלוח עם קצוות מגולגלים' };
const HELD = { en: 'holds this flap in its pocket', he: 'מחזיקה את הדש בכיס שלה' };
for (const lang of ['en', 'he'] as const)
  test(`rolled side walls under a hinged lid name the roll-end mailer: ears held in the rolls, a cover that locks, no glue (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-corr-1.6').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-box').click();
    for (const [k, v] of [['lid', 'hinged'], ['double', 'sides']]) {
      if (!(await page.getByTestId(`sen-${k}`).isVisible())) {
        await page.getByTestId('sen-more').click();
        await page.getByTestId(`sen-more-opt-${k}`).click();
      }
      await expect(page.getByTestId(`sen-${k}`)).toBeVisible({ timeout: 15_000 });
      await page.getByTestId(`sen-${k}`).click();
      await page.getByTestId(`sen-${k}-opt-${v}`).click();
    }
    await expect(page.getByTestId('sen-structure')).toContainText(ROLL_END[lang]);
    // and listed as a first word of its own
    await page.getByTestId('sen-structure').click();
    await expect(page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:rollEndMailer')).toContainText(ROLL_END[lang]);
    await page.keyboard.press('Escape');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'box', params: { lid: 'hinged', double: 'sides' } });
    // the side walls rolled, locked with tabs; every corner an ear of the front or the back, on a side wall
    const tray = Object.values(d.trays)[0] as any;
    const rolled = Object.values(d.panels).filter((p: any) => p.foldOvers?.some((f: any) => f.edge === 'e2' && f.lock === 'tabs'));
    expect(rolled.length).toBe(2);
    const corners = Object.values(d.connections).filter((c: any) => !c.grown && c.trayId === tray.id) as any[];
    expect(corners.map((c) => c.kind)).toEqual(['glue', 'glue', 'glue', 'glue']);
    for (const c of corners) expect(rolled.map((p: any) => p.id)).toContain(c.b.panelId);
    // the cover: the lid's tuck, its ears and its dust flaps
    const lid = Object.keys(d.panels).find((id) => id.endsWith('/top'))!;
    expect(d.connections[`close:${lid}`].geom.adds.length).toBe(5);
    await page.screenshot({ path: test.info().outputPath(`roll-end-${lang}.png`) });
    // a corner's joint card: the double wall holds its ear, no glue
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), corners[0].a.panelId);
    await page.getByTestId('joints-advanced').click();
    await S(page, (id: string) => (window as any).__cutforge.store.getState().set({ openJoint: id }), corners[0].id);
    await expect(page.getByTestId('conn-held')).toContainText(HELD[lang]);
    // the lid's card: its closure is the roll-end cover
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), lid);
    await expect(page.getByTestId('closure-section')).toBeVisible();
    if (await page.getByTestId('closure-style').isVisible()) await expect(page.getByTestId('closure-style')).toHaveValue('roll');
    expect(errors).toEqual([]);
  });

// pacxio's other mailers on the rolled tray (mailer_front_lock, mailer_tear_seal): the closure word names each
const MAILERS = {
  lock: { en: 'front-lock mailer', he: 'קופסת משלוח עם נעילה קדמית', style: 'lockMailer' },
  tear: { en: 'tear-strip mailer', he: 'קופסת משלוח עם רצועת קריעה', style: 'tearMailer' },
} as const;
for (const lang of ['en', 'he'] as const)
  for (const close of ['lock', 'tear'] as const)
    test(`a rolled mailer whose lid closes with ${close === 'lock' ? 'two lock tabs through the front' : 'a tear strip and a sticky seal'} is named (${lang})`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await fresh(page, lang);
      await page.getByTestId('mat-corr-1.6').click();
      await page.getByTestId('sen-structure').click();
      await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-box').click();
      for (const [k, v] of [['lid', 'hinged'], ['double', 'sides'], ['close', close]]) {
        if (!(await page.getByTestId(`sen-${k}`).isVisible())) {
          await page.getByTestId('sen-more').click();
          await page.getByTestId(`sen-more-opt-${k}`).click();
        }
        await expect(page.getByTestId(`sen-${k}`)).toBeVisible({ timeout: 15_000 });
        await page.getByTestId(`sen-${k}`).click();
        await page.getByTestId(`sen-${k}-opt-${v}`).click();
      }
      await expect(page.getByTestId('sen-structure')).toContainText(MAILERS[close][lang]);
      await page.getByTestId('sen-structure').click();
      await expect(page.getByTestId('sen-structure-list').getByTestId(`sen-structure-opt-style:${MAILERS[close].style}`)).toContainText(MAILERS[close][lang]);
      await page.keyboard.press('Escape');
      await page.getByTestId('start-sentence').click();
      const d = await design(page);
      expect(d.template).toMatchObject({ id: 'box', params: { lid: 'hinged', double: 'sides', close } });
      const lid = Object.keys(d.panels).find((id) => id.endsWith('/top'))!;
      const g = d.connections[`close:${lid}`].geom;
      // the front lock: its apron, two tabs and two dust flaps, two slots in the front; the seal: one flap, two dust
      // flaps, two perforations and the adhesive strip
      if (close === 'lock') {
        expect(g.adds.length).toBe(5);
        expect(g.holes.length).toBe(2);
      } else {
        expect(g.adds.length).toBe(3);
        expect(g.lines.length).toBeGreaterThan(10);
        expect(g.glueAt.length).toBe(1);
      }
      await page.screenshot({ path: test.info().outputPath(`mailer-${close}-${lang}.png`) });
      // the lid's card: its closure, the style chosen
      await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), lid);
      await expect(page.getByTestId('closure-section')).toBeVisible();
      if (await page.getByTestId('closure-style').isVisible()) await expect(page.getByTestId('closure-style')).toHaveValue(close);
      expect(errors).toEqual([]);
    });

// pacxio's tray_lid (FEFCO 0330): a lid that lifts off over rolled side walls is rolled too, as deep as the box, notched
const ROLLED_TWO = { en: 'two-piece box with rolled ends', he: 'קופסה משני חלקים עם קצוות מגולגלים' };
for (const lang of ['en', 'he'] as const)
  test(`a lid that lifts off over rolled side walls names the rolled two-piece box: both rolled, the lid notched, no glue (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-corr-1.6').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-box').click();
    for (const [k, v] of [['lid', 'liftoff'], ['double', 'sides']]) {
      if (!(await page.getByTestId(`sen-${k}`).isVisible())) {
        await page.getByTestId('sen-more').click();
        await page.getByTestId(`sen-more-opt-${k}`).click();
      }
      await expect(page.getByTestId(`sen-${k}`)).toBeVisible({ timeout: 15_000 });
      await page.getByTestId(`sen-${k}`).click();
      await page.getByTestId(`sen-${k}-opt-${v}`).click();
    }
    await expect(page.getByTestId('sen-structure')).toContainText(ROLLED_TWO[lang]);
    await page.getByTestId('sen-structure').click();
    await expect(page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:rolledTwoPiece')).toContainText(ROLLED_TWO[lang]);
    await page.keyboard.press('Escape');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'box', params: { lid: 'liftoff', double: 'sides' } });
    // both trays' side walls rolled, every corner of both an ear on a rolled wall
    const rolled = Object.values(d.panels).filter((p: any) => p.foldOvers?.some((f: any) => f.edge === 'e2' && f.lock === 'tabs'));
    expect(rolled.length).toBe(4);
    const corners = Object.values(d.connections).filter((c: any) => !c.grown && c.trayId) as any[];
    expect(corners.length).toBe(8);
    for (const c of corners) expect(rolled.map((p: any) => p.id)).toContain(c.b.panelId);
    // the lid as deep as the box, its front and back each notched at the middle of their free edge
    const [box, lid] = [Object.values(d.trays).find((t: any) => !t.lidOf) as any, Object.values(d.trays).find((t: any) => t.lidOf) as any];
    expect(lid.height).toBeCloseTo(box.height + 1.6, 6);
    const notched = Object.values(d.panels).filter((p: any) => p.details.some((x: any) => x.op === 'cut' && Math.abs(x.cy - p.h) < 1e-6));
    expect(notched.length).toBe(2);
    // no glue joint on the cut plan
    await page.getByTestId('view-2d').click();
    await expect(page.getByTestId('yield')).toContainText(lang === 'en' ? '0 glue joints' : '0 חיבורי הדבקה');
    await page.screenshot({ path: test.info().outputPath(`rolled-two-piece-${lang}.png`) });
    expect(errors).toEqual([]);
  });

// pacxio's drawer: its tray's front and back rolled, in the sleeve; the card's row goes back to the plain drawer
const ROLLED_DRAWER = { en: 'drawer box with a rolled front and back', he: 'קופסת מגירה עם דופן קדמית ואחורית מגולגלות' };
for (const lang of ['en', 'he'] as const)
  test(`a rolled front and back name the rolled drawer box: the sides' ears held, no glue in the drawer; the row goes back (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-drawer').click();
    if (!(await page.getByTestId('sen-double').isVisible())) {
      await page.getByTestId('sen-more').click();
      await page.getByTestId('sen-more-opt-double').click();
    }
    await expect(page.getByTestId('sen-double')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-double').click();
    await page.getByTestId('sen-double-opt-ends').click();
    await expect(page.getByTestId('sen-structure')).toContainText(ROLLED_DRAWER[lang]);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'drawer', params: { double: 'ends' } });
    const tray = Object.values(d.trays).find((t: any) => t.base !== 'open') as any;
    const rolled = Object.values(d.panels).filter((p: any) => p.foldOvers?.some((f: any) => f.edge === 'e2' && f.lock === 'tabs'));
    expect(rolled.length).toBe(2);
    const corners = Object.values(d.connections).filter((c: any) => !c.grown && c.trayId === tray.id) as any[];
    expect(corners.length).toBe(4);
    for (const c of corners) expect(rolled.map((p: any) => p.id)).toContain(c.b.panelId);
    // the cut plan: the sleeve's seam is the only glue joint
    await page.getByTestId('view-2d').click();
    await expect(page.getByTestId('yield')).toContainText(lang === 'en' ? '1 glue joint' : 'חיבור הדבקה אחד');
    await page.screenshot({ path: test.info().outputPath(`rolled-drawer-${lang}.png`) });
    // the card's row: back to the plain drawer, and its ears glued again
    await expect(page.getByTestId('variant-rolledDrawer')).toBeVisible();
    await page.getByTestId('variant-drawer').click();
    await expect.poll(async () => (await design(page)).template.params.double).toBe('none');
    await expect(page.getByTestId('yield')).toContainText(lang === 'en' ? '5 glue joints' : '5 חיבורי הדבקה');
    expect(errors).toEqual([]);
  });

// pacxio's belly band: its sleeve short along the tube, named by its sizes; the sleeve's thumb notch (pacxio's pull)
const BAND = { en: 'belly band', he: 'רצועת עטיפה' };
for (const lang of ['en', 'he'] as const)
  test(`a short sleeve names the belly band; thumb notches in its front and back; the row goes back to a sleeve (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:bellyBand').click();
    await expect(page.getByTestId('sen-structure')).toContainText(BAND[lang]);
    if (!(await page.getByTestId('sen-pull').isVisible())) {
      await page.getByTestId('sen-more').click();
      await page.getByTestId('sen-more-opt-pull').click();
    }
    await expect(page.getByTestId('sen-pull')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-pull').click();
    await page.getByTestId('sen-pull-opt-both').click();
    await expect(page.getByTestId('sen-pull')).toContainText(lang === 'en' ? 'thumb notches in the front and back' : 'חריצים לאגודל');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'sleeve', params: { height: 25, pull: 'both' } });
    const notched = Object.values(d.panels).filter((p: any) => p.details.some((x: any) => x.shape === 'circle' && Math.abs(x.cy - p.h) < 1e-6));
    expect(notched).toHaveLength(2);
    // the card's row: back to a sleeve, 60 long
    await expect(page.getByTestId('variant-bellyBand')).toBeVisible();
    await page.getByTestId('variant-sleeve').click();
    await expect.poll(async () => (await design(page)).template.params.height).toBe(60);
    expect(errors).toEqual([]);
  });

// pacxio's insert_card: the insert platform, a U turned over on its legs, with locating holes in columns and rows
const PLATFORM = { en: 'insert platform', he: 'משטח פנימי' };
const PLATFORM_NAME = { en: 'Insert platform', he: 'משטח פנימי על רגליים' };
for (const lang of ['en', 'he'] as const)
  test(`the insert platform stands on its legs with rectangular locating holes; the row turns it back into a U liner (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    // listed under *an insert*, its profile a word
    await page.getByTestId('sen-structure-list').locator('[data-testid^="sen-structure-opt-"]').filter({ hasText: PLATFORM_NAME[lang] }).click();
    await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'insert');
    await page.getByTestId('sen-profile').click();
    await page.getByTestId('sen-profile-opt-platform').click();
    await expect(page.getByTestId('sen-structure')).toContainText(PLATFORM[lang]);
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-holes').click();
    await expect(page.getByTestId('sen-holes')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-holes').click();
    await page.getByTestId('sen-holes-opt-rect').click();
    await expect(page.getByTestId('sen-holes')).toContainText(lang === 'en' ? 'rectangular holes' : 'חורים מלבניים');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'insert', params: { profile: 'platform', holes: 'rect', cols: 2, rows: 1 } });
    const holes = Object.values(d.panels).flatMap((p: any) => p.details.filter((x: any) => x.shape === 'rect'));
    expect(holes).toHaveLength(2);
    expect(holes.every((x: any) => x.w === 30 && x.h === 20)).toBe(true);
    // the card's row: the U liner, its legs folded up
    await expect(page.getByTestId('variant-insertPlatform')).toBeVisible();
    await page.getByTestId('variant-uLiner').click();
    await expect.poll(async () => (await design(page)).template.params.profile).toBe('u');
    expect(errors).toEqual([]);
  });

// pacxio's divider (a card divider kit): the grid insert on card, strips crossing in half-height slots
const GRID = { en: 'a grid insert', he: 'רשת חוצצים' };
for (const lang of ['en', 'he'] as const)
  test(`on card, the grid insert is a divider kit: strips crossing in half-height slots (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-gridInsert').click();
    await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'gridInsert');
    await expect(page.getByTestId('sen-structure')).toContainText(GRID[lang]);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template.id).toBe('gridInsert');
    const { nx, ny, height } = d.template.params;
    const laps = Object.values(d.connections).filter((c: any) => c.kind === 'halflap') as any[];
    expect(laps).toHaveLength((nx - 1) * (ny - 1));
    for (const c of laps) for (const e of c.geom.edges) for (const n of e.notches) {
      expect(n.depth).toBeCloseTo(height / 2, 6);
      expect(n.s1 - n.s0).toBeCloseTo(0.5 + 0.1, 6);
    }
    expect(errors).toEqual([]);
  });

const COUNTER = { en: 'counter display box', he: 'קופסת תצוגה לדלפק' };
const SCOOP = { en: 'a scoop cut out of the front', he: 'מגרעת רחבה בדופן הקדמית' };
const HEADER_CARD = { en: 'a header card', he: 'כרטיס כותרת' };
for (const lang of ['en', 'he'] as const)
  test(`the counter display: rolled sides, a scooped front, the back carried up into a header card folded down to the base (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-corr-1.6').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').locator('[data-testid^="sen-structure-opt-"]').filter({ hasText: COUNTER[lang] }).first().click();
    await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'box');
    await expect(page.getByTestId('sen-structure')).toContainText(COUNTER[lang]);
    await expect(page.getByTestId('sen-finger')).toContainText(SCOOP[lang]);
    await expect(page.getByTestId('sen-header')).toContainText(HEADER_CARD[lang]);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'box', params: { lid: 'none', double: 'sides', header: 'card', finger: 'scoop' } });
    // the back, folded over down to the base and locked with tabs as the rolled sides are, standing the header's
    // height above them
    const folded = (Object.values(d.panels) as any[]).filter((p) => p.foldOvers?.some((f: any) => f.lock === 'tabs' && f.depth === null)).sort((a, b) => b.h - a.h);
    // the sides rolled, and the back
    expect(folded).toHaveLength(3);
    const [back, ...sides] = folded;
    for (const s of sides) expect(back.h).toBeCloseTo(s.h + d.template.params.headerH, 6);
    // the front's scoop
    const cuts = Object.values(d.panels).flatMap((p: any) => p.details.filter((x: any) => x.op === 'cut')) as any[];
    expect(cuts).toHaveLength(1);
    expect(await page.evaluate(() => (window as any).__cutforge.issues())).toEqual([]);
    expect(errors).toEqual([]);
  });

const FLAT_CARD = { en: 'flat card', he: 'כרטיס שטוח' };
const EURO = { en: 'a euro slot', he: 'חריץ אירו' };
for (const lang of ['en', 'he'] as const)
  test(`a flat card with a euro slot to hang it by; the row folds it over into a header card, the slot through both layers (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').locator('[data-testid^="sen-structure-opt-"]').filter({ hasText: FLAT_CARD[lang] }).first().click();
    await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'flatCard');
    await page.getByTestId('sen-more').click();
    await page.getByTestId('sen-more-opt-hangHole').click();
    await expect(page.getByTestId('sen-hangHole')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sen-hangHole').click();
    await page.getByTestId('sen-hangHole-opt-euro').click();
    await expect(page.getByTestId('sen-hangHole')).toContainText(EURO[lang]);
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'flatCard', params: { hangHole: 'euro', fold: 'none' } });
    expect(d.order).toHaveLength(1);
    expect(d.panels[d.order[0]].details.map((x: any) => x.shape)).toEqual(['polygon']);
    expect(await page.evaluate(() => (window as any).__cutforge.issues())).toEqual([]);
    // the card's row: the header card, folded over at its top
    await expect(page.getByTestId('variant-headerCard')).toBeVisible();
    await page.getByTestId('variant-headerCard').click();
    await expect.poll(async () => (await design(page)).template.params.fold).toBe('half');
    const h = await design(page);
    expect(h.order).toHaveLength(2);
    expect(h.order.map((id: string) => h.panels[id].details.length)).toEqual([1, 1]);
    expect(await page.evaluate(() => (window as any).__cutforge.issues())).toEqual([]);
    expect(errors).toEqual([]);
  });

// pacxio's glue proportions (PACXIO_PORT_PLAN.md §3 step 2): a sealed card carton's side seam 15 wide, cut back 5 at
// its ends, its joint card saying why; the sealed ends' front and back flaps overlapping, glued there
const FLAP_WHY = { en: "A carton's side seam: 15 mm", he: 'תפר הצד של קופסה: 15 מ״מ' };
for (const lang of ['en', 'he'] as const)
  test(`a sealed card carton: its side seam's flap pacxio's 15, the joint card naming the rule; its end flaps overlapping (${lang})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fresh(page, lang);
    await page.getByTestId('mat-card-0.5').click();
    await page.getByTestId('sen-structure').click();
    await page.getByTestId('sen-structure-list').getByTestId('sen-structure-opt-style:sealed').click();
    await expect(page.getByTestId('sentence')).toHaveAttribute('data-structure', 'carton');
    await page.getByTestId('start-sentence').click();
    const d = await design(page);
    expect(d.template).toMatchObject({ id: 'carton', params: { top: 'seal', bottom: 'seal' } });
    expect(await page.evaluate(() => (window as any).__cutforge.issues())).toEqual([]);
    const tray = Object.values(d.trays)[0] as any;
    const seam = Object.values(d.connections).find((c: any) => c.kind === 'glue' && !c.grown && c.trayId === tray.id) as any;
    const xs = seam.geom.adds[0].poly.map((q: any) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(15, 6);
    // each end: the front's and the back's flaps reach past the middle; the back's carries the glue band
    for (const end of ['top', 'bottom']) {
      const g = d.connections[`end:${tray.id}:${end}`].geom;
      expect(g.glueAt).toHaveLength(1);
    }
    // the seam's joint card: its flap 15, and why
    await S(page, (id: string) => (window as any).__cutforge.store.getState().select({ kind: 'panel', id }), seam.a.panelId);
    await page.getByTestId('joints-advanced').click();
    await S(page, (id: string) => (window as any).__cutforge.store.getState().set({ openJoint: id }), seam.id);
    await expect(page.getByTestId('conn-flap-why')).toContainText(FLAP_WHY[lang]);
    expect(errors).toEqual([]);
  });
