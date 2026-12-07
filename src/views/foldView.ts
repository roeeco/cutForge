// View-only fold display: rigid transforms that unfold folded nets towards
// flat (foldT = 0) and the bend beads drawn along each fold. The model is
// never changed; every panel gets a transform from its design pose.
import * as THREE from 'three';
import type { Connection, Design, Flap3d } from '../model/types';
import { edgeWorld, frameNormal, matDir, toWorld } from '../model/frame';
import { cornerFit, inwardWorld } from '../model/seams';
import { seamFit } from '../model/seamFold';
import { findEdge } from '../model/edges';
import { tOf } from '../model/materials';
import { bandChildMove, bandOf, type Band } from '../model/bands';
import { wingBands } from '../model/wings';

export type Bend = { id: string; panelId: string; pivot: THREE.Vector3; axis: THREE.Vector3; length: number; radius: number; crease: THREE.Vector3; mountain: boolean };

/** A band (a fold with a radius, milestone 63) as the fold view shows it: fold fraction k, under its parent's displayed pose. */
/** `pre`: the moves of the bands before it in a corner's chain (milestone 65), applied after its parent's pose. */
export type BandShown = { band: Band; k: number; pre?: THREE.Matrix4 };

export function foldDisplay(d: Design, foldT: number): { xf: Map<string, THREE.Matrix4>; bends: Bend[]; bands: BandShown[] } {
  // the 3D pose has no allowance gap (that is only in the flat net), so the hinge sits at the corner
  const g = 0;
  const xf = new Map<string, THREE.Matrix4>();
  const bends: Bend[] = [];
  const bands: BandShown[] = [];
  const grown = Object.values(d.connections).filter((c) => c.grown);
  const parentOf = new Map(grown.map((c) => [c.b.panelId, c]));
  // tray corners made folds (milestone 35): the wall folds off its neighbour's side edge
  const hinged = new Map(Object.values(d.connections).filter((c) => !c.grown && c.kind === 'fold' && c.hingeOf).map((c) => [c.hingeOf!, c]));
  // a strip round a tray's rounded corners (milestone 64): the next wall rides on the band's end
  const winged = new Map(Object.values(d.connections).filter((c) => c.wing && c.kind === 'fold').map((c) => [c.b.panelId, c]));
  // a corner's bands one after another (milestone 65): each rides on the moves of those before it; the move of them all
  const chain = (c: Connection): THREE.Matrix4 => {
    const acc = new THREE.Matrix4();
    for (const b of wingBands(d, c)) {
      bands.push({ band: b, k: foldT, pre: acc.clone() });
      acc.multiply(new THREE.Matrix4().fromArray(bandChildMove(b, foldT)));
    }
    return acc;
  };
  // every corner's bands are shown, whatever joins their end
  for (const c of Object.values(d.connections)) if (c.wing && c.kind !== 'fold') chain(c);
  // walls hinged one off the next all round (every corner of a card tray made a fold): the ring is cut at the first
  // visited, which stands on its base, and the rest turn off it in turn
  const busy = new Set<string>();
  const visit = (id: string): THREE.Matrix4 => {
    const have = xf.get(id);
    if (have) return have;
    const h = busy.has(id) ? undefined : hinged.get(id);
    if (h) busy.add(id);
    const hm = h && hingeMatrix(d, h, id, foldT, visit);
    if (h) busy.delete(id);
    const closed = xf.get(id);
    if (closed) return closed;
    if (hm) {
      xf.set(id, hm);
      return hm;
    }
    const w = winged.get(id);
    if (w && wingBands(d, w).length) {
      // guard against a strip that runs all round: the walls before it are visited first
      xf.set(id, new THREE.Matrix4());
      const wm = visit(w.a.panelId).clone().multiply(chain(w));
      xf.set(id, wm);
      return wm;
    }
    const c = parentOf.get(id);
    const p = d.panels[id];
    let m = new THREE.Matrix4();
    // a placed panel rides on its host (milestone 28)
    const host = !c && p?.place?.host;
    if (host && d.panels[host]) m = visit(host).clone();
    if (c && p && d.panels[c.a.panelId]) {
      const parentM = visit(c.a.panelId);
      m = parentM.clone();
      const band = c.kind === 'fold' ? bandOf(d, c) : null;
      if (band) {
        // the band unrolls: the child rides on its end (no crease bead)
        m.multiply(new THREE.Matrix4().fromArray(bandChildMove(band, foldT)));
        bands.push({ band, k: foldT });
      } else if (c.kind === 'fold') {
        const t = tOf(d, id);
        // hinge: a line along the child's bottom edge, half a (thickness +
        // allowance) below it and half a (thickness − allowance) into the
        // material: unfolding about it lays the child flat beside its parent.
        const f = p.frame;
        const md = new THREE.Vector3(...matDir(f));
        const v = new THREE.Vector3(...f.v);
        const u = new THREE.Vector3(...f.u);
        const pivot = new THREE.Vector3(...toWorld(f, 0, -(t + g) / 2, (t - g) / 2));
        const axis = new THREE.Vector3().crossVectors(v, md.clone().negate()).normalize();
        const phi = ((180 - c.angle) * (1 - foldT) * Math.PI) / 180;
        if (phi > 1e-6) {
          const r = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, phi)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
          m.multiply(r);
        }
        const radius = (t / Math.SQRT2) * 0.97;
        // crease on the outside of the bend, bisecting the two outer faces
        const out = md.clone().negate().add(v.clone().negate().applyAxisAngle(axis, -phi / 2)).normalize();
        const mid = pivot.clone().addScaledVector(u, p.w / 2);
        bends.push({
          id: c.id,
          panelId: id,
          pivot: mid.applyMatrix4(parentM),
          axis: u.clone().transformDirection(parentM),
          length: p.w,
          radius,
          crease: out.transformDirection(parentM),
          mountain: c.foldDir === 'mountain',
        });
      }
    }
    xf.set(id, m);
    return m;
  };
  for (const id of d.order) visit(id);
  return { xf, bends, bands };
}

/**
 * A wall folded off its neighbour (a tray corner made a fold): the neighbour's
 * display matrix, then a turn about their shared corner line by
 * (180° − corner angle) × (1 − foldT), so at 0 it lies flat in line with the
 * neighbour (as in the cut net) and at 1 where it stands.
 */
function hingeMatrix(d: Design, c: Connection, id: string, foldT: number, visit: (id: string) => THREE.Matrix4): THREE.Matrix4 | null {
  const childA = c.a.panelId === id;
  const stay = childA ? c.b : c.a, me = childA ? c.a : c.b;
  const S = d.panels[stay.panelId], C = d.panels[id];
  if (!S || !C || !findEdge(S, stay.edge) || !findEdge(C, me.edge)) return null;
  // a made model's seam fold (milestone 123) at any dihedral
  const sf = c.seam ? seamFit(S, stay.edge, C, me.edge) : null;
  const fit = c.seam ? sf : cornerFit(S, stay.edge, C, me.edge, 1e-6);
  if (!fit) return null;
  const m = visit(stay.panelId).clone();
  // a seam past 180° (an inside corner) turns the other way: its dihedral, not atan2's
  const alpha = sf ? (sf.dihedral * Math.PI) / 180 : Math.atan2(fit.sin, fit.cos);
  const psi = (Math.PI - alpha) * (1 - foldT);
  if (Math.abs(psi) < 1e-6) return m;
  const [a, b] = edgeWorld(S, stay.edge);
  const pivot = new THREE.Vector3(...a);
  const axis = new THREE.Vector3(...b).sub(pivot).normalize();
  // the turn that brings the wall in line with its neighbour (its inward side to the neighbour's outward side)
  const iC = new THREE.Vector3(...inwardWorld(C, me.edge)), target = new THREE.Vector3(...inwardWorld(S, stay.edge)).negate();
  const full = Math.PI - alpha;
  const sign = iC.clone().applyAxisAngle(axis, full).distanceTo(target) <= iC.clone().applyAxisAngle(axis, -full).distanceTo(target) ? 1 : -1;
  const r = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, sign * psi)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  return m.multiply(r);
}

/**
 * Where a flap turns (the bug hunt, 7 December 2026). A flap lies closed where the model puts it, often a board or two
 * off its hinge (a carton's closing flaps are stacked one on another, inside their walls' tops), so turning it about
 * the hinge left it hovering off the net when flat and off its edge in between: it looked cut loose. Its seat is the
 * one centre about which the same turn carries it from where it lies closed to where the net has it, in its owner's
 * board; turned about that, it is joined at both ends and its bend is the sweep of its root about the seat. Null where
 * the hinge is that centre already.
 */
export type FlapSeat = { pivot: THREE.Vector3; axis: THREE.Vector3; moved: number };
const seats = new WeakMap<Flap3d, { frame: unknown; seat: FlapSeat | null }>();

export function flapSeat(d: Design, f: Flap3d): FlapSeat | null {
  const O = f.owner ? d.panels[f.owner] : undefined;
  const R = d.panels[f.panelId];
  if (!O || !f.hinge || !f.angle || f.poly.length < 3) return null;
  const known = seats.get(f);
  if (known && known.frame === O.frame) return known.seat;
  const seat = findSeat(d, f, O, R);
  seats.set(f, { frame: O.frame, seat });
  return seat;
}

function findSeat(d: Design, f: Flap3d, O: Design['panels'][string], R: Design['panels'][string] | undefined): FlapSeat | null {
  const base = f.frame ? frameBasis(f.frame) : R ? frameBasis(R.frame) : null;
  if (!base) return null;
  const h0 = new THREE.Vector3(...toWorld(O.frame, ...f.hinge![0]));
  const h1 = new THREE.Vector3(...toWorld(O.frame, ...f.hinge![1]));
  const axis = h1.clone().sub(h0);
  if (axis.lengthSq() < 1e-10) return null;
  axis.normalize();
  const n = new THREE.Vector3(...matDir(O.frame)).normalize();
  if (Math.abs(n.dot(axis)) > 1e-3) return null;
  const perp = n.clone().cross(axis).normalize();
  const phi = (-f.angle! * Math.PI) / 180;
  const turn = new THREE.Matrix4().makeRotationAxis(axis, phi);
  const aboutHinge = new THREE.Matrix4().makeTranslation(h0.x, h0.y, h0.z).multiply(turn).multiply(new THREE.Matrix4().makeTranslation(-h0.x, -h0.y, -h0.z));
  const zs = (f.frame ?? R!.frame).side === 1 ? 1 : -1;
  const zm = (zs * (f.z0 + f.z1)) / 2;
  // its root: the corner of its outline nearest the hinge's line once laid flat about the hinge
  let root: THREE.Vector3 | null = null, best = Infinity;
  for (const q of f.poly) {
    const p = new THREE.Vector3(q.x, q.y, zm).applyMatrix4(base);
    const flat = p.clone().applyMatrix4(aboutHinge);
    const off = Math.abs(flat.clone().sub(h0).dot(perp));
    if (off < best - 1e-6) {
      best = off;
      root = p;
    }
  }
  if (!root) return null;
  const flatRoot = root.clone().applyMatrix4(aboutHinge);
  // where the net has it: in the owner's thickness (across the hinge, turning about it already lays it where the net
  // has its outline)
  const tO = tOf(d, O.id);
  const o = new THREE.Vector3(...O.frame.o);
  const want = flatRoot.clone().addScaledVector(n, tO / 2 - flatRoot.clone().sub(o).dot(n));
  const moved = want.distanceTo(flatRoot);
  if (moved < 1e-3) return null;
  // the centre c with turn(root - c) + c = want, in the plane across the hinge
  const rot = root.clone().applyMatrix4(turn);
  const r = want.clone().sub(rot);
  const Re1 = perp.clone().applyMatrix4(turn), Re2 = n.clone().applyMatrix4(turn);
  const a11 = 1 - Re1.dot(perp), a12 = -Re2.dot(perp), a21 = -Re1.dot(n), a22 = 1 - Re2.dot(n);
  const det = a11 * a22 - a12 * a21;
  if (Math.abs(det) < 1e-6) return null;
  const r1 = r.dot(perp), r2 = r.dot(n);
  const c1 = (r1 * a22 - a12 * r2) / det, c2 = (a11 * r2 - a21 * r1) / det;
  const pivot = perp.clone().multiplyScalar(c1).addScaledVector(n, c2).addScaledVector(axis, h0.dot(axis));
  return { pivot, axis, moved };
}

/**
 * Display matrix for a glue flap's geometry (built in its receiver's local
 * coords): it moves with the panel it is cut from and turns about its hinge by
 * angle × foldT from lying flat beside that panel, so at foldT = 1 it is where
 * it is glued and at 0 where the cut net has it. A flap without an owner
 * (older stored geometry) rides on its receiver. A flap lying closed off its
 * hinge turns about its seat (`flapSeat`) instead, by the same angle.
 */
export function flapMatrix(d: Design, f: Flap3d, xf: Map<string, THREE.Matrix4>, foldT: number): THREE.Matrix4 {
  const R = d.panels[f.panelId];
  const base = f.frame ? frameBasis(f.frame) : R ? frameBasis(R.frame) : new THREE.Matrix4();
  const O = f.owner ? d.panels[f.owner] : undefined;
  if (!O || !f.hinge || !f.angle) return (xf.get(f.panelId) ?? new THREE.Matrix4()).clone().multiply(base);
  const seat = flapSeat(d, f);
  const h0 = seat ? seat.pivot : new THREE.Vector3(...toWorld(O.frame, ...f.hinge[0]));
  const axis = seat ? seat.axis : new THREE.Vector3(...toWorld(O.frame, ...f.hinge[1])).sub(h0).normalize();
  const phi = (-(f.angle * (1 - foldT)) * Math.PI) / 180;
  const m = (xf.get(O.id) ?? new THREE.Matrix4()).clone();
  if (Math.abs(phi) > 1e-9) m.multiply(new THREE.Matrix4().makeTranslation(h0.x, h0.y, h0.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, phi)).multiply(new THREE.Matrix4().makeTranslation(-h0.x, -h0.y, -h0.z)));
  return m.multiply(base);
}

/** A panel frame as a matrix: local x, y along u, v and z along u × v (as `frameMatrix`). */
function frameBasis(f: Design['panels'][string]['frame']): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.u), new THREE.Vector3(...f.v), new THREE.Vector3(...frameNormal(f)));
  return m.setPosition(...f.o);
}
