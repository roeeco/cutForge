// Top flaps and open corners (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0416, 0403; after pacxio's tray lid
// of two long flaps): two half-width lid flaps on the long walls, meeting in the middle, dust ears inside the end walls;
// on a tray whose end walls carry the corner flaps (0416), or whose end walls are rolled and whose corners are open (0403).
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { flapsOn, longWalls } from '../src/model/displayTray';
import { topFlapsOf } from '../src/model/topFlaps';
import { hasRollEnds } from '../src/model/rollEnd';
import { mainTray } from '../src/templates/structures/box';
import { standardOf } from '../src/standards/name';
import { stdById } from '../src/standards/entries';
import { findEdge, segLength } from '../src/model/edges';
import { tOf } from '../src/model/materials';

const box = templateById('box')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = at('card-0.5'), CORR = at('corr-1.6'), CORR4 = at('corr-4');
const W0416 = { lid: 'none', flapsOn: 'end', topFlaps: 'half' };
const W0403 = { lid: 'none', double: 'sides', cornerJoin: 'open', topFlaps: 'half' };
// (0411, a slotted case on its side: the corner flaps on the long walls, its sides)
const W0411 = { lid: 'none', flapsOn: 'long', topFlaps: 'half' };

describe('top flaps', () => {
  for (const m of [CARD, CORR, CORR4])
    for (const [name, w] of [['0416', W0416], ['0403', W0403], ['0411', W0411]] as const)
      for (const s of [{ width: 160, depth: 110, height: 45 }, { width: 120, depth: 90, height: 40 }, { width: 200, depth: 120, height: 60 }])
        it(`${name} on ${m.id} at ${s.width}×${s.depth}×${s.height} builds clean`, () => {
          const d = generate(box, m, { ...defaults(box), ...w, ...s });
          expect(buildsClean(d)).toBe(true);
          expect(topFlapsOf(d, mainTray(d)!).length).toBe(2);
        });

  it('each flap is half the inside across, short of the end walls by a board and a clearance at each end, with a dust ear at each', () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0416, width: 160, depth: 110, height: 45 });
    const t = mainTray(d)!;
    const long = longWalls(d, t)!;
    const tw = tOf(d, long[0]), c = CORR.clearance;
    for (const id of topFlapsOf(d, t)) {
      const f = d.panels[id];
      expect(f.h).toBeCloseTo(110 / 2 - c / 2, 6);
      expect(segLength(findEdge(f, 'e2')!)).toBeCloseTo(160 + 2 * tw - 2 * (tw + c), 6);
      expect(f.edgeFlaps!.map((x) => [findEdge(f, x.edge)!.key, x.shape]).sort()).toEqual([['e1', 'dust'], ['e3', 'dust']]);
    }
    expect(flapsOn(d, t)).toBe('end');
  });

  it("0403's corners are open and its end walls rolled", () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0403 });
    const t = mainTray(d)!;
    expect(hasRollEnds(d, t)).toBe(true);
    const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId === t && c.b.edge !== 'face');
    expect(corners.length).toBe(4);
    expect(corners.every((c) => c.kind === 'butt')).toBe(true);
  });

  it('offered on an open box of straight walls of card or corrugated', () => {
    for (const key of ['topFlaps', 'cornerJoin']) {
      const when = (p: Record<string, unknown>, m = CORR) => box.params.find((x) => x.key === key)!.when!(p as never, m);
      expect(when({ ...defaults(box), lid: 'none' })).toBe(true);
      expect(when({ ...defaults(box), lid: 'hinged' })).toBe(false);
      expect(when({ ...defaults(box), lid: 'none', display: 'low' })).toBe(false);
      expect(when({ ...defaults(box), lid: 'none' }, at('ply-3'))).toBe(false);
    }
  });

  it('off, the tray is as before', () => {
    const d = generate(box, CORR, { ...defaults(box), lid: 'none' });
    expect(topFlapsOf(d, mainTray(d)!)).toEqual([]);
  });
});

describe('in the library', () => {
  it('0416, 0403 and 0411 are their codes on corrugated', () => {
    for (const [code, w] of [['0416', W0416], ['0403', W0403], ['0411', W0411]] as const) {
      const e = stdById(`fefco-${code}`)!;
      expect(e.words).toEqual(w);
      const params = { ...defaults(box), ...e.sizes, ...e.words };
      expect(standardOf({ template: { id: 'box', version: 1, params }, material: CORR })?.code).toBe(`FEFCO ${code}`);
    }
  });
});
