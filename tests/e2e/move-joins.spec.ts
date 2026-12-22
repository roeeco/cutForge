// Moving a board (the owner, 22 December 2026): "when moving a board it should snap to others then connect to them, such
// as happening when sizing the board". A board standing on a base, moved end first at a wall; Shift lets go of the wall.
import { test, expect, type Page } from '@playwright/test';
import { pickMaterial, settle } from './util';

const S = <T,>(page: Page, fn: (arg: any) => T, arg?: unknown) => page.evaluate(fn as any, arg) as Promise<T>;
const handle = (page: Page, id: string) => S<{ x: number; y: number } | null>(page, (k: string) => (window as any).__cutforge.handleAt(k), id);
const onFace = (page: Page, id: string, x: number, y: number) => S<{ x: number; y: number }>(page, (a: any) => (window as any).__cutforge.projectFace(a.id, a.x, a.y, 1), { id, x, y });

for (const shift of [false, true])
  test(`a standing board dragged near a wall ${shift ? 'with Shift stays where it is put, not joined' : 'lands on it and is joined to it; one undo takes both back'}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await pickMaterial(page, 'ply-3');
    await page.getByTestId('start-go').click();
    const { base, wall, id } = await S<{ base: string; wall: string; id: string }>(page, () => {
      const cf = (window as any).__cutforge;
      const o: any = {};
      cf.store.getState().apply((d: any) => {
        o.base = cf.ops.addRootPanel(d, -100, 60, 200, 120);
        o.wall = cf.ops.growPanel(d, o.base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' }).panelId;
        cf.ops.solve(d);
        o.id = cf.ops.addPlacedPanel(d, { host: o.base, face: 1, x: 60, y: 50, rot: 0, pose: 'standing', side: 1 }, 100, 40);
      });
      cf.store.getState().select({ kind: 'panel', id: o.id });
      return o;
    });
    await S(page, () => (window as any).__cutforge.setCamera([0, 520, 60], [0, 0, 0]));
    await settle(page);
    await page.keyboard.press('1');
    await expect.poll(() => handle(page, 'placed-gizmo-pad')).not.toBeNull();
    const now = () => S<{ x: number; joined: boolean }>(page, (a: any) => {
      const d = (window as any).__cutforge.store.getState().design;
      const has = (c: any) => [c.a.panelId, c.b.panelId].includes(a.id) && [c.a.panelId, c.b.panelId].includes(a.wall) && !c.broken;
      return { x: d.panels[a.id].place.x, joined: (Object.values(d.connections) as any[]).some(has) };
    }, { id, wall });
    expect(await now()).toEqual({ x: 60, joined: false });
    // its end is at 160 and the wall's inside face at 197: dragged 35 mm, 2 mm short of it
    const at = (await handle(page, 'placed-gizmo-pad'))!;
    const a = await onFace(page, base, 60, 60), b = await onFace(page, base, 95, 60);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    if (shift) await page.keyboard.down('Shift');
    for (let k = 1; k <= 8; k++) await page.mouse.move(at.x + ((b.x - a.x) * k) / 8, at.y + ((b.y - a.y) * k) / 8);
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
    const s = await now();
    if (shift) {
      expect(s.x).toBeLessThan(96.9);
      expect(s.joined).toBe(false);
    } else {
      expect(s.x).toBeCloseTo(97, 6);
      expect(s.joined).toBe(true);
      await page.keyboard.press('Control+z');
      expect(await now()).toEqual({ x: 60, joined: false });
    }
    expect(errors).toEqual([]);
  });
