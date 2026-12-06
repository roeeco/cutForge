// The stage's look after pacxio's 3D preview: a soft shadow on the floor round what stands on it (BUGFIX_PLAN U2:
// drei's contact shadow was drawn well away from the boxes).
import { test, expect, type Page } from '@playwright/test';
import { startTemplate } from './util';

const S = <T>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;

/** The brightest of the 5×5 canvas pixels round a client point (a grid line there does not count). */
const floorAt = (page: Page, p: { x: number; y: number }) =>
  S<number>(
    page,
    ([x, y]: [number, number]) => {
      const c = document.querySelector('.view3d canvas') as HTMLCanvasElement;
      const r = c.getBoundingClientRect();
      const k = document.createElement('canvas');
      k.width = c.width;
      k.height = c.height;
      const g = k.getContext('2d')!;
      g.drawImage(c, 0, 0);
      const px = Math.round(((x - r.left) / r.width) * c.width),
        py = Math.round(((y - r.top) / r.height) * c.height);
      const d = g.getImageData(px - 2, py - 2, 5, 5).data;
      let best = 0;
      for (let i = 0; i < d.length; i += 4) best = Math.max(best, (d[i] + d[i + 1] + d[i + 2]) / 3);
      return best;
    },
    [p.x, p.y],
  );

for (const quality of ['simple', 'rich'] as const) {
  test(`the floor's shadow lies round the box on every side, close to it (${quality})`, async ({ page }) => {
    await page.goto('/');
    await startTemplate(page, 'box', 'card-0.5');
    await S(page, (q) => (window as any).__cutforge.store.getState().setPrefs({ quality: q }), quality);
    await expect(page.getByTestId('quality')).toHaveAttribute('data-quality', quality);
    // from straight above (the stage's test hooks come with its first frame)
    await page.waitForFunction(() => typeof (window as any).__cutforge.setCamera === 'function');
    await S(page, () => (window as any).__cutforge.setCamera([0, 700, 1], [0, 0, 0]));
    await page.waitForTimeout(800);
    const base = await S<{ id: string; w: number; h: number }>(page, () => {
      const d = (window as any).__cutforge.store.getState().design;
      const id = Object.values(d.trays as Record<string, { baseId: string; lidOf?: unknown }>).find((t) => !t.lidOf)!.baseId;
      return { id, w: d.panels[id].w, h: d.panels[id].h };
    });
    const at = (x: number, y: number) =>
      S<{ x: number; y: number }>(page, ([id, xx, yy]: [string, number, number]) => (window as any).__cutforge.project(id, xx, yy, false), [base.id, x, y]);
    const far = Math.max(base.w, base.h) * 0.7;
    const sides: [string, [number, number], [number, number]][] = [
      ['left', [-3, base.h / 2], [-far, base.h / 2]],
      ['right', [base.w + 3, base.h / 2], [base.w + far, base.h / 2]],
      ['front', [base.w / 2, -3], [base.w / 2, -far]],
      ['back', [base.w / 2, base.h + 3], [base.w / 2, base.h + far]],
    ];
    for (const [side, near, away] of sides) {
      const shade = await floorAt(page, await at(...near));
      const open = await floorAt(page, await at(...away));
      // just outside the box the floor is in its shadow; well away from it, not
      expect(open - shade, `${side}: ${shade} by the box, ${open} away from it`).toBeGreaterThan(12);
    }
  });
}
