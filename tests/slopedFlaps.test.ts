// The owner's box of 25 December 2026: a wall that leans out gives the wall beside it a sloped side, and its glue flap there
// was cut along half its fold (or cut off, with the regular flap). And the exporter's own false cuts at round corners.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addPolygonPanel, addRootPanel, autoConnect, createDesign, growPanel, setConnection, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { parseProject } from '../src/model/serialize';
import type { Connection, Design } from '../src/model/types';
import { defaults, generate, templateById } from '../src/templates/registry';
import { CUSTOM_MATERIALS } from './customPackages';
import { cutOff, cutSlits, strayLines } from './cutSlits';
import { loadFonts } from './fuzz/gen';

loadFonts();
const faults = (d: Design) => ({ slits: cutSlits(d), cutOff: cutOff(d), stray: strayLines(d) });
const NONE = { slits: [], cutOff: 0, stray: [] };

const BASES: Record<string, [number, number][] | null> = {
  rectangle: null,
  triangle: [[0, 0], [150, 0], [60, 120]],
  trapezoid: [[0, 0], [160, 0], [120, 100], [30, 100]],
  hexagon: [0, 1, 2, 3, 4, 5].map((i) => [80 * Math.cos((i * Math.PI) / 3), 80 * Math.sin((i * Math.PI) / 3)]),
};
/** The walls' angles, round each bottom. */
const ANGLES: Record<string, number[][]> = {
  rectangle: [[90, 90, 120, 90], [75, 75, 75, 75], [105, 90, 105, 90], [97, 83, 112, 90], [60, 90, 90, 90]],
  triangle: [[90, 94, 90], [111, 84, 95], [90, 123, 125]],
  trapezoid: [[115, 104, 90, 90], [103, 107, 90, 90]],
  hexagon: [[78, 101, 90, 94, 90, 63], [81, 124, 90, 124, 102, 98]],
};
type How = 'glued' | 'outside' | 'locked';

function box(m: (typeof MATERIALS)[number], base: string, angles: number[], strong: boolean, how: How): Design {
  const d = createDesign(m), pts = BASES[base];
  d.strongFlaps = strong;
  const b = pts ? addPolygonPanel(d, 0, 0, pts.map(([x, y]) => ({ x, y })))! : addRootPanel(d, 0, 0, 151, 200);
  angles.forEach((angle, e) => growPanel(d, b, `e${e}`, { height: 60, angle, dir: 'up', kind: 'fold', slant: true }));
  autoConnect(d);
  for (const c of Object.values(d.connections) as Connection[]) {
    if (c.grown) continue;
    if (how === 'outside') c.flapOut = true;
    if (how === 'locked') setConnection(d, c.id, { kind: 'lock' });
  }
  solve(d);
  return d;
}

describe('glue flaps on sloped sides', () => {
  it("the owner's box: one piece, nothing cut along a flap's fold", () => {
    for (const strong of [true, false]) {
      const d = parseProject(readFileSync(new URL('./fixtures/leaningWall.cutforge4.json', import.meta.url), 'utf8'))!;
      d.strongFlaps = strong;
      solve(d);
      expect(faults(d), `strong ${strong}`).toEqual(NONE);
    }
  });

  for (const m of CUSTOM_MATERIALS)
    for (const how of ['glued', 'outside', 'locked'] as How[])
      it(`leaning walls on ${m.id}, ${how}`, { timeout: 30000 }, () => {
        const bad: string[] = [];
        for (const [base, sets] of Object.entries(ANGLES))
          for (const angles of sets)
            for (const strong of [true, false]) {
              const d = box(m, base, angles, strong, how), f = { slits: cutSlits(d), cutOff: cutOff(d) };
              if (f.slits.length || f.cutOff) bad.push(`${base} ${angles} strong ${strong}: ${JSON.stringify(f)}`);
            }
        expect(bad).toEqual([]);
      });
});

describe('kerf compensation at round corners', () => {
  it('adds no cuts of its own', { timeout: 30000 }, () => {
    const bad: string[] = [];
    const see = (name: string, d: Design) => {
      const s = strayLines(d);
      if (s.length) bad.push(`${name}: ${s.length}`);
    };
    for (const m of CUSTOM_MATERIALS) {
      see(`box ${m.id}`, box(m, 'rectangle', [90, 90, 90, 90], true, 'glued'));
      for (const shape of ['rect', 'rounded']) {
        const t = templateById('tray')!;
        see(`tray ${shape} ${m.id}`, generate(t, m, { ...defaults(t), shape }));
      }
    }
    expect(bad).toEqual([]);
  });
});
