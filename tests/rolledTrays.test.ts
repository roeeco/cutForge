// The open tray rolled double on its front and back (FEFCO 0423) or on all four walls (0425.1), the owner's list: each
// rolled wall folded over at its top, its liner locked into the base with tabs, no glue; built clean on card and
// corrugated 1.6 at two sizes, and each a code.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { hasRollEnds } from '../src/model/rollEnd';
import { mainTray } from '../src/templates/structures/box';
import { standardOf } from '../src/standards/name';
import { linerRect } from '../src/model/foldover';
import { wallsOf } from '../src/templates/structures/shaped';

const box = templateById('box')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;

describe('rolled walls', () => {
  for (const m of [at('card-0.5'), at('corr-1.6')])
    for (const double of ['ends', 'all'] as const)
      for (const k of [1, 0.85])
        it(`${m.id}: ${double} at ${k}`, () => {
          const d = generate(box, m, { ...defaults(box), lid: 'none', double, width: 160 * k, depth: 110 * k, height: 45 * k });
          expect(buildsClean(d)).toBe(true);
          const t = mainTray(d)!;
          expect(hasRollEnds(d, t, true)).toBe(true);
          expect(hasRollEnds(d, t)).toBe(double === 'all');
        });

  it("all four: the front's liner stops clear of the side walls' liners", () => {
    const m = at('corr-1.6');
    const d = generate(box, m, { ...defaults(box), lid: 'none', double: 'all', height: 45 });
    const w = wallsOf(d);
    const F = d.panels[w.e0], S = d.panels[w.e1];
    const rf = linerRect(d, F, F.foldOvers![0])!, rs = linerRect(d, S, S.foldOvers![0])!;
    // each liner's end stands off its neighbour by the neighbour's wall, pocket and liner (two boards at the least)
    expect(rf.x0).toBeGreaterThanOrEqual(2 * m.thickness - 1e-9);
    expect(rs.x0).toBeGreaterThanOrEqual(2 * m.thickness - 1e-9);
  });

  it('a front and back rolled, or all four, only on an open tray', () => {
    const dbl = box.params.find((x) => x.key === 'double')!;
    const m = at('corr-1.6');
    expect(dbl.allowed!('ends', { ...defaults(box), lid: 'hinged' }, m)).toBe(false);
    expect(dbl.allowed!('all', { ...defaults(box), lid: 'none' }, m)).toBe(true);
  });

  it('they are FEFCO 0423 and 0425.1 on corrugated', () => {
    const m = at('corr-1.6');
    const code = (double: string) => standardOf({ template: { id: 'box', version: 1, params: { ...defaults(box), lid: 'none', double, height: 45 } }, material: m })?.code;
    expect(code('ends')).toBe('FEFCO 0423');
    expect(code('all')).toBe('FEFCO 0425.1');
    expect(code('sides')).toBe('FEFCO 0422');
  });
});
