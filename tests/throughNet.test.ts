// Through-cuts in a folded net (the owner, 24 December 2026): *Cut through the whole design* cut more in the cut plan
// than the model shows, and which boards it cuts is the student's choice.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addDetail, addRootPanel, addTray, autoConnect, createDesign, growPanel, solve, updateDetail } from '../src/model/ops';
import { boardsInPath, panelsCutBy, spareBoard, throughRegions } from '../src/model/through';
import { buildPieces } from '../src/model/pieces';
import { flattenContour, polygonArea } from '../src/geom/vec';
import { panelShape } from '../src/views/three-geom';
import { parseProject, serializeProject } from '../src/model/serialize';
import type { Design, MaterialProfile } from '../src/model/types';

const area = (rings: { x: number; y: number }[][]) => rings.reduce((s, r) => s + Math.abs(polygonArea(r)), 0);
/** The boards' area in the model, slots and windows out of it. */
const inModel = (d: Design) => d.order.reduce((s, id) => {
  const g = panelShape(d, d.panels[id]);
  return s + area(g.rings) - area(g.holes);
}, 0);
/** The area cut, less the flaps, which the model has folded. */
const onSheet = (d: Design) => buildPieces(d).reduce((s, p) => {
  const of = (role: string) => area(p.contours.filter((c) => c.role === role && c.op === 'cut' && c.contour.closed).map((c) => flattenContour(c.contour, 0.05)));
  return s + of('outer') - of('hole');
}, 0);
/** What a change takes from the sheet and from the model. */
const taken = (a: Design, b: Design) => [onSheet(a) - onSheet(b), inModel(a) - inModel(b)];

const boardsOf = (d: Design, detail: string) => d.order.find((id) => d.panels[id].details.some((x) => x.id === detail))!;

/** The owner's design: a base, a wall behind it and a lower one on its left, a window low in the wall behind. */
function owners(through = true, m: MaterialProfile = MATERIALS[2]) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 223, 171);
  const back = growPanel(d, base, 2, { height: 100, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
  const side = growPanel(d, base, 3, { height: 56, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
  autoConnect(d);
  const cut = addDetail(d, back, 'rect', 'cut', 113, 14, 38, 45, undefined, through)!;
  solve(d);
  return { d, base, back, side, cut };
}

describe('a through-cut in a folded net', () => {
  it('cuts the board it reaches and not those laid out in line with it', () => {
    const { d, base, back, cut } = owners();
    expect(panelsCutBy(d, cut)).toEqual([base]);
    expect(buildPieces(d)).toHaveLength(1);
    const pts = buildPieces(d)[0].contours.filter((c) => c.role === 'outer').flatMap((c) => flattenContour(c.contour, 0.05));
    // the wall behind is whole above its window: nothing is cut at its top
    const P = buildPieces(d)[0].panels.find((x) => x.panelId === back)!;
    expect(P).toBeTruthy();
    expect(buildPieces(d)[0].contours.filter((c) => c.role === 'outer')).toHaveLength(1);
    expect(pts.length).toBeLessThan(40);
    // nor is a crease scored in the opening
    const creases = buildPieces(d)[0].contours.filter((c) => c.op === 'score').map((c) => c.contour.segs[0] as { a: { x: number; y: number }; b: { x: number; y: number } });
    const len = creases.map((s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y)).sort((x, y) => x - y);
    expect(len.filter((l) => l > 80 && l < 100)).toHaveLength(2);
    const [sheet, model] = taken(owners(false).d, d);
    expect(sheet).toBeCloseTo(model, -1);
    // the base's strip, from the window to its front edge
    expect(model).toBeGreaterThan(38 * 150);
    expect(model).toBeLessThan(38 * 175);
  });

  it('takes as much from the sheet as from the model, on every board, wall and place', () => {
    let n = 0;
    for (const m of MATERIALS)
      for (const at of [0, 1, 2, 3])
        for (const [cx, cy, w, h] of [[60, 10, 20, 40], [0, 30, 30, 20], [40, 30, 25, 25], [70, 60, 200, 14], [75, 5, 30, 12]]) {
          const make = (through: boolean) => {
            const d = createDesign(m);
            const base = addRootPanel(d, 0, 0, 160, 120);
            addTray(d, base, 60);
            const wall = Object.values(d.connections).filter((c) => c.grown && c.a.panelId === base)[at].b.panelId;
            addDetail(d, wall, 'rect', 'cut', cx, cy, w, h, undefined, through);
            solve(d);
            return d;
          };
          const a = make(false), b = make(true), [sheet, model] = taken(a, b);
          // (joints re-laid round a cut take a flap's worth more or less: never a board's)
          expect(Math.abs(sheet - model), `${m.id} wall ${at} ${cx},${cy}`).toBeLessThan(0.2 * Math.max(model, 1500));
          n++;
        }
    expect(n).toBe(80);
  }, 60000);
});

describe('the boards a through-cut leaves whole', () => {
  it('are left whole in the model and on the sheet, and listed still', () => {
    const { d, base, side, cut } = owners();
    expect(boardsInPath(d, cut)).toEqual([base]);
    const dt = d.panels[boardsOf(d, cut)].details.find((x) => x.id === cut)!;
    spareBoard(dt, base, true);
    solve(d);
    expect(boardsInPath(d, cut)).toEqual([base]);
    expect(panelsCutBy(d, cut)).toEqual([]);
    expect(throughRegions(d, base)).toEqual([]);
    const plain = owners(false).d;
    expect(onSheet(d)).toBeCloseTo(onSheet(plain), 6);
    expect(inModel(d)).toBeCloseTo(inModel(plain), 6);
    // cut again, as before
    spareBoard(dt, base, false);
    expect(dt.spare).toBeUndefined();
    expect(panelsCutBy(d, cut)).toEqual([base]);
    expect(side).toBeTruthy();
  });

  it('are kept with the design; the list goes with the through-cut, and a damaged one is dropped', () => {
    const { d, base, back, cut } = owners();
    const dt = () => d.panels[back].details[0];
    spareBoard(dt(), base, true);
    solve(d);
    const text = serializeProject(d), read = parseProject(text);
    expect(read.panels[back].details[0].spare).toEqual([base]);
    expect(panelsCutBy(read, cut)).toEqual([]);
    expect(parseProject(text.replace(/"spare":\s*\[[^\]]*\]/, '"spare":[3]')).panels[back].details[0]).toMatchObject({ through: true });
    expect(parseProject(text.replace(/"spare":\s*\[[^\]]*\]/, '"spare":[3]')).panels[back].details[0].spare).toBeUndefined();
    updateDetail(d, cut, { cx: 100 });
    expect(dt().spare).toEqual([base]);
    updateDetail(d, cut, { through: false });
    expect(dt().spare).toBeUndefined();
    updateDetail(d, cut, { through: true });
    expect(panelsCutBy(d, cut)).toEqual([base]);
  });

  it('a wall built later in its path is cut, and one spared stays whole', () => {
    const d = createDesign(MATERIALS[0]);
    const base = addRootPanel(d, 0, 0, 160, 120);
    const front = growPanel(d, base, 0, { height: 60, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    const cut = addDetail(d, front, 'rect', 'cut', 80, 30, 30, 20, undefined, true)!;
    expect(boardsInPath(d, cut)).toEqual([]);
    const back = growPanel(d, base, 2, { height: 60, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    expect(panelsCutBy(d, cut)).toEqual([back]);
    spareBoard(d.panels[front].details[0], back, true);
    expect(panelsCutBy(d, cut)).toEqual([]);
  });
});
