// *Optimise* on every package from blank (OPTIMISE_PLAN.md, *One design, two dielines*): used, edited, saved, undone and
// given back, the design is never changed by it and the dieline is the one worked out afresh.
import { describe, expect, it } from 'vitest';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';
import { en } from '../src/i18n/en';
import { useStore } from '../src/store/store';
import { setBoxSize } from '../src/model/boxSize';
import { addDetail, setPanelSize } from '../src/model/ops';
import { parseProject, serializeProject } from '../src/model/serialize';
import { prepareExport } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import { mainTray } from '../src/templates/structures/box';
import { rolesOf } from '../src/templates/dielines';
import { cutDesign, dielineFallback, optimise } from '../src/templates/optimise';
import type { Design, DielineChoice } from '../src/model/types';

loadFonts();
const USE: DielineChoice = { form: 'strip', use: 'optimised' };
const svg = (d: Design) => sheetsToSvg(prepareExport(d, 'compensated').sheets);
const S = () => useStore.getState();
/** The design's boards and joints as they are in 3D, without the choice beside them. */
const built = (d: Design) => {
  const { dieline: _, ...rest } = d;
  return JSON.stringify(rest);
};
const open = (d: Design) => S().replaceDesign(structuredClone(d), false);

describe('one design, two dielines', () => {
  // the whole list, a board at a time: used, edited, saved, undone and given back
  for (const m of CUSTOM_MATERIALS)
    it(`holds for every package on ${m.id}`, () => {
      for (const p of customPackages(m)) {
        open(p.design);
        const was = built(S().design), file = svg(S().design);
        S().setDieline(USE);
        expect(built(S().design), p.name).toBe(was);
        const cut = svg(cutDesign(S().design)), steps = S().past.length;
        const edits: ((d: Design) => void)[] = [
          (d) => {
            const t = mainTray(d), base = rolesOf(d).get('base');
            if (t) setBoxSize(d, t, { w: p.inside[0] - 6, h: p.inside[2] + 5 });
            else if (base) setPanelSize(d, base, p.inside[0] - 6, undefined);
          },
          (d) => void addDetail(d, d.order.find((id) => id !== rolesOf(d).get('base') && d.panels[id].w > 40)!, 'rect', 'cut', 20, p.inside[2] / 2, 6, 6),
        ];
        for (const edit of edits) {
          S().apply(edit);
          const d = S().design, copy = JSON.parse(JSON.stringify(d));
          const o = optimise(d), fresh = optimise(copy, USE);
          expect(d.dieline, p.name).toEqual(USE);
          expect(o.ok, p.name).toBe(fresh.ok);
          if (o.ok && fresh.ok) expect(JSON.stringify(o.design), p.name).toBe(JSON.stringify(fresh.design));
          else {
            expect(cutDesign(d), p.name).toBe(d);
            expect(en[dielineFallback(d)!], p.name).toBeTruthy();
          }
          // saved and opened, it is cut the same
          expect(svg(cutDesign(parseProject(serializeProject(d)))), p.name).toBe(svg(cutDesign(d)));
        }
        while (S().past.length > steps) S().undo();
        expect(svg(cutDesign(S().design)), p.name).toBe(cut);
        S().setDieline({ ...USE, use: 'original' });
        expect(built(S().design), p.name).toBe(was);
        expect(svg(cutDesign(S().design)), p.name).toBe(file);
      }
    }, 120_000);
});
