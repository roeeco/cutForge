// Human-readable Undo / Redo step descriptions (Phase D).
import { translate, type Lang, type MsgKey } from '../i18n';
import type { Design } from '../model/types';

/** Infer a short human-readable description for a design change. */
export function describeEdit(before: Design, after: Design, lang: Lang): string {
  if (before.material.id !== after.material.id || before.material.thickness !== after.material.thickness) {
    return translate(lang, 'hist.material');
  }
  if (before.name !== after.name) {
    return translate(lang, 'hist.rename');
  }

  // Shapes / Sculpture mode diff
  const bs = before.sculpt?.shapes;
  const as = after.sculpt?.shapes;
  if (bs || as) {
    const bShapes = bs ?? {};
    const aShapes = as ?? {};
    const bIds = Object.keys(bShapes);
    const aIds = Object.keys(aShapes);
    const added = aIds.filter((id) => !bShapes[id]);
    const removed = bIds.filter((id) => !aShapes[id]);

    if (added.length === 1) {
      const s = aShapes[added[0]];
      if (s.kind === 'group') {
        if (s.intersect) return translate(lang, 'hist.intersect');
        if (s.hull) return translate(lang, 'hist.hull');
        return translate(lang, 'hist.combine');
      }
      const kind = translate(lang, `sculpt.kind.${s.kind}` as MsgKey);
      return translate(lang, 'hist.addShape', { kind });
    }
    if (added.length > 1 && removed.length === 1 && bShapes[removed[0]]?.kind === 'group') {
      return translate(lang, 'hist.ungroup');
    }
    if (added.length > 1) {
      return translate(lang, 'hist.addShapes', { n: added.length });
    }
    if (removed.length > 0 && added.length === 0) {
      return translate(lang, 'hist.deleteShape');
    }
    for (const id of aIds) {
      const p = bShapes[id];
      const q = aShapes[id];
      if (!p || !q || p === q) continue;
      if (p.hole !== q.hole) return translate(lang, 'hist.hole');
      if (p.locked !== q.locked) return translate(lang, 'hist.lock');
      if (p.name !== q.name) return translate(lang, 'hist.renameShape');
      if (p.at[0] !== q.at[0] || p.at[1] !== q.at[1] || p.at[2] !== q.at[2]) {
        return translate(lang, 'hist.move');
      }
      if (p.q[0] !== q.q[0] || p.q[1] !== q.q[1] || p.q[2] !== q.q[2] || p.q[3] !== q.q[3]) {
        return translate(lang, 'hist.turn');
      }
      if (
        p.size !== q.size
        || p.stretch !== q.stretch
        || p.height !== q.height
        || p.top !== q.top
        || p.tube !== q.tube
        || p.n !== q.n
      ) {
        return translate(lang, 'hist.resize');
      }
      return translate(lang, 'hist.editShape');
    }
  }

  // Board / Tray / Mechanism mode diff
  const bPanels = Object.keys(before.panels);
  const aPanels = Object.keys(after.panels);
  if (aPanels.length > bPanels.length) return translate(lang, 'hist.addBoard');
  if (aPanels.length < bPanels.length) return translate(lang, 'hist.deleteBoard');
  if (before.connections !== after.connections) return translate(lang, 'hist.editJoint');
  for (const id of aPanels) {
    const bp = before.panels[id];
    const ap = after.panels[id];
    if (!bp || !ap || bp === ap) continue;
    if (bp.details !== ap.details) return translate(lang, 'hist.editDetail');
    return translate(lang, 'hist.editBoard');
  }
  return translate(lang, 'hist.edit');
}
