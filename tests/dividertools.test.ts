// The Divider tool beyond the Board tool (the owner, 5 December 2026: "automatic parallel line snapping to other
// dividers, easy copy and paste and so on … explore what else"): a click splits a compartment, Ctrl+D repeats a
// divider at its spacing, Ctrl+C / Ctrl+V copy one, the arrows nudge it, a row is made into N equal compartments, a box
// is divided into rows × columns at once, and a drawn line snaps parallel or square to a divider or wall.
import { describe, expect, it } from 'vitest';
import { addDividerLine, addPolygonPanel, addRootPanel, autoConnect, createDesign, growPanel, rotatePlaced, solve } from '../src/model/ops';
import { dividerRow, dividersOn, rowGaps, snapDividerLine } from '../src/model/dividers';
import { compartments } from '../src/easy/objects';
import { MATERIALS } from '../src/model/materials';
import { validate } from '../src/model/validate';
import { dividerClipOf, divideGrid, divideGridLines, duplicateDivider, nudgeDivider, pasteDivider, rowCompartments, setRowCompartments, splitAt, splitLine } from '../src/easy/dividerTools';
import type { Design, MaterialProfile } from '../src/model/types';

const [CARD, , , PLY] = MATERIALS;

/** A 160 × 110 box (inside about 154 × 104 in 3 mm plywood) with walls standing on its edges. */
function box(m: MaterialProfile = PLY) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 160, 110);
  const kind = m.kind === 'plywood' ? 'finger' : 'fold';
  const walls = [0, 1, 2, 3].map((e) => growPanel(d, base, e, { height: 50, angle: 90, dir: 'up', kind })!.panelId);
  autoConnect(d);
  return { d, base, walls };
}
const edit = <T,>(d: Design, f: () => T): T => {
  const r = f();
  solve(d);
  autoConnect(d);
  return r;
};
const sizes = (d: Design, base: string) => compartments(d, base).map((c) => Math.round(((c.x1 - c.x0) * (c.y1 - c.y0)) / 100)).sort((a, b) => a - b);
const errors = (d: Design) => validate(d).map((i) => i.key);
const gaps = (d: Design, id: string) => rowGaps(dividerRow(d, id)!);

describe('a click splits a compartment', () => {
  it('an empty box: across its longer side, in the middle', () => {
    const { d, base } = box();
    const l = splitLine(d, base, { x: 40, y: 30 })!;
    expect(l).toBeTruthy();
    // across the 160 mm length: a line along y, at x = 80
    expect(Math.abs(l.a.x - l.b.x)).toBeLessThan(1e-6);
    expect(l.a.x).toBeCloseTo(80, 1);
    const id = edit(d, () => splitAt(d, base, { x: 40, y: 30 }))!;
    expect(gaps(d, id)[0]).toBeCloseTo(gaps(d, id)[1], 1);
    expect(compartments(d, base)).toHaveLength(2);
    expect(errors(d)).toEqual([]);
  });

  it('again in one half: that half only, across its longer side', () => {
    const { d, base } = box();
    edit(d, () => splitAt(d, base, { x: 40, y: 30 }));
    // the left half is about 75 × 104: split across y now
    const id = edit(d, () => splitAt(d, base, { x: 40, y: 30 }))!;
    const r = dividerRow(d, id)!;
    expect(Math.abs(r.n.y)).toBeCloseTo(1, 6);
    expect(compartments(d, base)).toHaveLength(3);
    // the right half is untouched
    expect(sizes(d, base)[2]).toBeGreaterThan(sizes(d, base)[0] * 1.8);
  });

  it('off the box: nothing', () => {
    const { d, base } = box();
    expect(splitLine(d, base, { x: -20, y: 30 })).toBeNull();
  });
});

describe('Ctrl+D, Ctrl+C and Ctrl+V', () => {
  it('Ctrl+D repeats the spacing: three compartments of the same width, then a fourth', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    // its compartment by the left wall, about 37 mm, repeated towards the other wall
    const g0 = Math.min(...gaps(d, a));
    const has = (id: string) => gaps(d, id).some((x) => Math.abs(x - g0) < 0.1);
    const b = edit(d, () => duplicateDivider(d, a))!;
    expect(b).toBeTruthy();
    expect(has(b)).toBe(true);
    expect(d.panels[b].divider!.at.x).toBeGreaterThan(d.panels[a].divider!.at.x);
    const c = edit(d, () => duplicateDivider(d, b))!;
    expect(has(c)).toBe(true);
    expect(d.panels[c].divider!.at.x).toBeGreaterThan(d.panels[b].divider!.at.x);
    expect(compartments(d, base)).toHaveLength(4);
    expect(errors(d)).toEqual([]);
  });

  it('where no compartment of that width fits, the copy splits the larger one beside it', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 80, y: 10 }, { x: 80, y: 100 }, 35))!;
    const b = edit(d, () => duplicateDivider(d, a))!;
    const [x, y] = gaps(d, b);
    expect(x).toBeCloseTo(y, 1);
  });

  it('Ctrl+C then Ctrl+V: into its own box beside it; into another box through its middle, turned as it was', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    const clip = dividerClipOf(d, a)!;
    const b = edit(d, () => pasteDivider(d, clip, null))!;
    expect(b).toBeTruthy();
    expect(dividersOn(d, base)).toHaveLength(2);
    // another box
    const other = addRootPanel(d, 300, 0, 120, 80);
    for (const e of [0, 1, 2, 3]) growPanel(d, other, e, { height: 40, angle: 90, dir: 'up', kind: 'finger' });
    edit(d, () => undefined);
    const c = edit(d, () => pasteDivider(d, clip, other))!;
    expect(c).toBeTruthy();
    expect(d.panels[c].place?.host).toBe(other);
    expect(gaps(d, c)[0]).toBeCloseTo(gaps(d, c)[1], 1);
    // the one it was copied from deleted: pasted where it stood
    const { d: e, base: eb } = box();
    const x = edit(e, () => addDividerLine(e, eb, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    const cx = dividerClipOf(e, x)!;
    edit(e, () => (e.order = e.order.filter((i) => i !== x), delete e.panels[x]));
    const y = edit(e, () => pasteDivider(e, cx, null))!;
    expect(e.panels[y].divider!.at.x).toBeCloseTo(40, 3);
  });
});

describe('the arrow keys and N compartments', () => {
  it('an arrow across a divider moves it, along it does nothing; it stops short of the walls', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    const g = gaps(d, a)[0];
    expect(nudgeDivider(d, a, 1, 0)).toBe(true);
    expect(Math.abs(gaps(d, a)[0] - g)).toBeCloseTo(1, 1);
    expect(nudgeDivider(d, a, 0, 10)).toBe(false);
    for (let k = 0; k < 20; k++) nudgeDivider(d, a, -10, 0);
    expect(Math.min(...gaps(d, a))).toBeGreaterThanOrEqual(0.4);
  });

  it('a row of one divider made into 5 equal compartments, then 3', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    expect(rowCompartments(d, a)).toBe(2);
    expect(edit(d, () => setRowCompartments(d, a, 5))).toBe(true);
    expect(rowCompartments(d, a)).toBe(5);
    const ws = dividersOn(d, base).flatMap((id) => gaps(d, id));
    expect(Math.max(...ws) - Math.min(...ws)).toBeLessThan(0.2);
    expect(edit(d, () => setRowCompartments(d, a, 3))).toBe(true);
    expect(dividersOn(d, base)).toHaveLength(2);
    expect(d.panels[a]).toBeTruthy();
    expect(compartments(d, base)).toHaveLength(3);
    expect(errors(d)).toEqual([]);
    // too many to fit
    expect(setRowCompartments(d, a, 60)).toBe(false);
  });
});

describe('a box divided into rows × columns', () => {
  for (const m of [PLY, CARD])
    it(`${m.id}: 2 × 3, every divider from wall to wall, six equal compartments; again 3 × 2 replaces them`, () => {
      const { d, base } = box(m);
      expect(divideGridLines(d, base, 2, 3)).toHaveLength(3);
      expect(edit(d, () => divideGrid(d, base, 2, 3))).toBe(3);
      const s = sizes(d, base);
      expect(s).toHaveLength(6);
      expect(s[5] - s[0]).toBeLessThanOrEqual(1);
      expect(errors(d)).toEqual([]);
      expect(edit(d, () => divideGrid(d, base, 3, 2))).toBe(3);
      expect(dividersOn(d, base)).toHaveLength(3);
      expect(compartments(d, base)).toHaveLength(6);
    });

  it('too many to fit leaves the box as it was', () => {
    const { d, base } = box();
    edit(d, () => divideGrid(d, base, 2, 2));
    expect(divideGrid(d, base, 2, 80)).toBeNull();
    expect(dividersOn(d, base)).toHaveLength(2);
  });
});

describe('drawing snaps parallel to a divider or a wall', () => {
  it('a line drawn near an angled divider takes its direction', () => {
    const { d, base } = box();
    const a = edit(d, () => addDividerLine(d, base, { x: 40, y: 10 }, { x: 40, y: 100 }, 35))!;
    edit(d, () => rotatePlaced(d, a, 17));
    const rot = d.panels[a].divider!.rot;
    const raw = (rot + 2.5) * (Math.PI / 180);
    const l = snapDividerLine(d, base, { x: 100, y: 20 }, { x: 100 + 60 * Math.cos(raw), y: 20 + 60 * Math.sin(raw) }, 'grid', 2);
    const got = (Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x) * 180) / Math.PI;
    expect(Math.abs(((got - rot + 540) % 180) - 0) < 1e-6 || Math.abs(((got - rot + 540) % 180) - 180) < 1e-6).toBe(true);
  });

  it('and to a slanted wall of a polygon box', () => {
    const d = createDesign(PLY);
    const base = addPolygonPanel(d, 0, 0, [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 110, y: 90 }, { x: 0, y: 90 }])!;
    solve(d);
    for (const e of d.panels[base].sketch.kind === 'poly' ? d.panels[base].sketch.edgeIds : []) growPanel(d, base, e, { height: 40, angle: 90, dir: 'up', kind: 'finger' });
    edit(d, () => undefined);
    const slant = (Math.atan2(90, -30) * 180) / Math.PI;
    const raw = (slant - 3) * (Math.PI / 180);
    const l = snapDividerLine(d, base, { x: 60, y: 10 }, { x: 60 + 50 * Math.cos(raw), y: 10 + 50 * Math.sin(raw) }, 'grid', 2);
    const got = (Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x) * 180) / Math.PI;
    expect(Math.min(Math.abs(got - slant), Math.abs(Math.abs(got - slant) - 180))).toBeLessThan(1e-6);
    // far from any of them: the grid as before
    const raw2 = 60 * (Math.PI / 180);
    const l2 = snapDividerLine(d, base, { x: 60, y: 10 }, { x: 60 + 50 * Math.cos(raw2), y: 10 + 50 * Math.sin(raw2) }, 'grid', 2);
    expect(Math.round((Math.atan2(l2.b.y - l2.a.y, l2.b.x - l2.a.x) * 180) / Math.PI) % 90).toBe(0);
  });
});
