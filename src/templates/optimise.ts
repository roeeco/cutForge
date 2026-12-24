// *Optimise* (OPTIMISE_PLAN.md §3): a second dieline for a card or corrugated design. The design is what the student
// built; the dieline worked out here is another way to cut the same box, and only ever a result. Nothing here writes to
// the design it is given: the box is made afresh in the form asked for, at the same inside sizes and in the same place,
// the student's shapes are put on it where they were, and it is checked. What is cut is asked of `cutDesign`.
//
// The first form is the strip (FEFCO 0200): the four walls in a row, one glue flap, and a bottom of four flaps. A design
// that has anything the strip cannot carry is refused with the reason, never cut without it: what may be on a board is
// listed (`KNOWN`), so a kind of board feature added later is refused until it is carried here too.
import type { Design, Detail, DielineChoice, DielineForm, Panel, SketchPt, V3 } from '../model/types';
import type { MsgKey } from '../i18n';
import type { Params } from './types';
import { settleEdit } from '../easy/prepareEdit';
import { NOTE_KEYS } from '../easy/notes';
import { foldIssues } from '../model/foldChecks';
import { matDir, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { validate } from '../model/validate';
import { boxSize } from '../model/boxSize';
import { prepareExport } from '../export/prepare';
import { v3dot, v3len, v3sub } from '../geom/v3';
import { defaults, templateById } from './registry';
import { scopeBox } from './layoutScope';
import { mainTray } from './structures/box';
import { measure, readBox, rolesOf, swapForDieline, type Measure } from './dielines';

export type Optimised =
  | {
      ok: true;
      form: DielineForm;
      /** The box as it is cut: a design of its own, with none of the first one's boards. */
      design: Design;
      now: Measure;
      next: Measure;
      /** Its boards and shapes by the design's own they stand for, (picking one on this dieline picks it in the design). */
      from: { boards: Map<string, string>; shapes: Map<string, string> };
      /** The design's bottom, which the flaps under the walls stand for. */
      base: string;
      /** Joints the student chose that this form makes otherwise (a locked corner that became a fold). */
      changed: number;
      /** Fewer flaps or parts than the design's own dieline: worth offering. */
      better: boolean;
    }
  | { ok: false; form: DielineForm; reason: MsgKey };

/** What a board may carry and be drawn again as part of the form; the rest (a rim folded over, a flap, a picture…) is refused. */
const KNOWN = new Set(['id', 'name', 'w', 'h', 'sketch', 'frame', 'details', 'drawn', 'customHeight', 'broken', 'ext', 'reach', 'material', 'src']);
/** Of a joint and of a tray, what says how the box is held together or cut apart, which the form does its own way; the rest (a rounded fold, a fold's own crease, a tray's top, hanger or tear strip) is of the box itself. */
const JOINT = new Set(['id', 'kind', 'a', 'b', 'grown', 'angle', 'dir', 'offset', 'fingers', 'tabs', 'flap', 'foldDir', 'pref', 'auto', 'geom', 'trayId', 'thin', 'flapOut', 'tabLen', 'lockDepth', 'hingeOf', 'cut', 'autoCut', 'split', 'seam', 'flapTaper', 'flapTaperB', 'flapInset', 'flapInsetB', 'why', 'picked', 'src']);
const TRAY = new Set(['id', 'baseId', 'height', 'wallKind', 'cornerKind', 'tabLen', 'flat', 'fixes', 'fixPlan', 'pin', 'closeAt', 'seamRun', 'curveKind', 'insideCorners', 'outsideCorners', 'slotCorners']);
const only = (x: object, known: Set<string>) => Object.entries(x).every(([k, v]) => known.has(k) || nothing(v));
const nothing = (v: unknown) => v === undefined || v === null || v === false || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Object.keys(v as object).length);

const area = (pts: SketchPt[]) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;

/** A plain rectangle with nothing on it but shapes. */
function plainBoard(d: Design, p: Panel): boolean {
  if (!only(p, KNOWN)) return false;
  if (p.material && p.material !== d.material.id) return false;
  const s = p.sketch;
  if (s.kind === 'wall') return nothing(s.corners) && nothing(s.inserts) && !s.match;
  return !s.round && !s.pts.some((q) => q.curve) && Math.abs(area(s.pts) - p.w * p.h) < 0.01 * p.w * p.h;
}

/** The strip's words: an open tube of the box's inside sizes on flaps. */
function stripParams(box: { w: number; d: number; h: number }, choice: DielineChoice): Params {
  const r = (x: number) => Math.round(x * 100) / 100;
  return { ...defaults(templateById('carton')!), top: 'open', bottom: choice.bottom === 'snap' ? 'snap' : 'rsc', width: r(box.w), depth: r(box.d), height: r(box.h), sizeAs: 'inside' };
}

/** A shape as a swap carries it: `x` moved to another board. */
const carried = (x: Detail) => `${x.id}-m`;

/** Every shape is where it was, the same way round and on the same face, to within the walls' thickness. */
function shapesKept(d: Design, next: Design, boards: Map<string, string>): Map<string, string> | null {
  const shapes = new Map<string, string>();
  let n = 0;
  for (const [to, from] of boards) {
    const P = d.panels[from], Q = next.panels[to];
    const mine = P.details.filter((x) => !x.id.startsWith('mot:'));
    n += mine.length;
    if (!mine.length) continue;
    // the same face up, or a word would be cut in mirror writing
    if (v3dot(matDir(P.frame), matDir(Q.frame)) < 0.9999 || v3dot(P.frame.u, Q.frame.u) < 0.9999 || v3dot(P.frame.v, Q.frame.v) < 0.9999) return null;
    const off = 2 * tOf(d, from) + 0.05;
    for (const x of mine) {
      const y = Q.details.find((q) => q.id.startsWith(carried(x)));
      if (!y || y.op !== x.op || Math.abs(y.w - x.w) > 0.01 || Math.abs(y.h - x.h) > 0.01 || (y.rot ?? 0) !== (x.rot ?? 0)) return null;
      if (v3len(v3sub(toWorld(P.frame, x.cx, x.cy), toWorld(Q.frame, y.cx, y.cy))) > off) return null;
      shapes.set(y.id, x.id);
    }
  }
  return shapes.size === n ? shapes : null;
}

/** Each wall stands where the design's own does (its middle, to within the walls' thickness; its foot is a little lower on flaps). */
function wallsStand(d: Design, next: Design, boards: Map<string, string>): boolean {
  for (const [to, from] of boards) {
    const P = d.panels[from], Q = next.panels[to];
    const t = tOf(d, from);
    const off: V3 = v3sub(toWorld(P.frame, P.w / 2, P.h / 2), toWorld(Q.frame, Q.w / 2, Q.h / 2));
    if (v3len(off) > 2 * t + 0.05 || Math.abs(P.w - Q.w) > 4 * t + 0.05 || Math.abs(P.h - Q.h) > 2 * t + 0.05) return false;
  }
  return true;
}

function work(d: Design, choice: DielineChoice): Optimised {
  const form = choice.form;
  const no = (reason: MsgKey): Optimised => ({ ok: false, form, reason });
  if (d.material.kind !== 'card' && d.material.kind !== 'corrugated') return no('opt.why.material');
  const scope = scopeBox(d);
  if (scope?.unrelatedTrays.length) return no('opt.why.otherBox');
  const box = scope && readBox(d);
  if (!scope || !box) return no('opt.why.notBox');
  if (box.opening !== 'open') return no('opt.why.lid');
  if (box.dividers?.length) return no('opt.why.dividers');
  if (box.openFront) return no('opt.why.walls');
  // (pieces placed by hand on the sheet are the first dieline's own: they say nothing about this one)
  if (scope.unrelatedPanels.length || scope.attachedMotions.length || scope.unmapped.some((x) => x.reason !== 'dl.block.manualPlacement')) return no('opt.why.boards');
  if (box.record.body === 'tube') return no('opt.why.already');
  const roles = rolesOf(d);
  if (![...scope.ownedPanels].every((id) => [...roles.values()].includes(id) && plainBoard(d, d.panels[id]))) return no('opt.why.walls');
  if (!Object.values(d.connections).every((c) => only(c, JOINT)) || !Object.values(d.trays).every((x) => only(x, TRAY)) || !nothing(d.closures)) return no('opt.why.walls');
  const base = roles.get('base');
  // (a box with no bottom would be given one)
  if (!base) return no('opt.why.notBox');
  if (d.panels[base].details.length) return no('opt.why.bottom');

  const swapped = swapForDieline(d, 'carton', stripParams(box, choice));
  if (!swapped || swapped.left.boards.length || swapped.left.shapes.length) return no('opt.why.boards');
  // (its own sizes are the design's: a size is applied to the design, and its dieline worked out from that)
  delete swapped.design.sizes;
  // its walls are called what the design calls them, on the sheet's labels and in a printed plan
  for (const [role, id] of rolesOf(swapped.design)) if (roles.has(role)) swapped.design.panels[id].name = d.panels[roles.get(role)!].name;
  const next = settleEdit(swapped.design, swapped.design, 'workshop').design;

  const boards = new Map<string, string>();
  for (const [role, id] of rolesOf(next)) if (role.startsWith('wall-') && roles.has(role)) boards.set(id, roles.get(role)!);
  const tray = mainTray(next);
  const inside = tray ? boxSize(next, tray, 'inside') : null;
  if (boards.size !== 4 || !inside || Math.abs(inside.w - box.w) > 0.1 || Math.abs(inside.d - box.d) > 0.1 || Math.abs(inside.h - box.h) > 0.1) return no('opt.why.walls');
  if (!wallsStand(d, next, boards)) return no('opt.why.walls');
  const shapes = shapesKept(d, next, boards);
  if (!shapes) return no('opt.why.shapes');
  // cut in two to fit the sheet, or too big for it even so
  const issues = validate(next).filter((x) => !NOTE_KEYS.has(x.key));
  const after = measure(next);
  if (after.pieces > 1 || issues.some((x) => x.key === 'val.tooBig' || x.key === 'val.tooBigGrain' || x.key === 'val.offSheet')) return no('opt.why.sheet');
  if (issues.length || foldIssues(next).some((x) => !NOTE_KEYS.has(x.key)) || prepareExport(next, 'compensated').errors.length) return no('opt.why.clash');

  const now = measure(d);
  return {
    ok: true,
    form,
    design: next,
    now,
    next: after,
    from: { boards, shapes },
    base,
    changed: Object.values(d.connections).filter((c) => c.picked && c.kind !== 'fold' && c.kind !== 'glue').length,
    better: after.pieces <= now.pieces && after.glue + after.tabs <= now.glue + now.tabs && (after.pieces < now.pieces || after.glue + after.tabs < now.glue + now.tabs),
  };
}

// worked out once for each design and choice: designs are never changed in place once the store has them
const done = new WeakMap<Design, Map<string, Optimised>>();

/** The design's optimised dieline in a form, or why it has none. The design is only read. */
export function optimise(d: Design, choice: DielineChoice = d.dieline ?? { form: 'strip', use: 'optimised' }): Optimised {
  const key = `${choice.form}/${choice.bottom ?? ''}`;
  const hit = done.get(d)?.get(key);
  if (hit) return hit;
  let out: Optimised;
  try {
    out = work(d, choice);
  } catch {
    out = { ok: false, form: choice.form, reason: 'opt.why.clash' };
  }
  if (Object.isFrozen(d)) {
    if (!done.has(d)) done.set(d, new Map());
    done.get(d)!.set(key, out);
  }
  return out;
}

/**
 * What is cut for a design: its optimised dieline where that is chosen and can hold the design as it is now, else the
 * design itself. Every sheet, file, plan and count of pieces asks this.
 */
export function cutDesign(d: Design): Design {
  if (d.dieline?.use !== 'optimised') return d;
  const o = optimise(d);
  return o.ok ? o.design : d;
}

/** The optimised dieline is chosen but cannot be used for the design as it is now: why. */
export function dielineFallback(d: Design): MsgKey | null {
  if (d.dieline?.use !== 'optimised') return null;
  const o = optimise(d);
  return o.ok ? null : o.reason;
}
