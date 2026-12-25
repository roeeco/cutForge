// Milestone 131 (Shapes R12): assembly — the order a made model's seams close, their
// numbers on the plan (each flap and its partner edge), and the spec sheet's list.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { assembleAt, assembleLift, assembleWaiting, boardSequence, panelsAt } from '../src/easy/assemble';
import { toWorld } from '../src/model/frame';
import { createDesign } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { reassemble } from '../src/model/reassemble';
import { assemblySteps } from '../src/model/assembly';
import { annotations } from '../src/export/annotate';
import { pieceCopies } from '../src/model/pack';
import { specPages, type SpecText } from '../src/export/spec';
import { boxSolid, houseSolid } from './solids';
import type { Design } from '../src/model/types';

function made(P = houseSolid(), m = MATERIALS[0], as: 'fold' | 'boards' = 'fold', open?: string[]): Design {
  const d = createDesign(m);
  d.id = 'steps';
  d.kind = 'waffle';
  d.sculpt = { shapes: {}, order: [] };
  reassemble(d, P, { as, ...(open ? { open } : {}) });
  return d;
}

describe('assembly steps', () => {
  it('the house: every cut seam once, numbered 1…n, the roof that closes last at the end', () => {
    const d = made();
    const steps = assemblySteps(d);
    const seams = Object.values(d.connections).filter((c) => c.src && c.kind !== 'fold');
    expect(steps).toHaveLength(seams.length);
    expect(steps.map((s) => s.n)).toEqual(steps.map((_, i) => i + 1));
    expect(new Set(steps.map((s) => s.conn)).size).toBe(steps.length);
    // the face that closes last (the largest facing up: a roof slope) has its seams at the end
    const touches = steps.map((s) => [s.a, s.b].some((id) => id.includes('roof')));
    const firstRoof = touches.indexOf(true);
    expect(firstRoof).toBeGreaterThanOrEqual(0);
    expect(touches.slice(firstRoof).every(Boolean)).toBe(true);
  });

  it('an open box closes round its opening last', () => {
    const P = boxSolid(60, 60, 60);
    const d = made(P, MATERIALS[0], 'fold', ['box:top']);
    const steps = assemblySteps(d);
    expect(steps.length).toBe(4);
  });

  it('a plywood box: its corners in order, the lid board last', () => {
    const d = made(boxSolid(80, 60, 70), MATERIALS[3], 'boards');
    const steps = assemblySteps(d);
    expect(steps).toHaveLength(12);
    expect(steps.slice(-4).every((s) => s.a.endsWith(':top') || s.b.endsWith(':top'))).toBe(true);
  });

  it('each seam number is on the plan twice: on its flap and at its partner edge', () => {
    const d = made();
    const n = assemblySteps(d).length;
    const nums = pieceCopies(d).flatMap((c) => annotations(d, c, (id) => id).filter((a) => a.kind === 'seam').map((a) => a.text));
    for (let k = 1; k <= n; k++) expect(nums.filter((x) => x === String(k))).toHaveLength(2);
  });

  it('the printed plan lists the seams in order', () => {
    const d = made();
    const tx: SpecText = { title: 't', date: 'd', material: 'm', blank: 'b', pieces: 'p', glue: 'g', kerf: 'k', scale: '1:{n}', legend: { cut: 'c', score: 's', engrave: 'e', guide: 'g' }, glueWord: 'glue', unit: 'mm', name: (id) => id, seams: () => `Seams: ${assemblySteps(d).map((s) => s.n).join(' · ')}` };
    const pages = specPages(d, 'A4', tx);
    expect(pages[0].svg).toContain(`Seams: 1 · 2`);
  });
});

describe('the panels slider: a model of boards goes together one board at a time', () => {
  const box = () => {
    const d = made(boxSolid(80, 60, 70), MATERIALS[3], 'boards');
    d.outcome = 'boards';
    return d;
  };

  const house = () => {
    const d = made(houseSolid(), MATERIALS[3], 'boards');
    d.outcome = 'boards';
    return d;
  };

  it('its boards in order: every board once, the base first, the one that closes it last', () => {
    const d = box();
    const seq = boardSequence(d)!;
    expect(seq.flat().sort()).toEqual([...d.order].sort());
    expect(seq[0][0].endsWith(':bottom')).toBe(true);
    expect(seq.at(-1)![0].endsWith(':top')).toBe(true);
    // a box taller than it is wide is listed by its largest face, a wall: it still starts on its base
    const tall = made(boxSolid(70, 50, 90), MATERIALS[3], 'boards');
    tall.outcome = 'boards';
    expect(boardSequence(tall)![0][0].endsWith(':bottom')).toBe(true);
    // every board joins one already there
    for (const x of [d, tall, house()]) {
      const s = boardSequence(x)!.flat();
      const joined = (a: string, b: string) => Object.values(x.connections).some((c) => (c.a.panelId === a && c.b.panelId === b) || (c.a.panelId === b && c.b.panelId === a));
      s.slice(1).forEach((id, i) => expect(s.slice(0, i + 1).some((y) => joined(id, y)), `${id} joins what is there`).toBe(true));
    }
    // a folded model has the fold slider
    const f = made();
    f.outcome = 'fold';
    expect(boardSequence(f)).toBeNull();
  });

  it('at a whole number that many boards are in place, and the rest are not shown', () => {
    const d = box();
    const seq = boardSequence(d)!, n = seq.length;
    for (let v = 1; v <= n; v++) {
      const a = assembleAt(v, n);
      expect(panelsAt(a, n)).toBeCloseTo(v, 9);
      expect(assembleWaiting(d, a)).toEqual(seq.slice(v).flat());
      expect(assembleLift(d, a).size).toBe(0);
    }
  });

  it('between two, only the next board moves: straight at its place, from outside the model', () => {
    const d = box();
    const seq = boardSequence(d)!, n = seq.length;
    const middle = (id: string) => new THREE.Vector3(...toWorld(d.panels[id].frame, d.panels[id].w / 2, d.panels[id].h / 2));
    const centre = d.order.reduce((s, id) => s.add(middle(id)), new THREE.Vector3()).divideScalar(d.order.length);
    for (let k = 1; k < n; k++) {
      const far = assembleLift(d, assembleAt(k + 0.1, n)), near = assembleLift(d, assembleAt(k + 0.9, n));
      expect([...far.keys()]).toEqual(seq[k]);
      const id = seq[k][0], m = middle(id);
      const at = (x: Map<string, THREE.Matrix4>) => m.clone().applyMatrix4(x.get(id)!);
      expect(at(far).distanceTo(m)).toBeGreaterThan(at(near).distanceTo(m));
      expect(at(far).distanceTo(centre)).toBeGreaterThan(m.distanceTo(centre) + 20);
    }
  });
});
