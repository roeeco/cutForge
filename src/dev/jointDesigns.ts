// The small pairs of boards the joint menu's pictures are taken of (`public/joints`, drawn by `tools/render-presets.mjs
// --joints`): a wall on a base for the kinds a grown wall takes, and the pair a kind is met on for the others. Made by
// the editor's own operations, so a picture shows the joint as the app cuts it. The wall is drawn lifted off its base:
// put together, a glue flap, a slit lock and no joint at all look the same.
import type { ConnectionKind, Design, MaterialProfile } from '../model/types';
import { addDivider, addRootPanel, addSideWalls, autoConnect, connectSeam, createDesign, growPanel, setConnection } from '../model/ops';
import { findOpenSeams } from '../model/seams';
import { holdsLean } from '../model/materials';
import type { Apart } from '../views/Preview3D';

export type JointShot = { d: Design; view: readonly [number, number, number]; apart?: Apart };

/** From in front and above, so the wall's inside, its flap and the base's slots are all in sight. */
const INSIDE = [0.75, 0.95, 1] as const;
const W = 56, D = 34, H = 26, LIFT = 13;

type Grown = { d: Design; base: string; wall: string; joint: string };

function wallOnBase(m: MaterialProfile, kind: ConnectionKind, angle = 90): Grown | null {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, W, D);
  const r = growPanel(d, base, 'e2', { height: H, angle, dir: 'up', kind });
  return r && d.connections[r.connectionId].kind === kind ? { d, base, wall: r.panelId, joint: r.connectionId } : null;
}

/** Two walls folded up from one base, their corner joined with `kind`. */
function corner(m: MaterialProfile, kind: ConnectionKind): Design | null {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, W, D);
  const a = growPanel(d, base, 'e2', { height: H, angle: 90, dir: 'up', kind: 'fold' });
  const b = growPanel(d, base, 'e3', { height: H, angle: 90, dir: 'up', kind: 'fold' });
  if (!a || !b) return null;
  for (const s of findOpenSeams(d, b.panelId)) connectSeam(d, s, kind);
  for (const c of Object.values(d.connections)) if (!c.grown) setConnection(d, c.id, { kind });
  return Object.values(d.connections).some((c) => c.kind === kind) ? d : null;
}

/** A divider standing on a base between two walls (`two`: crossed by a second one). */
function dividers(m: MaterialProfile, two: boolean): { d: Design; ids: string[] } | null {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, W, two ? W : D);
  if (!two) for (const e of ['e1', 'e3']) growPanel(d, base, e, { height: H, angle: 90, dir: 'up', kind: m.kind === 'plywood' ? 'finger' : 'fold' });
  const a = addDivider(d, base, 'e0', (two ? W : D) / 2, H - 4);
  const b = two ? addDivider(d, base, 'e1', W / 2, H - 4) : null;
  return a && (b || !two) ? { d, ids: [a, ...(b ? [b] : [])] } : null;
}

export function jointShots(m: MaterialProfile): Partial<Record<ConnectionKind, JointShot>> {
  const out: Partial<Record<ConnectionKind, JointShot>> = {};
  const ply = m.kind === 'plywood';
  for (const k of ['finger', 'tabslot', 'glue', 'lock', 'butt'] as const) {
    const g = wallOnBase(m, k);
    if (!g) continue;
    if (k === 'finger') setConnection(g.d, g.joint, { fingers: 7 });
    // (card's tabs are as short as it is thick, half a millimetre, and would not be seen: the ones folded under are)
    if (k === 'tabslot') setConnection(g.d, g.joint, { tabs: 2, ...(m.kind === 'card' ? { tabLen: 'through' as const, lockDepth: 5 } : {}) });
    out[k] = { d: g.d, view: INSIDE, apart: { [g.wall]: [0, LIFT, 0] } };
  }
  // a fold is one piece: part way up, its crease in sight; plywood's living hinge from outside, where its slits open
  const f = wallOnBase(m, 'fold', ply ? 90 : 130);
  if (f) out.fold = { d: f.d, view: ply ? [0.75, 0.5, -1] : INSIDE };
  if (!ply) {
    const g = corner(m, 'gusset');
    if (g) out.gusset = { d: g, view: INSIDE };
  }
  if (ply) {
    // a lid on its back wall, partly open, between side walls: the pin and its hole at the near corner
    const d = createDesign(m);
    const base = addRootPanel(d, 0, 0, W, D + 6);
    const walls = ['e0', 'e1', 'e2', 'e3'].map((e) => growPanel(d, base, e, { height: H + 4, angle: 90, dir: 'up', kind: 'finger' }));
    const lid = walls[2] && growPanel(d, walls[2].panelId, 'e2', { height: D + 6, angle: 90, dir: 'up', kind: 'finger' });
    if (lid) {
      autoConnect(d);
      setConnection(d, lid.connectionId, { kind: 'pins', pinSide: 'out' });
      setConnection(d, lid.connectionId, { angle: 125, slant: true });
      autoConnect(d);
      out.pins = { d, view: [1, 0.75, 0.6] };
    }
  }
  const one = dividers(m, false);
  if (one) {
    const [id] = one.ids;
    for (const c of Object.values(one.d.connections)) if (c.a.panelId === id || c.b.panelId === id) setConnection(one.d, c.id, { kind: 'slide' });
    out.slide = { d: one.d, view: [0.45, 0.95, 1], apart: { [id]: [0, LIFT, 0] } };
  }
  const two = dividers(m, true);
  if (two) out.halflap = { d: two.d, view: INSIDE, apart: { [two.ids[1]]: [0, LIFT + 6, 0] } };
  if (holdsLean(m)) {
    const d = createDesign(m);
    const base = addRootPanel(d, 0, 0, W, D + 10);
    addSideWalls(d, base, 'e2', 60, H + 6);
    const r = growPanel(d, base, 'e2', { height: H + 6, angle: 60, dir: 'up', kind: 'lean' });
    if (r) out.lean = { d, view: [1, 0.8, 0.8] };
  }
  const d = createDesign(m);
  addRootPanel(d, 0, 0, W, D);
  const top = addRootPanel(d, 0, 0, W - 14, D - 10);
  out.laminate = { d, view: INSIDE, apart: { [top]: [0, LIFT, 0] } };
  return out;
}
