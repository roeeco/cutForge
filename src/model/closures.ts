// Closures (milestone 67, PACKAGING_PLAN.md §7). A lid folded off one wall of
// a tray, whose far edge reaches the opposite wall, seals the box's opening.
// While it does, a closure joint (`Connection.kind 'closure'`) is derived from
// the lid's settings (`Design.closures`): a tuck lip that slides inside the
// front wall, dust flaps on the side walls folded in under the lid, slit
// locks, a tongue through a slot, a thumb notch, or nothing (a lid that rests
// on the walls). It replaces the joints the editor would otherwise make
// between the lid and those walls. Pulled short, the lid stops sealing and
// the joint goes; its settings stay, and come back with it.
import { dustDepth, ROLL, rollCover, tuckLength, tuckRadius } from './cartonRules';
import { flatLidGeom } from './lid';
import { pinLidCovers } from './pinHinge';
import type { Closure, ClosureStyle, ConnGeom, Connection, Design, Flap3d, MaterialKind, P2, Panel } from './types';
import { findEdge, segLength } from './edges';
import { matDir, toLocal, toWorld } from './frame';
import { matOf, tOf } from './materials';
import { v3add, v3cross, v3dot, v3mul, v3sub, v3norm } from '../geom/v3';
import { autoFlap } from './seams';
import { bandOf } from './bands';
import { endGeom, endHinge, hangerId, reconcileEnds, topLidId, trayRing } from './cartons';
import { linedDepth, linerRect, rolledTop, type LinerRect } from './foldover';

/** The closure joint of a lid. */
export const closureId = (lid: string) => `close:${lid}`;

/**
 * Closure styles a material offers, its default first. Over rolled side walls (`rolled`), card and corrugated close
 * the roll-end way first (pacxio's `fefco_0427` cover).
 */
export function closureStyles(kind: MaterialKind, rolled = false): ClosureStyle[] {
  const roll: ClosureStyle[] = rolled ? ['roll'] : [];
  if (kind === 'card') return [...roll, 'tuck', 'tuckLock', 'tab', 'rest', 'glued'];
  if (kind === 'corrugated') return [...roll, 'tab', 'tuck', 'rest', 'glued'];
  return ['rest'];
}

/** Are both of a seal's side walls rolled (folded over at the top, down to the base: pacxio's `fefco_0427`)? */
export const sealRolled = (d: Design, s: Seal) => s.sides.length === 2 && s.sides.every((x) => rolledTop(d.panels[x.panelId]));

/**
 * Where a lid would seal its box: the wall opposite its hinge (`front`) and
 * how far along the lid that wall's faces are (`yIn` its inside face, `yOut`
 * its outside), and the walls under its sides (with the lid edge each one is
 * under). Null when it is not a lid folded off a tray wall's top over its box.
 */
export type Seal = { lid: string; hinge: string; wall: string; front: string; yIn: number; yOut: number; sides: { panelId: string; under: 'e1' | 'e3' }[] };

/** The lid a panel would be, folded off `parent`'s edge with `frame` and depth `h`: does it seal? (Also for a ghost not yet in the design.) */
export function sealFor(d: Design, L: Pick<Panel, 'id' | 'w' | 'h' | 'frame'>, parentId: string, hingeId: string): Seal | null {
  const r = reachFor(d, L, parentId, hingeId);
  // its far edge reaches the front wall: from a little short of its inside face to its outside face
  return r && L.h >= r.yIn - 3 && L.h <= r.yOut + 1 ? r : null;
}

/** The wall a lid folded off `parent` faces across the box, and the walls under its sides, whatever its depth (null when there is none). */
export function reachFor(d: Design, L: Pick<Panel, 'id' | 'w' | 'h' | 'frame'>, parentId: string, hingeId: string): Seal | null {
  const W = d.panels[parentId];
  if (!W) return null;
  const tray = Object.values(d.trays ?? {}).find((t) => Object.values(d.connections).some((c) => c.grown && c.trayId === t.id && c.b.panelId === parentId));
  if (!tray) return null;
  const walls = Object.values(d.connections).filter((c) => c.grown && c.trayId === tray.id && c.b.panelId !== parentId).map((c) => c.b.panelId);
  const u = L.frame.u, v = L.frame.v;
  let front: Seal['front'] | null = null, yIn = 0, yOut = 0;
  const sides: Seal['sides'] = [];
  for (const id of walls) {
    const X = d.panels[id];
    if (!X) continue;
    const n = v3norm(v3cross(X.frame.u, X.frame.v));
    const tX = tOf(d, id);
    const along = (dir: typeof u) => Math.abs(v3dot(n, dir));
    if (along(v) > 0.99) {
      // a wall facing the lid's depth: where its two faces cross the lid's middle line
      const ys = [0, tX].map((z) => {
        const p = toWorld(X.frame, 0, 0, z);
        return v3dot(v3sub(p, L.frame.o), n) / v3dot(v, n);
      });
      const lo = Math.min(...ys), hi = Math.max(...ys);
      if (lo > 1 && (!front || lo < yIn)) {
        front = id;
        yIn = lo;
        yOut = hi;
      }
    } else if (along(u) > 0.99) {
      // a wall facing the lid's width, at one of its sides
      const xs = [0, tX].map((z) => v3dot(v3sub(toWorld(X.frame, 0, 0, z), L.frame.o), n) / v3dot(u, n));
      const lo = Math.min(...xs), hi = Math.max(...xs), t = tOf(d, L.id in d.panels ? L.id : parentId);
      // (a rolled wall: also a lid between the rolls, its end past the roll's inner layer and a dust flap: fefco_0427)
      const tol = 2 * t + 1 + (rolledTop(X) ? linedDepth(d, X) + t + 1 : 0);
      if (Math.abs(lo) < tol || Math.abs(hi) < tol) sides.push({ panelId: id, under: 'e3' });
      else if (Math.abs(lo - L.w) < tol || Math.abs(hi - L.w) < tol) sides.push({ panelId: id, under: 'e1' });
    }
  }
  if (!front) return null;
  return { lid: L.id, hinge: hingeId, wall: parentId, front, yIn, yOut, sides };
}

/** The seal of a lid in the design: a panel folded off a tray wall's top edge (null otherwise). */
export function sealOf(d: Design, lidId: string): Seal | null {
  const L = d.panels[lidId];
  const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === lidId);
  if (!L || !c || c.kind !== 'fold') return null;
  // a lid that follows the walls (5 December 2026) closes its own way
  if (followLidOf(d, lidId)) return null;
  // an arched lid (milestone 71) closes with its own front flap, folded off its far edge
  if (Object.values(d.connections).some((x) => x.grown && x.kind === 'fold' && x.a.panelId === lidId && (findEdge(L, x.a.edge)?.key ?? x.a.edge) === 'e2')) return null;
  return sealFor(d, L, c.a.panelId, c.id);
}

/** A lid's closure settings: its own, else its material's default. */
export function closureOf(d: Design, lidId: string): Closure {
  if (d.closures?.[lidId]) return d.closures[lidId];
  const s = sealOf(d, lidId);
  return { style: closureStyles(matOf(d, lidId).kind, !!s && sealRolled(d, s))[0] };
}

/**
 * Keep a closure joint on every lid that seals its box (in `solve`, once
 * frames are placed), and none on a lid that does not. Its settings are kept
 * either way.
 */
export function reconcileClosures(d: Design) {
  reconcileEnds(d);
  // the settings of a lid that is gone go with it
  if (d.closures) for (const k of Object.keys(d.closures)) if (!d.panels[k]) delete d.closures[k];
  if (d.closures && !Object.keys(d.closures).length) delete d.closures;
  const want = new Map<string, Seal>();
  for (const id of d.order) {
    const s = sealOf(d, id);
    if (s) want.set(closureId(id), s);
  }
  for (const c of Object.values(d.connections)) if (c.kind === 'closure' && c.id.startsWith('close:') && !want.has(c.id)) delete d.connections[c.id];
  for (const [id, s] of want) {
    const ex = d.connections[id];
    if (ex) {
      ex.covers = [s.front, ...s.sides.map((x) => x.panelId)];
      continue;
    }
    d.connections[id] = { id, kind: 'closure', a: { panelId: s.lid, edge: 'e2' }, b: { panelId: s.front, edge: 'face' }, grown: false, angle: 90, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: true, covers: [s.front, ...s.sides.map((x) => x.panelId)] };
  }
}

/** Pairs of panels a closure covers (its lid with each wall): the editor makes no other joint between them. */
export function closureCovers(d: Design): Set<string> {
  const out = new Set<string>();
  const add = (a: string, w: string) => out.add(a < w ? `${a}|${w}` : `${w}|${a}`);
  for (const c of Object.values(d.connections)) if (c.kind === 'closure') for (const w of c.covers ?? []) add(c.a.panelId, w);
  // an arched lid (milestone 71): its front flap tucks inside the front wall, its sides rest on the end walls' arched tops
  for (const a of archLids(d)) {
    add(a.flap, a.front);
    for (const w of a.sides) {
      add(a.lid, w);
      add(a.flap, w);
    }
    add(a.lid, a.front);
  }
  // a lid hinged on pins (milestone 176) rests on every wall of its box, held by its knuckles
  for (const [lid, w] of pinLidCovers(d)) add(lid, w);
  // a lid that follows the walls (5 December 2026): each of its boards lies on, or locks into, the walls of its box
  for (const [b, w] of followCovers(d)) add(b, w);
  // a hanger carton's tuck lid closes under its header (after pacxio): it rests against it
  for (const t of Object.values(d.trays ?? {})) if (t.hanger && t.top === 'tuck' && d.panels[hangerId(t)] && d.panels[topLidId(t)]) add(topLidId(t), hangerId(t));
  return out;
}

/** A lid that follows the walls (5 December 2026): its boards in order, the first carrying `followLid`, its lip last. */
export function followChain(d: Design, first: string): string[] {
  const grown = Object.values(d.connections).filter((c) => c.grown);
  const chain = [first];
  for (let i = 0; i < chain.length; i++) for (const c of grown) if (c.a.panelId === chain[i] && d.panels[c.b.panelId] && !chain.includes(c.b.panelId)) chain.push(c.b.panelId);
  return chain;
}

/** The first board of the following lid a board is part of, or null: it closes the box its own way (no closure, no arch). */
export function followLidOf(d: Design, id: string): string | null {
  for (let i = 0, p: string | undefined = id; p && i < 64; i++) {
    if (d.panels[p]?.followLid) return p;
    const q: string = p;
    p = Object.values(d.connections).find((c) => c.grown && c.b.panelId === q)?.a.panelId;
  }
  return null;
}

/** A lid that follows the walls: each of its boards, with each wall of its box but the one it is folded off. */
export function followCovers(d: Design): [string, string][] {
  const out: [string, string][] = [];
  for (const id of d.order) {
    const F = d.panels[id]?.followLid;
    const box = F && d.trays?.[F.tray];
    if (!box) continue;
    const chain = followChain(d, id);
    const hinge = Object.values(d.connections).find((c) => c.grown && c.b.panelId === id)?.a.panelId;
    for (const w of trayRing(d, box).map((r) => r.wall)) if (w !== hinge) for (const b of chain) out.push([b, w]);
  }
  return out;
}

/** Arched lids (milestone 71): a lid folded off a tray wall's top with a front flap folded off its far edge, and the walls it closes over. */
export function archLids(d: Design): { lid: string; flap: string; front: string; sides: string[] }[] {
  const out: { lid: string; flap: string; front: string; sides: string[] }[] = [];
  for (const f of Object.values(d.connections)) {
    if (!f.grown || f.kind !== 'fold') continue;
    const L = d.panels[f.a.panelId];
    if (!L || (findEdge(L, f.a.edge)?.key ?? f.a.edge) !== 'e2' || followLidOf(d, L.id)) continue;
    const h = Object.values(d.connections).find((x) => x.grown && x.kind === 'fold' && x.b.panelId === L.id);
    if (!h) continue;
    const r = reachFor(d, L, h.a.panelId, h.id);
    if (r) out.push({ lid: L.id, flap: f.b.panelId, front: r.front, sides: r.sides.map((x) => x.panelId) });
  }
  return out;
}

/** A closure's lip length: its own, else a tuck's (pacxio's: 0.2 of the lid's depth + 6, 10–25 mm, at most half the front wall's height; `cartonRules.ts`). */
export const lipLength = (cl: Closure, lidDepth: number, frontHeight?: number) => cl.lip ?? tuckLength(lidDepth, frontHeight);

const emptyGeom = (): ConnGeom => ({ edges: [], holes: [], adds: [], scores: [], flaps3d: [] });

/** A rectangle with its far corners rounded (radius r), from the line y = y0 out to y1, x from x0 to x1. */
function roundedTab(x0: number, x1: number, y0: number, y1: number, r: number): P2[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, Math.abs(y1 - y0)));
  const sg = Math.sign(y1 - y0) || 1;
  const arc = (cx: number, cy: number, a0: number, a1: number) => Array.from({ length: 6 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / 5;
    return { x: cx + rr * Math.cos(a), y: cy + sg * rr * Math.sin(a) };
  });
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, ...arc(x1 - rr, y1 - sg * rr, 0, Math.PI / 2), ...arc(x0 + rr, y1 - sg * rr, Math.PI / 2, Math.PI)];
}

/**
 * A closure's joint geometry, in its panels' own coordinates: the lip (and its
 * tongue, or slit locks) on the lid's far edge, folded down inside the front
 * wall; dust flaps on the side walls' top edges, folded in under the lid; a
 * slot for the tongue and a thumb notch in the front wall.
 */
/**
 * A closure's lip (and a tab's tongue) as a flap of the lid: its folded slab is in the front wall's coordinates, but it
 * turns with the lid about the lid's far edge (`owner` the lid), so an opened lid carries it and the fold view lays
 * it out in line with the lid; it opens with the lid on the stage (`opensWith`).
 */
function lipHinge(L: Panel, s0: number, s1: number, F: Panel, folded: P2[], tF: number, tL: number): Pick<Flap3d, 'owner' | 'hinge' | 'angle' | 'frame' | 'opensWith'> {
  const h = endHinge(L, { a: { x: s0, y: L.h }, b: { x: s1, y: L.h } }, 1, folded.map((q) => toWorld(F.frame, q.x, q.y, tF + tL / 2)), tL);
  return { ...h, frame: { o: [...F.frame.o], u: [...F.frame.u], v: [...F.frame.v], side: F.frame.side }, opensWith: L.id };
}

export function closureGeom(d: Design, c: Connection): ConnGeom | null {
  // a tray's flapped end (milestone 68)
  if (c.id.startsWith('end:')) return endGeom(d, c);
  // a Flat lid's tabs and slots (milestone 79)
  if (c.id.startsWith('lidtab:')) return flatLidGeom(d, c);
  const s = sealOf(d, c.a.panelId);
  if (!s) return null;
  const L = d.panels[s.lid], F = d.panels[s.front];
  const g = emptyGeom();
  const cl = closureOf(d, s.lid);
  const mL = matOf(d, L.id), tL = mL.thickness, tF = tOf(d, F.id), clr = Math.max(mL.clearance, matOf(d, F.id).clearance);
  const rolled = sealRolled(d, s);
  const styles = closureStyles(mL.kind, rolled);
  const style = styles.includes(cl.style) ? cl.style : styles[0];
  const eF = findEdge(F, 'e2');
  // rolled side walls (pacxio's fefco_0427): their inner layers, as the lid's x of the layer's inner face (`face`) and
  // of the pocket's inner layer, just in front of it (`ear`, where a roll tuck's ear goes); left first
  const xOf = (S: Panel, z: number) => toLocal(L.frame, v3add(S.frame.o, v3mul(matDir(S.frame), z))).x;
  const rolls = rolled
    ? s.sides
        .map((x) => {
          const S = d.panels[x.panelId];
          const f = S.foldOvers!.find((k) => k.edge === 'e2' && k.depth === null)!;
          const lr = linerRect(d, S, f);
          return lr ? { S, lr, face: xOf(S, lr.z0 + tOf(d, S.id)), ear: xOf(S, lr.z0 - tL / 2) } : null;
        })
        .filter((r): r is NonNullable<typeof r> => !!r)
        .sort((a, b) => a.face - b.face)
    : [];
  // where the lid's far edge is over the front wall, in the front wall's coordinates
  const down = (x: number, q: number) => {
    // a point on the lid's far edge, then q down along the front wall's inside face
    const top = toWorld(L.frame, x, L.h, 0);
    const p = toLocal(F.frame, top);
    return { x: p.x, y: (eF ? eF.a.y : F.h) - q };
  };
  if (style === 'tuck' || style === 'tuckLock' || style === 'tab' || style === 'glued') {
    const len = style === 'glued' ? autoFlap(mL) : lipLength(cl, L.h, F.h);
    // between rolled side walls' inner layers, where they are
    const s0 = Math.max(tL + 0.5, rolls.length === 2 ? rolls[0].face + clr : -Infinity), s1 = Math.min(L.w - tL - 0.5, rolls.length === 2 ? rolls[1].face - clr : Infinity);
    if (s1 - s0 > 4) {
      const lip = roundedTab(s0, s1, L.h, L.h + len, style === 'glued' ? 1 : tuckRadius(len));
      g.adds.push({ panelId: L.id, poly: lip });
      g.scores.push({ panelId: L.id, a: { x: s0, y: L.h }, b: { x: s1, y: L.h } });
      // folded down inside the front wall, hinged on the lid's far edge so it rides with the lid (an opened lid
      // shows its lip; the fold view unfolds it in line with the lid)
      const lipIn = lip.map((q) => down(q.x, q.y - L.h));
      const onLid = lipHinge(L, s0, s1, F, lipIn, tF, tL);
      g.flaps3d.push({ panelId: F.id, poly: lipIn, z0: tF, z1: tF + tL, ...onLid });
      if (style === 'tuckLock') {
        // slits at the ends of the lip's fold, into the lid: they catch the dust flaps' shoulders
        g.lines = [
          { panelId: L.id, a: { x: s0, y: L.h }, b: { x: s0, y: L.h - 4 } },
          { panelId: L.id, a: { x: s1, y: L.h }, b: { x: s1, y: L.h - 4 } },
        ];
      }
      if (style === 'tab') {
        // a tongue on the lip's end, through a slot in the front wall where the lip ends
        const tw = Math.min(25, 0.3 * (s1 - s0)), tl = tF + 4;
        const mid = (s0 + s1) / 2;
        const tongue = roundedTab(mid - tw / 2, mid + tw / 2, L.h + len - 0.01, L.h + len + tl, 2);
        g.adds.push({ panelId: L.id, poly: tongue });
        // in 3D it folds down with the lip, its end through the slot (it was cut but never drawn)
        g.flaps3d.push({ panelId: F.id, poly: tongue.map((q) => down(q.x, q.y - L.h)), z0: tF, z1: tF + tL, ...onLid });
        const at = down(mid, len);
        const sw = tw + clr, sh = tL + clr;
        g.holes.push({ panelId: F.id, poly: [{ x: at.x - sw / 2, y: at.y - sh / 2 }, { x: at.x + sw / 2, y: at.y - sh / 2 }, { x: at.x + sw / 2, y: at.y + sh / 2 }, { x: at.x - sw / 2, y: at.y + sh / 2 }] });
      }
    }
  }
  // the roll-end cover (pacxio's fefco_0427)
  if (style === 'roll' && rolls.length === 2) rollCoverGeom(d, g, s, cl, rolls, down);
  // dust flaps on the side walls (tuck, tab), folded in under the lid; not on a rolled wall (its top is the roll)
  if ((style === 'tuck' || style === 'tuckLock' || style === 'tab') && cl.dust !== false) {
    const W = d.panels[s.wall];
    for (const side of s.sides) {
      const S = d.panels[side.panelId];
      const e = S && findEdge(S, 'e2');
      if (!S || !e || rolledTop(S)) continue;
      const tS = tOf(d, S.id);
      const len = segLength(e);
      // which end of its top edge is at the hinge wall
      const nearW = (x: number) => Math.abs(v3dot(v3sub(toWorld(S.frame, x, S.h, 0), W.frame.o), v3norm(v3cross(W.frame.u, W.frame.v))));
      const hingeAtZero = nearW(0) < nearW(len);
      // pacxio's dust flap: 0.4 of the box's width, no deeper than the box (`cartonRules.ts`), clear of the other side's
      const depth = Math.min(L.w / 2 - tS - 1, dustDepth(L.w, L.h));
      // clear of the hinge: of a band's curve when the lid's hinge has one (the side wall's corner is cut back for it)
      const hb = bandOf(d, d.connections[s.hinge]);
      const relief = hb ? hb.Ro + 1 : tL + 1, lipRelief = tL + clr + 1;
      const xh = hingeAtZero ? relief : len - relief, xf = hingeAtZero ? len - lipRelief : lipRelief;
      const dir = Math.sign(xf - xh);
      const taperH = depth * Math.tan((15 * Math.PI) / 180), taperF = depth * Math.tan((8 * Math.PI) / 180);
      const y0 = e.a.y;
      const poly: P2[] = [
        { x: xh, y: y0 },
        { x: xf, y: y0 },
        ...(style === 'tuckLock' ? [{ x: xf, y: y0 + 3 }, { x: xf - dir * 3, y: y0 + 3 }] : []),
        { x: xf - dir * taperF, y: y0 + depth },
        { x: xh + dir * taperH, y: y0 + depth },
      ];
      const ring = dir > 0 ? poly : [...poly].reverse();
      g.adds.push({ panelId: S.id, poly: ring });
      g.scores.push({ panelId: S.id, a: { x: Math.min(xh, xf), y: y0 }, b: { x: Math.max(xh, xf), y: y0 } });
      // in 3D: in under the lid, from the side wall's top edge towards the box's middle
      const mS = matDir(S.frame);
      const under = (q: P2) => {
        const w = toWorld(S.frame, q.x, y0, tS / 2);
        const p = [w[0] + mS[0] * (q.y - y0), w[1] + mS[1] * (q.y - y0), w[2] + mS[2] * (q.y - y0)] as typeof w;
        return toLocal(L.frame, p);
      };
      // in the lid's plane but riding on its side wall (milestone 76: an opened lid leaves it where it is)
      // hinged on the side wall's top edge: it unfolds in line with the wall in the fold view, and stands open on the
      // stage while the lid is open (milestone 160)
      const folded = ring.map(under);
      const hinge = endHinge(S, { a: { x: Math.min(xh, xf), y: y0 }, b: { x: Math.max(xh, xf), y: y0 } }, 1, folded.map((q) => toWorld(L.frame, q.x, q.y, tL + tS / 2)), tS);
      g.flaps3d.push({ panelId: S.id, owner: S.id, planeOf: L.id, frame: { o: [...L.frame.o], u: [...L.frame.u], v: [...L.frame.v], side: L.frame.side }, poly: folded, z0: tL, z1: tL + tS, ...hinge, opensWith: L.id });
    }
  }
  // a thumb notch in the front wall's top, at its middle
  if (cl.thumb && eF && (style === 'tuck' || style === 'tuckLock' || style === 'tab' || style === 'roll')) {
    const r = Math.min(9, F.h / 3, segLength(eF) / 4);
    const mid = (eF.a.x + eF.b.x) / 2, y = eF.a.y;
    const pts: P2[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (Math.PI * i) / 16;
      pts.push({ x: mid + r * Math.cos(a), y: y + r * Math.sin(a) });
    }
    g.cuts = [...(g.cuts ?? []), { panelId: F.id, poly: [{ x: mid - r - 0.01, y: y + 1 }, ...pts, { x: mid + r + 0.01, y: y + 1 }] }];
  }
  return g;
}

/** A polygon counter-clockwise (positive area). */
function ccw(poly: P2[]): P2[] {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a >= 0 ? poly : [...poly].reverse();
}

type Roll = { S: Panel; lr: LinerRect; face: number; ear: number };

/**
 * The roll-end cover (pacxio's `fefco_0427`, `cartonRules.rollCover`), on a lid between two rolled side walls (its span:
 * `rollLidSpan`): a tuck off its far edge as deep as the front wall, in behind it, wider than the lid by the rolls' inner
 * layers and its pockets, 1 clear of the lid's crease there; at each of its ends an ear folded back into the side
 * wall's pocket, behind the front's own ear; and on each of the lid's ends a dust flap folded down inside the roll.
 */
function rollCoverGeom(d: Design, g: ConnGeom, s: Seal, cl: Closure, rolls: Roll[], down: (x: number, q: number) => P2) {
  const L = d.panels[s.lid], F = d.panels[s.front], W = d.panels[s.wall];
  const mL = matOf(d, L.id), tL = mL.thickness, tF = tOf(d, F.id), tW = tOf(d, W.id);
  const clr = Math.max(mL.clearance, matOf(d, F.id).clearance);
  const yF = L.h;
  // pacxio's Wi: the inside from the back wall to the front
  const wi = yF - tW;
  const cover = rollCover(F.h, tL, wi, cl.lip);
  const lip = Math.min(cover.tuck, F.h - tL), ch = Math.min(ROLL.chamfer, lip / 4), sh = ROLL.shoulder;
  const xa = rolls[0].ear, xb = rolls[1].ear;
  if (lip < 6 || xa > 0 || xb < L.w) return;
  // the tuck: its crease the lid's far edge, wider past the lid's ends 1 from it, its free corners chamfered
  const body = ccw([
    { x: 0, y: yF },
    { x: L.w, y: yF },
    { x: L.w, y: yF + sh },
    { x: xb, y: yF + sh },
    { x: xb, y: yF + lip - ch },
    { x: xb - ch, y: yF + lip },
    { x: xa + ch, y: yF + lip },
    { x: xa, y: yF + lip - ch },
    { x: xa, y: yF + sh },
    { x: 0, y: yF + sh },
  ]);
  g.adds.push({ panelId: L.id, poly: body });
  g.scores.push({ panelId: L.id, a: { x: 0, y: yF }, b: { x: L.w, y: yF } });
  const bodyIn = body.map((q) => down(q.x, q.y - yF));
  const onLid = lipHinge(L, 0, L.w, F, bodyIn, tF, tL);
  g.flaps3d.push({ panelId: F.id, poly: bodyIn, z0: tF, z1: tF + tL, ...onLid });
  // its ears, folded back into the side walls' pockets (in 3D in the side wall's plane, riding with the tuck)
  const mF = matDir(F.frame);
  const ya = yF + sh, yb = yF + lip - ch, earL = cover.earL;
  if (earL > 0 && yb - ya >= 4)
    for (const [x0, sg, r] of [[xa, -1, rolls[0]], [xb, 1, rolls[1]]] as const) {
      const k = Math.min(earL * Math.tan((15 * Math.PI) / 180), (yb - ya) / 3);
      const ear = ccw([
        { x: x0, y: ya },
        { x: x0 + sg * earL, y: ya + k },
        { x: x0 + sg * earL, y: yb - k },
        { x: x0, y: yb },
      ]);
      g.adds.push({ panelId: L.id, poly: ear });
      g.scores.push({ panelId: L.id, a: { x: x0, y: ya }, b: { x: x0, y: yb } });
      const S = r.S, mS = matDir(S.frame);
      const world = ear.map((q) => {
        const c = down(x0, q.y - yF);
        return v3add(toWorld(F.frame, c.x, c.y, tF + tL / 2), v3mul(mF, Math.abs(q.x - x0)));
      });
      const zc = v3dot(v3sub(world[0], S.frame.o), mS);
      g.flaps3d.push({ panelId: F.id, poly: world.map((w) => toLocal(S.frame, w)), z0: zc - tL / 2, z1: zc + tL / 2, ...onLid, frame: { o: [...S.frame.o], u: [...S.frame.u], v: [...S.frame.v], side: S.frame.side }, planeOf: S.id });
    }
  // the lid's dust flaps on its ends, folded down inside the rolls: clear of the back wall and of the tuck
  const dep = cover.flap, tg = Math.tan((ROLL.lidFlapTaper * Math.PI) / 180);
  const y0 = tW + clr + 1, y1 = yF - tL - clr - 1;
  const deep = Math.min(dep, (y1 - y0 - 5) / (2 * tg));
  if (cl.dust === false || deep < ROLL.lidFlapMin) return;
  const mLd = matDir(L.frame);
  for (const [xe, sg, r] of [[0, -1, rolls[0]], [L.w, 1, rolls[1]]] as const) {
    const flap = ccw([
      { x: xe, y: y0 },
      { x: xe, y: y1 },
      { x: xe + sg * deep, y: y1 - deep * tg },
      { x: xe + sg * deep, y: y0 + deep * tg },
    ]);
    g.adds.push({ panelId: L.id, poly: flap });
    g.scores.push({ panelId: L.id, a: { x: xe, y: y0 }, b: { x: xe, y: y1 } });
    const S = r.S, mS = matDir(S.frame);
    const world = flap.map((q) => v3add(toWorld(L.frame, xe, q.y, 0), v3mul(mLd, Math.abs(q.x - xe))));
    // between the lid's end and the roll's inner layer
    const zEnd = v3dot(v3sub(toWorld(L.frame, xe, 0, 0), S.frame.o), mS);
    const hinge = endHinge(L, { a: { x: xe, y: y0 }, b: { x: xe, y: y1 } }, 1, world, tL, v3mul(L.frame.u, sg));
    g.flaps3d.push({ panelId: S.id, poly: world.map((w) => toLocal(S.frame, w)), z0: zEnd - tL, z1: zEnd, ...hinge, frame: { o: [...S.frame.o], u: [...S.frame.u], v: [...S.frame.v], side: S.frame.side }, planeOf: S.id, opensWith: L.id });
  }
}
