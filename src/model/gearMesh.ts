// Hardware-free gear couplings (M4-M5):
// 1. Planar involute spur pairs at exact pitch center distance `a = m * (z1 + z2) / 2 + meshPlay`
//    with tooth-opposite-gap rest phase `phaseDeg = 180 / z2` and `ratio = -(z1 / z2)`.
// 2. Gear <-> Board-Edge / Rack drive (`Δx = sign * (m * z / 2) * Δθ_rad`).
// 3. 90° Crown Gear (face-slotted 2D laser-cuttable contrate wheel) + standing spur pinion (`ratio = sign * z1 / z2`).
import type { CouplingSpec, Design, Panel } from './types';
import type { FastenerKind } from './motionTypes';
import { tOf } from './materials';
import { partParams } from './parts';
import { netRoot } from './place';
import { addPartBoard, newId, solve } from './ops';
import { addPinSlotMotion, addSlideMotion, addSpinMotion, SELF_BORE_PLAY, SPLIT_PIN_ROTOR_PLAY, SPLIT_PIN_SHAFT_D } from './motion';

/** Exact center-to-center distance between meshing spur gears with tooth clearance play. */
export function spurCenterDistance(module: number, z1: number, z2: number, meshPlay = 0.3): number {
  return Math.round(((module * (z1 + z2)) / 2 + meshPlay) * 1000) / 1000;
}

export function gearSpecOf(p: Panel | undefined): { kind: 'gear' | 'rack' | 'crownGear'; module: number; teeth: number; angle: number; backlash: number } | null {
  if (!p?.part) return null;
  if (p.part.kind !== 'gear' && p.part.kind !== 'rack' && p.part.kind !== 'crownGear') return null;
  const q = partParams(p.part);
  return {
    kind: p.part.kind,
    module: Number(q.module),
    teeth: Number(q.teeth),
    angle: Number(q.angle ?? 20),
    backlash: Number(q.backlash ?? 0.2),
  };
}

/** Couple two planar `SpinMotion` spur gears at exact mesh distance `m*(z1+z2)/2 + meshPlay` and opposite-tooth rest phase. */
export function coupleSpurGears(
  d: Design,
  driverMotionId: string,
  followerMotionId: string,
  opts?: { meshPlay?: number; angleDeg?: number },
): CouplingSpec | null {
  const m1 = d.motions?.[driverMotionId];
  const m2 = d.motions?.[followerMotionId];
  if (!m1 || !m2 || m1.kind !== 'spin' || m2.kind !== 'spin' || driverMotionId === followerMotionId) return null;
  if (m1.anchorId !== m2.anchorId) return null;

  const p1 = d.panels[m1.moverId];
  const p2 = d.panels[m2.moverId];
  const g1 = gearSpecOf(p1);
  const g2 = gearSpecOf(p2);
  if (!g1 || !g2 || g1.kind !== 'gear' || g2.kind !== 'gear') return null;
  if (Math.abs(g1.module - g2.module) > 1e-4) return null;

  const meshPlay = opts?.meshPlay ?? 0.3;
  const a = spurCenterDistance(g1.module, g1.teeth, g2.teeth, meshPlay);
  const rad = ((opts?.angleDeg ?? 0) * Math.PI) / 180;
  const targetAt = {
    x: Math.round((m1.at.x + Math.cos(rad) * a) * 1000) / 1000,
    y: Math.round((m1.at.y + Math.sin(rad) * a) * 1000) / 1000,
  };
  m2.at = targetAt;

  const root2 = d.panels[netRoot(d, m2.moverId)];
  const phaseDeg = Math.round((180 / g2.teeth) * 1000) / 1000;
  if (root2?.mate && root2.mate.anchor.kind === 'face') {
    root2.mate.anchor.at = { ...targetAt };
    root2.mate.angleDeg = (opts?.angleDeg ?? 0) + 180 + phaseDeg;
  }

  const cid = newId('cp');
  const coupling: CouplingSpec = {
    id: cid,
    kind: 'spurGear',
    driverMotionId,
    followerMotionId,
    ratio: -(g1.teeth / g2.teeth),
    module: g1.module,
    z1: g1.teeth,
    z2: g2.teeth,
    meshPlay,
    phaseDeg,
  };

  d.couplings ??= {};
  d.couplings[cid] = coupling;
  solve(d);
  return coupling;
}

/** Generate a matching spur gear board, mount it on the driver's anchor at exact mesh distance, and couple them. */
export function addMatchingGear(
  d: Design,
  driverMotionId: string,
  z2: number,
  opts?: { meshPlay?: number; angleDeg?: number; fastener?: FastenerKind },
): { panelId: string; motionId: string; couplingId: string } | null {
  const m1 = d.motions?.[driverMotionId];
  if (!m1 || m1.kind !== 'spin') return null;
  const p1 = d.panels[m1.moverId];
  const g1 = gearSpecOf(p1);
  if (!g1 || g1.kind !== 'gear') return null;

  const fastener = opts?.fastener ?? m1.fastener;
  const t = Math.max(tOf(d, m1.anchorId), tOf(d, m1.moverId));
  const bore =
    fastener === 'self'
      ? Math.round((t * Math.SQRT2 + SELF_BORE_PLAY) * 1000) / 1000
      : Math.round((SPLIT_PIN_SHAFT_D + SPLIT_PIN_ROTOR_PLAY) * 1000) / 1000;

  const panelId = addPartBoard(
    d,
    {
      kind: 'gear',
      p: { module: g1.module, teeth: Math.max(8, Math.round(z2)), angle: g1.angle, backlash: g1.backlash, bore, boreKind: 'round' },
    },
    300,
    0,
  );
  if (!panelId) return null;

  const moverCenter = d.panels[panelId].part?.center ?? { x: d.panels[panelId].w / 2, y: d.panels[panelId].h / 2 };
  const meshPlay = opts?.meshPlay ?? 0.3;
  const a = spurCenterDistance(g1.module, g1.teeth, z2, meshPlay);
  const rad = ((opts?.angleDeg ?? 0) * Math.PI) / 180;
  const m2 = addSpinMotion(d, m1.anchorId, panelId, {
    at: { x: m1.at.x + Math.cos(rad) * a, y: m1.at.y + Math.sin(rad) * a },
    moverAt: moverCenter,
    fastener,
  });
  if (!m2) return null;

  const cp = coupleSpurGears(d, driverMotionId, m2.id, { meshPlay, angleDeg: opts?.angleDeg });
  if (!cp) return null;
  return { panelId, motionId: m2.id, couplingId: cp.id };
}

/** Couple a rotating spur pinion to a linear board-edge/rack slider (`Δx = sign * (m * z / 2) * Δθ_rad`). */
export function coupleRackPinion(
  d: Design,
  gearMotionId: string,
  rackMotionId: string,
  opts?: { sign?: 1 | -1 },
): CouplingSpec | null {
  const mGear = d.motions?.[gearMotionId];
  const mRack = d.motions?.[rackMotionId];
  if (!mGear || !mRack || mGear.kind !== 'spin' || mRack.kind !== 'slide') return null;

  const g = gearSpecOf(d.panels[mGear.moverId]);
  const rSpec = gearSpecOf(d.panels[mRack.moverId]);
  if (g && rSpec && rSpec.kind === 'rack' && Math.abs(g.module - rSpec.module) > 1e-4) return null;

  const mod = g?.module ?? rSpec?.module ?? 2;
  const z = g?.teeth ?? 20;
  const sign = opts?.sign ?? 1;
  // Convert degrees of pinion rotation into mm of linear rack travel: r_pitch * rad_per_deg
  const ratio = sign * ((mod * z) / 2) * (Math.PI / 180);

  const cid = newId('cp');
  const coupling: CouplingSpec = {
    id: cid,
    kind: 'rackPinion',
    driverMotionId: gearMotionId,
    followerMotionId: rackMotionId,
    ratio,
    module: mod,
    z1: z,
  };

  d.couplings ??= {};
  d.couplings[cid] = coupling;
  solve(d);
  return coupling;
}

/** Couple a 2D laser-cuttable 90° face-slotted crown gear (`crownGear`) with a perpendicular standing spur pinion. */
export function coupleCrownGear(
  d: Design,
  crownMotionId: string,
  pinionMotionId: string,
  opts?: { sign?: 1 | -1 },
): CouplingSpec | null {
  const mCrown = d.motions?.[crownMotionId];
  const mPinion = d.motions?.[pinionMotionId];
  if (!mCrown || !mPinion || mCrown.kind !== 'spin' || mPinion.kind !== 'spin' || crownMotionId === pinionMotionId) return null;

  const g1 = gearSpecOf(d.panels[mCrown.moverId]);
  const g2 = gearSpecOf(d.panels[mPinion.moverId]);
  if (g1 && g2 && Math.abs(g1.module - g2.module) > 1e-4) return null;

  const mod = g1?.module ?? g2?.module ?? 2;
  const z1 = g1?.teeth ?? 20;
  const z2 = g2?.teeth ?? 12;
  const sign = opts?.sign ?? 1;

  const cid = newId('cp');
  const coupling: CouplingSpec = {
    id: cid,
    kind: 'crownGear',
    driverMotionId: crownMotionId,
    followerMotionId: pinionMotionId,
    ratio: sign * (z1 / z2),
    module: mod,
    z1,
    z2,
  };

  d.couplings ??= {};
  d.couplings[cid] = coupling;
  solve(d);
  return coupling;
}

/** Generate a matching involute rack board, mount it on captive linear rails under a spur pinion, and couple them. */
export function addMatchingRack(
  d: Design,
  gearMotionId: string,
  opts?: { teeth?: number; sign?: 1 | -1; fastener?: FastenerKind },
): { panelId: string; motionId: string; couplingId: string } | null {
  const m1 = d.motions?.[gearMotionId];
  if (!m1 || m1.kind !== 'spin') return null;
  const g1 = gearSpecOf(d.panels[m1.moverId]);
  if (!g1 || g1.kind !== 'gear') return null;

  const rackTeeth = Math.max(6, Math.round(opts?.teeth ?? Math.max(12, g1.teeth)));
  const rackId = addPartBoard(
    d,
    {
      kind: 'rack',
      p: { module: g1.module, teeth: rackTeeth, angle: g1.angle, backlash: g1.backlash, backing: 12 },
    },
    320,
    80,
  );
  if (!rackId) return null;

  const rPitch = (g1.module * g1.teeth) / 2;
  const rackH = d.panels[rackId].h;
  const mRack = addSlideMotion(d, m1.anchorId, rackId, {
    style: 'rails',
    axis: { x: 1, y: 0 },
    origin: { x: m1.at.x, y: Math.max(rackH / 2 + 4, m1.at.y - rPitch - rackH / 3) },
    fastener: opts?.fastener ?? m1.fastener,
  });
  if (!mRack) return null;

  const cp = coupleRackPinion(d, gearMotionId, mRack.id, { sign: opts?.sign ?? 1 });
  if (!cp) return null;
  return { panelId: rackId, motionId: mRack.id, couplingId: cp.id };
}
