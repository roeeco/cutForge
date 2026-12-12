// Subgraph ownership and scope audit for layout swaps (L0): identifies the exact panels and connections owned by a
// target box so replacing it with a standard dieline never silently drops unrelated trays, loose boards, custom
// attachments, or manual placements.
import type { Design } from '../model/types';
import type { MsgKey } from '../i18n';
import { mainTray } from './structures/box';
import { recogniseFreehandBox, type FreehandBox } from '../model/freehandBox';
import { topLidId, trayRing } from '../model/cartons';
import { boxLid } from '../easy/lid';
import { dividersOn } from '../model/dividers';
import { archLids, sealOf } from '../model/closures';
import { netRoot, openBases } from '../model/place';
import { generate, templateById } from './registry';

export type ScopeIssue = { reason: MsgKey; affected: string[] };

export type BoxScope = {
  trayId: string;
  freehand?: FreehandBox;
  ownedTrays: Set<string>;
  ownedPanels: Set<string>;
  ownedConns: Set<string>;
  attachedMotions: string[];
  attachedMechPanels: Set<string>;
  unrelatedPanels: string[];
  unrelatedTrays: string[];
  unmapped: ScopeIssue[];
  canReplaceInPlace: boolean;
};

/** Collect panels owned by any other tray in the workspace so they are never classified as attached mechanisms. */
function otherTrayPanelSet(d: Design, ownedTrays: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const tr of Object.values(d.trays ?? {})) {
    if (ownedTrays.has(tr.id)) continue;
    if (tr.baseId && d.panels[tr.baseId]) out.add(tr.baseId);
    for (const r of trayRing(d, tr)) if (d.panels[r.wall]) out.add(r.wall);
    const tl = topLidId(tr);
    if (tl && d.panels[tl]) out.add(tl);
  }
  return out;
}

/** Identify external mechanism assemblies anchored onto `ownedPanels` (moving boards + their riders + helpers). */
function classifyAttachedMechanisms(
  d: Design,
  ownedPanels: Set<string>,
  ownedTrays: Set<string>,
): { attachedMotions: string[]; attachedMechPanels: Set<string> } {
  const otherTrays = otherTrayPanelSet(d, ownedTrays);
  const attachedMotions: string[] = [];
  const attachedMechPanels = new Set<string>();

  for (const m of Object.values(d.motions ?? {})) {
    if (!ownedPanels.has(m.anchorId) || otherTrays.has(m.moverId)) continue;
    attachedMotions.push(m.id);
    if (!ownedPanels.has(m.moverId)) {
      const mRoot = netRoot(d, m.moverId);
      const group = new Set<string>([mRoot]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of Object.values(d.connections)) {
          if (c.grown && group.has(c.a.panelId) && !group.has(c.b.panelId) && d.panels[c.b.panelId]) {
            group.add(c.b.panelId);
            grew = true;
          }
        }
        for (const pid of d.order) {
          const h = d.panels[pid]?.place?.host;
          if (h && group.has(h) && !group.has(pid)) {
            group.add(pid);
            grew = true;
          }
        }
      }
      for (const gid of group) {
        if (!ownedPanels.has(gid) && !otherTrays.has(gid)) attachedMechPanels.add(gid);
      }
    }
    for (const hid of m.helperIds ?? []) {
      if (d.panels[hid] && !ownedPanels.has(hid) && !otherTrays.has(hid)) attachedMechPanels.add(hid);
    }
  }
  return { attachedMotions, attachedMechPanels };
}

/** The fresh template design at the design's current parameters, if it came from one. */
function freshTemplate(d: Design): Design | null {
  const t = d.template && templateById(d.template.id);
  return t ? generate(t, d.material, d.template!.params) : null;
}

/**
 * Audit what belongs to one box (`trayId`, defaulting to `mainTray(d)`) and what sits outside it or cannot be
 * transferred cleanly in place.
 */
export function scopeBox(d: Design, trayId?: string): BoxScope | null {
  if (d.sculpt || d.make) return null;
  const tid = trayId ?? mainTray(d);
  if (!tid || !d.trays?.[tid]) {
    const fb = recogniseFreehandBox(d);
    if (!fb || (trayId && trayId !== fb.baseId)) return null;
    const ownedTrays = new Set<string>();
    const ownedPanels = new Set<string>(fb.panelIds);
    const ownedConns = new Set<string>();
    const crossConns: string[] = [];
    const { attachedMotions, attachedMechPanels } = classifyAttachedMechanisms(d, ownedPanels, ownedTrays);
    for (const c of Object.values(d.connections)) {
      const aIn = ownedPanels.has(c.a.panelId);
      const bIn = ownedPanels.has(c.b.panelId);
      const aMech = attachedMechPanels.has(c.a.panelId);
      const bMech = attachedMechPanels.has(c.b.panelId);
      if (aIn && bIn) ownedConns.add(c.id);
      else if (aMech && bMech) continue;
      else if (aIn !== bIn) crossConns.push(c.id);
    }
    const unrelatedPanels = d.order.filter((id) => d.panels[id] && !ownedPanels.has(id) && !attachedMechPanels.has(id));
    const unrelatedTrays = Object.keys(d.trays ?? {});
    const unmapped: ScopeIssue[] = [];
    const manualKeys = Object.entries(d.placements ?? {}).filter(([, pl]) => pl?.manual).map(([k]) => k);
    if (manualKeys.length) unmapped.push({ reason: 'dl.block.manualPlacement', affected: manualKeys });
    const qtySet = new Set<number>();
    for (const id of ownedPanels) qtySet.add(d.pieces[id]?.quantity ?? 1);
    if (qtySet.size > 1) unmapped.push({ reason: 'dl.block.quantities', affected: [...ownedPanels] });
    if (crossConns.length) unmapped.push({ reason: 'dl.block.extraBoards', affected: crossConns });
    const badContents = (d.contents ?? []).filter((ct) => !ownedPanels.has(ct.baseId)).map((ct) => ct.id);
    if (badContents.length) unmapped.push({ reason: 'dl.block.extraBoards', affected: badContents });
    const canReplaceInPlace = unrelatedPanels.length === 0 && unrelatedTrays.length === 0 && unmapped.length === 0;
    return {
      trayId: fb.baseId,
      freehand: fb,
      ownedTrays,
      ownedPanels,
      ownedConns,
      attachedMotions,
      attachedMechPanels,
      unrelatedPanels,
      unrelatedTrays,
      unmapped,
      canReplaceInPlace,
    };
  }

  const ownedTrays = new Set<string>([tid]);
  for (const t of Object.values(d.trays ?? {})) {
    if (t.lidOf === tid || t.shellOf === tid) ownedTrays.add(t.id);
  }

  const ownedPanels = new Set<string>();
  const addPanel = (id: string | undefined) => {
    if (id && d.panels[id]) ownedPanels.add(id);
  };

  for (const ot of ownedTrays) {
    const tr = d.trays[ot];
    if (!tr) continue;
    addPanel(tr.baseId);
    for (const r of trayRing(d, tr)) addPanel(r.wall);
    const topLid = topLidId(tr);
    if (topLid) addPanel(topLid);
  }

  // Explicitly linked lid parts and dividers belonging to this box
  const lid = boxLid(d, tid);
  if ('lid' in lid) addPanel(lid.lid);
  if ('top' in lid) addPanel(lid.top);
  if ('flap' in lid) addPanel(lid.flap);
  if ('second' in lid) addPanel(lid.second);

  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    if (p.lidOf?.tray === tid || p.pinLid?.tray === tid || p.followLid?.tray === tid || p.topRing?.tray === tid) addPanel(id);
    if (p.knuckle && d.panels[p.knuckle.lid]?.pinLid?.tray === tid) addPanel(id);
    if (p.disc && ownedTrays.has(p.disc.lid)) addPanel(id);
  }

  const mainBase = d.trays[tid].baseId;
  if (mainBase) for (const divId of dividersOn(d, mainBase)) addPanel(divId);

  const wallSet = new Set(ownedPanels);
  for (const a of archLids(d)) {
    const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === a.lid);
    if (c && wallSet.has(c.a.panelId)) {
      addPanel(a.lid);
      addPanel(a.flap);
    }
  }

  // Include template-owned or closure/lid-chain children only; never absorb arbitrary hand-grown walls/boards
  const fresh = freshTemplate(d);
  const lidSeeds = new Set<string>();
  if ('lid' in lid) lidSeeds.add(lid.lid);
  if ('top' in lid) lidSeeds.add(lid.top);
  if ('second' in lid && lid.second) lidSeeds.add(lid.second);
  const topTid = topLidId(d.trays[tid]);
  if (topTid) lidSeeds.add(topTid);

  let grew = true;
  while (grew) {
    grew = false;
    for (const c of Object.values(d.connections)) {
      if (!c.grown || !ownedPanels.has(c.a.panelId) || ownedPanels.has(c.b.panelId)) continue;
      const cid = c.b.panelId;
      const cp = d.panels[cid];
      if (!cp) continue;
      const isTemplatePart = !!fresh?.panels[cid];
      const isTrayOwned = !!c.trayId && ownedTrays.has(c.trayId);
      const isClosureOrLidChain =
        c.kind === 'closure' ||
        !!cp.followLid ||
        (lidSeeds.has(c.a.panelId) && (c.kind === 'fold' || !!sealOf(d, cid)));
      if (isTemplatePart || isTrayOwned || isClosureOrLidChain) {
        ownedPanels.add(cid);
        if (isClosureOrLidChain) lidSeeds.add(cid);
        grew = true;
      }
    }
  }

  // Placed template parts on an owned lid (e.g. plug/brim/handle)
  if (fresh) {
    for (const id of d.order) {
      const p = d.panels[id];
      if (p?.place?.host && ownedPanels.has(p.place.host) && fresh.panels[id]) ownedPanels.add(id);
    }
  }

  const { attachedMotions, attachedMechPanels } = classifyAttachedMechanisms(d, ownedPanels, ownedTrays);

  const ownedConns = new Set<string>();
  const crossConns: string[] = [];
  for (const c of Object.values(d.connections)) {
    const aIn = ownedPanels.has(c.a.panelId);
    const bIn = ownedPanels.has(c.b.panelId);
    const aMech = attachedMechPanels.has(c.a.panelId);
    const bMech = attachedMechPanels.has(c.b.panelId);
    if (aIn && bIn) ownedConns.add(c.id);
    else if (aMech && bMech) continue;
    else if (aIn !== bIn) crossConns.push(c.id);
  }

  const unrelatedPanels = d.order.filter((id) => d.panels[id] && !ownedPanels.has(id) && !attachedMechPanels.has(id));
  const unrelatedTrays = Object.keys(d.trays ?? {}).filter((id) => !ownedTrays.has(id));
  const unmapped: ScopeIssue[] = [];

  const manualKeys = Object.entries(d.placements ?? {})
    .filter(([, pl]) => pl?.manual)
    .map(([k]) => k);
  if (manualKeys.length) unmapped.push({ reason: 'dl.block.manualPlacement', affected: manualKeys });

  const open = openBases(d);
  const qtySet = new Set<number>();
  for (const id of ownedPanels) {
    if (open.has(id)) continue;
    qtySet.add(d.pieces[id]?.quantity ?? 1);
  }
  if (qtySet.size > 1) unmapped.push({ reason: 'dl.block.quantities', affected: [...ownedPanels] });

  if (crossConns.length) unmapped.push({ reason: 'dl.block.extraBoards', affected: crossConns });

  const badContents = (d.contents ?? []).filter((ct) => !ownedPanels.has(ct.baseId)).map((ct) => ct.id);
  if (badContents.length) unmapped.push({ reason: 'dl.block.extraBoards', affected: badContents });

  const canReplaceInPlace = unrelatedPanels.length === 0 && unrelatedTrays.length === 0 && unmapped.length === 0;
  return {
    trayId: tid,
    ownedTrays,
    ownedPanels,
    ownedConns,
    attachedMotions,
    attachedMechPanels,
    unrelatedPanels,
    unrelatedTrays,
    unmapped,
    canReplaceInPlace,
  };
}
