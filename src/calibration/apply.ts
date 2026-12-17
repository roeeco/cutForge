import { prepareExport, type KerfMode } from '../export/prepare';
import { dist } from '../geom/vec';
import { matIdOf, matOf, profileOf } from '../model/materials';
import { seamStillFits } from '../model/seams';
import { editMaterial, setMaterial, solve } from '../model/ops';
import type { Design, MaterialProfile } from '../model/types';
import { validate } from '../model/validate';
import { blocking } from '../easy/fix';
import { changeMaterial } from '../templates/registry';
import { mm } from './measure';

function slotWidths(d: Design) {
  return Object.values(d.connections).flatMap((c) => (c.geom?.holes ?? []).map(({ poly, panelId }) => {
    const width = Math.min(...poly.map((p, i) => dist(p, poly[(i + 1) % poly.length])));
    return { joint: c.id, kind: c.kind, panel: d.panels[panelId]?.name ?? panelId,
      width: mm(width) };
  }));
}

export function calibrationPreview(source: Design, target: string, profile: MaterialProfile, mode: KerfMode) {
  const bad = (reason: 'material' | 'features' | 'geometry') => ({ source, ok: false as const, reason });
  const prior = profileOf(source, target);
  if (prior.id !== target || prior.kind !== profile.kind) return bad('material');
  if (target !== profile.id && source.order.some((id) => matIdOf(source, id) === profile.id)) return bad('features');
  const copy = structuredClone(source);
  let result = copy;
  if (target === source.material.id) {
    for (const p of Object.values(copy.panels)) if (p.material === target) delete p.material;
    if (source.template) {
      const r = changeMaterial(copy, profile);
      if (r.lost.length || r.design.template?.id !== source.template.id ||
          JSON.stringify(r.design.template?.params) !== JSON.stringify(source.template.params) ||
          Object.keys(source.motions ?? {}).some((id) => !r.design.motions?.[id]) ||
          source.order.some((id) => {
            const a = source.panels[id], b = r.design.panels[id];
            return !!a && ((a.lines?.length ?? 0) > (b?.lines?.length ?? 0) ||
              (a.prints?.length ?? 0) > (b?.prints?.length ?? 0) || (a.cellGrid && !b?.cellGrid) || (a.mate && !b?.mate));
          })) return bad('features');
      result = r.design;
    } else setMaterial(copy, profile);
  } else {
    const ids = source.order.filter((id) => matIdOf(source, id) === target);
    if (!ids.length || (copy.material.id === profile.id && profile.id !== target)) return bad('material');
    copy.materials = { ...(copy.materials ?? {}), [profile.id]: profile };
    ids.forEach((id) => { copy.panels[id].material = profile.id; });
    if (profile.id !== target) delete copy.materials[target];
    // Keep the size intent handling used by the drawer for a board's own material.
    editMaterial(copy, profile.id, profile);
  }
  if (source.order.some((id) => matIdOf(source, id) !== target &&
      (!result.panels[id] || matOf(source, id).id !== matOf(result, id).id))) return bad('features');
  solve(result);
  if (Object.values(source.connections).some((joint) => seamStillFits(source, joint) &&
    (!result.connections[joint.id] || !seamStillFits(result, result.connections[joint.id])) && !source.template)) return bad('geometry');
  const beforeIssues = validate(source);
  const issues = validate(result);
  const priorBlocks = new Set(beforeIssues.filter(blocking).map((i) => JSON.stringify(i)));
  const before = prepareExport(source, mode);
  const after = prepareExport(result, mode);
  const beforeSlots = slotWidths(source), afterSlots = slotWidths(result);
  return {
    source, result, ok: !after.errors.length && !issues.some((i) => blocking(i) && !priorBlocks.has(JSON.stringify(i))),
    reason: 'geometry' as const, prior, profile, beforeSlots, afterSlots, issues,
    beforeSheets: before.sheets.length, afterSheets: after.sheets.length,
    joints: [...new Set(Object.values(result.connections)
      .filter((c) => [c.a.panelId, c.b.panelId].some((id) => matIdOf(result, id) === profile.id)).map((c) => c.kind))],
    motions: Object.values(result.motions ?? {}).map((m) => {
      const before = source.motions?.[m.id];
      const limits = 'travel' in m ? m.travel : m.limits;
      return { id: m.id, name: result.panels[m.moverId]?.name ?? m.id, limits, before: before && ('travel' in before ? before.travel : before.limits) };
    }),
  };
}
