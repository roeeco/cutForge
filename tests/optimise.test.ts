// *Optimise*, step O1a (OPTIMISE_PLAN.md, *One design, two dielines*): the second dieline is only ever a result. The
// design is never changed by it, the original comes back exactly, and it follows every edit as if worked out afresh.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CUSTOM_MATERIALS, customPackages, type CustomPackage } from './customPackages';
import { loadFonts } from './fuzz/gen';
import { en } from '../src/i18n/en';
import { useStore } from '../src/store/store';
import { designFacts } from '../src/ui/DesignFacts';
import { translate } from '../src/i18n';
import { MATERIALS } from '../src/model/materials';
import { setBoxLid } from '../src/easy/lid';
import { boxSize, setBoxSize } from '../src/model/boxSize';
import { addDetail, addDividerLine, addRootPanel, createDesign, deletePanel, growPanel, autoConnect, setConnection, setMaterial, solve } from '../src/model/ops';
import { applySize } from '../src/model/sizes';
import { pieceCopies } from '../src/model/pack';
import { migrateDesign, parseProject, serializeProject } from '../src/model/serialize';
import { validate } from '../src/model/validate';
import { foldIssues } from '../src/model/foldChecks';
import { toWorld } from '../src/model/frame';
import { prepareExport } from '../src/export/prepare';
import { projectBatches } from '../src/export/project';
import { sheetsToSvg } from '../src/export/svg';
import { cutSvgs } from '../src/export/files';
import { readyOf } from '../src/easy/ready';
import { defaults, generate, regenerate, templateById } from '../src/templates/registry';
import { mainTray } from '../src/templates/structures/box';
import { rolesOf } from '../src/templates/dielines';
import { previewLayout } from '../src/templates/layoutPreview';
import { cutDesign, dielineFallback, dielineIn, DIELINE_FORMS, dielinesFor, optimise } from '../src/templates/optimise';
import { api } from '../src/net/api';
import { submitDesign } from '../src/net/submit';
import type { Connection, Design, Detail, DielineChoice, Panel } from '../src/model/types';

loadFonts();
const USE: DielineChoice = { form: 'strip', use: 'optimised' };
const svg = (d: Design) => sheetsToSvg(prepareExport(d, 'compensated').sheets);
const S = () => useStore.getState();
const PACKS = CUSTOM_MATERIALS.flatMap(customPackages);
const pack = (kind: string, i = 0): CustomPackage => PACKS.filter((p) => p.kind === kind)[i];
/** The design's boards and joints as they are in 3D, without the choice beside them. */
const built = (d: Design) => {
  const { dieline: _, ...rest } = d;
  return JSON.stringify(rest);
};
const open = (d: Design) => S().replaceDesign(structuredClone(d), false);

function freeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) (Object.freeze(x), Object.values(x).forEach(freeze));
  return x;
}

/** Every check the app makes, with how often it is said. */
const faults = (d: Design) => {
  const n: Record<string, number> = {};
  for (const x of [...validate(d), ...foldIssues(d)]) n[x.key] = (n[x.key] ?? 0) + 1;
  return n;
};
const mid = (p: Panel, s: Detail) => toWorld(p.frame, s.cx, s.cy);

describe('the 128 packages from blank', () => {
  const total = { was: 0, is: 0 };
  for (const m of CUSTOM_MATERIALS)
    it(m.id, () => {
      for (const p of customPackages(m)) {
        const was = JSON.stringify(p.design);
        freeze(p.design);
        const known = faults(p.design), sizes = Object.keys(p.design.trays).map((t) => boxSize(p.design, t, 'inside'));
        // each gets an answer
        const best = dielinesFor(p.design)[0];
        expect(best, p.name).toBeTruthy();
        total.was += best.now.glue;
        total.is += best.next.glue;
        for (const form of DIELINE_FORMS) {
          const o = dielineIn(p.design, form);
          if (!o.ok) {
            // the net holds every one of them; the strip says why it does not
            expect(form, p.name).toBe('strip');
            expect(en[o.reason], `${p.name}: ${o.reason}`).toBeTruthy();
            continue;
          }
          const what = `${p.name}, ${form}`;
          expect(o.next.glue, what).toBeLessThan(o.now.glue);
          expect(o.next.pieces, what).toBeLessThanOrEqual(o.now.pieces);
          // only a divider's foot takes tabs that were not there
          expect(o.next.tabs, what).toBeLessThanOrEqual(o.now.tabs + o.slotted);
          for (const [k, n] of Object.entries(faults(o.design))) expect(n, `${what}: ${k}`).toBeLessThanOrEqual(known[k] ?? 0);
          expect(prepareExport(o.design, 'compensated').errors, what).toEqual([]);
          expect(o.design.dieline, what).toBeUndefined();
          // the same boards, with the same shapes in the same place, and the same room inside
          expect(o.design.order, what).toEqual(p.design.order);
          for (const id of p.design.order) {
            const P = p.design.panels[id], Q = o.design.panels[id];
            expect(Q.details.map((x) => x.id), what).toEqual(P.details.map((x) => x.id));
            P.details.forEach((x, i) => mid(P, x).forEach((v, k) => expect(Math.abs(v - mid(Q, Q.details[i])[k]), what).toBeLessThan(0.05)));
          }
          Object.keys(p.design.trays).forEach((t, i) => {
            const s = boxSize(o.design, t, 'inside');
            for (const k of ['w', 'd', 'h'] as const) if (sizes[i]) expect(Math.abs(s![k] - sizes[i]![k]), `${what} ${k}`).toBeLessThan(0.1);
          });
          // what is cut has every window and word of it: none is lost with a board that is not cut
          const cut = new Set(prepareExport(o.design).sheets.flatMap((x) => x.contours.map((c) => c.ref?.detailId)));
          for (const x of p.design.order.flatMap((id) => p.design.panels[id].details)) expect(cut.has(x.id), `${what}: ${x.id}`).toBe(true);
        }
        expect(JSON.stringify(p.design), p.name).toBe(was);
      }
    }, 60_000);

  it('takes less than half the glue flaps', () => {
    expect(total.was).toBeGreaterThan(700);
    expect(total.is).toBeLessThan(total.was / 3);
  });

  it('is a strip where the bottom may be flaps, and says why it is not one', () => {
    const strip = (kind: string, i = 0) => {
      const o = dielineIn(pack(kind, i).design, 'strip');
      return o.ok ? o.next.glue : o.reason;
    };
    for (const kind of ['open', 'wallByWall', 'windowAndWord', 'hingedLid', 'header', 'chosenLock']) expect(strip(kind), kind).toBe(1);
    expect(strip('twoBoxes')).toBe(2);
    // too long for the sheet, on flaps or with a bottom of one board
    for (const kind of ['open', 'oneDivider', 'windowInBottom', 'hexagon']) expect(strip(kind, 6), kind).toBe('opt.why.sheet');
    // a lift-off lid keeps a whole top, and its box is the strip
    const o = dielineIn(pack('liftOffLid').design, 'strip');
    expect(o.ok && [o.next.glue, new Set(o.bottoms.values()).size]).toEqual([3, 1]);
  });

  it('is a strip with its bottom off one wall where that is one board: dividers, a window in it, any outline', () => {
    const strip = (kind: string) => {
      const o = dielineIn(pack(kind).design, 'strip');
      return o.ok ? [o.next.glue, o.taped, o.bottoms.size, o.slotted] : o.reason;
    };
    for (const kind of ['windowInBottom', 'hexagon', 'trapezoid', 'lShaped']) expect(strip(kind), kind).toEqual([1, 1, 0, 0]);
    expect(strip('oneDivider')).toEqual([3, 1, 0, 1]);
    expect(strip('twoDividers')).toEqual([5, 1, 0, 2]);
    // each of its corners folds or is glued: none stands open
    for (const p of PACKS) {
      const o = dielineIn(p.design, 'strip');
      if (!o.ok || !o.taped) continue;
      const cs = Object.values(o.design.connections);
      for (const t of Object.values(o.design.trays)) {
        const walls = cs.filter((c) => c.trayId === t.id && c.grown).map((c) => c.b.panelId);
        for (const id of walls) {
          const ends = cs.filter((c) => !c.grown && c.trayId === t.id && !c.broken && ['fold', 'glue', 'lock'].includes(c.kind) && (c.a.panelId === id || c.b.panelId === id));
          expect(ends.length, `${p.name}: ${o.design.panels[id].name}`).toBe(2);
        }
      }
    }
  }, 60_000);

  it('takes two flaps where the bottom stays, whatever the outline, and keeps a lock the student chose', () => {
    const net = (kind: string) => {
      const o = dielineIn(pack(kind).design, 'net');
      return o.ok ? [o.next.glue, o.next.tabs, o.slotted, o.changed] : o.reason;
    };
    for (const kind of ['open', 'wallByWall', 'windowInBottom', 'hexagon', 'trapezoid', 'lShaped', 'header', 'hingedLid']) expect(net(kind), kind).toEqual([2, 0, 0, 0]);
    expect(net('oneDivider')).toEqual([4, 1, 1, 0]);
    expect(net('chosenLock')).toEqual([1, 1, 0, 0]);
    // the strip folds that corner, and says so
    const o = dielineIn(pack('chosenLock').design, 'strip');
    expect(o.ok && o.changed).toBe(1);
  });

  it('leaves no wall loose: each is held at both its ends, or by its foot', () => {
    for (const p of PACKS) {
      const o = dielineIn(p.design, 'net');
      if (!o.ok) throw new Error(p.name);
      const x = o.design, joins = (c: Connection) => !c.broken && !['butt', 'slide', 'closure'].includes(c.kind);
      for (const t of Object.values(x.trays)) {
        const cs = Object.values(x.connections).filter((c) => c.trayId === t.id);
        const feet = cs.filter((c) => c.grown);
        for (const f of feet) {
          const ends = cs.filter((c) => !c.grown && joins(c) && (c.a.panelId === f.b.panelId || c.b.panelId === f.b.panelId)).length;
          expect(joins(f) || ends === 2, `${p.name}: ${x.panels[f.b.panelId].name}`).toBe(true);
        }
        expect(feet.filter(joins).length, p.name).toBeGreaterThanOrEqual(2);
      }
    }
  }, 30_000);

  it('keeps what is added to a wall, or refuses', () => {
    const p = pack('open', 3);
    const extra: [string, string, unknown][] = [
      ['a rim folded over', 'foldOvers', [{ edge: 'e2', depth: 10 }]],
      ['a line', 'lines', [{ id: 'l', type: 'score', pts: [{ x: 5, y: 5 }, { x: 30, y: 5 }] }]],
      ['something a later version adds', 'somethingNew', { depth: 4 }],
    ];
    for (const [what, key, value] of extra) {
      const d = structuredClone(p.design), id = rolesOf(d).get('wall-e0')!;
      (d.panels[id] as Record<string, unknown>)[key] = value;
      for (const form of DIELINE_FORMS) {
        const o = dielineIn(d, form);
        if (o.ok) expect((o.design.panels[id] as Record<string, unknown>)[key], `${what}, ${form}`).toEqual(value);
      }
    }
  });

  it('leaves a rounded fold as it is', () => {
    // its floor bends up into its walls: four walls and a bottom, but not a box with square edges
    const t = templateById('uBox')!;
    for (const d of [generate(t, MATERIALS[0], defaults(t)), generate(t, MATERIALS[1], defaults(t))])
      for (const form of DIELINE_FORMS) {
        const o = dielineIn(d, form);
        if (!o.ok) expect(en[o.reason]).toBeTruthy();
        else for (const c of Object.values(d.connections)) if (c.radius) expect(o.design.connections[c.id]).toMatchObject({ kind: c.kind, radius: c.radius });
      }
  });
});

describe('a box raised wall by wall', () => {
  it('keeps a shape on the wall it is on', () => {
    const d = createDesign(MATERIALS[1]);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const walls = [0, 1, 2, 3].map((e) => growPanel(d, base, e, { height: 50, angle: 90, dir: 'up', kind: 'fold' })!.panelId);
    // the wall on the base's right side (x = 120)
    const right = walls[1];
    addDetail(d, right, 'rect', 'cut', d.panels[right].w / 2 + 8, 25, 20, 10);
    (solve(d), autoConnect(d), solve(d));
    const mid = (x: Design) => {
      const [id] = x.order.filter((k) => x.panels[k].details.length), p = x.panels[id], h = p.details[0];
      return toWorld(p.frame, h.cx, h.cy);
    };
    const was = mid(d);
    expect(was[0]).toBeGreaterThan(110);
    // in Optimise, and in the known dielines that replace the design (which put it in the left wall)
    const o = optimise(d, USE);
    const swap = previewLayout(d, 'workshop', 'hsc');
    expect(o.ok && swap.ok).toBe(true);
    for (const next of [o.ok && o.design, swap.ok && swap.result]) mid(next as Design).forEach((v, i) => expect(Math.abs(v - was[i])).toBeLessThan(4));
  });
});

describe('one design, two dielines', () => {
  beforeEach(() => open(pack('windowAndWord', 3).design));

  it('leaves the 3D design exactly as it was, and gives the original file back byte for byte', () => {
    const was = built(S().design), file = svg(S().design);
    S().setDieline(USE);
    expect(built(S().design)).toBe(was);
    expect(svg(cutDesign(S().design))).not.toBe(file);
    S().setDieline({ ...USE, use: 'original' });
    expect(built(S().design)).toBe(was);
    expect(cutDesign(S().design)).toBe(S().design);
    expect(svg(cutDesign(S().design))).toBe(file);
  });

  it('follows every edit as if it were worked out afresh', () => {
    S().setDieline(USE);
    const tray = () => mainTray(S().design)!;
    const wall = () => rolesOf(S().design).get('wall-e0')!;
    const edits: [string, (d: Design) => void][] = [
      ['size', (d) => setBoxSize(d, tray(), { w: 140, d: 100 })],
      ['wall height', (d) => setBoxSize(d, tray(), { h: 60 })],
      ['window moved', (d) => void (d.panels[wall()].details[0].cx += 12)],
      ['window added', (d) => void addDetail(d, rolesOf(d).get('wall-e2')!, 'circle', 'cut', 40, 30, 20, 0)],
      ['another board', (d) => setMaterial(d, MATERIALS[0])],
    ];
    const seen = new Set<string>();
    for (const [what, edit] of edits) {
      S().apply(edit);
      const d = S().design;
      const o = optimise(d), fresh = optimise(JSON.parse(JSON.stringify(d)), USE);
      expect(o.ok && fresh.ok, what).toBe(true);
      expect(JSON.stringify(o.ok && o.design), what).toBe(JSON.stringify(fresh.ok && fresh.design));
      seen.add(svg(cutDesign(d)));
    }
    // each edit changed what is cut
    expect(seen.size).toBe(edits.length);
  });

  it('takes the other form, with the reason, while the chosen one cannot hold an edit, and comes back', () => {
    S().setDieline(USE);
    const file = svg(cutDesign(S().design));
    // too long to be a strip on its sheet
    S().apply((d) => setBoxSize(d, mainTray(d)!, { w: 230, d: 200 }));
    expect(S().design.dieline).toEqual(USE);
    expect(optimise(S().design)).toMatchObject({ ok: true, form: 'net', instead: 'opt.why.sheet' });
    expect(dielineFallback(S().design)).toBeNull();
    // a divider is held by a strip whose bottom is one board, a lid by the strip itself
    S().undo();
    S().apply((d) => {
      const b = d.trays[mainTray(d)!].baseId, P = d.panels[b];
      addDividerLine(d, b, { x: P.w / 2, y: 0 }, { x: P.w / 2, y: P.h }, 35);
    });
    expect(optimise(S().design)).toMatchObject({ ok: true, form: 'strip', slotted: 1, taped: 1 });
    expect(optimise(S().design)).not.toHaveProperty('instead');
    S().undo();
    S().apply((d) => void setBoxLid(d, mainTray(d)!, 'hinged'));
    expect(optimise(S().design)).toMatchObject({ ok: true, form: 'strip', next: { glue: 1 } });
    S().undo();
    expect(svg(cutDesign(S().design))).toBe(file);
    // and with the divider deleted by hand, instead of undone
    S().redo();
    S().undo();
    S().apply((d) => {
      const b = d.trays[mainTray(d)!].baseId, P = d.panels[b];
      addDividerLine(d, b, { x: P.w / 2, y: 0 }, { x: P.w / 2, y: P.h }, 35);
    });
    const added = S().design.order.find((id) => !pack('windowAndWord', 3).design.panels[id])!;
    S().apply((d) => void deletePanel(d, added));
    expect(optimise(S().design)).toMatchObject({ ok: true, form: 'strip' });
    expect(svg(cutDesign(S().design))).toBe(file);
  });

  it('goes back to the original, with the reason, for an edit no form can hold, and comes back with undo', () => {
    S().setDieline(USE);
    const file = svg(cutDesign(S().design));
    S().apply((d) => Object.values(d.connections).filter((c) => c.grown).forEach((c) => setConnection(d, c.id, { radius: 12 })));
    const d = S().design;
    expect(d.dieline).toEqual(USE);
    expect(en[dielineFallback(d)!]).toBeTruthy();
    expect(cutDesign(d)).toBe(d);
    S().undo();
    expect(dielineFallback(S().design)).toBeNull();
    expect(svg(cutDesign(S().design))).toBe(file);
  });

  it('is one undo step, saved and opened with the design', () => {
    S().setDieline({ ...USE, bottom: 'snap' });
    const steps = S().past.length;
    S().setDieline({ ...USE, bottom: 'snap' });
    expect(S().past.length).toBe(steps);
    const d = S().design, file = svg(cutDesign(d));
    const back = parseProject(serializeProject(d));
    expect(back.dieline).toEqual({ ...USE, bottom: 'snap' });
    expect(svg(cutDesign(back))).toBe(file);
    S().undo();
    expect(S().design.dieline).toBeUndefined();
    S().redo();
    expect(S().design.dieline).toEqual({ ...USE, bottom: 'snap' });
    expect(svg(cutDesign(S().design))).toBe(file);
  });

  it('opens an older design, or a choice this version does not know, with the original', () => {
    const raw = JSON.parse(JSON.stringify(S().design));
    expect(migrateDesign(raw).dieline).toBeUndefined();
    for (const bad of [{ form: 'origami', use: 'optimised' }, { form: 'strip' }, 'strip', 7]) {
      const d = migrateDesign({ ...structuredClone(raw), dieline: bad });
      expect(d.dieline, JSON.stringify(bad)).toBeUndefined();
      expect(cutDesign(d)).toBe(d);
    }
    expect(migrateDesign({ ...structuredClone(raw), dieline: { ...USE, bottom: 'glued', extra: 1 } }).dieline).toEqual(USE);
    expect(migrateDesign({ ...structuredClone(raw), dieline: { ...USE, form: 'net' } }).dieline).toEqual({ ...USE, form: 'net' });
  });

  it('stays chosen when a package is made again at other sizes', () => {
    const t = templateById('tray')!;
    const d = generate(t, MATERIALS[1], defaults(t));
    d.dieline = { ...USE };
    expect(cutDesign(d)).not.toBe(d);
    expect(regenerate(d, { ...d.template!.params, width: 130 }).design.dieline).toEqual(USE);
    open(d);
    S().setDieline({ ...USE, use: 'original' });
    // choosing a dieline is no edit of the package: it stays the package it is
    expect(S().design.template?.id).toBe(d.template!.id);
    S().apply((x) => void (x.name = 'other'));
    expect(S().design.template?.id).toBe(d.template!.id);
  });
});

describe('what is cut', () => {
  const chosen = () => {
    const d = structuredClone(pack('windowAndWord', 3).design);
    d.name = 'Box';
    d.dieline = { ...USE };
    return d;
  };
  const words = { kissUp: '', kissUpShort: '' };

  it('is the chosen dieline in the files, the project, the checks and the facts', () => {
    const d = chosen(), o = optimise(d);
    if (!o.ok) throw new Error(o.reason);
    const plain = { ...d, dieline: undefined };
    expect(cutSvgs(d, words).map((x) => x.svg)).toEqual(cutSvgs(o.design, words).map((x) => x.svg));
    expect(cutSvgs(d, words)[0].svg).not.toBe(cutSvgs(plain, words)[0].svg);
    const sheets = (x: Design) => projectBatches([x], 'compensated').flatMap((b) => ('error' in b.result ? [] : [sheetsToSvg(b.result.sheets)]));
    expect(sheets(d)).toEqual(sheets(o.design));
    expect(sheets(d)).not.toEqual(sheets(plain));
    expect(readyOf(d)).toMatchObject({ ok: true, blockers: [], kerfErrors: [] });
    const t = ((k: never, v?: never) => translate('en', k, v)) as never;
    // what it is and its size are the design's; only the sheet's use is the dieline's
    expect(designFacts(t, d)).toMatchObject({ size: designFacts(t, plain)!.size, what: designFacts(t, plain)!.what, pieces: 1 });
    expect(designFacts(t, d)!.pct).not.toBe(designFacts(t, plain)!.pct);
  });

  it('is worked out for each size of a set, from that size', () => {
    const d = chosen();
    const big = applySize(d, { id: 's', name: 'Big', w: 150, h: 110 });
    expect(big.dieline).toEqual(USE);
    const o = optimise(big);
    expect(o.ok).toBe(true);
    expect(cutDesign(big)).not.toBe(big);
    expect(svg(cutDesign(big))).not.toBe(svg(cutDesign(d)));
  });

  it('is cut as many times as the box was asked for', () => {
    const d = chosen();
    for (const id of d.order) d.pieces[id] = { quantity: 3 };
    expect(pieceCopies(cutDesign(d))).toHaveLength(3);
  });

  it('is what the class gets: its picture and pieces, with the design itself', async () => {
    const send = vi.spyOn(api, 'submit').mockResolvedValue({ id: 'x' } as never);
    const d = chosen();
    expect(await submitDesign({ code: 'ABC234', name: 'Noa', title: 'Box', design: d })).toEqual({ ok: true });
    const body = send.mock.calls[0][1];
    expect(body.pieces).toBe(1);
    const sent = parseProject(body.project);
    expect(built(sent)).toBe(built(migrateDesign(structuredClone(d))));
    // the teacher's app cuts the same file from it
    expect(svg(cutDesign(sent))).toBe(svg(cutDesign(d)));
    await submitDesign({ code: 'ABC234', name: 'Noa', title: 'Box', design: { ...d, dieline: undefined } });
    expect(send.mock.calls[1][1].preview).not.toBe(body.preview);
    expect(send.mock.calls[1][1].pieces).toBeUndefined();
    send.mockRestore();
  });
});
