// PACXIO_PORT_PLAN.md §4, Part B: a box built by hand is offered the known packaging styles that fit it. On the base's
// card, once the design is still, a badge says how many; it opens the list (a picture, what each does better and costs
// more); *Use this style* swaps the box for it at the same inside sizes, its dividers in it, says so, and one undo
// brings the box back.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

const TEXT = {
  // the box's four corners and its divider's two ends are glued (card glues by default); the style keeps the divider
  // glued, so it has four glued joints fewer, not none
  en: { badge: /\d+ packaging (style makes|styles make) this box better/, noGlue: '4 fewer glued joints', locks: 'Corners that lock', used: 'Now: Four-corner locking tray', why: 'Better than yours:', yours: 'Yours' },
  he: { badge: /\d+ (סגנון אריזה משפר|סגנונות אריזה משפרים) את הקופסה הזאת/, noGlue: '4 הדבקות פחות', locks: 'פינות ננעלות', used: 'עכשיו: מגש עם ארבע פינות ננעלות', why: 'טוב יותר משלכם:', yours: 'שלכם' },
};

for (const lang of ['en', 'he'] as const)
  test(`a card tray built by hand: the badge, the list, Use this style, one undo back (${lang})`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    if (lang === 'he') await S(page, () => (window as any).__cutforge.store.getState().setLang('he'));
    await pickMaterial(page, 'card-0.5');
    await page.getByTestId('start-go').click();
    // a base and walls grown all round it, a divider across it, its card open
    const base = await S<string>(page, () => {
      const cf = (window as any).__cutforge;
      let base = '';
      cf.store.getState().apply((d: any) => {
        base = cf.ops.addRootPanel(d, -60, 40, 120, 80);
        cf.ops.addTray(d, base, 50);
        cf.ops.addDividerLine(d, base, { x: 60, y: 2 }, { x: 60, y: 78 }, 40);
      });
      cf.store.getState().select({ kind: 'panel', id: base });
      return base;
    });
    const before = await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design));
    const badge = page.getByTestId('dieline-badge');
    await expect(badge).toBeVisible({ timeout: 30_000 });
    await expect(badge).toContainText(TEXT[lang].badge);
    // at the top of the box's card (6 December 2026: under the tray's heading, far down the card, it was missed)
    const top = await S<{ badge: number; tray: number }>(page, () => ({
      badge: document.querySelector('[data-testid=dieline-badge]')!.getBoundingClientRect().top,
      tray: document.querySelector('[data-testid=tray-card]')!.getBoundingClientRect().top,
    }));
    expect(top.badge).toBeLessThan(top.tray);
    await expect(page.getByTestId('dieline-offer')).toHaveAttribute('data-fresh', 'true');
    await badge.click();
    await expect(page.getByTestId('dieline-list')).toBeVisible();
    const item = page.getByTestId('dieline-lockTray');
    await expect(item).toBeVisible();
    await expect(item.locator('img')).toBeVisible();
    await expect(page.getByTestId('dieline-adv-lockTray')).toContainText(TEXT[lang].noGlue);
    await expect(page.getByTestId('dieline-adv-lockTray')).toContainText(TEXT[lang].locks);
    // why it is better, in words and side by side with the box as it is
    await expect(page.getByTestId('dieline-adv-lockTray')).toContainText(TEXT[lang].why);
    await expect(page.getByTestId('dieline-cmp-lockTray')).toContainText(TEXT[lang].yours);
    // the other styles that fit are there too, each with its trade-off
    await expect(page.getByTestId('dieline-others')).toBeVisible();
    await item.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`dielines-list-${lang}.png`) });
    // used: the design is the style now, its base selected, the note says so
    await page.getByTestId('dieline-use-lockTray').click();
    const now = await S<{ tpl: string | null; past: number; sel: string | null; base: string | null; dividers: number }>(page, () => {
      const s = (window as any).__cutforge.store.getState();
      const t = Object.values(s.design.trays)[0] as any;
      const dividers = Object.values(s.design.panels).filter((p: any) => p.divider && p.place?.host === t?.baseId).length;
      return { tpl: s.design.template?.id ?? null, past: s.past.length, sel: s.selection?.id ?? null, base: t?.baseId ?? null, dividers };
    });
    expect(now.tpl).toBe('box');
    // the divider came along, standing on the new base
    expect(now.dividers).toBe(1);
    expect(now.sel).toBe(now.base);
    expect(now.base).not.toBe(base);
    await expect(page.getByTestId('dieline-used')).toContainText(TEXT[lang].used);
    await page.getByTestId('dieline-used').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`dielines-used-${lang}.png`) });
    // one undo step: the box as it was
    await S(page, () => (window as any).__cutforge.store.getState().undo());
    expect(await S<string>(page, () => JSON.stringify((window as any).__cutforge.store.getState().design))).toBe(before);
    expect(errors).toEqual([]);
  });

// the button is on the cut plan, the comparison on the box's card in Build: pressed there it only selected the base
test('Compare ways to build, pressed on the cut plan, goes to Build with the comparison open', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await pickMaterial(page, 'ply-3');
  await page.getByTestId('start-sentence').click();
  await page.getByTestId('view-2d').click();
  await page.getByTestId('plan-layout-compare').click();
  await expect(page.getByTestId('view-3d')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('layout-compare')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.dieline-item').first()).toBeVisible({ timeout: 30_000 });
  // shut, it stays shut when the cut plan and Build are gone between
  await page.getByTestId('layout-keep').click();
  await page.getByTestId('view-2d').click();
  await page.getByTestId('view-3d').click();
  await expect(page.getByTestId('layout-compare')).toHaveCount(0);
  expect(errors).toEqual([]);
});
