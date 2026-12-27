import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/automata/engine';
import { deleteAutomaton, listAutomata, storeAutomaton } from '../src/automata/recent';
import { EN, words } from '../src/automata/words';
import { drawnFrom, sketchOf } from '../src/automata/drawn';
import { AXLE, axleBlock, axleSketch, centreAxle } from '../src/sketch/axle';
import { stamp } from '../src/sketch/ops';
import { useStore } from '../src/store/store';
import type { SketchGraph } from '../src/model/types';

const HEBREW = /[\u0590-\u05ff]/;
const code = ['engine.js', 'ui.js'].map((f) => readFileSync(`src/automata/${f}`, 'utf8'));

describe('automata: its words', () => {
  // the texts as written in the code: tx('…'), with the escapes a string there may hold
  const used = code.flatMap((s) => [...s.matchAll(/\btx\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\n/g, '\n').replace(/\\(['\\])/g, '$1')));

  it('every text has its English, with the same slots', () => {
    const slots = (s: string) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort();
    expect(used.length).toBeGreaterThan(400);
    for (const he of used) {
      expect(EN[he], he).toBeTruthy();
      expect(EN[he], he).not.toMatch(HEBREW);
      expect(slots(EN[he]), he).toEqual(slots(he));
    }
  });
  it('no Hebrew is written outside tx()', () => {
    for (const s of code) expect(s.replace(/\btx\('(?:[^'\\]|\\.)*'/g, '')).not.toMatch(HEBREW);
  });
  it('the catalogue holds nothing unused', () => {
    expect(Object.keys(EN).filter((k) => !used.includes(k))).toEqual([]);
  });
  it('a note telling two meanings apart is never shown', () => {
    expect(words('he')('ביטול##cancel')).toBe('ביטול');
    expect(words('en')('ביטול##cancel')).toBe('Cancel');
  });
});

describe.each(['en', 'he'] as const)('automata: the engine (%s)', (lang) => {
  const AU = createEngine(words(lang));
  const made = Object.entries(AU.EXAMPLES).filter(([id]) => id !== 'blank');

  it.each(made.map(([id]) => id))('example %s turns freely and exports clean cut files', (id) => {
    const d = AU.normalise(AU.EXAMPLES[id][1]());
    const m = AU.compile(d);
    expect(m.iss.filter((i) => i.lvl === 'err').map((i) => i.msg)).toEqual([]);
    expect(m.jam).toBeFalsy();
    const { list } = AU.pieces(d, m);
    const n = AU.nest(d, list);
    expect(n.tooBig).toEqual([]);
    expect(n.sheets.length).toBeGreaterThan(0);
    for (const s of n.sheets) {
      const svg = AU.sheetSVG(d, list, s);
      expect(svg).toMatch(/^<(\?xml|svg)/);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('a saved file opens as the same design', () => {
    const d = AU.normalise(AU.EXAMPLES.toys[1]());
    expect(AU.normalise(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('what is wrong is said in the language chosen', () => {
    const d = AU.normalise(AU.EXAMPLES.blank[1]());
    d.parts.push(...AU.addBlock(AU.normalise(d), 'wings', 12, 12).filter((p) => p.type !== 'hand'));
    const { iss } = AU.compile(d);
    expect(iss.length).toBeGreaterThan(0);
    expect(iss.every((i) => HEBREW.test(i.msg) === (lang === 'he'))).toBe(true);
  });
});

describe('automata: a part drawn in the sketcher', () => {
  const disc = (size = 60) => {
    const sk = axleSketch(2.2);
    stamp(sk, 'circle', { x: 0, y: 0 }, { size });
    return sk;
  };

  it('the axle hole must be on the part, which is one piece', () => {
    const sk = axleSketch(2.2);
    expect(axleBlock(sk)).toBe('empty');
    stamp(sk, 'circle', { x: 0, y: 0 }, { size: 60 });
    expect(axleBlock(sk)).toBeNull();
    Object.assign(sk.pts[AXLE], { x: 27 }); // 3 mm from the edge: no room for the hole and its wall
    expect(axleBlock(sk)).toBe('axleOut');
    expect(centreAxle(sk)).toBe(true);
    expect(sk.pts[AXLE].x).toBeCloseTo(0, 1);
    stamp(sk, 'circle', { x: 100, y: 0 }, { size: 20 });
    expect(axleBlock(sk)).toBe('onePiece');
  });

  it('in the sketcher: the hole moves, is undone, cannot be erased, and Finish gives the drawing back', () => {
    const st = useStore.getState;
    const design = st().design, view = st().view;
    let got: SketchGraph | null = null;
    st().openOwnSketch(null, 2.2, (d) => (got = d));
    expect(st().finishSketch()).toBe(false);
    st().sketchEdit((sk) => void stamp(sk as SketchGraph, 'circle', { x: 0, y: 0 }, { size: 60 }));
    st().sketchEdit((sk) => void (sk.pts[AXLE].x = 15));
    st().sketchUndo();
    expect(st().sketch!.draft.pts[AXLE].x).toBe(0);
    st().sketchRedo();
    st().sketchEdit((sk) => void delete sk.pts[AXLE]);
    expect(st().sketch!.draft.pts[AXLE]).toMatchObject({ x: 15, axle: 2.2 });
    expect(st().finishSketch()).toBe(true);
    expect(got!.pts[AXLE].x).toBe(15);
    expect([st().sketch, st().view, st().design]).toEqual([null, view, design]);
  });

  it('is measured from its axle, lifts what rests on it, is cut, and opens again', () => {
    const AU = createEngine(words('en'));
    const sk = disc();
    sk.pts[AXLE].x = 10;
    const { out, sk: kept } = drawnFrom(sk);
    const d = AU.normalise(AU.EXAMPLES.blank[1]());
    const at = { gx: 9, gy: 10 };
    const own = AU.make(d, 'own', { ...at, ...AU.drawn({}, out, kept) });
    expect(own.r).toBeCloseTo(40, 0);
    expect(own.low).toBeCloseTo(20, 0);
    d.parts.push(own);
    d.parts.push(AU.make(d, 'hand', { ...at, layer: 2 }));
    const f = AU.make(d, 'follower', { gx: 9, gy: 5 });
    d.parts.push(f);
    const m = AU.compile(d);
    expect(m.cam[f.id].c).toBe(own);
    expect(Math.max(...m.series[f.id]) - Math.min(...m.series[f.id])).toBeCloseTo(20, 0); // twice the 10 mm off the middle
    const { list } = AU.pieces(d, m);
    expect(list.some((p) => p.name.includes(own.name))).toBe(true);
    expect(AU.sheetSVG(d, list, AU.nest(d, list).sheets[0])).not.toMatch(/NaN|undefined/);

    const again = AU.normalise(JSON.parse(JSON.stringify(d)));
    expect(again).toEqual(d);
    const back = sketchOf(again.parts[0].sk as SketchGraph, 50);
    expect(axleBlock(back)).toBeNull();
    expect(back.pts[AXLE].x).toBeCloseTo(5);
  });

  it('a file with a broken drawing opens without that part, or without its sketch', () => {
    const AU = createEngine(words('en'));
    const { out, sk } = drawnFrom(disc());
    const d = AU.normalise(AU.EXAMPLES.blank[1]());
    d.parts.push(AU.make(d, 'own', { gx: 5, gy: 5, ...AU.drawn({}, out, sk) }), AU.make(d, 'own', { gx: 15, gy: 5, ...AU.drawn({}, out, sk) }));
    const file = JSON.parse(JSON.stringify(d));
    file.parts[0].out.p = 'no';
    file.parts[1].sk.order.push('missing');
    const { parts } = AU.normalise(file);
    expect(parts.map((p) => p.sk)).toEqual([null]);
  });
});

describe('automata: bars', () => {
  const AU = createEngine(words('en')) as any;
  const board = () => {
    const d = AU.normalise({ board: { w: 300, h: 260 } });
    return { d, add: (type: string, over: object) => { const p = AU.make(d, type, over); d.parts.push(p); return p; } };
  };
  const said = (m: any, lvl = 'err') => m.iss.filter((i: any) => i.lvl === lvl).map((i: any) => i.msg);
  // how far the holes that are pinned together ever come apart, over a full turn
  const apart = (m: any) => {
    let gap = 0;
    for (let i = 0; i < 72; i++) {
      const o = AU.pose(m, (i / 72) * Math.PI * 2);
      for (const n of m.nodes) {
        const [p, ...rest] = n.map((q: any) => AU.spotOf(m, o, q.id, q.pin));
        for (const q of rest) gap = Math.max(gap, Math.hypot(p[0] - q[0], p[1] - q[1]));
      }
    }
    return gap;
  };
  // two bars on axles and a third dragged between their ends, as a person does it
  const four = (crank = 20, turned = 0) => {
    const { d, add } = board();
    const a = add('bar', { gx: 6, gy: 14, hs: [0, crank], rot: 270 }), c = add('bar', { gx: 15, gy: 14, hs: [0, 45], rot: 270 }), r = add('bar', { gx: 8, gy: 5 }), h = add('hand', { gx: 6, gy: 14 });
    const seen = () => AU.pose(AU.compile(d), { [h.id]: turned });
    AU.setHole(d, r, 0, 'joined', { id: a.id, pin: 'h1' }, seen());
    const before = AU.spotOf(AU.compile(d), seen(), c.id, 'h1');
    AU.setHole(d, r, 2, 'joined', { id: c.id, pin: 'h1' }, seen());
    const after = AU.spotOf(AU.compile(d), seen(), c.id, 'h1');
    AU.autoLevels(d);
    return { d, a, c, r, h, moved: Math.hypot(before[0] - after[0], before[1] - after[1]) };
  };

  it('three bars and a crank make a four-bar that turns, and is cut', () => {
    const { d, a, c, r, h } = four(), m = AU.compile(d);
    expect(m.iss).toEqual([]);
    expect([a, r, c].map((p) => p.hs.map((_: number, i: number) => AU.holeKind(d, p, i)).join())).toEqual(['axle,joined', 'joined,free,joined', 'axle,joined']);
    expect(apart(m)).toBeLessThan(0.01);
    const swing = m.series[c.id];
    expect(Math.max(...swing) - Math.min(...swing)).toBeGreaterThan(30);
    expect(h.layer).toBe(0); // the bar sweeps over its axle
    expect(m.deck[r.id]).toBeGreaterThan(m.deck[a.id]);
    const { list, bom } = AU.pieces(d, m);
    expect(list.filter((p: any) => /^Bar/.test(p.name))).toHaveLength(3);
    expect(bom.pins).toHaveLength(2);
    for (const s of AU.nest(d, list).sheets) expect(AU.sheetSVG(d, list, s)).not.toMatch(/NaN|undefined|Infinity/);
    expect(AU.normalise(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('a bar joined part-way through a turn leaves everything where it is seen', () => {
    for (let t = 0; t < 6.3; t += 0.7) expect(four(20, t).moved, `at ${t}`).toBeLessThan(0.01);
  });
  it('says what is wrong: stuck, locked, loose', () => {
    expect(said(AU.compile(four(60).d)).join()).toMatch(/gets stuck part-way round/);
    const { d, a, c, r } = four();
    AU.setHole(d, r, 2, 'free');
    expect(said(AU.compile(d), 'warn').join()).toMatch(/is loose/);
    AU.setHole(d, r, 2, 'axle');
    expect(said(AU.compile(d)).join()).toMatch(/is locked/);
    expect(a.ax + c.ax).toBe(0);
  });
  it('holes are added and taken away without losing what is joined', () => {
    const { d, r } = four(), joints = () => d.parts.filter((p: any) => p.type === 'joint').length;
    expect(AU.addHole(d, r)).toBe(1);
    expect(r.hs).toHaveLength(4);
    expect(said(AU.compile(d))).toEqual([]);
    expect(apart(AU.compile(d))).toBeLessThan(0.01);
    AU.dropHole(d, r, 1);
    expect(joints()).toBe(2);
    AU.dropHole(d, r, 0);
    expect(joints()).toBe(1);
    AU.autoLevels(d);
    expect(d.parts.find((p: any) => p.type === 'hand').layer).toBeGreaterThan(0); // nothing sweeps over it now
  });
  it('bars are led by a crank wheel, by two geared cranks, and in a chain', () => {
    const J = (add: any, a: any, i: string, b: any, k: string) => add('joint', { a: a.id, pa: i, b: b.id, pb: k });
    const all = [
      (add: any) => { const k = add('crank', { gx: 6, gy: 12, d: 40, pin: 14 }), c = add('bar', { gx: 14, gy: 12, hs: [0, 40], rot: 270 }), r = add('bar', { hs: [0, 82], ax: -1, gx: 6, gy: 10 }); J(add, r, 'h0', k, 'p'); J(add, c, 'h1', r, 'h1'); add('hand', { gx: 6, gy: 12, layer: 2 }); },
      (add: any) => { add('gear', { gx: 7, gy: 14, teeth: 24 }); add('gear', { gx: 13, gy: 14, teeth: 24 }); const a = add('bar', { gx: 7, gy: 14, hs: [0, 16], rot: 270 }), c = add('bar', { gx: 13, gy: 14, hs: [0, 16], rot: 270 }), r = add('bar', { hs: [0, 60], ax: -1, gx: 7, gy: 12, rot: 300 }), s = add('bar', { hs: [0, 60], ax: -1, gx: 13, gy: 12, rot: 240 }); J(add, a, 'h1', r, 'h0'); J(add, c, 'h1', s, 'h0'); J(add, r, 'h1', s, 'h1'); add('hand', { gx: 7, gy: 14, layer: 2 }); },
      (add: any) => { const a = add('bar', { gx: 6, gy: 16, hs: [0, 16], rot: 270 }), c = add('bar', { gx: 12, gy: 16, hs: [0, 35, 60], rot: 270 }), r = add('bar', { hs: [0, 62], ax: -1, gx: 6, gy: 14 }), s = add('bar', { hs: [0, 60], ax: -1, gx: 12, gy: 10 }), t = add('bar', { gx: 18, gy: 14, hs: [0, 45], rot: 270 }); J(add, a, 'h1', r, 'h0'); J(add, c, 'h1', r, 'h1'); J(add, c, 'h2', s, 'h0'); J(add, s, 'h1', t, 'h1'); add('hand', { gx: 6, gy: 16, layer: 2 }); },
    ];
    for (const fn of all) { const { d, add } = board(); fn(add); AU.settle(d); AU.autoLevels(d); const m = AU.compile(d); expect(m.iss).toEqual([]); expect(apart(m)).toBeLessThan(0.01); }
  });
  it.each(['four', 'level', 'piston'])('the ready mechanism %s runs on an empty board', (id) => {
    const { d } = board();
    AU.addBlock(d, id, 9, 20);
    AU.settle(d);
    AU.autoLevels(d);
    const m = AU.compile(d);
    expect(said(m)).toEqual([]);
    expect(apart(m)).toBeLessThan(0.01);
  });
  it('a broken file: joints to nowhere and impossible holes are dropped', () => {
    const d = AU.normalise({ parts: [{ id: 'a', type: 'bar', hs: ['x', 5, 5, 1e9], ax: 9 }, { id: 'b', type: 'bar', hs: 3 }, { id: 'j', type: 'joint', a: 'a', pa: 'h7', b: 'b', pb: 'h0' }, { id: 'k', type: 'joint', a: 'a', pa: 'h0', b: 'zz', pb: 'p' }] });
    expect(d.parts.map((p: any) => p.type)).toEqual(['bar', 'bar']);
    for (const p of d.parts) { expect(p.hs.length).toBeGreaterThan(1); expect(p.ax).toBeLessThan(p.hs.length); }
    AU.compile(d);
  });
});

describe('automata: the designs kept in the browser', () => {
  const AU = createEngine(words('en'));
  it('a design keeps its id, and one without has none until the workspace gives it one', () => {
    expect(AU.normalise({ parts: [], id: 'abcd-1234' }).id).toBe('abcd-1234');
    for (const id of [undefined, null, 12345, 'a b<c>', 'x']) expect(AU.normalise({ parts: [], id }).id).toBeUndefined();
  });
  it('each is listed by itself, newest first; a deleted one can be brought back', async () => {
    // node has no window; the welcome screen listens on it for saves
    const had = 'window' in globalThis;
    if (!had) (globalThis as any).window = new EventTarget();
    try {
      const d = (id: string, name: string) => ({ ...AU.EXAMPLES.toys[1](), id, name });
      await storeAutomaton(d('first-1', 'First'), null);
      await new Promise((ok) => setTimeout(ok, 3));
      await storeAutomaton(d('second-2', 'Second'), 'data:image/webp,x');
      expect((await listAutomata()).map((a) => a.name)).toEqual(['Second', 'First']);
      const [second] = await listAutomata();
      await deleteAutomaton(second);
      expect((await listAutomata()).map((a) => a.name)).toEqual(['First']);
      await deleteAutomaton(second, false);
      const back = await listAutomata();
      expect(back.map((a) => a.name)).toEqual(['Second', 'First']);
      expect(back[0].design.parts.length).toBe(second.design.parts.length);
    } finally {
      if (!had) delete (globalThis as any).window;
    }
  });
});
