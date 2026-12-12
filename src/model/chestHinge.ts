// The integrated hinge (the owner, 6 December 2026), after boxes.py's IntegratedHingeBox and its ChestHinge edges (a
// behaviour reference only: THIRD_PARTY.md), written fresh. No living hinge and no parts bought: the lid is a shallow
// box of the same outline standing on the box's walls, and it turns about the line along the top of the back wall's
// outer face.
//
// - Each side wall of the box carries a knuckle at its back top corner: a ring round the hinge line, 3t across its
//   outside, standing above the wall's top and out behind the back wall. A disc 2t across is cut free inside it and
//   turns in it.
// - The lid's back wall has a pin at each end of its bottom edge, reaching across the side wall's board: it sits in a
//   slot through the disc, so the disc turns with the lid, and the lid with it.
// - The lid's side walls are cut away round the knuckle (its radius and a play), and its back wall's ends are cut
//   back above the pins, so nothing of the lid reaches the knuckle as it turns.
// - The back wall's ends give way to the side walls in the knuckle's height: the side wall owns that corner, where
//   its disc turns.
//
// Turning back about the line, every point of the lid in front of it rises, and the lid's back wall swings out behind
// the box: nothing of the lid reaches the box. The sizes are boxes.py's: the disc 2t across (its pin height), the
// knuckle's ring t more, a play of a tenth of the board round it, the pins as tall as fits in the disc with the slot's
// corner a tenth inside it. Starting values for the owner's test cut, like every fit here.
import type { ConnGeom, Design, Panel, P2, Tray, V3 } from "./types";
import { matDir, toLocal } from "./frame";
import { matOf, minWeb, tOf } from "./materials";
import { trayRing } from "./cartons";
import { setBoard } from "./pinHinge";
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from "../geom/v3";

/** How far past a side wall's inside face the cuts beside a disc reach (mm). */
const HAIR = 0.02;

/** The angle an integrated-hinge lid is shown open at (degrees from shut): past upright, as boxes.py's lid falls back. */
export const CHEST_OPEN = 100;

/**
 * The hinge's sizes in board `t` (mm): the disc's radius, the knuckle's (a board's width of ring round the disc), the
 * play round the knuckle, the pin's height, the fit. boxes.py's disc is 2t across with the slot's far corner at 0.9 of
 * its radius, a web of a few tenths there; here the disc is as large as keeps the export check's least web (`web`) past
 * a pin 1.5t tall, never under boxes.py's 2t.
 */
export function chestSizes(t: number, clearance: number, web = 2) {
  const fit = Math.max(0.1, clearance);
  const pinh = 1.5 * t;
  const p = Math.max(2 * t, web + fit + Math.hypot(t + fit, pinh + fit));
  return { p, R: p + t, play: 0.1 * t, pinh, fit };
}

/** The least height a lid on an integrated hinge takes (mm): the knuckle's clearance, a joint's room above it, its top. */
export const chestMinLid = (t: number, clearance = 0.1) => {
  const z = chestSizes(t, clearance);
  return Math.ceil(z.R + z.play + 2 * t + t);
};
/** A new lid's height (mm): boxes.py's 20 on 3 mm board, never under the least. */
export const chestLidHeight = (t: number, clearance = 0.1) =>
  Math.max(20, chestMinLid(t, clearance));

/** The lid tray on a box that is hinged so, if it has one. */
export const chestLidOf = (d: Design, boxId: string): Tray | undefined =>
  Object.values(d.trays ?? {}).find((t) => t.lidOf === boxId && !!t.chest);

/** The discs of an integrated-hinge lid (its tray's id), left and right. */
export const chestDiscs = (d: Design, lidTray: string): Panel[] =>
  d.order
    .map((id) => d.panels[id])
    .filter((p): p is Panel => !!p?.disc && p.disc.lid === lidTray);

type Walls = { front: Panel; right: Panel; back: Panel; left: Panel };

/** A rectangle tray's four walls by the base's edges (e0 front, e1 right, e2 back, e3 left), or null. */
function wallsOf(d: Design, t: Tray): Walls | null {
  const B = d.panels[t.baseId];
  if (
    !B ||
    B.sketch.kind !== "poly" ||
    B.sketch.pts.length !== 4 ||
    B.sketch.round ||
    B.sketch.pts.some((q) => q.curve)
  )
    return null;
  const ring = trayRing(d, t);
  if (ring.length !== 4) return null;
  const by = (k: string) =>
    d.panels[ring.find((r) => r.edge === k)?.wall ?? ""];
  const w = {
    front: by("e0"),
    right: by("e1"),
    back: by("e2"),
    left: by("e3"),
  };
  return w.front && w.right && w.back && w.left ? w : null;
}

/**
 * Where the hinge is, for a box and its lid tray: the hinge line along the top of the back wall's outer face, and a
 * way to put a point given across it (s along the line from the box's left, a forward from the line, b up from the
 * walls' top) in the world. Null when the box is not a walled rectangle.
 */
export type ChestFrame = {
  /** A point on the line (at the box's left outer face) and its direction (the base's u). */
  o: V3;
  dir: V3;
  /** Into the box from the line, and up. */
  fwd: V3;
  up: V3;
  at: (s: number, a: number, b: number) => V3;
  box: Walls;
  /** Each wall's board across the line (s from, s to) or across the back (a from, a to). */
  band: (p: Panel, axis: "dir" | "fwd") => [number, number];
  /** Where a board in a side wall's plane has its plane (its frame's), along the line. */
  plane: (p: Panel) => number;
  t: number;
};

export function chestFrame(d: Design, boxId: string): ChestFrame | null {
  const box = d.trays?.[boxId];
  const w = box && wallsOf(d, box);
  if (!box || !w) return null;
  const B = d.panels[box.baseId];
  const t = tOf(d, B.id);
  const up = matDir(B.frame),
    dir = v3norm(B.frame.u);
  // square to the line in the base's plane; into the box is away from the back wall
  const fwd = v3norm(v3cross(up, dir));
  const ref = B.frame.o;
  const mid = (p: Panel) =>
    v3add(p.frame.o, v3mul(matDir(p.frame), tOf(d, p.id) / 2));
  const into =
    v3dot(v3sub(mid(w.front), mid(w.back)), fwd) >= 0 ? fwd : v3mul(fwd, -1);
  const along = (p: Panel, ax: V3): [number, number] => {
    const a = v3dot(v3sub(p.frame.o, ref), ax),
      b = a + tOf(d, p.id) * v3dot(matDir(p.frame), ax);
    return [Math.min(a, b), Math.max(a, b)];
  };
  // the back wall's outer face, and the walls' top
  const backFace = along(w.back, into)[0];
  const top = Math.max(
    ...[0, w.back.w].map((x) =>
      v3dot(v3sub(toWorldP(w.back, x, w.back.h), ref), up),
    ),
  );
  const left = along(w.left, dir)[0];
  const at = (s: number, a: number, b: number): V3 =>
    v3add(
      v3add(v3add(ref, v3mul(dir, left + s)), v3mul(into, backFace + a)),
      v3mul(up, top + b),
    );
  const o = at(0, 0, 0);
  const band = (p: Panel, ax: "dir" | "fwd"): [number, number] => {
    const [x, y] = along(p, ax === "dir" ? dir : into);
    return ax === "dir" ? [x - left, y - left] : [x - backFace, y - backFace];
  };
  const plane = (p: Panel) => v3dot(v3sub(p.frame.o, ref), dir) - left;
  return { o, dir, fwd: into, up, at, box: w, band, plane, t };
}

const toWorldP = (p: Panel, x: number, y: number): V3 =>
  v3add(v3add(p.frame.o, v3mul(p.frame.u, x)), v3mul(p.frame.v, y));

/** A circle's points (mm, `n` of them) round (cx, cy). */
function circle(cx: number, cy: number, r: number, n = 48): P2[] {
  return Array.from({ length: n }, (_, i) => ({
    x: cx + r * Math.cos((2 * Math.PI * i) / n),
    y: cy + r * Math.sin((2 * Math.PI * i) / n),
  }));
}
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** The lid tray's four walls (its base's outline is the box's, so its edges are named the same). */
const lidWallsOf = (d: Design, lid: Tray) => wallsOf(d, lid);

/**
 * Keep every integrated-hinge lid's discs in their knuckles (`solve`, once the walls stand): one in each side wall's
 * knuckle, in its board, with the slot for the lid's pin. The lid itself is placed with the other lids (lid.ts).
 */
export function reconcileChestDiscs(d: Design) {
  for (const lid of Object.values(d.trays ?? {})) {
    if (!lid.chest) continue;
    const box = lid.lidOf ? d.trays[lid.lidOf] : undefined;
    const F = box && chestFrame(d, box.id);
    const discs = chestDiscs(d, lid.id);
    if (!F) continue;
    const m = matOf(d, box!.baseId);
    const z = chestSizes(F.t, m.clearance, minWeb(m));
    for (const D of discs) {
      const S = D.disc!.side === "left" ? F.box.left : F.box.right;
      // in the side wall's board: local x forward from the line, y up from the walls' top, its material as the wall's
      const u = F.fwd,
        v = F.up;
      const side = (v3dot(v3cross(u, v), matDir(S.frame)) >= 0 ? 1 : -1) as
        | 1
        | -1;
      const sh = setBoard(
        D,
        { o: F.at(F.plane(S), 0, 0), u: [...u] as V3, v: [...v] as V3, side },
        circle(0, 0, z.p - z.fit / 2, 72),
      );
      const slot = D.details.find((x) => x.id.endsWith(":slot"));
      // the slot the pin sits in: across the back wall's board, from the disc's middle up the pin's height (a fit all round)
      const f = z.fit / 2;
      const sx0 = -f,
        sx1 = F.t + f,
        sy0 = -f,
        sy1 = z.pinh + f;
      if (slot)
        Object.assign(slot, {
          cx: (sx0 + sx1) / 2 - sh.x,
          cy: (sy0 + sy1) / 2 - sh.y,
          w: sx1 - sx0,
          h: sy1 - sy0,
        });
    }
  }
}

/** Material the hinge adds to and takes from the walls, by board, in each board's own coordinates. */
export type ChestCut = {
  adds: { panelId: string; poly: P2[] }[];
  cuts: { panelId: string; poly: P2[] }[];
  holes: { panelId: string; poly: P2[] }[];
};

export function chestCuts(d: Design, lid: Tray): ChestCut | null {
  const box = lid.lidOf ? d.trays[lid.lidOf] : undefined;
  const F = box && chestFrame(d, box.id);
  const L = lidWallsOf(d, lid);
  if (!F || !L) return null;
  const z = chestSizes(
    F.t,
    matOf(d, box!.baseId).clearance,
    minWeb(matOf(d, box!.baseId)),
  );
  const out: ChestCut = { adds: [], cuts: [], holes: [] };
  // a polygon given across the line (a forward, b up) on a board in a side wall's plane, in its coordinates
  const onSide = (P: Panel, pts: P2[]) => {
    const [s0, s1] = F.band(P, "dir");
    return pts.map((q) => toLocal(P.frame, F.at((s0 + s1) / 2, q.x, q.y)));
  };
  // a polygon given along the line (s, b up) on a board in the back's plane
  const onBack = (P: Panel, pts: P2[]) => {
    const [a0, a1] = F.band(P, "fwd");
    return pts.map((q) => toLocal(P.frame, F.at(q.x, (a0 + a1) / 2, q.y)));
  };
  const [b0, b1] = F.band(F.box.back, "fwd");
  for (const k of ["left", "right"] as const) {
    const S = F.box[k],
      LS = L[k];
    const [s0, s1] = F.band(S, "dir");
    // past the outside by a millimetre, so a cut leaves no sliver, and a hair past the side wall's inside face (a disc
    // turning there touches no board beyond it)
    const e0 = k === "left" ? s0 - 1 : s0 - HAIR,
      e1 = k === "left" ? s1 + HAIR : s1 + 1;
    // the box's side wall: its knuckle (a ring round the line), the corner it owns down the knuckle's height, the disc's hole
    out.adds.push({ panelId: S.id, poly: onSide(S, circle(0, 0, z.R)) });
    out.adds.push({ panelId: S.id, poly: onSide(S, rect(b0, -z.R, b1, 0.01)) });
    out.holes.push({ panelId: S.id, poly: onSide(S, circle(0, 0, z.p)) });
    // the box's back wall gives way to it there
    out.cuts.push({
      panelId: F.box.back.id,
      poly: onBack(F.box.back, rect(e0, -z.R - 0.01, e1, 1)),
    });
    // the lid's side wall: cut away round the knuckle, and off the back wall's board below the knuckle's top
    const clear = z.R + z.play;
    out.cuts.push({ panelId: LS.id, poly: onSide(LS, circle(0, 0, clear)) });
    out.cuts.push({
      panelId: LS.id,
      poly: onSide(LS, rect(b0 - 1, -1, b1, clear)),
    });
    // the lid's back wall: its end cut back over the side's board above the pin, the pin across it below
    const [l0, l1] = F.band(LS, "dir");
    const c0 = k === "left" ? l0 - 1 : l0 - HAIR,
      c1 = k === "left" ? l1 + HAIR : l1 + 1;
    out.cuts.push({
      panelId: L.back.id,
      poly: onBack(L.back, rect(c0, z.pinh, c1, clear)),
    });
    out.adds.push({
      panelId: L.back.id,
      poly: onBack(L.back, rect(l0, 0, l1, z.pinh)),
    });
  }
  // 6b: the sloped split, the box's side and front walls cut down to the line and the lid's grown down to it
  const sp = splitLine(d, lid, F, z);
  if (sp) {
    const { run, aF, drop, tongue } = sp;
    const below = (a: number) => (-drop * (a - run)) / (aF - run);
    for (const k of ["left", "right"] as const) {
      const S = F.box[k], LS = L[k];
      out.cuts.push({ panelId: S.id, poly: onSide(S, [{ x: run, y: 0 }, { x: aF + 1, y: below(aF + 1) }, { x: aF + 1, y: 1 }, { x: run, y: 1 }]) });
      out.adds.push({ panelId: LS.id, poly: onSide(LS, [{ x: run, y: 0.01 }, { x: run, y: 0 }, { x: aF, y: -drop }, { x: aF, y: 0.01 }]) });
    }
    const onFront = (P: Panel, pts: P2[]) => {
      const [a0, a1] = F.band(P, "fwd");
      return pts.map((q) => toLocal(P.frame, F.at(q.x, (a0 + a1) / 2, q.y)));
    };
    // the fronts run the box's width along the line, from the left side's outer face to the right side's
    const g0 = 0, g1 = F.band(F.box.right, "dir")[1];
    // (the lid's front grows down only between its sides, which own the corners down there)
    const [f0, f1] = [F.band(L.left, "dir")[1], F.band(L.right, "dir")[0]];
    out.cuts.push({ panelId: F.box.front.id, poly: onFront(F.box.front, rect(g0 - 1, -drop, g1 + 1, 1)) });
    out.adds.push({ panelId: L.front.id, poly: onFront(L.front, rect(f0, -drop, f1, 0.01)) });
    // the tongue: in the front's middle, into a notch in the box's front with the fit round it
    const mid = (g0 + g1) / 2;
    out.adds.push({ panelId: L.front.id, poly: onFront(L.front, rect(mid - tongue.w / 2, -drop - tongue.h, mid + tongue.w / 2, -drop + 0.01)) });
    out.cuts.push({ panelId: F.box.front.id, poly: onFront(F.box.front, rect(mid - tongue.w / 2 - z.fit, -drop - tongue.h - z.fit, mid + tongue.w / 2 + z.fit, -drop + 0.01)) });
  }
  return out;
}

/**
 * 6b: where a sloped split runs (across the line: a forward, b up from the walls' top): level to `run` behind the
 * knuckles' clearance and a joint's room, down by `drop` at the front's outer face (`aF`); the lid's tongue. Null
 * when the lid asks for none, or the box is too low or too shallow for it (the walls then part level, as before).
 */
export function splitLine(d: Design, lid: Tray, F = lid.lidOf ? chestFrame(d, lid.lidOf) : null, z = F ? chestSizes(F.t, matOf(d, d.trays[lid.lidOf!].baseId).clearance, minWeb(matOf(d, d.trays[lid.lidOf!].baseId))) : null): { run: number; aF: number; drop: number; tongue: { w: number; h: number } } | null {
  const drop = lid.chest?.split ?? 0;
  if (!F || !z || drop <= 0) return null;
  const t = F.t;
  const run = z.R + z.play + 3 * t;
  const aF = F.band(F.box.front, "fwd")[1];
  const box = lid.lidOf ? d.trays[lid.lidOf] : undefined;
  // the box's front keeps a joint's room under the line, the slope its run
  if (!box || aF - run < 2 * drop || box.height - drop < 4 * t + 10) return null;
  return { run, aF, drop, tongue: { w: Math.max(12, 4 * t), h: Math.max(3, t) } };
}

/**
 * Put every integrated hinge's material on the boards (`solve`, after the joints are worked out): each board's on its
 * own wall-to-base joint, in its plane (`flat`).
 */
export function applyChestHinges(
  d: Design,
  parentOf: (id: string) => { geom?: ConnGeom } | null,
) {
  for (const lid of Object.values(d.trays ?? {})) {
    if (!lid.chest) continue;
    const x = chestCuts(d, lid);
    if (!x) continue;
    const g = (id: string) => parentOf(id)?.geom;
    for (const a of x.adds)
      g(a.panelId)?.adds.push({ panelId: a.panelId, poly: a.poly, flat: true });
    for (const c of x.cuts) {
      const G = g(c.panelId);
      if (G) G.cuts = [...(G.cuts ?? []), c];
    }
    for (const h of x.holes) g(h.panelId)?.holes.push(h);
  }
}

/** The boards that turn with an integrated-hinge lid: its tray's (the lid's top and walls) and its discs. */
export function chestTurning(d: Design, lid: Tray): string[] {
  const L = lidWallsOf(d, lid);
  return [
    lid.baseId,
    ...(L ? [L.front.id, L.right.id, L.back.id, L.left.id] : []),
    ...chestDiscs(d, lid.id).map((p) => p.id),
  ];
}

/** The pairs an integrated-hinge lid rests on (its walls on the box's, its back wall's pins in the discs, the discs in the side walls). */
export function chestCovers(d: Design): [string, string][] {
  const out: [string, string][] = [];
  for (const lid of Object.values(d.trays ?? {})) {
    if (!lid.chest || !lid.lidOf || !d.trays[lid.lidOf]) continue;
    const box = d.trays[lid.lidOf];
    const B = wallsOf(d, box),
      L = wallsOf(d, lid);
    if (!B || !L) continue;
    // each of its walls stands on the box's, and meets its neighbours' at the corners
    const ks = ["front", "right", "back", "left"] as const;
    for (const a of ks) for (const b of ks) out.push([L[a].id, B[b].id]);
    for (const D of chestDiscs(d, lid.id)) {
      // a disc turns in its side wall's knuckle, beside the back wall's end, the lid's pin in its slot
      const k = D.disc!.side;
      out.push(
        [D.id, B[k].id],
        [D.id, B.back.id],
        [D.id, L.back.id],
        [D.id, L[k].id],
      );
    }
  }
  return out;
}

/**
 * 6c: padlock hasps on an integrated-hinge lid (milestone 82's hasps, there on flat lids only). The lid's walls stand
 * on the box's, flush, so no tongue can grow up from the box's front through the lid as on a flat lid. Instead each
 * hasp is a board standing on the box's base behind the front wall, tabbed into the base, reaching up through a slot
 * in the lid's top, with the padlock's hole above it (its lowest point 1 mm above the top, as on a flat lid).
 *
 * Opening, the lid turns about the hinge line behind it: the slot and the lid's front wall move back a little as they
 * rise past the board's top. The board stands that far behind the front wall (and a web more), and the slot is that
 * much longer forward, worked out by turning the lid in steps. Null when `n` hasps do not fit across the box, the box
 * is too shallow, or a divider stands where they would.
 */
export type ChestHaspPlan = {
  /** Each board's span along the line (s from, s to); its board across the line (a from, a to). */
  spans: [number, number][];
  a0: number;
  /** Up from the walls' top: the base's top face (the board's foot), the board's top, the hole's centre. */
  foot: number;
  top: number;
  holeB: number;
  hole: number;
  /** The slot in the lid's top across the line (a from, a to), and its play along it. */
  slot: [number, number];
  fit: number;
  F: ChestFrame;
};

export function chestHaspPlan(d: Design, lid: Tray, n: number, hole: number): ChestHaspPlan | null {
  const box = lid.lidOf ? d.trays[lid.lidOf] : undefined;
  const F = box && chestFrame(d, box.id);
  const Lt = d.panels[lid.baseId];
  if (!box || !F || !Lt || n < 1 || n > 3) return null;
  const B = d.panels[box.baseId];
  const t = F.t, mat = matOf(d, B.id);
  const z = chestSizes(t, mat.clearance, minWeb(mat));
  const web = Math.max(4, t + 1);
  const fit = z.fit + 0.2;
  // a board's height across the walls' top (b): its two faces
  const faces = (P: Panel): [number, number] => {
    const a = v3dot(v3sub(P.frame.o, F.o), F.up), b = a + tOf(d, P.id) * v3dot(matDir(P.frame), F.up);
    return [Math.min(a, b), Math.max(a, b)];
  };
  const foot = faces(B)[1];
  const [bL, bT] = faces(Lt);
  const top = bT + 1 + hole + web;
  const holeB = bT + 1 + hole / 2;
  const aIn = F.band(F.box.front, "fwd")[0];
  // how far back a point of the lid (a, b) moves while the lowest point of its edge (a, low) rises to the board's top
  const drift = (a: number, b: number, low: number) => {
    let most = 0;
    for (let k = 1; k <= 360; k++) {
      const th = (k * Math.PI) / 720;
      if (a * Math.sin(th) + low * Math.cos(th) >= top) break;
      most = Math.max(most, a - (a * Math.cos(th) - b * Math.sin(th)));
    }
    return most;
  };
  // the gap between the board and the front wall's inside: the wall's inside clears it, the slot's front a web inside it
  let gap = fit + web;
  for (let i = 0; i < 4; i++) {
    const a1 = aIn - gap + fit;
    gap = Math.max(drift(aIn, bL, Math.min(0, bL)) + fit, fit + drift(a1, bT, bL) + 0.5 + web);
  }
  const a1 = aIn - gap, a0 = a1 - t;
  const slotFront = a1 + fit + drift(a1 + fit, bT, bL) + 0.5;
  // the board behind the knuckles' clearance and a joint's room
  if (a0 < z.R + z.play + 3 * t) return null;
  // the boards across the box's inside, evenly, each a hole and a web each side wide, a web clear of the walls
  const s0 = F.band(F.box.left, "dir")[1], s1 = F.band(F.box.right, "dir")[0];
  const w = hole + 2 * web, len = s1 - s0;
  const spans: [number, number][] = Array.from({ length: n }, (_, i) => {
    const m = s0 + ((i + 1) * len) / (n + 1);
    return [m - w / 2, m + w / 2];
  });
  const gapOf = len / (n + 1) - w;
  if (gapOf < 2 * web + 2 * fit || spans[0][0] - s0 < 2 * web) return null;
  // nothing standing where they would (a divider)
  if (d.order.some((id) => d.panels[id]?.divider)) return null;
  return { spans, a0, foot, top, holeB, hole, slot: [a0 - fit, slotFront], fit, F };
}
