// Smart duplicate for boards (the owner, 22 December 2026): copy, change the copy, copy again repeats the change.
import { beforeEach, describe, expect, it } from 'vitest';
import { addDetail, addDivider, addPlacedPanel, addRootPanel, addTray, autoConnect, createDesign, growPanel, movePanel, movePlaced, rotatePlaced, setConnection, setPanelSize, solve } from '../src/model/ops';
import { copyBlocked, duplicateBoards, stepChanged, type BoardStep } from '../src/easy/repeatBoard';
import { dividersOn } from '../src/model/dividers';

import { validate } from '../src/model/validate';
import { MATERIALS } from '../src/model/materials';
import type { Design } from '../src/model/types';

const PLY = MATERIALS[3], T = PLY.thickness;
let d: Design, base: string, wall: string, id: string;
const joins = (x: string) => Object.values(d.connections).filter((c) => c.a.panelId === x || c.b.panelId === x).map((c) => (c.a.panelId === x ? c.b.panelId : c.a.panelId)).sort();
/** Duplicate, settle as an edit is, and give back what was made. */
const dup = (ids: string[], last?: BoardStep | null) => {
  const r = duplicateBoards(d, ids, last);
  autoConnect(d);
  if ('why' in r) throw new Error(r.why);
  return r;
};
beforeEach(() => {
  d = createDesign(PLY);
  base = addRootPanel(d, 0, 0, 200, 160);
  wall = growPanel(d, base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
  solve(d);
  // a shelf standing on the base, its end on the wall
  id = addPlacedPanel(d, { host: base, face: 1, x: 100 - T, y: 20, rot: 0, pose: 'standing', side: 1 }, 100, 40)!;
  addDetail(d, id, 'circle', 'cut', 30, 20, 10, 10);
  autoConnect(d);
});

describe('a board standing on another', () => {
  it('its copy stands beside it, with its shapes, and joined to the same boards', () => {
    expect(joins(id)).toEqual([base, wall].sort());
    const { to: [a] } = dup([id]);
    expect(d.panels[a].place!.y).toBeCloseTo(20 + 20 + T);
    expect(d.panels[a].details).toHaveLength(1);
    expect(d.panels[a].details[0].id).not.toBe(d.panels[id].details[0].id);
    expect(joins(a)).toEqual([base, wall].sort());
    expect(d.pieces[a]).toEqual({ quantity: 1 });
  });
  it('moved once, each further copy goes as far again, and every one is joined', () => {
    let r = dup([id]);
    movePlaced(d, r.to[0], 0, 40 - (d.panels[r.to[0]].place!.y - 20));
    expect(stepChanged(d, r.step)).toBe(true);
    const all = [id, r.to[0]];
    for (let i = 0; i < 2; i++) all.push((r = dup(r.to, r.step)).to[0]);
    expect(all.map((x) => Math.round(d.panels[x].place!.y))).toEqual([20, 60, 100, 140]);
    for (const x of all) expect(joins(x)).toEqual([base, wall].sort());
    // the next would stand past the base's edge: none is made
    const n = d.order.length;
    const probe: Design = JSON.parse(JSON.stringify(d));
    expect(duplicateBoards(probe, r.to, r.step)).toEqual({ why: 'noRoom' });
    expect(d.order.length).toBe(n);
  });
  it('a size changed is repeated in millimetres, and a turn with it', () => {
    let r = dup([id]);
    const a = r.to[0];
    setPanelSize(d, a, 90, undefined);
    movePlaced(d, a, -40, 0);
    r = dup([a], r.step);
    expect(d.panels[r.to[0]].w).toBeCloseTo(80);
    expect(d.panels[r.to[0]].place!.x).toBeCloseTo(100 - T - 80);
  });
  it('a joint chosen for the first is the copy’s too', () => {
    const c = Object.values(d.connections).find((x) => joins(id) && [x.a.panelId, x.b.panelId].includes(id) && [x.a.panelId, x.b.panelId].includes(base))!;
    setConnection(d, c.id, { tabs: 2 });
    const { to: [a] } = dup([id]);
    const n = Object.values(d.connections).find((x) => [x.a.panelId, x.b.panelId].includes(a) && [x.a.panelId, x.b.panelId].includes(base))!;
    expect(n.kind).toBe(c.kind);
    expect(n.tabs).toBe(2);
  });
});

it('a turn with a move goes round a ring', () => {
  const x = createDesign(PLY);
  const a = addPlacedPanel(x, { host: null, face: 1, x: 100, y: -10, rot: 0, pose: 'flat' }, 30, 20)!;
  let r = duplicateBoards(x, [a]) as Exclude<ReturnType<typeof duplicateBoards>, { why: unknown }>;
  // the copy: the first, a sixth of a turn about (0, 0)
  const p = x.panels[r.to[0]];
  movePlaced(x, p.id, 100 - p.place!.x, -10 - p.place!.y);
  rotatePlaced(x, p.id, 60, { x: 0, y: 0 });
  const ids = [a, p.id];
  for (let i = 0; i < 4; i++) ids.push((r = duplicateBoards(x, r.to, r.step) as typeof r).to[0]);
  expect(ids.map((k) => Math.round(x.panels[k].place!.rot))).toEqual([0, 60, 120, 180, 240, 300]);
  for (const k of ids) expect(Math.hypot(x.panels[k].place!.x, x.panels[k].place!.y)).toBeCloseTo(Math.hypot(100, 10), 3);
});

describe('what comes with a board', () => {
  it('a box with its walls and dividers, a design with no new problem', () => {
    const x = createDesign(PLY);
    const b = addRootPanel(x, 0, 0, 120, 80);
    addTray(x, b, 50);
    addDivider(x, b, 'e1', 40, 40);
    autoConnect(x);
    const before = validate(x).length, n = x.order.length, m = Object.keys(x.connections).length;
    const r = duplicateBoards(x, [b]);
    autoConnect(x);
    expect('why' in r).toBe(false);
    expect(x.order.length).toBe(2 * n);
    expect(Object.keys(x.connections).length).toBe(2 * m);
    expect(Object.keys(x.trays)).toHaveLength(2);
    expect(new Set(x.order).size).toBe(2 * n);
    expect(validate(x).length).toBe(before);
    if ('why' in r) return;
    // on its own: moving the copy leaves the first where it is
    const was = JSON.stringify(x.panels[b].frame);
    movePanel(x, r.to[0], 30, 0);
    solve(x);
    expect(JSON.stringify(x.panels[b].frame)).toBe(was);
    const s = duplicateBoards(x, r.to, r.step);
    expect('why' in s).toBe(false);
    if (!('why' in s)) expect(x.panels[s.to[0]].frame.o[0] - x.panels[r.to[0]].frame.o[0]).toBeCloseTo(x.panels[r.to[0]].frame.o[0] - x.panels[b].frame.o[0], 4);
  });
  it('a grown board says why it has no copy', () => {
    expect(copyBlocked(d, [wall])).toBe('grown');
    expect(duplicateBoards(d, [wall])).toEqual({ why: 'grown' });
  });
});

it('a divider: the first copy at the same spacing, a moved one as far again, with the shapes on it', () => {
  const x = createDesign(PLY);
  const b = addRootPanel(x, 0, 0, 200, 80);
  addTray(x, b, 50);
  const v = addDivider(x, b, 'e3', 30, 40)!;
  addDetail(x, v, 'circle', 'cut', 30, 20, 10, 10);
  autoConnect(x);
  const at = (k: string) => x.panels[k].divider!.at.x;
  const dir = Math.sign(100 - at(v));
  let r = duplicateBoards(x, [v]) as Exclude<ReturnType<typeof duplicateBoards>, { why: unknown }>;
  expect(x.panels[r.to[0]].details.filter((q) => q.shape === 'circle')).toHaveLength(1);
  const a0 = at(r.to[0]);
  movePlaced(x, r.to[0], dir * 10, 0);
  autoConnect(x);
  const step = at(r.to[0]) - at(v);
  expect(Math.abs(step)).toBeCloseTo(Math.abs(a0 - at(v)) + 10);
  const second = r.to[0];
  r = duplicateBoards(x, r.to, r.step) as typeof r;
  autoConnect(x);
  expect(at(r.to[0]) - at(second)).toBeCloseTo(step);
  expect(dividersOn(x, b)).toHaveLength(3);
  // every one is joined to the base and the two walls
  for (const k of dividersOn(x, b)) expect(Object.values(x.connections).filter((c) => c.a.panelId === k || c.b.panelId === k)).toHaveLength(3);
});
