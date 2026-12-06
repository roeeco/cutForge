// PACXIO_PORT_PLAN.md §4, Part B: known dielines that fit. A box however it was made is read as its inside sizes,
// footprint and opening; the known styles that keep those in its material, keep what it is good for and do something
// better are offered, each with what it does better and what it costs more; using one swaps the design for it in one
// undo step, at the same inside sizes, the student's shapes moving with their wall.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';
import { addDetail, addDividerLine, addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { dividersOn } from '../src/model/dividers';
import { validate } from '../src/model/validate';
import { foldIssues } from '../src/model/foldChecks';
import { setBoxSize, boxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { trayRing } from '../src/model/cartons';
import { toWorld } from '../src/model/frame';
import { mainTray } from '../src/templates/structures/box';
import { useStore } from '../src/store/store';
import { advantages, buildStyle, candidatesFor, drawbacks, leftBehind, measure, net, paramsFor, readBox, replaceWith, swapForDieline, traitsOf, type Measure } from '../src/templates/dielines';
import type { Design, MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5'), C16 = mat('corr-1.6'), PLY = mat('ply-3');

/** A box built by hand: a base, walls grown all round, sized by its inside; a lid if asked. */
function handBox(m: MaterialProfile, w: number, dd: number, h: number, lid?: 'hinged' | 'liftoff') {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, w, dd);
  const t = addTray(d, b, h)!;
  setBoxSize(d, t, { w, d: dd, h }, 'inside');
  solve(d);
  if (lid) setBoxLid(d, t, lid);
  solve(d);
  return { d, t };
}
/** A known style at the given inside sizes. */
function styled(id: string, m: MaterialProfile, w = 80, dd = 55, h = 100): Design {
  const s = styleById(id)!;
  return generate(templateById(s.structure)!, m, paramsFor(s, { w, d: dd, h, material: m })!);
}
const kinds = (xs: { kind: string; trait?: string }[]) => xs.map((a) => (a.kind === 'trait' ? `trait:${a.trait}` : a.kind));

describe('reading a box', () => {
  it('a hand-built tray: its inside sizes, open', () => {
    const { d, t } = handBox(CARD, 120, 80, 50);
    const b = readBox(d)!;
    expect(b.tray).toBe(t);
    expect([b.w, b.d, b.h].map((x) => Math.round(x * 100) / 100)).toEqual([120, 80, 50]);
    expect(b.opening).toBe('open');
  });
  it('with a lid that lifts off, or a hinged one: closed', () => {
    expect(readBox(handBox(CARD, 120, 80, 50, 'liftoff').d)!.opening).toBe('closed');
    expect(readBox(handBox(C16, 120, 80, 50, 'hinged').d)!.opening).toBe('closed');
  });
  it('a carton is closed; a sleeve open at both ends and a lone board are no box', () => {
    expect(readBox(styled('rte', CARD))!.opening).toBe('closed');
    expect(readBox(styled('openSleeve', CARD))).toBeNull();
    const d = createDesign(CARD);
    addRootPanel(d, 0, 0, 100, 60);
    expect(readBox(d)).toBeNull();
  });
});

describe('what a box is good for (phase 5), measured from its record and joints', () => {
  const has = (d: Design, yes: string[], no: string[] = []) => {
    const tr = traitsOf(d);
    for (const x of yes) expect(tr, `${x} in ${tr}`).toContain(x);
    for (const x of no) expect(tr, `${x} not in ${tr}`).not.toContain(x);
  };
  it('a reverse tuck carton closes again and folds flat; it is glued at its seam', () => has(styled('rte', CARD), ['reclosable', 'flatPacks'], ['noGlue', 'lockingBottom']));
  it('a four-corner locking tray: no glue, corners that lock, folds flat; it does not close', () => has(styled('lockTray', CARD, 120, 80, 50), ['noGlue', 'cornerLocks', 'flatPacks'], ['reclosable']));
  it('a snap-lock bottom', () => has(styled('tuckSnap', CARD), ['lockingBottom', 'reclosable']));
  it('a roll-end tuck mailer: double walls, no glue, closes again', () => has(styled('tuckMailer', CARD, 120, 80, 50), ['doubleWalls', 'noGlue', 'reclosable']));
  it('a hanger, a window, a tear strip', () => {
    has(styled('rteHanger', CARD), ['hangs']);
    has(styled('windowCarton', CARD), ['window']);
    has(styled('tearMailer', CARD, 120, 80, 50), ['tearStrip'], ['reclosable']);
  });
  it('a hand-built card box with glued corners and a lift-off lid closes again; nothing else', () => expect(traitsOf(handBox(CARD, 120, 80, 50, 'liftoff').d)).toEqual(['reclosable']));
});

describe('advantages and drawbacks', () => {
  const M = (o: Partial<Measure>): Measure => ({ pieces: 1, sheets: 1, board: 1000, cut: 1000, glue: 4, tabs: 0, traits: [], ...o });
  it('less of what costs, and what it is good for that the design is not', () => {
    const cur = M({ pieces: 2, glue: 8, traits: ['reclosable'] });
    const c = M({ pieces: 1, glue: 0, board: 950, cut: 900, traits: ['reclosable', 'noGlue', 'doubleWalls'] });
    expect(kinds(advantages(cur, c))).toEqual(['fewerPieces', 'noGlue', 'lessBoard', 'shorterCut', 'trait:doubleWalls']);
    expect(drawbacks(cur, c)).toEqual([]);
  });
  it('board under 5% and cut under 10% are not named; glue named once', () => {
    const cur = M({});
    expect(kinds(advantages(cur, M({ board: 960, cut: 910, glue: 1 })))).toEqual(['lessGlue']);
    expect(kinds(advantages(cur, M({ glue: 0, tabs: 2 })))).toEqual(['lessGlue']);
  });
  it('the drawbacks the other way round: glue where there was none, more board, more cutting', () => {
    const cur = M({ glue: 0, tabs: 4, traits: ['noGlue'] });
    expect(kinds(drawbacks(cur, M({ glue: 1, tabs: 0, board: 1200, cut: 1500, pieces: 2, sheets: 2 })))).toEqual(['morePieces', 'needsGlue', 'moreBoard', 'moreSheets', 'longerCut']);
    expect(drawbacks(cur, M({ glue: 0, tabs: 6 }))).toEqual([{ kind: 'moreJoints', n: 2 }]);
  });
  it('the cut counts half in the balance', () => {
    expect(net({ advantages: [{ kind: 'noGlue' }], drawbacks: [{ kind: 'longerCut', pct: 40 }] })).toBe(0.5);
    expect(net({ advantages: [{ kind: 'shorterCut', pct: 20 }], drawbacks: [{ kind: 'moreBoard', pct: 8 }] })).toBe(-0.5);
  });
});

describe('candidates for a box built by hand', () => {
  /** Every candidate keeps the box: its inside sizes, its opening, what it is good for; and is worth offering. */
  function sound(d: Design) {
    const box = readBox(d)!, cur = measure(d);
    const cs = candidatesFor(d, box, cur);
    for (const c of cs) {
      const b = buildStyle(c.style, box)!;
      const i = boxSize(b.design, mainTray(b.design)!, 'inside')!;
      expect(Math.abs(i.w - box.w) + Math.abs(i.d - box.d) + Math.abs(i.h - box.h), c.style.id).toBeLessThanOrEqual(0.3);
      expect(readBox(b.design)!.opening, c.style.id).toBe(box.opening);
      for (const t of cur.traits) expect(c.measure.traits, `${c.style.id} keeps ${t}`).toContain(t);
      expect(c.advantages.length, c.style.id).toBeGreaterThan(0);
      expect(net(c), c.style.id).toBeGreaterThanOrEqual(0);
    }
    // one per line: no two read the same
    expect(new Set(cs.map((c) => JSON.stringify([c.advantages, c.drawbacks]))).size).toBe(cs.length);
    return cs;
  }
  const find = (cs: ReturnType<typeof sound>, id: string) => cs.find((c) => c.style.id === id);

  it('card, open, 120 × 80 × 50: the four-corner locking tray, without glue', () => {
    const c = find(sound(handBox(CARD, 120, 80, 50).d), 'lockTray');
    expect(c).toBeTruthy();
    expect(kinds(c!.advantages)).toEqual(expect.arrayContaining(['noGlue', 'trait:cornerLocks']));
  }, 60000);
  // its corners are glued since 6 December 2026 (glue flaps by default on corrugated): fewer glued joints, or none
  it('corrugated, open: one with less glue', () => {
    const cs = sound(handBox(C16, 120, 80, 50).d);
    expect(cs.some((c) => c.advantages.some((a) => a.kind === 'lessGlue' || a.kind === 'noGlue'))).toBe(true);
  }, 60000);
  for (const [w, dd, h] of [
    [120, 80, 50],
    [80, 60, 150],
  ])
    it(`card with a lid that lifts off, ${w} × ${dd} × ${h}: a hinged tray of one piece; a carton with a locking bottom; nothing that does not close again`, () => {
      const cs = sound(handBox(CARD, w, dd, h, 'liftoff').d);
      expect(kinds(find(cs, 'hingedTray')?.advantages ?? [])).toContain('fewerPieces');
      expect(cs.some((c) => c.measure.traits.includes('lockingBottom'))).toBe(true);
      expect(cs.every((c) => c.measure.traits.includes('reclosable'))).toBe(true);
    }, 60000);
  it('plywood with a lid that lifts off: the hinged tray, a piece fewer and less board', () => {
    const c = find(sound(handBox(PLY, 120, 80, 50, 'liftoff').d), 'hingedTray');
    expect(kinds(c?.advantages ?? [])).toEqual(expect.arrayContaining(['fewerPieces', 'lessBoard']));
  }, 60000);
  it('plywood, open: nothing does better than a finger-jointed tray', () => expect(sound(handBox(PLY, 120, 80, 50).d)).toEqual([]), 60000);
  // 6 December 2026 (the owner): "user designs cannot be swapped with more efficient fefco ones (sometimes one option is
  // available)": a box glued from five boards read the same as its tray folded from one piece, so it was never offered it
  for (const m of [CARD, C16, mat('corr-4')])
    it(`${m.id}, open, walls glued on as their own boards: its own tray folded from one piece is offered, as better`, () => {
      const d = createDesign(m);
      const b = addRootPanel(d, 0, 0, 120, 80);
      const t = addTray(d, b, 50, { wallKind: 'glue' })!;
      setBoxSize(d, t, { w: 120, d: 80, h: 50 }, 'inside');
      solve(d);
      const cs = sound(d);
      const c = find(cs, 'openTray');
      expect(c, cs.map((x) => x.style.id).join()).toBeTruthy();
      expect(c!.same).toBe(true);
      expect(c!.better).toBe(true);
      expect(kinds(c!.advantages)).toEqual(expect.arrayContaining(['fewerPieces', 'lessGlue']));
      expect(cs.length).toBeGreaterThanOrEqual(2);
    }, 60000);
  it('folded from one piece already, the tray is not offered to itself', () => {
    const cs = candidatesFor(handBox(CARD, 120, 80, 50).d, undefined, undefined, { all: true });
    expect(cs.map((c) => c.style.id)).not.toContain('openTray');
  }, 60000);
  it('with all: the better ones first, then the others that fit, each with its trade-off', () => {
    const d = handBox(CARD, 120, 80, 50).d;
    const cs = candidatesFor(d, undefined, undefined, { all: true });
    const firstOther = cs.findIndex((c) => !c.better);
    expect(cs.slice(0, firstOther < 0 ? cs.length : firstOther).every((c) => c.better)).toBe(true);
    expect(cs.slice(firstOther).every((c) => !c.better)).toBe(true);
    // the better ones are the default offer
    expect(cs.filter((c) => c.better).map((c) => c.style.id)).toEqual(candidatesFor(d).map((c) => c.style.id));
    // a card tray: the counter display fits too, at a cost
    const other = find(cs as ReturnType<typeof sound>, 'counterDisplay');
    expect(other?.better).toBe(false);
    expect(other!.drawbacks.length).toBeGreaterThan(0);
    // every one keeps the box's sizes and opening
    const box = readBox(d)!;
    for (const c of cs) expect(readBox(buildStyle(c.style, box)!.design)!.opening, c.style.id).toBe('open');
  }, 60000);
  it('with all, one that lacks what the box is good for comes after those that keep it, and says what it lacks', () => {
    const d = handBox(CARD, 120, 80, 50, 'liftoff').d;
    const cs = candidatesFor(d, undefined, undefined, { all: true });
    const lacking = cs.filter((c) => c.loses.length);
    expect(lacking.length).toBeGreaterThan(0);
    for (const c of lacking) expect(c.better).toBe(false);
    const i = cs.findIndex((c) => c.loses.length);
    expect(cs.slice(i).every((c) => c.loses.length > 0)).toBe(true);
  }, 60000);
  it('a known style is not offered itself, nor one that reads the same', () => {
    const d = styled('rte', CARD);
    const cs = sound(d);
    expect(cs.map((c) => c.style.id)).not.toContain('rte');
    expect(cs.filter((c) => c.style.id === 'rte' || c.style.id === 'ste').length).toBeLessThanOrEqual(1);
  }, 60000);
});

describe('using one', () => {
  const centre = (d: Design) => {
    const B = d.panels[d.trays[mainTray(d)!].baseId];
    return toWorld(B.frame, B.w / 2, B.h / 2, 0);
  };
  it('the box keeps its inside sizes and its place; a shape on a wall moves to the same wall, the same place from its middle', () => {
    const { d, t } = handBox(CARD, 120, 80, 50, 'liftoff');
    d.name = 'My box';
    const front = trayRing(d, d.trays[t]).find((r) => r.edge === 'e0')!.wall;
    const F = d.panels[front];
    addDetail(d, front, 'circle', 'cut', F.w / 2 + 10, F.h / 2 - 5, 12, 12);
    solve(d);
    const s = styleById('hingedTray')!;
    const box = readBox(d)!;
    const r = swapForDieline(d, s.structure, paramsFor(s, box)!)!;
    const n = r.design;
    expect(n.name).toBe('My box');
    expect(n.id).toBe(d.id);
    const i = boxSize(n, mainTray(n)!, 'inside')!;
    expect(Math.abs(i.w - box.w) + Math.abs(i.d - box.d) + Math.abs(i.h - box.h)).toBeLessThanOrEqual(0.3);
    const c0 = centre(d), c1 = centre(n);
    for (let k = 0; k < 3; k++) expect(c1[k]).toBeCloseTo(c0[k], 6);
    const nf = trayRing(n, n.trays[mainTray(n)!]).find((r) => r.edge === 'e0')!.wall;
    const G = n.panels[nf];
    const moved = G.details.filter((x) => x.shape === 'circle' && x.w === 12);
    expect(moved.length).toBe(1);
    expect(moved[0].cx - G.w / 2).toBeCloseTo(10, 6);
    expect(moved[0].cy - G.h / 2).toBeCloseTo(-5, 6);
    expect(r.left).toEqual({ boards: [], shapes: [] });
  }, 60000);
  /** A hand-built box with two dividers crossing in its middle, and a hole in the first one away from the crossing. */
  function divided(m: MaterialProfile, lid?: 'hinged' | 'liftoff') {
    const { d, t } = handBox(m, 120, 80, 50, lid);
    const B = d.panels[d.trays[t].baseId];
    const a = addDividerLine(d, B.id, { x: B.w / 2 - 10, y: 2 }, { x: B.w / 2 - 10, y: B.h - 2 }, 40)!;
    const c = addDividerLine(d, B.id, { x: 2, y: B.h / 2 + 5 }, { x: B.w - 2, y: B.h / 2 + 5 }, 40)!;
    expect(a && c).toBeTruthy();
    const A = d.panels[a];
    addDetail(d, a, 'circle', 'cut', A.w / 4, A.h / 2, 8, 8);
    solve(d);
    return { d, t, ids: [a, c] };
  }
  /** Each divider on a box's base: its line from the base's middle, its height and the 8 mm holes on it. */
  const lines = (d: Design) => {
    const B = d.panels[d.trays[mainTray(d)!].baseId];
    return dividersOn(d, B.id).map((id) => {
      const P = d.panels[id];
      return { x: P.divider!.at.x - B.w / 2, y: P.divider!.at.y - B.h / 2, rot: P.divider!.rot, h: P.h, grooves: P.details.filter((x) => x.id.startsWith('groove:')).length, holes: P.details.filter((x) => x.w === 8).map((x) => [x.cx - P.w / 2, x.cy - P.h / 2]) };
    });
  };
  it("the dividers come along: the same lines from the base's middle, as tall (grooved for the new lid's flaps), the student's shapes on them", () => {
    const { d } = divided(CARD, 'liftoff');
    const before = lines(d);
    expect(before.length).toBe(2);
    const issues = validate(d).map((x) => x.key);
    // the hinged tray's lid tucks in inside the front wall, where the first one ends; the mailer's also has ears inside
    // the side walls, where the second one ends: those are grooved for them, as tall (6 December 2026: they were made
    // lower); the lift-off lid has no flaps
    const grooved: Record<string, boolean[]> = { hingedTray: [true, false], trayLid: [false, false], tuckMailer: [true, true] };
    for (const id of ['hingedTray', 'trayLid', 'tuckMailer']) {
      const s = styleById(id)!;
      const r = swapForDieline(d, s.structure, paramsFor(s, readBox(d)!)!)!;
      const after = lines(r.design);
      expect(after.length, id).toBe(2);
      expect(foldIssues(r.design).filter((x) => x.key.startsWith('val.flapHits')), id).toEqual([]);
      after.forEach((x, i) => {
        expect(x.x, id).toBeCloseTo(before[i].x, 6);
        expect(x.y, id).toBeCloseTo(before[i].y, 6);
        expect(x.rot, id).toBeCloseTo(before[i].rot, 6);
        expect(x.h, `${id} ${i}`).toBeCloseTo(before[i].h, 6);
        expect(x.grooves > 0, `${id} ${i}`).toBe(grooved[id][i]);
        expect(x.holes.length, id).toBe(before[i].holes.length);
        x.holes.forEach((q, k) => {
          expect(q[0], id).toBeCloseTo(before[i].holes[k][0], 6);
          expect(q[1], id).toBeCloseTo(before[i].holes[k][1], 6);
        });
      });
      expect(r.left, id).toEqual({ boards: [], shapes: [] });
      expect(leftBehind(d, s.structure, paramsFor(s, readBox(d)!)!), id).toEqual({ boards: [], shapes: [] });
      // they cross and meet the walls as in the old box: no new trouble
      expect(validate(r.design).map((x) => x.key).filter((k) => !issues.includes(k)), id).toEqual([]);
    }
  }, 120000);
  it('a candidate is built and measured with the dividers in it', () => {
    const { d } = divided(CARD);
    const box = readBox(d)!;
    expect(box.dividers!.length).toBe(2);
    const b = buildStyle(styleById('lockTray')!, box)!;
    expect(b).toBeTruthy();
    expect(lines(b.design).length).toBe(2);
    expect(b.measure.pieces).toBeGreaterThanOrEqual(measure(handBox(CARD, 120, 80, 50).d).pieces);
  }, 60000);
  it('a carton with no base of its own names the dividers it cannot take', () => {
    const { d, ids } = divided(CARD, 'liftoff');
    const s = styleById('rte')!;
    const p = paramsFor(s, readBox(d)!)!;
    expect(leftBehind(d, s.structure, p).boards).toEqual(ids);
    const r = swapForDieline(d, s.structure, p)!;
    expect(r.left.boards).toEqual(ids);
    expect(Object.values(r.design.panels).filter((x) => x.divider).length).toBe(0);
  }, 60000);
  it('what cannot come along is named first: a board outside the box, shapes on a base the new box has none of', () => {
    const { d, t } = handBox(C16, 120, 80, 50);
    addRootPanel(d, 300, 0, 40, 40);
    addDetail(d, d.trays[t].baseId, 'circle', 'cut', 60, 40, 10, 10);
    solve(d);
    const s = styleById('hsc')!;
    const p = paramsFor(s, readBox(d)!)!;
    const lb = leftBehind(d, s.structure, p);
    expect(lb.boards.length).toBe(1);
    expect(lb.shapes.map((x) => x.n)).toEqual([1]);
  }, 60000);
  describe('in the store', () => {
    beforeEach(() => {
      useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false });
    });
    it('one undo step brings the box back exactly', () => {
      const { d } = handBox(CARD, 120, 80, 50, 'liftoff');
      const st = useStore.getState();
      st.replaceDesign(d);
      const before = JSON.stringify(useStore.getState().design);
      const s = styleById('hingedTray')!;
      const r = swapForDieline(useStore.getState().design, s.structure, paramsFor(s, readBox(d)!)!)!;
      useStore.getState().apply((x) => replaceWith(x as Design, r.design));
      expect(useStore.getState().design.template?.id).toBe(s.structure);
      expect(useStore.getState().past.length).toBe(1);
      useStore.getState().undo();
      expect(JSON.stringify(useStore.getState().design)).toBe(before);
    }, 60000);
  });
});
