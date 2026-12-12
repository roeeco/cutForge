// Settled layout preview (L1): builds a candidate dieline, transfers student work, runs the exact pure edit pipeline
// (`prepareEdit`), re-audits validation/fold/export/sizes, and returns an immutable frozen preview checked by object
// identity on commit. Preview === Apply byte-for-byte.
import { freeze } from 'immer';
import type { Design, Detail } from '../model/types';
import type { MsgKey } from '../i18n';
import type { Mode } from '../easy/features';
import { prepareEdit } from '../easy/prepareEdit';
import { NOTE_KEYS } from '../easy/notes';
import { boxSize, type SizeAs } from '../model/boxSize';
import { tOf } from '../model/materials';
import { foldIssues } from '../model/foldChecks';
import { motionIssues } from '../model/motionChecks';
import { solve } from '../model/ops';
import { netRoot } from '../model/place';
import { applySize } from '../model/sizes';
import { validate, type Issue } from '../model/validate';
import { prepareExport } from '../export/prepare';
import { styleById } from './styles';
import { mainTray } from './structures/box';
import { scopeBox, type BoxScope } from './layoutScope';
import { measure, paramsFor, readBox, rolesOf, swapForDieline, type Measure } from './dielines';
import type { Params } from './types';

export type LayoutChange = { key: MsgKey; vars?: Record<string, string | number> };

export type LayoutPreview =
  | { ok: false; source: Design; mode: Mode; styleId: string; reason: MsgKey; affected: string[] }
  | {
      ok: true;
      source: Design;
      mode: Mode;
      target: string;
      styleId: string;
      result: Design;
      changes: LayoutChange[];
      metrics: { current: Measure; next: Measure };
      applyAs: 'replace' | 'copy';
      mended: Issue[];
    };

const fail = (source: Design, mode: Mode, styleId: string, reason: MsgKey, affected: string[] = []): LayoutPreview => ({
  ok: false,
  source,
  mode,
  styleId,
  reason,
  affected,
});

/** Snapshot of authored details by semantic signature so we catch silent shrinking/deletion by Quick build guardrails. */
function detailSigs(d: Design): string[] {
  const out: string[] = [];
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    for (const dt of p.details) {
      if (dt.id.startsWith('mot:')) continue;
      out.push(JSON.stringify([dt.shape, dt.op, Math.round(dt.w * 100), Math.round(dt.h * 100), dt.text?.value ?? null]));
    }
  }
  return out.sort();
}

/** An isolated single-box slice of `source` for `applyAs: 'copy'` or `subgraphReplace`. */
function isolateScopedSource(source: Design, keepPanels: Set<string>, keepTrays: Set<string>, keepMotions?: Set<string>): Design {
  const copy = structuredClone(source) as Design;
  copy.order = copy.order.filter((id) => keepPanels.has(id));
  for (const id of Object.keys(copy.panels)) if (!keepPanels.has(id)) delete copy.panels[id];
  for (const id of Object.keys(copy.connections)) {
    const c = copy.connections[id];
    if (!keepPanels.has(c.a.panelId) || !keepPanels.has(c.b.panelId)) delete copy.connections[id];
  }
  for (const id of Object.keys(copy.trays ?? {})) if (!keepTrays.has(id)) delete copy.trays[id];
  if (copy.motions && keepMotions) {
    for (const id of Object.keys(copy.motions)) if (!keepMotions.has(id)) delete copy.motions[id];
  }
  if (copy.couplings && copy.motions) {
    for (const [cid, cp] of Object.entries(copy.couplings)) {
      if (!copy.motions[cp.driverMotionId] || !copy.motions[cp.followerMotionId]) delete copy.couplings[cid];
    }
  }
  return copy;
}

function allocCollisionFreeId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  let idx = 2;
  while (taken.has(`${base}_${idx}`)) idx++;
  const next = `${base}_${idx}`;
  taken.add(next);
  return next;
}

/**
 * Remap mechanisms anchored on the old box onto `cand` using `rolesOf`, checking anchor availability and
 * swept clearances in both closed and open poses (`X1`).
 */
function remapAttachedMechanisms(
  oldDoc: Design,
  cand: Design,
  scope: BoxScope,
): { ok: true } | { ok: false; affected: string[] } {
  if (!scope.attachedMotions.length) return { ok: true };

  const oldRoles = rolesOf(oldDoc);
  const newRoles = rolesOf(cand);
  type BoxRole = typeof oldRoles extends Map<infer K, string> ? K : never;
  const oldPanelToRole = new Map<string, BoxRole>();
  for (const [role, pid] of oldRoles) oldPanelToRole.set(pid, role);

  const idMap = new Map<string, string>();
  for (const pid of scope.ownedPanels) {
    const role = oldPanelToRole.get(pid);
    const nid = role ? newRoles.get(role) : undefined;
    if (nid) idMap.set(pid, nid);
  }

  const takenPanelIds = new Set(Object.keys(cand.panels));
  // Copy attached mechanism rider panels (skip uncustomized derived helpers; solve(cand) regenerates them cleanly)
  for (const pid of scope.attachedMechPanels) {
    const op = oldDoc.panels[pid];
    if (!op) continue;
    if (op.mechHelper && !op.mechHelper.customized) continue;
    const nid = allocCollisionFreeId(pid, takenPanelIds);
    idMap.set(pid, nid);
    const cloned = structuredClone(op);
    cloned.id = nid;
    cloned.details = cloned.details.filter((dt) => !dt.id.startsWith('mot:'));
    delete cloned.mate;
    cand.panels[nid] = cloned;
    cand.order.push(nid);
    cand.pieces[nid] = structuredClone(oldDoc.pieces[pid] ?? { quantity: 1 });
  }

  // Copy internal grown/static connections between copied attached mechanism panels
  const takenConnIds = new Set(Object.keys(cand.connections));
  for (const c of Object.values(oldDoc.connections)) {
    if (scope.attachedMechPanels.has(c.a.panelId) && scope.attachedMechPanels.has(c.b.panelId)) {
      const aId = idMap.get(c.a.panelId);
      const bId = idMap.get(c.b.panelId);
      if (!aId || !bId) continue;
      const cid = allocCollisionFreeId(c.id, takenConnIds);
      const cc = structuredClone(c);
      cc.id = cid;
      cc.a.panelId = aId;
      cc.b.panelId = bId;
      cand.connections[cid] = cc;
    }
  }

  cand.motions ??= {};
  const mappedRoleOfMotion = new Map<string, string | undefined>();
  for (const mid of scope.attachedMotions) {
    const m = oldDoc.motions?.[mid];
    if (!m) continue;
    const oldAnchor = oldDoc.panels[m.anchorId];
    const newAnchorId = idMap.get(m.anchorId);
    const newMoverId = idMap.get(m.moverId);
    if (!oldAnchor || !newAnchorId || !cand.panels[newAnchorId] || !newMoverId || !cand.panels[newMoverId]) {
      return { ok: false, affected: [m.anchorId] };
    }
    const newAnchor = cand.panels[newAnchorId];
    mappedRoleOfMotion.set(mid, oldPanelToRole.get(m.anchorId));

    const mCopy = structuredClone(m);
    mCopy.anchorId = newAnchorId;
    mCopy.moverId = newMoverId;
    delete mCopy.helperIds;

    const shiftPt = (pt: { x: number; y: number }) => ({
      x: Math.round((pt.x - oldAnchor.w / 2 + newAnchor.w / 2) * 1000) / 1000,
      y: Math.round((pt.y - oldAnchor.h / 2 + newAnchor.h / 2) * 1000) / 1000,
    });

    if (mCopy.kind === 'spin') mCopy.at = shiftPt(mCopy.at);
    else if (mCopy.kind === 'slide' || mCopy.kind === 'pinSlot') mCopy.origin = shiftPt(mCopy.origin);

    cand.motions[mCopy.id] = mCopy;

    const oldRoot = netRoot(oldDoc, m.moverId);
    const oldMate = oldDoc.panels[oldRoot]?.mate;
    const newRootId = netRoot(cand, newMoverId);
    const newRootPanel = cand.panels[newRootId];
    if (oldMate && newRootPanel) {
      const mtCopy = structuredClone(oldMate);
      mtCopy.anchor.panelId = idMap.get(oldMate.anchor.panelId) ?? newAnchorId;
      mtCopy.mover.panelId = idMap.get(oldMate.mover.panelId) ?? newMoverId;
      if (mtCopy.anchor.kind === 'face' && mtCopy.anchor.at) {
        mtCopy.anchor.at = shiftPt(mtCopy.anchor.at);
      }
      newRootPanel.mate = mtCopy;
    }
  }

  for (const [cid, cp] of Object.entries(oldDoc.couplings ?? {})) {
    if (cand.motions[cp.driverMotionId] && cand.motions[cp.followerMotionId]) {
      cand.couplings ??= {};
      cand.couplings[cid] = structuredClone(cp);
    }
  }

  solve(cand);

  // Check mechanism web & swept clearance in rest pose
  if (motionIssues(cand).length > 0) {
    return { ok: false, affected: scope.attachedMotions };
  }

  // If mounted on a lid panel that folds open via a grown seam, also verify open-lid pose (+90 deg)
  for (const mid of scope.attachedMotions) {
    const role = mappedRoleOfMotion.get(mid);
    if (role !== 'lid') continue;
    const m = cand.motions[mid];
    if (!m) continue;
    const lidConn = Object.values(cand.connections).find((c) => c.grown && c.b.panelId === m.anchorId);
    if (lidConn) {
      const openDoc = structuredClone(cand) as Design;
      const oc = openDoc.connections[lidConn.id];
      if (oc) {
        oc.angle = 0;
        solve(openDoc);
        if (motionIssues(openDoc).length > 0) {
          return { ok: false, affected: [mid] };
        }
      }
    }
  }

  return { ok: true };
}

/** Merge a validated candidate subgraph back into `source`, keeping unrelated trays & loose boards untouched with collision-free IDs. */
function mergeSubgraphIntoSource(source: Design, cand: Design, scope: BoxScope): Design {
  const merged = structuredClone(source) as Design;
  const dropPanels = new Set([...scope.ownedPanels, ...scope.attachedMechPanels]);
  merged.order = merged.order.filter((id) => !dropPanels.has(id));
  for (const pid of dropPanels) {
    delete merged.panels[pid];
    delete merged.pieces[pid];
  }
  for (const cid of scope.ownedConns) delete merged.connections[cid];
  for (const [cid, c] of Object.entries(merged.connections)) {
    if (dropPanels.has(c.a.panelId) || dropPanels.has(c.b.panelId)) delete merged.connections[cid];
  }
  for (const tid of scope.ownedTrays) delete merged.trays[tid];
  for (const mid of scope.attachedMotions) delete merged.motions?.[mid];
  if (merged.couplings && merged.motions) {
    for (const [cid, cp] of Object.entries(merged.couplings)) {
      if (!merged.motions[cp.driverMotionId] || !merged.motions[cp.followerMotionId]) delete merged.couplings[cid];
    }
  }

  const takenP = new Set(Object.keys(merged.panels));
  const takenC = new Set(Object.keys(merged.connections));
  const takenT = new Set(Object.keys(merged.trays ?? {}));
  const takenM = new Set(Object.keys(merged.motions ?? {}));
  const takenCp = new Set(Object.keys(merged.couplings ?? {}));

  const pMap = new Map<string, string>();
  const tMap = new Map<string, string>();
  const mMap = new Map<string, string>();

  for (const pid of cand.order) {
    if (!cand.panels[pid]) continue;
    pMap.set(pid, allocCollisionFreeId(pid, takenP));
  }
  for (const tid of Object.keys(cand.trays ?? {})) tMap.set(tid, allocCollisionFreeId(tid, takenT));
  for (const mid of Object.keys(cand.motions ?? {})) mMap.set(mid, allocCollisionFreeId(mid, takenM));

  for (const tid of Object.keys(cand.trays ?? {})) {
    const tr = structuredClone(cand.trays[tid]);
    const nTid = tMap.get(tid)!;
    tr.id = nTid;
    tr.baseId = pMap.get(tr.baseId) ?? tr.baseId;
    if (tr.lidOf) tr.lidOf = tMap.get(tr.lidOf) ?? tr.lidOf;
    if (tr.shellOf) tr.shellOf = tMap.get(tr.shellOf) ?? tr.shellOf;
    merged.trays[nTid] = tr;
  }

  for (const pid of cand.order) {
    const p = cand.panels[pid];
    if (!p) continue;
    const npid = pMap.get(pid)!;
    const pc = structuredClone(p);
    pc.id = npid;
    if (pc.place?.host) pc.place.host = pMap.get(pc.place.host) ?? pc.place.host;
    if (pc.mate) {
      pc.mate.anchor.panelId = pMap.get(pc.mate.anchor.panelId) ?? pc.mate.anchor.panelId;
      pc.mate.mover.panelId = pMap.get(pc.mate.mover.panelId) ?? pc.mate.mover.panelId;
      if (pc.mate.motionId) pc.mate.motionId = mMap.get(pc.mate.motionId) ?? pc.mate.motionId;
    }
    if (pc.mechHelper) pc.mechHelper.motionId = mMap.get(pc.mechHelper.motionId) ?? pc.mechHelper.motionId;
    if (pc.lidOf) pc.lidOf.tray = tMap.get(pc.lidOf.tray) ?? pc.lidOf.tray;
    if (pc.pinLid) pc.pinLid.tray = tMap.get(pc.pinLid.tray) ?? pc.pinLid.tray;
    if (pc.followLid) pc.followLid.tray = tMap.get(pc.followLid.tray) ?? pc.followLid.tray;
    if (pc.topRing) pc.topRing.tray = tMap.get(pc.topRing.tray) ?? pc.topRing.tray;
    if (pc.knuckle) pc.knuckle.lid = pMap.get(pc.knuckle.lid) ?? pc.knuckle.lid;
    if (pc.disc) pc.disc.lid = tMap.get(pc.disc.lid) ?? pc.disc.lid;
    merged.panels[npid] = pc;
    merged.order.push(npid);
    if (cand.pieces[pid]) merged.pieces[npid] = structuredClone(cand.pieces[pid]);
  }

  for (const c of Object.values(cand.connections)) {
    const ncid = allocCollisionFreeId(c.id, takenC);
    const cc = structuredClone(c);
    cc.id = ncid;
    cc.a.panelId = pMap.get(cc.a.panelId) ?? cc.a.panelId;
    cc.b.panelId = pMap.get(cc.b.panelId) ?? cc.b.panelId;
    if (cc.trayId) cc.trayId = tMap.get(cc.trayId) ?? cc.trayId;
    merged.connections[ncid] = cc;
  }

  for (const m of Object.values(cand.motions ?? {})) {
    const nmid = mMap.get(m.id)!;
    const mc = structuredClone(m);
    mc.id = nmid;
    mc.anchorId = pMap.get(mc.anchorId) ?? mc.anchorId;
    mc.moverId = pMap.get(mc.moverId) ?? mc.moverId;
    if (mc.helperIds) mc.helperIds = mc.helperIds.map((h) => pMap.get(h) ?? h);
    merged.motions ??= {};
    merged.motions[nmid] = mc;
  }

  for (const cp of Object.values(cand.couplings ?? {})) {
    const ncpid = allocCollisionFreeId(cp.id, takenCp);
    const cpc = structuredClone(cp);
    cpc.id = ncpid;
    cpc.driverMotionId = mMap.get(cpc.driverMotionId) ?? cpc.driverMotionId;
    cpc.followerMotionId = mMap.get(cpc.followerMotionId) ?? cpc.followerMotionId;
    merged.couplings ??= {};
    merged.couplings[ncpid] = cpc;
  }

  solve(merged);
  return merged;
}

/**
 * Preview swapping `source` (under `mode`) to `styleId` without mutating `source`.
 * The returned frozen `result` is the exact object committed by `store.commitLayoutPreview`.
 */
export function previewLayout(
  source: Design,
  mode: Mode,
  styleId: string,
  opts?: { trayId?: string; params?: Params; applyAs?: 'replace' | 'copy'; sizeAs?: SizeAs; subgraphReplace?: boolean },
): LayoutPreview {
  const applyAs = opts?.applyAs ?? 'replace';
  const subgraphMode = applyAs === 'replace' && !!opts?.subgraphReplace && !scopeBox(source, opts?.trayId)?.unmapped.length;
  const style = styleById(styleId);
  const scope = scopeBox(source, opts?.trayId);
  if (!style || !scope) return fail(source, mode, styleId, 'dl.block.notBox');

  if (applyAs === 'replace' && !scope.canReplaceInPlace && !subgraphMode) {
    const reason: MsgKey = scope.unrelatedTrays.length
      ? 'dl.block.otherBox'
      : scope.unrelatedPanels.length
        ? 'dl.block.extraBoards'
        : (scope.unmapped[0]?.reason ?? 'dl.block.extraBoards');
    const affected = [...scope.unrelatedPanels, ...scope.unmapped.flatMap((u) => u.affected)];
    return fail(source, mode, styleId, reason, affected);
  }

  const swapSource =
    (applyAs === 'copy' || subgraphMode) && !scope.canReplaceInPlace
      ? isolateScopedSource(
          source,
          new Set([...scope.ownedPanels, ...scope.attachedMechPanels]),
          scope.ownedTrays,
          new Set(scope.attachedMotions),
        )
      : source;
  const box = readBox(swapSource);
  if (!box) return fail(source, mode, styleId, 'dl.block.notBox');
  const sizeAs = opts?.sizeAs ?? 'inside';
  const targetDims = (() => {
    if (sizeAs === 'inside') return { w: box.w, d: box.d, h: box.h };
    const st = mainTray(swapSource);
    const bs = st ? boxSize(swapSource, st, sizeAs) : null;
    if (bs) return bs;
    if (box.freehand) {
      const base = swapSource.panels[box.freehand.baseId];
      const t = base ? tOf(swapSource, base.id) : swapSource.material.thickness;
      const k = sizeAs === 'crease' ? 0.5 : 1;
      return {
        w: (base?.w ?? box.w) - (sizeAs === 'crease' ? t : 0),
        d: (base?.h ?? box.d) - (sizeAs === 'crease' ? t : 0),
        h: box.h + k * t,
      };
    }
    return { w: box.w, d: box.d, h: box.h };
  })();
  const params = opts?.params ? { ...opts.params, sizeAs } : paramsFor(style, { ...box, ...targetDims, sizeAs });
  if (!params) return fail(source, mode, styleId, 'dl.block.invalid');

  const swapped = swapForDieline(swapSource, style.structure, params);
  if (!swapped) return fail(source, mode, styleId, 'dl.block.invalid');
  const leftBoards = swapped.left.boards.filter((id) => !scope.attachedMechPanels.has(id));
  if (applyAs === 'replace' && (leftBoards.length > 0 || swapped.left.shapes.length > 0)) {
    return fail(source, mode, styleId, 'dl.block.extraBoards', [
      ...leftBoards,
      ...swapped.left.shapes.map((s) => s.board),
    ]);
  }

  const mechRemap = remapAttachedMechanisms(swapSource, swapped.design, scope);
  if (!mechRemap.ok) {
    return fail(source, mode, styleId, 'dl.block.motionObstacle', mechRemap.affected);
  }

  const sigsBefore = detailSigs(swapped.design);
  const prep = prepareEdit(swapSource, swapped.design, mode);
  if (prep.broke.length > 0) {
    return fail(source, mode, styleId, 'dl.block.invalid');
  }
  // Never silently drop or shrink an authored detail during preview settlement
  if (JSON.stringify(detailSigs(prep.design)) !== JSON.stringify(sigsBefore)) {
    return fail(source, mode, styleId, 'dl.block.invalid');
  }

  // Re-audit settled candidate: validate + fold checks + export preflight + preserved inside dimensions + named sizes
  const issues = validate(prep.design);
  if (issues.some((x) => !NOTE_KEYS.has(x.key))) {
    return fail(source, mode, styleId, 'dl.block.invalid');
  }
  const fIssues = foldIssues(prep.design);
  if (fIssues.some((x) => !NOTE_KEYS.has(x.key))) {
    return fail(source, mode, styleId, 'dl.block.invalid');
  }
  const exp = prepareExport(prep.design);
  if (exp.errors.length > 0) {
    return fail(source, mode, styleId, 'dl.block.invalid', exp.errors.map((e) => e.panelId).filter((x): x is string => !!x));
  }

  const nt = mainTray(prep.design);
  const ni = nt ? boxSize(prep.design, nt, sizeAs) : null;
  if (!ni || Math.abs(ni.w - targetDims.w) > 0.15 || Math.abs(ni.d - targetDims.d) > 0.15 || Math.abs(ni.h - targetDims.h) > 0.15) {
    return fail(source, mode, styleId, 'dl.block.invalid');
  }

  if (prep.design.sizes?.length) {
    for (const sz of prep.design.sizes) {
      const sized = applySize(prep.design, sz);
      if (validate(sized).some((x) => !NOTE_KEYS.has(x.key))) {
        return fail(source, mode, styleId, 'dl.block.invalid');
      }
    }
  }

  const finalDesign = subgraphMode ? mergeSubgraphIntoSource(source, prep.design, scope) : prep.design;
  if (subgraphMode && scope.attachedMotions.length > 0 && motionIssues(finalDesign).length > 0) {
    return fail(source, mode, styleId, 'dl.block.motionObstacle', scope.attachedMotions);
  }

  const result = Object.isFrozen(finalDesign) ? finalDesign : freeze(finalDesign, true);
  const changes: LayoutChange[] = [];
  if (prep.mended.length > 0) changes.push({ key: 'dl.mended', vars: { n: prep.mended.length } });

  return {
    ok: true,
    source,
    mode,
    target: scope.trayId,
    styleId,
    result,
    changes,
    metrics: { current: measure(source), next: measure(result) },
    applyAs,
    mended: prep.mended,
  };
}

export type { Detail };
