// An acute fold bends (DECISIONS.md, "An acute fold bends"; found with the presentation folder, whose
// pockets grown at 3° came out 79.5 mm tall instead of 70 on card).
//
// A crease folds where the two mid-planes meet. Closing past square, that point runs off outside the
// edges (about t / tan θ past them), so the net of a 50 + 50 strip grew without limit as the fold closed
// (card at 3°: 119 mm; corrugated 4 mm at 2°: 329 mm), then fell apart when it no longer fitted its sheet
// (the fold was cut to fit: milestone 69's automatic cut), and jumped back to 100 mm at 0°. The crease now
// turns round an arc of mid-surface radius (t/2)·cos θ there: the net is 100 + (t/2)·cos θ·(π − θ) mm,
// a half circle's π·t/2 folded flat, nothing added at 90° and wider.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { addRootPanel, createDesign, growPanel } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { buildPieces } from '../src/model/pieces';
import { creaseDepths, foldLay } from '../src/model/crease';
import { creaseSum } from '../src/model/foldRules';
import { reassemble } from '../src/model/reassemble';
import { netGroups, netOverlaps } from '../src/model/pieces';
import { polyhedron, type FaceIn } from '../src/model/polyhedron';
import { defaults, generate, templateById } from '../src/templates/registry';
import { flattenContour } from '../src/geom/vec';
import type { MaterialProfile, V3 } from '../src/model/types';

const [CARD, CORR16, CORR4] = MATERIALS;
const FOLDING = [CARD, CORR16, CORR4];
const rad = (deg: number) => (deg * Math.PI) / 180;

/** A 100 × 50 board with a 50 mm board folded off its bottom edge at θ, as laid flat. */
function strip(m: MaterialProfile, theta: number) {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 100, 50);
  const g = growPanel(d, b, 'e0', { height: 50, angle: theta, dir: 'up', kind: 'fold' })!;
  const pieces = buildPieces(d);
  const ys = pieces.flatMap((p) => flattenContour(p.contours.find((c) => c.role === 'outer')!.contour).map((q) => q.y));
  const scores = pieces.flatMap((p) => p.contours.filter((c) => c.op === 'score').map((c) => flattenContour(c.contour)));
  return {
    d,
    pieces: pieces.length,
    fold: d.connections[g.connectionId],
    height: Math.max(...ys) - Math.min(...ys),
    bottom: Math.min(...ys),
    scores,
    lay: foldLay(d, d.panels[b], 'e0', d.panels[g.panelId], 'e0'),
  };
}

/** The bend's own length at θ: a mid-surface radius of t/2 round the turn 180° − θ. */
const bend = (t: number, theta: number) => (t / 2) * (Math.PI - rad(theta));
/** The rule's closed form for a grown fold: what the crease adds to the strip. */
const takeUp = (t: number, theta: number) => (theta < 90 ? (t / 2) * Math.cos(rad(theta)) * (Math.PI - rad(theta)) : 0);

const ANGLES = [0, 1e-6, 1e-4, 0.01, 0.05, 0.06, 0.1, 0.25, 0.5, 0.75, ...Array.from({ length: 90 }, (_, i) => i + 1)];

describe('an acute fold takes the length a crease takes', () => {
  for (const m of FOLDING)
    it(`${m.id}: the 50 + 50 strip is 100 mm and its bend from 0° to 90°, in one piece`, () => {
      const t = m.thickness;
      for (const th of ANGLES) {
        const s = strip(m, th);
        // one piece: the fold is not cut to fit the sheet (it was, once the stretch passed the sheet)
        expect(s.pieces, `${th}°`).toBe(1);
        expect(s.fold.kind, `${th}°`).toBe('fold');
        expect(s.fold.split, `${th}°`).toBeFalsy();
        // within a bend's length of 100, never shorter, and the rule's closed form (the net's points lie on a
        // 1e-7 mm grid; below 0.001° the 3D frame's own rounding, 1e-9 per component, moves it by up to (t/2)·θ)
        expect(s.height, `${th}°`).toBeGreaterThanOrEqual(100 - 1e-6);
        expect(s.height, `${th}°`).toBeLessThanOrEqual(100 + bend(t, th) + 1e-4);
        expect(Math.abs(s.height - 100 - takeUp(t, th)), `${th}°`).toBeLessThan(1e-4);
      }
    });

  for (const m of FOLDING)
    it(`${m.id}: the net changes continuously as the fold closes, with no jump at 0°`, () => {
      const t = m.thickness;
      const hs = ANGLES.map((th) => strip(m, th).height);
      // the take-up's slope is at most (t/2)(π + 1) per radian
      for (let i = 1; i < ANGLES.length; i++) expect(Math.abs(hs[i] - hs[i - 1]), `${ANGLES[i - 1]}° → ${ANGLES[i]}°`).toBeLessThanOrEqual((t / 2) * (Math.PI + 1) * rad(ANGLES[i] - ANGLES[i - 1]) + 1e-4);
      // folded flat: the half circle, the limit of the near-parallel folds
      expect(hs[0]).toBeCloseTo(100 + (Math.PI / 2) * t, 6);
      expect(Math.abs(hs[1] - hs[0])).toBeLessThan(1e-6);
      // and at 90°: nothing, as before
      expect(hs[hs.length - 1]).toBeCloseTo(100, 6);
    });

  for (const m of FOLDING)
    it(`${m.id}: the score lies in the middle of the bend`, () => {
      const t = m.thickness;
      for (const th of [0, 3, 10, 45]) {
        const s = strip(m, th);
        const a = takeUp(t, th);
        expect(s.lay.a).toBeCloseTo(a, 9);
        // the board's edge on y = 0, the folded board's beyond it (y < 0): the strip between, the score in its middle
        expect(s.bottom).toBeCloseTo(-50 - a, 6);
        const ys = s.scores.filter((q) => q.length === 2 && Math.abs(q[0].y - q[1].y) < 1e-9).map((q) => q[0].y);
        expect(ys).toHaveLength(1);
        const twoSides = (t / 2) * Math.sin(rad(th));
        // the arc starts (t/2)·sin θ inside the base's edge and ends as far past the folded board's
        expect(ys[0]).toBeCloseTo(twoSides - a / 2, 6);
      }
    });

  it('the editor\'s sharpest hinge (10°) on 4 mm corrugated: 5.8 mm, not 45 mm', () => {
    const s = strip(CORR4, 10);
    expect(s.height - 100).toBeCloseTo(takeUp(4, 10), 6);
    expect(s.height - 100).toBeLessThan(6);
  });

  it('the presentation folder\'s pockets are as tall as asked, and a bend', () => {
    const d = generate(templateById('folder')!, CARD, defaults(templateById('folder')!));
    for (const id of ['t:pocket-left', 't:pocket-right']) {
      const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === id)!;
      const a = foldLay(d, d.panels[c.a.panelId], c.a.edge, d.panels[id], c.b.edge).a;
      // grown at 3° here (and at 0° once the folder folds them flat): between nothing and the half circle
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual((Math.PI / 2) * CARD.thickness + 1e-9);
    }
  });
});

describe('folds of 90° and wider lay as before', () => {
  for (const m of FOLDING)
    it(`${m.id}: a grown fold adds nothing, its score where the mid-planes meet`, () => {
      const t = m.thickness;
      for (const th of [90, 95, 100, 120, 150, 170]) {
        const s = strip(m, th);
        expect(s.height, `${th}°`).toBeCloseTo(100, 6);
        expect(s.lay.a, `${th}°`).toBeCloseTo(0, 12);
        // the base's mid-plane meets the lifted wall's (the overhaul's rule): t(1 − cos θ) / (2 sin θ) inside the edge
        expect(s.lay.score, `${th}°`).toBeCloseTo((t * (1 - Math.cos(rad(th)))) / (2 * Math.sin(rad(th))), 9);
      }
      // laid flat: no corner
      const flat = strip(m, 180).lay;
      expect(flat.a).toBe(0);
      expect(flat.score).toBeCloseTo(0, 12);
    });

  it('a made seam from 90° to 270°: the mitre, t / tan(dihedral / 2)', () => {
    for (const t of [0.5, 1.6, 4])
      for (let a = 90; a <= 270; a += 7.5) expect(creaseSum(t, t, a), `${t} ${a}°`).toBeCloseTo(t / Math.tan(rad(a) / 2), 9);
  });
});

/** A prism on a polygon (x, y), its faces counter-clockwise from outside. */
function extruded(pts: [number, number][], h = 50, name = 'X') {
  const n = pts.length;
  const V: V3[] = [...pts.map(([x, y]) => [x, 0, -y] as V3), ...pts.map(([x, y]) => [x, h, -y] as V3)];
  const F = [Array.from({ length: n }, (_, i) => n - 1 - i), Array.from({ length: n }, (_, i) => n + i), ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, n + ((i + 1) % n), n + i])];
  const roles = ['bottom', 'top', ...Array.from({ length: n }, (_, i) => `side${i}`)];
  return polyhedron(V, F.map((r, k): FaceIn => ({ key: `${name}:${roles[k]}`, rings: [r], src: [{ shapeId: name, role: roles[k] }] })));
}

describe('made seams: one rule for the engine and the unfolder', () => {
  // a notch 10 mm wide and 40 deep: its bottom a sharp inside corner (345.75°)
  const notched = () => extruded([[0, 0], [100, 0], [100, 60], [55, 60], [50, 20], [45, 60], [0, 60]]);

  for (const m of [CARD, CORR4])
    it(`${m.id}: a sharp inside corner, folded, bends as an acute grown fold does; the engine lays what the unfolder reported`, () => {
      const P = notched();
      const sharp = Object.values(P.edges).find((e) => e.dihedral > 300)!;
      expect(sharp.dihedral).toBeCloseTo(360 - (2 * Math.atan(5 / 40) * 180) / Math.PI, 6);
      const d = createDesign(m);
      reassemble(d, P, { as: 'fold', edges: { [sharp.key]: 'fold' } });
      const t = m.thickness;
      let seen = 0;
      for (const c of Object.values(d.connections)) {
        if (!c.seam || c.kind !== 'fold') continue;
        const e = P.edges[c.src!];
        const k = creaseDepths(d, d.panels[c.a.panelId], c.a.edge, d.panels[c.b.panelId], c.b.edge)!;
        expect(creaseSum(t, t, e.dihedral)).toBeCloseTo(k.sP + k.sC, 9);
        if (e.key !== sharp.key) continue;
        seen++;
        // the faces' outer sides meet on the edge, so the arc runs from edge to edge: (t/2)·φ in all, less the mitre's part
        // the bend leaves at this angle (θ = 360° − dihedral): t·sin θ + (t/2)·cos θ·(π − θ); the mitre gave t / tan(θ/2)
        const th = rad(360 - e.dihedral);
        expect(-(k.sP + k.sC)).toBeCloseTo(t * Math.sin(th) + (t / 2) * Math.cos(th) * (Math.PI - th), 9);
        expect(-(k.sP + k.sC)).toBeLessThan(t / Math.tan(th / 2) / 4);
      }
      expect(seen).toBe(1);
      expect(netGroups(d).filter((g) => d.panels[g[0].panelId]?.src)).toHaveLength(1);
      expect(netOverlaps(d)).toEqual([]);
    });

  it('an inside corner closing to 360° runs on into the half circle', () => {
    for (const t of [0.5, 4]) {
      expect(creaseSum(t, t, 360)).toBeCloseTo(-(Math.PI / 2) * t, 9);
      expect(Math.abs(creaseSum(t, t, 359.9999) - creaseSum(t, t, 360))).toBeLessThan(1e-5);
      // and from 270° it bends continuously out of the mitre
      expect(creaseSum(t, t, 270.0001)).toBeCloseTo(-t, 4);
    }
  });

  it('a sharp convex seam keeps the mitre: its faces come out short because a thick board cannot reach a sharp edge', () => {
    for (const t of [0.5, 4]) for (const a of [5, 30, 60, 89]) expect(creaseSum(t, t, a)).toBeCloseTo(t / Math.tan(rad(a) / 2), 9);
  });
});
