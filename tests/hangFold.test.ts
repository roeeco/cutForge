// The owner's list (STANDARD_LIBRARY_PLAN.md, FEFCO 0242): a hanger carton's hang tab folded double, a second plate off
// its top folded flat down behind it, the hang hole through both.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStructure, listOf } from '../src/sentence/resolve';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { hangerBackId, hangerId } from '../src/model/cartons';
import { solve } from '../src/model/ops';
import { standardOf } from '../src/standards/name';
import type { Design } from '../src/model/types';

const carton = templateById('carton')!;
const blocking = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const params = (m: (typeof MATERIALS)[number], over: Record<string, string | number> = {}) => ({ ...chooseStructure(carton, m, defaults(carton)).params, top: 'tuck', bottom: 'snap', hanger: 'euro', ...over });
const tray = (d: Design) => Object.values(d.trays!)[0];

describe('a folded hang tab', () => {
  for (const m of MATERIALS.filter((x) => x.kind === 'card' || x.kind === 'corrugated'))
    it(`builds clean on ${m.id}, both holes the same distance from the fold`, () => {
      for (const hole of ['euro', 'round']) {
        const p = params(m, { hanger: hole, hangFold: 'folded' });
        expect(listOf(carton, m, p, 'hangFold')).toEqual(['single', 'folded']);
        const d = generate(carton, m, p);
        expect(blocking(d)).toEqual([]);
        const H = d.panels[hangerId(tray(d))], B = d.panels[hangerBackId(tray(d))];
        expect(B).toBeDefined();
        // the back plate stops short of the header's root
        expect(B.h).toBeLessThan(H.h);
        const hH = H.details.find((x) => x.id.endsWith('-hole'))!, hB = B.details.find((x) => x.id.endsWith('-hole'))!;
        // the header's hole measured down from its top, the back plate's up from its bottom: both from the fold
        expect(H.h - hH.cy).toBeCloseTo(hB.cy, 6);
        expect(hB.cx).toBeCloseTo(hH.cx, 6);
        expect(hB.shape).toBe(hH.shape);
      }
    });

  it('with a thumb notch or without dust flaps: one back plate, kept by its id through the ids made stable', () => {
    for (const m of MATERIALS.filter((x) => x.id === 'card-0.5' || x.id === 'corr-1.6'))
      for (const over of [{ thumb: 'notch' }, { dust: 'without' }] as Record<string, string>[]) {
        const d = generate(carton, m, params(m, { hangFold: 'folded', ...over }));
        expect(blocking(d), `${m.id} ${JSON.stringify(over)}`).toEqual([]);
        expect(Object.keys(d.panels).filter((id) => /hanger\/back$|^t:part-/.test(id))).toEqual([hangerBackId(tray(d))]);
      }
  });

  it('single by default; the back plate comes and goes with the word and the hanger', () => {
    const m = MATERIALS[1];
    const d = generate(carton, m, params(m));
    expect(d.panels[hangerBackId(tray(d))]).toBeUndefined();
    const f = generate(carton, m, params(m, { hangFold: 'folded' }));
    const t = tray(f);
    t.hanger = { ...t.hanger!, folded: false };
    solve(f);
    expect(f.panels[hangerBackId(t)]).toBeUndefined();
    expect(f.order).not.toContain(hangerBackId(t));
    t.hanger = { ...t.hanger!, folded: true };
    solve(f);
    expect(f.panels[hangerBackId(t)]).toBeDefined();
    delete t.hanger;
    solve(f);
    expect(f.panels[hangerBackId(t)]).toBeUndefined();
    expect(f.panels[hangerId(t)]).toBeUndefined();
  });

  it('is FEFCO 0242 on corrugated', () => {
    const m = MATERIALS[1];
    const d = generate(carton, m, params(m, { hangFold: 'folded' }));
    expect(standardOf(d)?.code).toBe('FEFCO 0242');
  });
});
