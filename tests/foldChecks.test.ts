// PACXIO_PORT_PLAN.md §3 step 4: fold checks in the export check. A glue flap folded onto the board it is glued to
// covers a hole cut there, reaches past that board, or lies on another flap there; each is named, with the boards, and
// its fix narrows the flaps (never below the narrowest glue flap) until it is gone. No style or template makes one.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, TEMPLATES, templateById } from '../src/templates/registry';
import { STYLES, styleById } from '../src/templates/styles';
import { paramsFor } from '../src/templates/dielines';
import { addDetail, addRootPanel, addTray, createDesign, setConnection, solve } from '../src/model/ops';
import { setBoxSize } from '../src/model/boxSize';
import { foldIssues, gluedFlaps } from '../src/model/foldChecks';
import { validate } from '../src/model/validate';
import { canFix, fixIssue } from '../src/easy/fix';
import { flapWidth } from '../src/model/jointDefaults';
import { JOINT } from '../src/model/cartonRules';
import type { Design, MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const styled = (id: string, m: MaterialProfile, w = 80, dd = 55, h = 100): Design => {
  const s = styleById(id)!;
  return generate(templateById(s.structure)!, m, paramsFor(s, { w, d: dd, h, material: m })!);
};
const issue = (d: Design, key: string) => validate(d).find((i) => i.key === key);

describe('no style or template makes a fold problem', () => {
  for (const id of ['card-0.5', 'corr-1.6', 'corr-4', 'ply-3'])
    it(`in ${id}`, () => {
      const m = mat(id);
      const found: string[] = [];
      for (const s of STYLES) {
        if (s.status === 'planned') continue;
        for (const [w, dd, h] of [
          [80, 55, 100],
          [120, 80, 50],
        ]) {
          const p = paramsFor(s, { w, d: dd, h, material: m });
          if (!p) continue;
          const d = generate(templateById(s.structure)!, m, p);
          for (const i of foldIssues(d)) found.push(`${s.id} ${w}×${dd}×${h}: ${i.key}`);
        }
      }
      for (const t of TEMPLATES) {
        if (!(t.canMake ? t.canMake(m) : t.materials.includes(m.kind))) continue;
        for (const i of foldIssues(generate(t, m, defaults(t)))) found.push(`${t.id}: ${i.key}`);
      }
      expect(found).toEqual([]);
    }, 120000);
});

describe('a hole under a glue flap', () => {
  /** A carton with a hole cut in the middle of where its side seam's flap is glued. */
  function holed() {
    const d = styled('rte', CARD);
    const f = gluedFlaps(d).find((x) => d.connections[x.conn].kind === 'glue' && !d.connections[x.conn].grown)!;
    const cx = f.poly.reduce((s, q) => s + q.x, 0) / f.poly.length, cy = f.poly.reduce((s, q) => s + q.y, 0) / f.poly.length;
    const hole = addDetail(d, f.panel, 'circle', 'cut', cx, cy, 4, 4)!;
    solve(d);
    return { d, f, hole };
  }
  it('is named on the hole, with the board the flap comes from and the board it covers', () => {
    const { d, f, hole } = holed();
    const i = issue(d, 'val.flapCovers')!;
    expect(i).toBeTruthy();
    expect(i.target).toEqual({ kind: 'detail', id: hole });
    expect(i.vars).toEqual({ panel: d.panels[f.panel].name, other: d.panels[f.owner].name });
    expect(canFix(i)).toBe(true);
  });
  it('Fix narrows the flap until the hole is clear; the hole stays where it was', () => {
    const { d, f, hole } = holed();
    const before = flapWidth(d, d.connections[f.conn]);
    expect(fixIssue(d, issue(d, 'val.flapCovers')!)).toBe(true);
    expect(issue(d, 'val.flapCovers')).toBeUndefined();
    const after = flapWidth(d, d.connections[f.conn]);
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThanOrEqual(JOINT.least);
    expect(d.panels[f.panel].details.find((x) => x.id === hole)).toBeTruthy();
  });
  it('a hole clear of the flap is no problem', () => {
    const d = styled('rte', CARD);
    const f = gluedFlaps(d)[0];
    const P = d.panels[f.panel];
    const xs = f.poly.map((q) => q.x);
    // on the far half of the board from the flap
    const far = Math.min(...xs) < P.w / 2 ? P.w * 0.75 : P.w * 0.25;
    addDetail(d, f.panel, 'circle', 'cut', far, P.h / 2, 6, 6);
    solve(d);
    expect(issue(d, 'val.flapCovers')).toBeUndefined();
  });
});

describe('a glue flap past its board', () => {
  /** A card tray made by hand, one corner's flap made deeper than the wall it is glued to is wide. */
  function deep() {
    const d = createDesign(CARD);
    const b = addRootPanel(d, 0, 0, 120, 80);
    const t = addTray(d, b, 50)!;
    setBoxSize(d, t, { w: 120, d: 80, h: 50 }, 'inside');
    solve(d);
    const f = gluedFlaps(d)[0];
    const across = Math.max(d.panels[f.panel].w, d.panels[f.panel].h);
    setConnection(d, f.conn, { flap: across + 10 });
    solve(d);
    return { d, f };
  }
  it('is named with how far it reaches; Fix brings it inside', () => {
    const { d, f } = deep();
    const i = issue(d, 'val.flapPast')!;
    expect(i).toBeTruthy();
    expect(Number(i.vars.by)).toBeGreaterThan(5);
    expect(i.vars.other).toBe(d.panels[f.owner].name);
    expect(fixIssue(d, i)).toBe(true);
    expect(issue(d, 'val.flapPast')).toBeUndefined();
  });
});

describe('two glue flaps on each other', () => {
  it('the card stand with its supports’ flaps at 10 mm, as it was: they lie on each other; Fix narrows both', () => {
    const def = templateById('stand')!;
    const d = generate(def, CARD, defaults(def));
    for (const f of gluedFlaps(d)) if (d.connections[f.conn].flap != null) setConnection(d, f.conn, { flap: 10 });
    solve(d);
    const i = issue(d, 'val.flapsCollide')!;
    expect(i).toBeTruthy();
    expect(i.pair![0]).not.toBe(i.pair![1]);
    expect(fixIssue(d, i)).toBe(true);
    expect(validate(d).some((x) => x.key === 'val.flapsCollide' && x.target.id === i.target.id && x.pair?.join() === i.pair!.join())).toBe(false);
    for (const f of gluedFlaps(d)) expect(flapWidth(d, d.connections[f.conn])).toBeGreaterThanOrEqual(JOINT.least);
  });
  it('the card stand: each support’s flaps no wider than the room between supports', () => {
    const def = templateById('stand')!;
    const d = generate(def, CARD, defaults(def));
    expect(foldIssues(d)).toEqual([]);
    const room = Number(defaults(def).cardThickness) + 3;
    const supports = d.order.filter((id) => d.panels[id].name && Object.values(d.connections).some((c) => c.grown && c.b.panelId === id && c.kind === 'glue'));
    expect(supports.length).toBeGreaterThan(1);
    for (const f of gluedFlaps(d)) if (supports.includes(f.owner)) expect(flapWidth(d, d.connections[f.conn])).toBeLessThanOrEqual(room + 1e-9);
  });
  it('the card stand at every lean, with one support or several: its flaps on the side walls, none past them nor on each other', () => {
    // at 30° the front supports' flaps folded down into the sharp corner at each wall's foot, poking out under it, and
    // the next support's lay on them; at 15° a wide flap folded up past the wall's top
    const def = templateById('stand')!;
    const found: string[] = [];
    for (const id of ['card-0.5', 'corr-1.6'])
      for (const angle of [15, 30, 45, 60])
        for (const slots of [1, 3])
          for (const cardThickness of [0.5, 8]) {
            const d = generate(def, mat(id), { ...defaults(def), angle, slots, cardThickness, baseDepth: 380 });
            for (const i of foldIssues(d)) found.push(`${id} ${angle}° ${slots} ${cardThickness}: ${i.key} ${i.flap.conn}`);
          }
    expect(found).toEqual([]);
  }, 60000);
});
