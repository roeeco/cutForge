// The flaps that come in as a box closes (PACXIO_PORT_PLAN.md §3 step 4, dust flaps and dividers): a hinged lid's tuck
// inside the front wall, a mailer's ears inside the side walls, dust flaps under a lid, a carton's end flaps. They are
// checked as glue flaps are (a hole under one, one past its board, two running into each other), and against the
// dividers in the box: a divider in a flap's way is named, and Fix makes it just lower; where no lower divider clears
// it (a tuck coming up from the floor at its end) it is named so, with no Fix. The Divider tool starts a divider under
// those flaps; a pasted divider, or one carried to another packaging style, settles under them.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';
import { paramsFor } from '../src/templates/dielines';
import { addDetail, addDividerLine, solve } from '../src/model/ops';
import { closingFlaps, foldIssues, GROOVE } from '../src/model/foldChecks';
import { validate } from '../src/model/validate';
import { canFix, fixIssue } from '../src/easy/fix';
import { dividerLine, planDividerLine } from '../src/easy/recipes';
import { dividerClipOf, pasteDivider } from '../src/easy/dividerTools';
import type { Design, MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const styled = (id: string, m: MaterialProfile, w = 80, dd = 55, h = 100): Design => {
  const s = styleById(id)!;
  return generate(templateById(s.structure)!, m, paramsFor(s, { w, d: dd, h, material: m })!);
};
const baseOf = (d: Design) => d.panels[Object.values(d.trays).find((t) => !t.lidOf)!.baseId];
/** Across the box from side wall to side wall, or from the front wall to the back. */
const across = (d: Design) => {
  const B = baseOf(d);
  return [
    { x: 5, y: B.h / 2 },
    { x: B.w - 5, y: B.h / 2 },
  ] as const;
};
const frontToBack = (d: Design) => {
  const B = baseOf(d);
  return [
    { x: B.w / 2, y: 5 },
    { x: B.w / 2, y: B.h - 5 },
  ] as const;
};
/** As tall as the Divider tool would make it if there were no flaps: the walls' height, less its gap. */
const wallHigh = (d: Design, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const g = structuredClone(d);
  for (const c of Object.values(g.connections)) if (c.kind === 'closure') c.geom = c.geom && { ...c.geom, flaps3d: [] };
  const p = planDividerLine(g, baseOf(g).id, a, b);
  return p?.kind === 'divider' ? p.height : NaN;
};
const hits = (d: Design) => validate(d).filter((i) => i.key === 'val.flapHitsDivider' || i.key === 'val.flapHitsDividerEnd');

describe('a hole under a flap that comes in as the box closes', () => {
  it("the hinged tray's tuck lies inside the front wall: a hole there is named, with the lid it comes from", () => {
    const d = styled('hingedTray', CARD);
    const f = closingFlaps(d).find((x) => d.panels[x.owner].name !== d.panels[x.panel].name && x.poly.length > 4)!;
    expect(f).toBeTruthy();
    const cx = f.poly.reduce((s, q) => s + q.x, 0) / f.poly.length,
      cy = f.poly.reduce((s, q) => s + q.y, 0) / f.poly.length;
    const hole = addDetail(d, f.panel, 'circle', 'cut', cx, cy, 6, 6)!;
    solve(d);
    const i = validate(d).find((x) => x.key === 'val.dustCovers')!;
    expect(i).toBeTruthy();
    expect(i.target).toEqual({ kind: 'detail', id: hole });
    expect(i.vars).toMatchObject({ panel: d.panels[f.panel].name, other: d.panels[f.owner].name });
  });
  it('a hole on that wall clear of the tuck is no problem', () => {
    const d = styled('hingedTray', CARD);
    const f = closingFlaps(d).find((x) => d.panels[x.owner].name !== d.panels[x.panel].name && x.poly.length > 4)!;
    const low = Math.min(...f.poly.map((q) => q.y));
    addDetail(d, f.panel, 'circle', 'cut', d.panels[f.panel].w / 2, low / 2, 6, 6);
    solve(d);
    expect(foldIssues(d).filter((x) => x.key === 'val.dustCovers')).toEqual([]);
  });
});

// The owner, 6 December 2026: a divider in a flap's way keeps its height and gets a groove for the flap (it was made
// lower, the whole of it, for one flap).
const grooves = (d: Design, id: string) => d.panels[id].details.filter((x) => x.id.startsWith(GROOVE));
/** A divider as it would be without its grooves (made before 6 December 2026, or its flaps moved since). */
const ungroove = (d: Design, id: string) => {
  d.panels[id].details = d.panels[id].details.filter((x) => !x.id.startsWith(GROOVE));
  solve(d);
};

describe('a divider in the way of a flap that comes in as the box closes', () => {
  it('the Divider tool makes it as tall as the walls, grooved for the dust flaps under a hinged lid (thick corrugated: 8 mm deep)', () => {
    const C4 = mat('corr-4');
    const d = styled('hingedTray', C4);
    const [a, b] = across(d);
    const tall = wallHigh(d, a, b);
    expect(tall).toBeGreaterThan(90);
    const r = dividerLine(d, baseOf(d).id, a, b)!;
    expect(r).toBeTruthy();
    expect(d.panels[r.id].h).toBeCloseTo(tall, 6);
    const gs = grooves(d, r.id);
    expect(gs.length).toBeGreaterThan(0);
    // down from its top edge, a few millimetres deep (the flap and the clearance), not the whole divider
    for (const g of gs) {
      expect(g.cy + g.h / 2).toBeGreaterThan(d.panels[r.id].h);
      expect(g.h).toBeLessThan(12);
    }
    expect(hits(d)).toEqual([]);
    expect(validate(d).filter((x) => x.pair?.includes(r.id) || x.target?.id === r.id)).toEqual([]);
  });
  it('as tall as the walls, it is named on the divider with the board the flap comes from; Fix grooves it, as tall', () => {
    const C4 = mat('corr-4');
    const d = styled('hingedTray', C4);
    const [a, b] = across(d);
    const id = addDividerLine(d, baseOf(d).id, a, b, wallHigh(d, a, b))!;
    ungroove(d, id);
    const was = d.panels[id].h;
    const i = hits(d)[0];
    expect(i.key).toBe('val.flapHitsDivider');
    expect(i.target).toEqual({ kind: 'panel', id });
    expect(Number(i.vars!.by)).toBeGreaterThan(0);
    expect(Number(i.vars!.by)).toBeLessThan(10);
    expect(canFix(i)).toBe(true);
    expect(fixIssue(d, i)).toBe(true);
    expect(d.panels[id].h).toBeCloseTo(was, 6);
    expect(grooves(d, id).length).toBeGreaterThan(0);
    expect(hits(d)).toEqual([]);
  });
  it("a mailer's ears come down inside the side walls: a divider from wall to wall is grooved at its ends where they reach", () => {
    const d = styled('tuckMailer', CARD);
    const [a, b] = across(d);
    const tall = wallHigh(d, a, b);
    const r = dividerLine(d, baseOf(d).id, a, b)!;
    expect(d.panels[r.id].h).toBeCloseTo(tall, 6);
    const gs = grooves(d, r.id);
    // one at each end, deeper than 10 (the ears reach down), running off the end (no sliver left)
    expect(gs).toHaveLength(2);
    for (const g of gs) expect(g.h).toBeGreaterThan(10);
    expect(Math.min(...gs.map((g) => g.cx - g.w / 2))).toBeLessThan(0);
    expect(Math.max(...gs.map((g) => g.cx + g.w / 2))).toBeGreaterThan(d.panels[r.id].w);
    expect(hits(d)).toEqual([]);
    // one without its grooves: Fix cuts them
    const g = styled('tuckMailer', CARD);
    const id = addDividerLine(g, baseOf(g).id, a, b, tall)!;
    ungroove(g, id);
    const is = hits(g);
    expect(is.length).toBeGreaterThan(0);
    expect(is.every((x) => x.key === 'val.flapHitsDivider' && x.target.id === id)).toBe(true);
    expect(fixIssue(g, is[0])).toBe(true);
    expect(hits(g)).toEqual([]);
  });
  it("a tuck end carton's bottom tuck comes up inside the front wall from the floor: no lower divider clears it; Fix ends the divider short of it", () => {
    const d = styled('ste', CARD);
    const [a, b] = frontToBack(d);
    const r = dividerLine(d, baseOf(d).id, a, b)!;
    const end = hits(d).filter((x) => x.key === 'val.flapHitsDividerEnd');
    expect(end.length).toBe(1);
    // the box is closed before its dividers go in: one end stops clear of the tuck, free
    expect(canFix(end[0])).toBe(true);
    const w0 = d.panels[r.id].w;
    expect(fixIssue(d, end[0])).toBe(true);
    expect(hits(d)).toEqual([]);
    expect(d.panels[r.id].divider!.stop!.filter((x) => x != null)).toHaveLength(1);
    expect(d.panels[r.id].w).toBeLessThan(w0);
    expect(w0 - d.panels[r.id].w).toBeLessThan(10);
  });
  it('a divider clear of every flap is no problem: lower than the tuck, and away from the walls it tucks into', () => {
    const d = styled('hingedTray', CARD);
    const [a, b] = across(d);
    dividerLine(d, baseOf(d).id, a, b);
    expect(hits(d)).toEqual([]);
    expect(foldIssues(d)).toEqual([]);
  });
  it('a divider pasted into a mailer is grooved for its ears', () => {
    const src = styled('hingedTray', CARD);
    const [a, b] = across(src);
    const r = dividerLine(src, baseOf(src).id, a, b)!;
    const clip = dividerClipOf(src, r.id)!;
    const d = styled('tuckMailer', CARD);
    const id = pasteDivider(d, clip, baseOf(d).id)!;
    expect(id).toBeTruthy();
    expect(d.panels[id].h).toBeCloseTo(clip.h, 6);
    expect(grooves(d, id).length).toBeGreaterThan(0);
    expect(hits(d)).toEqual([]);
  });
});
