import { describe, expect, it } from 'vitest';
import { TEMPLATES, changeMaterial, defaults, generate, regenerate, templateById } from '../src/templates/registry';
import { siblingsOf, variantOfWords } from '../src/templates/catalogue';
import { MATERIALS } from '../src/model/materials';
import { addDetail, addText, leanSupported } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { panelExtras } from '../src/model/geometry';
import { buildPieces } from '../src/model/pieces';
import { maxOverlap } from './solid';
import type { Design } from '../src/model/types';

const PLY = MATERIALS[3], CORR16 = MATERIALS[1], CORR4 = MATERIALS[2], CARD = MATERIALS[0];
const org = templateById('organiser')!, stand = templateById('stand')!;

describe('template registry', () => {
  it('every template and material variant generates a valid design', () => {
    for (const t of TEMPLATES)
      for (const m of [PLY, CORR16, CORR4, CARD]) {
        if (!t.materials.includes(m.kind)) continue;
        const d = generate(t, m, defaults(t));
        // (milestone C5's flat pieces are one board with flaps, or two or four boards; milestone 156's insert two to nine;
        // milestones 165–166: a laptop stand is two wedges, a grid insert three boards, a desk sign three, a bookend three;
        // milestone 178: a flyer stand two, a pegboard one; milestone 179: a roll holder three; a book cover and a clock three;
        // PACXIO_PORT_PLAN.md §3.7: a flat card one; STANDARD_LIBRARY_PLAN.md L13: a pillow pack two; the owner, 12 December
        // 2026: a stand on plywood and 4 mm board an easel of three)
        expect(d.order.length, `${t.id} ${m.id}`).toBeGreaterThan(['envelope', 'cardHolder', 'folder', 'insert', 'laptopStand', 'stand', 'gridInsert', 'deskSign', 'bookend', 'flyerStand', 'pegboard', 'rollHolder', 'bookCover', 'clockFace', 'flatCard', 'pillow'].includes(t.id) ? 0 : 3);
        expect(d.order.every((id) => id.startsWith('t:')), `${t.id} ${m.id}`).toBe(true);
        expect(Object.values(d.connections).some((c) => c.broken), `${t.id} ${m.id}`).toBe(false);
        expect(validate(d).map((i) => i.key), `${t.id} ${m.id}`).toEqual([]);
      }
    // (milestones 180–181 added eight plywood structures: past the default 5 s on a busy machine)
    // (milestone 178: forty templates; past the default 5 s on a busy machine)
  }, 60_000);
  it('generating twice gives the same ids', () => {
    const a = generate(org, PLY, defaults(org)), b = generate(org, PLY, defaults(org));
    expect(a.order).toEqual(b.order);
    expect(Object.keys(a.connections).sort()).toEqual(Object.keys(b.connections).sort());
  });
});

describe('organiser', () => {
  it('plywood: finger-jointed box, dividers through wall and base slots, half-laps, nothing overlaps', () => {
    const d = generate(org, { ...PLY, clearance: 0 }, defaults(org));
    const kinds = Object.values(d.connections).map((c) => c.kind);
    expect(kinds.filter((k) => k === 'finger')).toHaveLength(8);
    expect(kinds.filter((k) => k === 'halflap')).toHaveLength(2);
    expect(panelExtras(d, d.panels['t:wall1']).holes.length).toBeGreaterThan(0);
    expect(panelExtras(d, d.panels['t:base']).holes.length).toBeGreaterThan(0);
    expect(maxOverlap(d, [-83, 0, -58], [83, 49, 58], 1.3)).toBe(1);
  });

  it('corrugated: folded tray (one piece) with glue flaps; the walls have slots only for the dividers’ tabs', () => {
    for (const m of [CORR16, CORR4]) {
      const d = generate(org, m, defaults(org));
      const dividerIds = Object.keys(d.panels).filter((id) => id.startsWith('t:div'));
      const byDivider = (c: (typeof d.connections)[string]) => dividerIds.includes(c.a.panelId) || dividerIds.includes(c.b.panelId);
      // the tray's four corners are glued; the dividers' ends take glue flaps on every corrugated board (26 November on
      // 1.6 mm, 6 December on 4 mm too: the owner, "default joint option for cardboard ... should be glue flaps")
      expect(Object.values(d.connections).filter((c) => c.kind === 'glue' && !byDivider(c))).toHaveLength(4);
      const ends = Object.values(d.connections).filter((c) => !c.grown && c.kind !== 'halflap' && byDivider(c) && c.a.panelId !== 't:base' && c.b.panelId !== 't:base');
      expect(ends.length).toBeGreaterThan(0);
      expect(ends.every((c) => c.kind === 'glue'), `${m.id}: ${ends.map((c) => c.kind)}`).toBe(true);
      for (const w of [0, 1, 2, 3]) {
        const fromDividers = Object.values(d.connections).filter((c) => !c.grown && c.kind === 'tabslot' && dividerIds.includes(c.a.panelId)).flatMap((c) => c.geom!.holes).filter((h) => h.panelId === `t:wall${w}`);
        expect(panelExtras(d, d.panels[`t:wall${w}`]).holes).toHaveLength(fromDividers.length);
      }
      const tray = buildPieces(d).find((p) => p.key === 't:base')!;
      expect(tray.panels).toHaveLength(5);
    }
  });

  it('user cutouts and text survive a parameter change; lost edits are listed', () => {
    const d = generate(org, PLY, defaults(org));
    addDetail(d, 't:wall0', 'circle', 'cut', 40, 20, 12, 12, 'hole1');
    addText(d, 't:divX2', 30, 15, 'שלום', 'engrave', 'rubik', 8, 'txt1');
    const r = regenerate(d, { ...d.template!.params, width: 200, dividersX: 3 });
    expect(r.design.panels['t:wall0'].details.map((x) => x.id)).toEqual(['hole1']);
    expect(r.design.panels['t:divX2'].details.map((x) => x.id)).toEqual(['txt1']);
    expect(r.lost).toEqual([]);
    expect(r.design.panels['t:base'].w).toBeCloseTo(200 + 6, 9);
    const r2 = regenerate(r.design, { ...r.design.template!.params, dividersX: 1 });
    expect(r2.lost).toEqual([{ panel: r.design.panels['t:divX2'].name, shapes: 1 }]);
    expect(r2.design.panels['t:wall0'].details).toHaveLength(1);
  });

  it('dividers and their slots follow when the box size changes', () => {
    const d = generate(org, PLY, defaults(org));
    const before = JSON.stringify(panelExtras(d, d.panels['t:base']).holes);
    const r = regenerate(d, { ...d.template!.params, width: 220 });
    expect(JSON.stringify(panelExtras(r.design, r.design.panels['t:base']).holes)).not.toBe(before);
    expect(validate(r.design)).toEqual([]);
  });

  it('lid inner size = box outer size + 2 × clearance, after changing box size and thickness, in both materials', () => {
    for (const m of [PLY, CORR16]) {
      let d = generate(org, m, { ...defaults(org), lid: 'liftoff' });
      const check = (x: Design) => {
        const t = x.material.thickness, c = x.material.clearance;
        const box = x.panels['t:base'], lid = x.panels['t:lidbase'];
        expect(lid.w - 2 * t).toBeCloseTo(box.w + 2 * c, 9);
        expect(lid.h - 2 * t).toBeCloseTo(box.h + 2 * c, 9);
      };
      check(d);
      d = regenerate(d, { ...d.template!.params, width: 140, depth: 90 }).design;
      check(d);
      d = changeMaterial(d, { ...d.material, thickness: d.material.thickness * 1.5, clearance: 0.3 }).design;
      check(d);
      expect(Object.keys(d.panels).filter((k) => k.startsWith('t:lid'))).toHaveLength(5);
    }
  });

  it('flags dividers taller than the walls when the lid is on', () => {
    const d = generate(org, PLY, { ...defaults(org), lid: 'liftoff', dividerHeight: 60 });
    expect(validate(d).map((i) => i.key)).toContain('val.dividerTall');
    const ok = generate(org, PLY, { ...defaults(org), lid: 'none', dividerHeight: 60 });
    expect(validate(ok).map((i) => i.key)).not.toContain('val.dividerTall');
  });
});

describe('card / tile stand', () => {
  it('plywood: supports lean at the angle, held by angled slots in the side walls', () => {
    for (const angle of [15, 30, 45, 60]) {
      const d = generate(stand, PLY, { ...defaults(stand), angle, baseDepth: 300, form: 'rack' });
      for (let k = 1; k <= 3; k++) expect(leanSupported(d, `t:support${k}`), `angle ${angle}`).toBe(true);
      expect(validate(d).map((i) => i.key), `angle ${angle}`).toEqual([]);
    }
  });
  it('card and corrugated: supports glued to the base and side walls, front lip folded', () => {
    for (const m of [CARD, CORR16]) {
      const d = generate(stand, m, defaults(stand));
      const glue = Object.values(d.connections).filter((c) => c.kind === 'glue');
      expect(glue.length).toBeGreaterThanOrEqual(3 * 3);
      expect(validate(d)).toEqual([]);
    }
  });
  it('flags supports that do not fit on the base', () => {
    const d = generate(stand, PLY, { ...defaults(stand), slots: 8, baseDepth: 60, angle: 30, form: 'rack' });
    expect(validate(d).map((i) => i.key)).toContain('val.standDepth');
  });
});

describe('a template’s own shapes follow its settings (exploratory test report, finding 1)', () => {
  const box = templateById('box')!;
  const count = (d: Design) => Object.values(d.panels).reduce((n, p) => n + p.details.length, 0);
  it('a window turned on appears, turned off goes, and moves with a new size', () => {
    const d = generate(box, PLY, defaults(box));
    const base = count(d);
    const on = regenerate(d, { ...d.template!.params, window: 'circle' }).design;
    expect(count(on)).toBe(base + 1);
    expect(count(on)).toBe(count(generate(box, PLY, { ...defaults(box), window: 'circle' })));
    const off = regenerate(on, { ...on.template!.params, window: 'none' }).design;
    expect(count(off)).toBe(base);
    const big = regenerate(on, { ...on.template!.params, width: Number(on.template!.params.width) + 40 }).design;
    const fresh = generate(box, PLY, { ...on.template!.params, width: Number(on.template!.params.width) + 40 });
    expect(JSON.stringify(Object.values(big.panels).flatMap((p) => p.details.map((x) => [x.shape, x.cx.toFixed(3), x.w.toFixed(3)])))).toBe(
      JSON.stringify(Object.values(fresh.panels).flatMap((p) => p.details.map((x) => [x.shape, x.cx.toFixed(3), x.w.toFixed(3)]))),
    );
  });
  it('a template shape the student moved stays moved, and one deleted stays deleted', () => {
    const d = generate(box, PLY, { ...defaults(box), window: 'circle' });
    const wall = Object.values(d.panels).find((p) => p.details.some((x) => x.shape === 'circle'))!;
    const win = wall.details.find((x) => x.shape === 'circle')!;
    win.cx += 7;
    const r = regenerate(d, { ...d.template!.params, height: Number(d.template!.params.height) + 10 }).design;
    const circles = r.panels[wall.id].details.filter((x) => x.shape === 'circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].cx).toBeCloseTo(win.cx, 9);
    wall.details = wall.details.filter((x) => x !== win);
    const r2 = regenerate(d, { ...d.template!.params, height: Number(d.template!.params.height) + 10 }).design;
    expect(r2.panels[wall.id].details.filter((x) => x.shape === 'circle')).toHaveLength(0);
  });
});

describe('a template made again keeps the whole design together (exploratory test report, the variant sweep)', () => {
  const issues = (d: Design) => validate(d).map((i) => i.key).sort();
  it('a size change: boards placed against each other stay together (bin rack +20 mm)', () => {
    const t = templateById('binRack')!;
    const d = generate(t, PLY, defaults(t));
    const p = { ...d.template!.params, height: Number(d.template!.params.height) + 20 };
    const r = regenerate(d, p).design;
    expect(Object.values(r.connections).filter((c) => c.broken)).toEqual([]);
    expect(issues(r)).toEqual(issues(generate(t, PLY, p)));
  });
  it('a variant switch and a moved box: every board, new ones too, moves with it', () => {
    const t = templateById('scoopTray')!;
    const d = generate(t, PLY, defaults(t));
    for (const id of d.order) if (!Object.values(d.connections).some((c) => c.grown && c.b.panelId === id)) d.panels[id].frame.o = [d.panels[id].frame.o[0] + 100, d.panels[id].frame.o[1], d.panels[id].frame.o[2] + 50];
    const sib = siblingsOf(d).find((s) => s.v.id !== variantOfWords(t, d.template!.params)?.v.id);
    expect(sib).toBeTruthy();
    const r = regenerate(d, sib!.params).design;
    expect(Object.values(r.connections).filter((c) => c.broken)).toEqual([]);
    expect(issues(r)).toEqual(issues(generate(t, PLY, sib!.params)));
  });
});
