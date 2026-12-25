// CASCADING_WORKSHOP_PLAN.md §4: which boards a box is made of, and moving, turning, copying and deleting all of them.
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/model/types';
import { MATERIALS } from '../src/model/materials';
import { validate } from '../src/model/validate';
import { defaults, generate, TEMPLATES } from '../src/templates/registry';
import { boxBoards, boxesIn, boxHome, boxRoots, deleteBox, moveBox, turnBox } from '../src/easy/wholeBox';
import { duplicateBoards } from '../src/easy/repeatBoard';

const joints = (d: Design) => Object.values(d.connections).filter((c) => !c.broken).length;
const between = (d: Design, base: string) => boxBoards(d, base).map((a) => boxBoards(d, base).map((b) => Math.hypot(...[0, 1, 2].map((k) => d.panels[a].frame.o[k] - d.panels[b].frame.o[k]))));
/** One material of each kind, at the sheet's usual thickness. */
const mats = ['ply-3', 'corr-4', 'card-0.5'].map((id) => MATERIALS.find((m) => m.id === id)!);

describe('the whole box', () => {
  for (const m of mats)
    describe(m.id, () => {
      for (const tpl of TEMPLATES) {
        if (tpl.materials && !tpl.materials.includes(m.kind)) continue;
        const make = () => generate(tpl, m, defaults(tpl));
        let probe: Design;
        try {
          probe = make();
        } catch {
          continue;
        }
        if (!boxesIn(probe).length) continue;
        it(tpl.id, () => {
          const d = probe, base = boxesIn(d)[0], mine = boxBoards(d, base), n0 = validate(d).length;
          // every board is of one box, or of none
          expect(mine).toContain(base);
          for (const id of d.order) expect([null, ...boxesIn(d)]).toContain(boxHome(d, id));

          // moved and turned: nothing comes apart, and nothing is left behind
          const moved = structuredClone(d), roots = boxRoots(d, base);
          moveBox(moved, roots, 130, -70);
          turnBox(moved, roots, 30);
          const a = between(d, base).flat(), b = between(moved, base).flat();
          a.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 1));
          expect(joints(moved)).toBe(joints(d));
          expect(validate(moved).length).toBeLessThanOrEqual(n0);

          // copied: as many boards, no new problem
          const two = structuredClone(d);
          const r = duplicateBoards(two, [base]);
          expect(r).toHaveProperty('to');
          const copy = (r as { to: string[] }).to[0];
          expect(boxBoards(two, copy)).toHaveLength(mine.length);
          expect(boxBoards(two, base)).toHaveLength(mine.length);
          expect(new Set(validate(two).map((i) => i.key)).size).toBeLessThanOrEqual(new Set(validate(d).map((i) => i.key)).size);

          // deleted: all of it, and only it
          const left = structuredClone(d);
          deleteBox(left, base);
          expect(left.order).toEqual(d.order.filter((id) => !mine.includes(id)));
          expect(Object.values(left.trays).some((t) => mine.includes(t.baseId))).toBe(false);
        });
      }
    });
});
