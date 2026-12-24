// Waffle commands shared by the rail, the card and the keyboard (WAFFLE_MODE.md §5).
import { selectedShapeIds, shapeSel, useStore } from '../../store/store';
import { featureState, shown } from '../../easy/features';
import type { Design, V3 } from '../../model/types';
import { JOB_KEYS } from '../../ui/jobs';
import { dropOffset } from '../workplane';
import { outcomeOf, outcomeUi } from '../outcomes';

import { combineAs, deleteShapes, duplicateShapes, groupShapes, hullShapes, intersectShapes, moveShapes, parentOf, setHole, ungroupShape } from '../ops';
import { turnQuarter } from '../arrange';
import { copyStep, repeatStep } from '../repeat';

const st = () => useStore.getState();


/** Shapes the selection can group: two or more with the same parent. */
export function canGroup(d: Design, ids: string[]): boolean {
  const sc = d.sculpt;
  if (!sc || ids.length < 2) return false;
  const p = parentOf(sc, ids[0]);
  return ids.every((id) => sc.shapes[id] && parentOf(sc, id) === p);
}
export function canUngroup(d: Design, ids: string[]): boolean {
  return ids.length === 1 && d.sculpt?.shapes[ids[0]]?.kind === 'group';
}

export function groupSelected() {
  const ids = selectedShapeIds(st().selection);
  if (!canGroup(st().design, ids)) return;
  let g: string | null = null;
  st().apply((d) => void (g = groupShapes(d as Design, ids)));
  if (g) st().select(shapeSel([g]));
}
/** Wrap the selected shapes in their hull (milestone 121). */
export function hullSelected() {
  const ids = selectedShapeIds(st().selection);
  if (!canGroup(st().design, ids) || ids.some((id) => st().design.sculpt?.shapes[id]?.hole)) return;
  let g: string | null = null;
  st().apply((d) => void (g = hullShapes(d as Design, ids)));
  if (g) st().select(shapeSel([g]));
}
/** Keep only where the selected shapes overlap (Phase C boolean intersection). */
export function intersectSelected() {
  const ids = selectedShapeIds(st().selection);
  if (!canGroup(st().design, ids) || ids.some((id) => st().design.sculpt?.shapes[id]?.hole)) return;
  let g: string | null = null;
  st().setSculpt({ previewHole: null });
  st().apply((d) => void (g = intersectShapes(d as Design, ids)));
  if (g) st().select(shapeSel([g]));
}
export function ungroupSelected() {
  const ids = selectedShapeIds(st().selection);
  if (!canUngroup(st().design, ids)) return;
  let kids: string[] = [];
  st().apply((d) => void (kids = ungroupShape(d as Design, ids[0])));
  st().select(shapeSel(kids));
}
/**
 * The pick of a second shape (SHAPES_STUDIO_PLAN.md P2), while it still holds: its shape is the one selected and the
 * Shape stage's Select tool is on. Any other selection or tool ends it.
 */
export function activePartner(s: { sculpt: { partner?: { from: string; mode: 'select' | 'cut' } | null; stage: string }; selection: ReturnType<typeof st>['selection']; tool: string }) {
  const p = s.sculpt.partner;
  if (!p || s.sculpt.stage !== 'shape' || s.tool !== 'select') return null;
  const ids = selectedShapeIds(s.selection);
  return ids.length === 1 && ids[0] === p.from ? p : null;
}
/** Start picking a second shape for the selected one: `select` adds it, `cut` cuts the selected hole out of it. */
export function startPartner(mode: 'select' | 'cut') {
  const ids = selectedShapeIds(st().selection);
  if (ids.length !== 1) return;
  if (st().tool !== 'select') st().setTool('select');
  st().setSculpt({ partner: { from: ids[0], mode }, faceMode: false, facePick: null });
}
export const stopPartner = () => st().setSculpt({ partner: null, previewHole: null });
/** A shape clicked while picking: true when the click was taken by the pick. */
export function pickPartner(id: string): boolean {
  const s = st();
  const p = activePartner(s);
  if (!p) return false;
  if (id === p.from) return true;
  s.setSculpt({ partner: null });
  if (p.mode === 'select') {
    s.select(shapeSel([p.from, id]));
    return true;
  }
  let g: string | null = null;
  s.apply((d) => void (g = combineAs(d as Design, [id], [p.from])));
  s.select(shapeSel(g ? [g] : [p.from, id]));
  return true;
}
/** Combine the selection as asked: these solids, these holes (P3). */
export function combineSelectedAs(solids: string[], holes: string[]) {
  let g: string | null = null;
  st().setSculpt({ previewHole: null });
  st().apply((d) => void (g = combineAs(d as Design, solids, holes)));
  if (g) st().select(shapeSel([g]));
}

/** H: in shapes placement always toggles next shape's Solid/Hole; with selection toggles selection; with none opens Shapes + Hole. */
export function toggleHole() {
  const s = st();
  if (s.tool === 'shapes') {
    s.setSculpt({ nextHole: !s.sculpt.nextHole });
    return;
  }
  const ids = selectedShapeIds(s.selection);
  if (ids.length) {
    s.apply((d) => setHole(d as Design, ids));
    return;
  }
  s.setTool('shapes');
  s.setSculpt({ nextHole: true });
}
export function duplicateSelected() {
  const ids = selectedShapeIds(st().selection);
  if (!ids.length) return;
  const cp = st().sculpt.copied;
  // the copies just made, still held: once more what was done to them (a copy not changed yet has nothing to repeat, and
  // another one just there would only be hidden)
  const again = !!cp && cp.step.to.length === ids.length && cp.step.to.every((x) => ids.includes(x));
  const from = again ? cp.step.to : ids;
  let out: string[] = [];
  st().apply((dd) => {
    const d = dd as Design;
    out = again ? repeatStep(d, cp.step, !!st().viewPrefs.smartGroupResize) : duplicateShapes(d, ids, [0, 0, 0]);
    // a copy is made to be moved, its lock is the first one's
    for (const id of out) delete d.sculpt!.shapes[id].locked;
  });
  if (!out.length) return;
  st().select(shapeSel(out));
  holdCopies(from, out, again);
}
/** The copies just made (also by an Alt-drag), so that duplicating again repeats what is done to them. */
export function holdCopies(from: string[], to: string[], again = false) {
  const sc = st().design.sculpt;
  const step = sc && copyStep(sc, from, to);
  st().setSculpt({ copied: step ? { step, was: to.map((id) => sc.shapes[id]), ...(again ? { again: true as const } : {}) } : null });
}
/** What the stage's hint says of the copies held: just made (`new`), or changed so that the next duplicate repeats it (`ready`). */
export function copyState(s: ReturnType<typeof st>): 'new' | 'ready' | null {
  const cp = s.sculpt.copied, sc = s.design.sculpt;
  if (!cp || !sc || s.sculpt.stage !== 'shape' || !cp.step.to.every((id) => sc.shapes[id])) return null;
  return cp.again || cp.step.to.some((id, i) => sc.shapes[id] !== cp.was[i]) ? 'ready' : 'new';
}
export function deleteSelected() {
  const ids = selectedShapeIds(st().selection);
  if (ids.length) st().apply((d) => deleteShapes(d as Design, ids));
}
/** A nudge as part of a held key: one transaction, committed when the key comes up. */
let held: { ids: string; off: V3 } | null = null;
function nudgeHeld(ids: string[], dx: number, dz: number) {
  const key = ids.join(',');
  if (!held || held.ids !== key) {
    if (st().txnBase) st().commit();
    held = { ids: key, off: [0, 0, 0] };
    const up = () => {
      window.removeEventListener('keyup', up);
      held = null;
      st().commit();
    };
    window.addEventListener('keyup', up);
  }
  // along the workplane's own axes when there is one
  const w = st().sculpt.work;
  const [u, v] = w ? planeAxes(w.n) : [[1, 0, 0] as V3, [0, 0, 1] as V3];
  held.off = [held.off[0] + u[0] * dx + v[0] * dz, held.off[1] + u[1] * dx + v[1] * dz, held.off[2] + u[2] * dx + v[2] * dz];
  const off = held.off;
  st().preview((d) => moveShapes(d as Design, ids, off));
}
/** Two axes in a plane with normal n: x as near the world's x as it can be. */
export function planeAxes(n: V3): [V3, V3] {
  const ref: V3 = Math.abs(n[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0];
  const d0 = ref[0] * n[0] + ref[1] * n[1] + ref[2] * n[2];
  let u: V3 = [ref[0] - n[0] * d0, ref[1] - n[1] * d0, ref[2] - n[2] * d0];
  const l = Math.hypot(...u) || 1;
  u = [u[0] / l, u[1] / l, u[2] / l];
  const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return [u, [-v[0], -v[1], -v[2]]];
}
/** Drop the selection onto the workplane (the floor when there is none). */
export function dropSelected() {
  const ids = selectedShapeIds(st().selection);
  const w = st().sculpt.work ?? { o: [0, 0, 0] as V3, n: [0, 1, 0] as V3 };
  const off = dropOffset(st().design, ids, w);
  if (off) st().apply((d) => moveShapes(d as Design, ids, off));
}

export function nudgeSelected(dx: number, dz: number, dy = 0) {
  const ids = selectedShapeIds(st().selection);
  if (ids.length) st().apply((d) => moveShapes(d as Design, ids, [dx, dy, dz]));
}

/** The magnet (SHAPES_STUDIO_PLAN.md P7): new shapes land on whatever face they are put on, turned to it. */
export function toggleMagnet() {
  st().setSculpt({ magnet: !st().sculpt.magnet });
}

export function toggleAlignMode() {
  const ids = selectedShapeIds(st().selection);
  const next = ids.length >= 2 ? !st().sculpt.alignMode : false;
  st().setSculpt({ alignMode: next, carrying: false, alignFaces: null, ...(next ? { faceMode: false, facePick: null } : {}) });
}

export function toggleAlignFaces() {
  if (selectedShapeIds(st().selection).length === 0) return;
  const cur = st().sculpt.alignFaces;
  st().setSculpt({ alignFaces: cur ? null : {}, alignMode: false, carrying: false, ...(!cur ? { faceMode: false, facePick: null } : {}) });
}

export function toggleCarry() {
  const ids = selectedShapeIds(st().selection);
  const next = ids.length >= 1 ? !st().sculpt.carrying : false;
  st().setSculpt({ carrying: next, alignMode: false, alignFaces: null, ...(next ? { faceMode: false, facePick: null } : {}) });
}

export function toggleLocalAxes() {
  st().setSculpt({ localAxes: !st().sculpt.localAxes });
}

export function toggleSculptOrtho() {
  st().setSculpt({ ortho: !st().sculpt.ortho });
}

export function toggleSeeThrough() {
  st().setPrefs({ seeThrough: !st().viewPrefs.seeThrough });
}

export function lookAtWorkplane() {
  st().setSculpt({ lookPlane: (st().sculpt.lookPlane ?? 0) + 1 });
}

export function startSplit(id?: string) {
  const target = id ?? selectedShapeIds(st().selection)[0];
  if (!target || st().design.sculpt?.shapes[target]?.locked) return;
  st().setSculpt({ split: { id: target, axis: 'x', offset: 0, gap: 0 }, pattern: null, alignMode: false, carrying: false, alignFaces: null, faceMode: false, facePick: null });
}

export function startPattern(ids?: string[]) {
  const list = (ids ?? selectedShapeIds(st().selection)).filter((x) => st().design.sculpt?.shapes[x]);
  if (!list.length) return;
  st().setSculpt({ pattern: { ids: list, spec: { kind: 'linear', count: 3, axis: 0, spacing: 50 } }, split: null, alignMode: false, carrying: false, alignFaces: null, faceMode: false, facePick: null });
}

/** Leave the group being worked inside, the group selected: the card and the gizmo show it, not the member last picked (exploratory test report, finding 10). */
export function leaveGroup() {
  const g = st().sculpt.focus;
  st().setSculpt({ focus: null });
  if (g && st().design.sculpt?.shapes[g]) st().select(shapeSel([g]));
}

/** Select every shape at this level: the top level, or the members of the group being worked inside. */
export function selectAllShapes() {
  const sc = st().design.sculpt;
  const f = st().sculpt.focus;
  const ids = (f ? sc?.shapes[f]?.children : sc?.order) ?? [];
  if (ids.length) st().select(shapeSel(ids));
}

/** The waffle design's keys (they belong to the design type: no clash with the box rail's). Returns true when handled. */
export function sculptKey(e: KeyboardEvent): boolean {
  const s = st();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === 'g' && s.sculpt.stage === 'shape') {
    e.preventDefault();
    if (e.shiftKey) ungroupSelected();
    else groupSelected();
    return true;
  }
  if (mod && key === 'd' && s.sculpt.stage === 'shape') {
    e.preventDefault();
    duplicateSelected();
    return true;
  }
  // every shape, not the page's text (exploratory test report, 24)
  if (mod && key === 'a' && s.sculpt.stage === 'shape') {
    e.preventDefault();
    selectAllShapes();
    return true;
  }
  if (mod) return false;
  // the sketch tool: Enter opens the sketch view on its plane (milestone 57)
  if (e.key === 'Enter' && s.tool === 'sketch' && !s.pending && s.sculpt.stage === 'shape') {
    e.preventDefault();
    s.openSketch(null);
    return true;
  }
  // stage 2: an outcome's own selection (not a shape) is deleted by the outcome
  const made = outcomeOf(s.design);
  const onDelete = s.sculpt.stage === 'make' && made ? outcomeUi(made)?.onDelete : undefined;
  if ((e.key === 'Delete' || e.key === 'Backspace') && onDelete && s.selection?.kind !== 'shape') {
    e.preventDefault();
    onDelete();
    return true;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    if (s.selection?.kind === 'shape') deleteSelected();
    return true;
  }
  if (e.key === 'Escape') {
    if (s.txnBase || s.pending) return true;
    if (s.tool === 'ruler' && s.ruler.draft3d) {
      s.setRulerDraft3D(null);
      return true;
    }
    if (s.sculpt.makeChooserOpen) {
      const ret = s.sculpt.returnSelection;
      s.setSculpt({ makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      if (ret !== undefined && ret !== null) s.select(ret);
      return true;
    }
    if (s.sculpt.picking || s.sculpt.protractor) {
      s.setSculpt({ picking: false, protractor: null });
      return true;
    }
    if (s.sculpt.facePick) {
      s.setSculpt({ facePick: null });
      return true;
    }
    if (s.sculpt.faceMode) {
      s.setSculpt({ faceMode: false, facePick: null });
      return true;
    }
    if (s.sculpt.split || s.sculpt.pattern) {
      s.setSculpt({ split: null, pattern: null });
      return true;
    }
    if (s.sculpt.carrying || s.sculpt.alignFaces || s.sculpt.alignMode) {
      s.setSculpt({ carrying: false, alignFaces: null, alignMode: false });
      return true;
    }
    if (activePartner(s)) return void stopPartner(), true;
    if (s.steps !== null) return void useStore.setState({ steps: null }), true;
    if (s.tool !== 'select') s.setTool('select');
    else if (s.selection) s.select(null);
    else if (s.sculpt.focus) leaveGroup();
    return true;
  }
  if (e.key.startsWith('Arrow') && s.selection?.kind === 'shape') {
    // 1 mm, Shift 5 mm; a key held down is one undo step (milestone 121)
    const step = e.shiftKey ? 5 : 1;
    nudgeHeld(s.selection.ids, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
    e.preventDefault();
    return true;
  }
  // milestone 132: E edits a group in place, P measures the angle between two faces
  if (!mod && key === 'e' && s.sculpt.stage === 'shape' && s.selection?.kind === 'shape' && s.selection.ids.length === 1 && s.design.sculpt?.shapes[s.selection.id]?.kind === 'group') {
    s.setSculpt({ focus: s.selection.id });
    s.select(null);
    return true;
  }
  // Sketch, Radius and the protractor are Workshop's (ONE_FRAME_PLAN.md U5)
  const tools = featureState('sculpt.tools') === 'show';
  const hasSel = selectedShapeIds(s.selection).length > 0;
  if (!mod && key === 'p' && s.sculpt.stage === 'shape' && tools && hasSel) {
    s.setSculpt({ protractor: s.sculpt.protractor ? null : {} });
    return true;
  }
  // the workplane (milestone 121): W picks a face, Shift+W looks straight at it, D drops the selection onto it
  if (!mod && key === 'w' && s.sculpt.stage === 'shape' && hasSel) {
    if (e.shiftKey) lookAtWorkplane();
    else s.setSculpt({ picking: !s.sculpt.picking });
    return true;
  }
  if (!mod && key === 'd' && s.selection?.kind === 'shape') {
    dropSelected();
    return true;
  }
  if (e.altKey || e.key.length !== 1) return false;
  if (key === 'o') {
    toggleSculptOrtho();
    return true;
  }
  if (key === 'i') {
    s.setTool(s.tool === 'ruler' ? 'select' : 'ruler');
    return true;
  }
  if (s.sculpt.stage !== 'shape') return false;
  if (key === 'r' && s.sculpt.stage === 'shape' && hasSel) {
    const ids = selectedShapeIds(s.selection);
    const deg = e.shiftKey ? -45 : 45;
    s.apply((dd) => turnQuarter(dd as Design, ids, 1, deg, { local: !s.sculpt.rotateWorld }));
    return true;
  }
  if (key === 't') {
    toggleSeeThrough();
    return true;
  }
  if (key === 'l' && selectedShapeIds(s.selection).length >= 2) {
    toggleAlignMode();
    return true;
  }
  if (key === 'c' && selectedShapeIds(s.selection).length >= 1) {
    toggleCarry();
    return true;
  }
  if (key === 'j') {
    toggleLocalAxes();
    return true;
  }
  const keys: Record<string, 'select' | 'shapes' | 'sketch' | 'radius'> = { v: 'select', s: 'shapes', k: 'sketch', f: 'radius' };
  if (keys[key] && (tools || key === 'v' || key === 's')) {
    if (key === 'f' && !hasSel) return false;
    if (s.view !== '3d' && key !== 'v') s.setView('3d');
    s.setTool(keys[key]);
    return true;
  }
  // 1, 2 and 3: Move, Turn and Size, as on boards
  if (hasSel && !s.txnBase && JOB_KEYS[key] && shown(featureState('stage.jobs'))) {
    s.setSculpt({ xform: JOB_KEYS[key] });
    return true;
  }
  if (key === 'h') {
    if (s.sculpt.makeChooserOpen) s.setSculpt({ makeChooserOpen: false, pendingDestination: null });
    toggleHole();
    return true;
  }
  if (key === 'm' && (s.tool === 'shapes' || hasSel)) {
    toggleMagnet();
    return true;
  }
  return false;
}

/** Handlers the sketch view registers for its keys (milestones 58–59). */
export const sketchHandlers: { key?: (e: KeyboardEvent) => boolean; keys?: (e: KeyboardEvent) => boolean; duplicate?: () => void } = {};

/** Keys in the sketch view: the view registers its handlers (they load with it); Esc works before they have. */
export function sketchKey(e: KeyboardEvent): boolean {
  if (sketchHandlers.key?.(e)) return true;
  if (sketchHandlers.keys?.(e)) return true;
  const s = st();
  const k = s.sketch;
  if (!k || e.ctrlKey || e.metaKey || e.key !== 'Escape') return false;
  e.preventDefault();
  if (k.tool !== 'select') s.setSketch({ tool: 'select' });
  else s.setSketch({ sel: { pts: [], segs: [] } });
  return true;
}
