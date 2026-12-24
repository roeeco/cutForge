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
import { addDetail, addDividerLine, addRootPanel, createDesign, deletePanel, growPanel, autoConnect, setMaterial, setPanelSize, solve } from '../src/model/ops';
import { applySize } from '../src/model/sizes';
import { pieceCopies } from '../src/model/pack';
import { migrateDesign, parseProject, serializeProject } from '../src/model/serialize';
import { validate } from '../src/model/validate';
import { toWorld } from '../src/model/frame';
import { prepareExport } from '../src/export/prepare';
import { projectBatches } from '../src/export/project';
import { sheetsToSvg } from '../src/export/svg';
import { cutSvgs } from '../src/export/files';
import { readyOf } from '../src/easy/ready';
import { blocking } from '../src/easy/fix';
import { defaults, generate, regenerate, templateById } from '../src/templates/registry';
import { mainTray } from '../src/templates/structures/box';
import { rolesOf } from '../src/templates/dielines';
import { previewLayout } from '../src/templates/layoutPreview';
import { cutDesign, dielineFallback, optimise } from '../src/templates/optimise';
import { api } from '../src/net/api';
import { submitDesign } from '../src/net/submit';
import type { Design, DielineChoice } from '../src/model/types';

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

describe('the 128 packages from blank', () => {
  for (const m of CUSTOM_MATERIALS)
    it(m.id, () => {
      let held = 0;
      for (const p of customPackages(m)) {
        const was = JSON.stringify(p.design);
        freeze(p.design);
        const o = optimise(p.design, USE);
        expect(JSON.stringify(p.design), p.name).toBe(was);
        if (!o.ok) {
          // an answer in words, never a half-kept box
          expect(en[o.reason], `${p.name}: ${o.reason}`).toBeTruthy();
          continue;
        }
        held++;
        expect([o.next.glue, o.next.pieces], p.name).toEqual([1, 1]);
        expect(o.next.glue + o.next.tabs, p.name).toBeLessThan(o.now.glue + o.now.tabs);
        expect(validate(o.design).filter(blocking), p.name).toEqual([]);
        expect(o.design.dieline, p.name).toBeUndefined();
        const size = boxSize(o.design, mainTray(o.design)!, 'inside')!;
        for (const [k, i] of [['w', 0], ['d', 1], ['h', 2]] as const) if (p.kind !== 'wallByWall') expect(Math.abs(size[k] - p.inside[i]), `${p.name} ${k}`).toBeLessThan(0.1);
        // every window and word, once
        const shapes = p.design.order.flatMap((id) => p.design.panels[id].details);
        expect([...o.from.shapes.values()].sort(), p.name).toEqual(shapes.map((x) => x.id).sort());
      }
      // plain, wall by wall, with a window and a word, with a chosen lock: at every size that fits the sheet
      expect(held).toBe(m.id === 'corr-4' ? 4 : 12);
    });

  it('refuses, with its reason, what a strip cannot hold yet', () => {
    const why = (kind: string) => {
      const o = optimise(pack(kind).design, USE);
      return o.ok ? 'ok' : o.reason;
    };
    expect(why('hingedLid')).toBe('opt.why.lid');
    expect(why('liftOffLid')).toBe('opt.why.lid');
    expect(why('oneDivider')).toBe('opt.why.dividers');
    expect(why('windowInBottom')).toBe('opt.why.bottom');
    expect(why('header')).toBe('opt.why.boards');
    expect(why('twoBoxes')).toBe('opt.why.otherBox');
    expect(why('hexagon')).toBe('opt.why.notBox');
  });

  it('never cuts a box without something added to a wall', () => {
    const p = pack('open', 3);
    const extra: [string, (x: Design, wall: string) => void][] = [
      ['a rim folded over', (x, w) => void (x.panels[w].foldOvers = [{ edge: 'e2', depth: 10 }] as never)],
      ['a line', (x, w) => void (x.panels[w].lines = [{ id: 'l', type: 'score', pts: [{ x: 5, y: 5 }, { x: 30, y: 5 }] }] as never)],
      ['a rounded fold', (x, w) => void (Object.values(x.connections).find((c) => c.kind === 'fold' && c.b.panelId === w)!.radius = 8)],
      ['something a later version adds', (x, w) => void ((x.panels[w] as Record<string, unknown>).somethingNew = { depth: 4 })],
    ];
    for (const [what, add] of extra) {
      const d = structuredClone(p.design);
      add(d, rolesOf(d).get('wall-e0')!);
      expect(optimise(d, USE), what).toMatchObject({ ok: false });
    }
  });

  it('never cuts a package of another shape as a plain box', () => {
    // its floor bends up into its walls: four walls and a bottom, but not a box with square edges
    const t = templateById('uBox')!;
    for (const m of [MATERIALS[0], MATERIALS[1]]) expect(optimise(generate(t, m, defaults(t)), USE), m.id).toMatchObject({ ok: false, reason: 'opt.why.walls' });
  });

  it('says which chosen joints it makes otherwise', () => {
    const o = optimise(pack('chosenLock').design, USE);
    expect(o.ok && o.changed).toBe(1);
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

  it('goes back to the original, with the reason, for an edit it cannot hold, and comes back with undo', () => {
    S().setDieline(USE);
    const file = svg(cutDesign(S().design));
    const cases: [string, (d: Design) => void, string][] = [
      ['a divider', (d) => {
        const b = d.trays[mainTray(d)!].baseId, P = d.panels[b];
        addDividerLine(d, b, { x: P.w / 2, y: 0 }, { x: P.w / 2, y: P.h }, 35);
      }, 'opt.why.dividers'],
      ['a lid', (d) => void setBoxLid(d, mainTray(d)!, 'hinged'), 'opt.why.lid'],
    ];
    for (const [what, edit, why] of cases) {
      S().apply(edit);
      const d = S().design;
      expect(d.dieline, what).toEqual(USE);
      expect(dielineFallback(d), what).toBe(why);
      expect(cutDesign(d), what).toBe(d);
      S().undo();
      expect(dielineFallback(S().design), what).toBeNull();
      expect(svg(cutDesign(S().design)), what).toBe(file);
    }
    // and with the divider deleted by hand, instead of undone
    S().apply(cases[0][1]);
    const added = S().design.order.find((id) => !pack('windowAndWord', 3).design.panels[id])!;
    S().apply((d) => void deletePanel(d, added));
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
