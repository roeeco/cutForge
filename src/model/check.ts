import { sketchOk } from '../sketch/cutforge';
// Structural check of a loaded design (BUGFIX_PLAN B3): project files and class
// submissions come from outside, so before `solve` sees one, every field the
// model reads is checked for its type, and every number for being finite and
// within a sane range. What is clearly safe to drop (a placement or a
// connection naming a board that is not there) is dropped; anything else
// throws, and the loader turns that into a "damaged file" error.
import type { Design } from './types';
import { CELL_CLIPS, CELL_OPS, CELL_SHAPES } from './cellGrid';
import { PART_KINDS } from './parts';
import { TRAY_BOTTOMS, TRAY_TOPS } from './types';

/** No coordinate or size in a design is anywhere near this (mm). */
export const COORD_LIMIT = 100_000;

export class DamagedError extends Error {}

const fail = (where: string, what: string): never => {
  throw new DamagedError(`${where}: ${what}`);
};

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Ids the model looks up in plain objects: never a name Object.prototype has. */
const badId = (k: unknown) => typeof k !== 'string' || !k.length || k === '__proto__' || k in Object.prototype;

function num(v: unknown, where: string, { min = -COORD_LIMIT, max = COORD_LIMIT } = {}): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(where, `not a number (${JSON.stringify(v)})`);
  if ((v as number) < min || (v as number) > max) fail(where, `out of range (${v})`);
  return v as number;
}
const optNum = (v: unknown, where: string, range?: { min?: number; max?: number }) => (v === undefined || v === null ? v : num(v, where, range));
const str = (v: unknown, where: string) => (typeof v === 'string' ? v : fail(where, 'not text'));
const oneOf = <T,>(v: unknown, all: readonly T[], where: string): T => (all.includes(v as T) ? (v as T) : fail(where, `unknown value ${JSON.stringify(v)}`));
const arr = (v: unknown, where: string): any[] => (Array.isArray(v) ? v : fail(where, 'not a list'));

const MATERIAL_KINDS = ['card', 'corrugated', 'plywood'] as const;
const CONNECTION_KINDS = ['finger', 'tabslot', 'slide', 'fold', 'glue', 'halflap', 'lean', 'key', 'closure', 'lock', 'gusset', 'laminate', 'pins', 'butt'] as const;
const PATTERNS = ['auto', 'smooth', 'score', 'perf', 'kiss', 'slits', 'wave', 'diamond'] as const;
const CURVE_KINDS = ['teeth', 'tabslot', 'none'] as const;
const SHAPES = ['rect', 'roundrect', 'circle', 'text', 'path', 'polygon'] as const;
const OPS = ['add', 'cut', 'engrave', 'score'] as const;
const TAB_LOCKS = ['flush', 'through', 'snap', 'bolt'] as const;
const FASTENERS = ['self', 'splitPin'] as const;
const FEATURE_KINDS = ['hole', 'slot', 'edge', 'face', 'gear'] as const;
const MATE_MODES = ['align', 'fixed', 'motion'] as const;
const MOTION_KINDS = ['spin', 'swing', 'slide', 'pinSlot'] as const;
const COUPLING_KINDS = ['spurGear', 'rackPinion', 'crownGear'] as const;
const HELPER_ROLES = ['snapPin', 'keeperWasher', 'hingePin', 'knuckle', 'railGuide', 'railCover', 'railStop', 'keeperBridge'] as const;

function featureRef(r: unknown, where: string) {
  if (!isObj(r)) fail(where, 'not a feature reference');
  const rf = r as Record<string, any>;
  const k = oneOf(rf.kind, FEATURE_KINDS, `${where}.kind`);
  str(rf.panelId, `${where}.panelId`);
  if (k === 'hole' || k === 'slot') str(rf.detailId, `${where}.detailId`);
  else if (k === 'edge') str(rf.edge, `${where}.edge`);
  else if (k === 'face') {
    if (rf.side !== 1 && rf.side !== -1) fail(`${where}.side`, 'not 1 or -1');
    if (rf.at !== undefined) point(rf.at, `${where}.at`);
  }
}

function point(p: unknown, where: string, limit = COORD_LIMIT) {
  if (!isObj(p)) fail(where, 'not a point');
  num((p as any).x, `${where}.x`, { min: -limit, max: limit });
  num((p as any).y, `${where}.y`, { min: -limit, max: limit });
}

function v3(v: unknown, where: string, unit = false) {
  const a = arr(v, where);
  if (a.length !== 3) fail(where, 'not a 3D vector');
  a.forEach((x, i) => num(x, `${where}[${i}]`));
  if (unit) {
    const l = Math.hypot(a[0], a[1], a[2]);
    if (Math.abs(l - 1) > 1e-3) fail(where, `not a unit vector (length ${l})`);
  }
}

function material(m: unknown, where: string) {
  if (!isObj(m)) fail(where, 'not a material');
  const p = m as Record<string, any>;
  str(p.id, `${where}.id`);
  oneOf(p.kind, MATERIAL_KINDS, `${where}.kind`);
  if (typeof p.nameKey !== 'string') p.nameKey = String(p.id);
  num(p.thickness, `${where}.thickness`, { min: 0.05, max: 100 });
  num(p.kerf, `${where}.kerf`, { min: 0, max: 10 });
  if (p.setup !== undefined && (typeof p.setup !== 'string' || p.setup.length > 80)) fail(`${where}.setup`, 'invalid setup label');
  num(p.clearance, `${where}.clearance`, { min: -10, max: 10 });
  num(p.foldAllowance, `${where}.foldAllowance`, { min: 0, max: 100 });
  num(p.sheetW, `${where}.sheetW`, { min: 1, max: COORD_LIMIT });
  num(p.sheetH, `${where}.sheetH`, { min: 1, max: COORD_LIMIT });
  oneOf(p.grain, ['x', 'y', 'none'] as const, `${where}.grain`);
  if (p.density !== undefined) num(p.density, `${where}.density`, { min: 0.01, max: 30 });
  if (p.bend !== undefined) {
    if (!isObj(p.bend)) fail(`${where}.bend`, 'not bend limits');
    for (const k of ['smoothR', 'patternR', 'pitch', 'k'] as const) num(p.bend[k], `${where}.bend.${k}`, { min: 0, max: COORD_LIMIT });
  }
}

function detail(dt: unknown, where: string) {
  if (!isObj(dt)) fail(where, 'not a shape');
  const x = dt as Record<string, any>;
  if (badId(x.id)) fail(`${where}.id`, 'bad id');
  oneOf(x.shape, SHAPES, `${where}.shape`);
  oneOf(x.op, OPS, `${where}.op`);
  // milestone 104: a shape's editable outline graph; a damaged one is dropped (its flattened outline stays)
  if (x.sketch !== undefined && !sketchOk(x.sketch)) delete x.sketch;
  if (x.sketched !== undefined && x.sketched !== true) delete x.sketched;
  num(x.cx, `${where}.cx`);
  num(x.cy, `${where}.cy`);
  num(x.w, `${where}.w`, { min: 0 });
  num(x.h, `${where}.h`, { min: 0 });
  optNum(x.r, `${where}.r`, { min: 0 });
  optNum(x.rot, `${where}.rot`);
  if (x.text !== undefined) {
    if (!isObj(x.text)) fail(`${where}.text`, 'not text');
    str(x.text.value, `${where}.text.value`);
    str(x.text.font, `${where}.text.font`);
    num(x.text.size, `${where}.text.size`, { min: 0 });
  }
  if (x.shape === 'text' && !x.text) fail(`${where}.text`, 'missing');
  if (x.path !== undefined) {
    if (!isObj(x.path)) fail(`${where}.path`, 'not a path');
    // a unit box (-0.5..0.5), a little room for imported paths
    arr(x.path.polys, `${where}.path.polys`).forEach((poly, i) => arr(poly, `${where}.path.polys[${i}]`).forEach((q, j) => point(q, `${where}.path.polys[${i}][${j}]`, 10)));
  }
  if ((x.shape === 'path' || x.shape === 'polygon') && !x.path) fail(`${where}.path`, 'missing');
  if (x.regular !== undefined && x.regular !== null) {
    if (!isObj(x.regular)) fail(`${where}.regular`, 'not an object');
    num(x.regular.n, `${where}.regular.n`, { min: 3, max: 1000 });
  }
  // milestone 183: a part's sizes; a damaged one is dropped (its drawn outline stays, a plain shape)
  if (x.part !== undefined && !(isObj(x.part) && (PART_KINDS as string[]).includes(x.part.kind) && isObj(x.part.p) && Object.values(x.part.p).every((v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length < 40)))) delete x.part;
  if (x.labelOf !== undefined && typeof x.labelOf !== 'string') delete x.labelOf;
  // the boards a through-cut leaves whole: a damaged list is dropped, the cut kept
  if (x.spare !== undefined && !(x.through === true && Array.isArray(x.spare) && x.spare.length > 0 && x.spare.every((id: unknown) => typeof id === 'string' && id.length < 200))) delete x.spare;
  if (x.array !== undefined && x.array !== null) {
    if (!isObj(x.array)) fail(`${where}.array`, 'not an array setting');
    const a = x.array;
    num(a.nx, `${where}.array.nx`, { min: 1, max: 1000 });
    num(a.ny, `${where}.array.ny`, { min: 1, max: 1000 });
    if (a.nx * a.ny > 10_000) fail(`${where}.array`, 'too many copies');
    num(a.dx, `${where}.array.dx`);
    num(a.dy, `${where}.array.dy`);
  }
}

function sketch(s: unknown, where: string) {
  if (!isObj(s)) fail(where, 'not a sketch');
  const k = s as Record<string, any>;
  if (k.kind === 'poly') {
    const pts = arr(k.pts, `${where}.pts`);
    if (pts.length < 3) fail(`${where}.pts`, 'fewer than 3 points');
    pts.forEach((q, i) => {
      point(q, `${where}.pts[${i}]`);
      if (q.curve !== undefined && q.curve !== 'auto' && q.curve !== 'round') fail(`${where}.pts[${i}].curve`, 'unknown curve');
      if (q.r !== undefined) num(q.r, `${where}.pts[${i}].r`, { min: 0 });
      if (q.curve === 'round' && !(typeof q.r === 'number' && q.r > 0)) fail(`${where}.pts[${i}].r`, 'a rounded corner needs a radius');
    });
    const ids = arr(k.edgeIds, `${where}.edgeIds`);
    if (ids.length !== pts.length) fail(`${where}.edgeIds`, 'one id per point needed');
    ids.forEach((e, i) => str(e, `${where}.edgeIds[${i}]`));
    if (new Set(ids).size !== ids.length) fail(`${where}.edgeIds`, 'repeated edge ids');
    if (k.round !== undefined) {
      if (!isObj(k.round)) fail(`${where}.round`, 'not a round shape');
      oneOf(k.round.shape, ['circle', 'oval', 'stadium'] as const, `${where}.round.shape`);
      if (k.round.rEnd !== undefined) num(k.round.rEnd, `${where}.round.rEnd`, { min: 0 });
      // its seam flat (milestone 65)
      if (k.round.seam !== undefined && !(isObj(k.round.seam) && Number.isFinite(k.round.seam.at) && Number.isFinite(k.round.seam.w) && k.round.seam.w > 0)) delete k.round.seam;
      // and a second one across from it (PLYWOOD_ENGINE_PLAN.md 4d(i)), only beside a first
      if (k.round.seamB !== undefined && !(k.round.seam && isObj(k.round.seamB) && Number.isFinite(k.round.seamB.at) && Number.isFinite(k.round.seamB.w) && k.round.seamB.w > 0)) delete k.round.seamB;
    }
  } else if (k.kind === 'wall') {
    // a matched wall's leader (milestone 46): a link to a board that is not there is dropped (solve keeps the shape)
    if (k.match !== undefined && typeof k.match !== 'string') delete k.match;
    if (k.corners !== undefined) {
      if (!isObj(k.corners)) fail(`${where}.corners`, 'not an object');
      for (const c of Object.keys(k.corners)) {
        oneOf(c, ['tl', 'tr', 'bl', 'br'] as const, `${where}.corners`);
        const o = k.corners[c];
        if (!isObj(o)) fail(`${where}.corners.${c}`, 'not an offset');
        num(o.dx, `${where}.corners.${c}.dx`);
        num(o.dy, `${where}.corners.${c}.dy`);
      }
    }
    if (k.inserts !== undefined) {
      arr(k.inserts, `${where}.inserts`).forEach((q, i) => {
        if (!isObj(q)) fail(`${where}.inserts[${i}]`, 'not a point');
        if (badId(q.id)) fail(`${where}.inserts[${i}].id`, 'bad id');
        oneOf(q.edge, ['e1', 'e2', 'e3'] as const, `${where}.inserts[${i}].edge`);
        num(q.t, `${where}.inserts[${i}].t`, { min: 0, max: 1 });
        num(q.off, `${where}.inserts[${i}].off`);
      });
    }
  } else fail(`${where}.kind`, 'unknown sketch');
}

function panel(p: unknown, key: string, d: Record<string, any>) {
  const where = `panels.${key}`;
  if (!isObj(p)) fail(where, 'not a board');
  const x = p as Record<string, any>;
  if (x.id !== key) fail(`${where}.id`, 'does not match its key');
  if (typeof x.name !== 'string') x.name = key;
  num(x.w, `${where}.w`, { min: 0 });
  num(x.h, `${where}.h`, { min: 0 });
  if (x.sketch !== undefined) sketch(x.sketch, `${where}.sketch`);
  // the sketch it was drawn with; a damaged one is dropped (its outline stays)
  if (x.drawn !== undefined && !sketchOk(x.drawn)) delete x.drawn;
  if (!isObj(x.frame)) fail(`${where}.frame`, 'missing');
  v3(x.frame.o, `${where}.frame.o`);
  v3(x.frame.u, `${where}.frame.u`, true);
  v3(x.frame.v, `${where}.frame.v`, true);
  if (x.frame.side !== 1 && x.frame.side !== -1) fail(`${where}.frame.side`, 'not 1 or -1');
  arr(x.details, `${where}.details`).forEach((dt, i) => detail(dt, `${where}.details[${i}]`));
  if (x.lines !== undefined) {
    if (!Array.isArray(x.lines)) delete x.lines;
    else
      x.lines = x.lines.filter(
        (l: any) =>
          isObj(l) && typeof l.id === 'string' && ['cut', 'crease', 'perf', 'cutcrease', 'guide', 'engrave'].includes(l.type) && Array.isArray(l.pts) && l.pts.length >= 2 && l.pts.length <= 500 &&
          l.pts.every((q: any) => ptOk(q) && (q.bulge === undefined || (Number.isFinite(q.bulge) && Math.abs(q.bulge) <= 10))),
      );
    // milestone 183: a puzzle's lines cut the board into pieces on purpose
    if (Array.isArray(x.lines)) for (const l of x.lines) if (l.pieces !== undefined && l.pieces !== true) delete l.pieces;
    if (Array.isArray(x.lines)) for (const l of x.lines) if (l.dash !== undefined && !(Array.isArray(l.dash) && l.dash.length === 2 && l.dash.every((v: unknown) => Number.isFinite(v) && (v as number) > 0 && (v as number) <= 100))) delete l.dash;
  }
  // a board made from a shape's face (milestone 123)
  if (x.src !== undefined && !(isObj(x.src) && typeof x.src.face === 'string')) delete x.src;
  // stacking edges (milestone 177): a bad one is dropped, the board kept
  if (x.stackTab !== undefined && !(isObj(x.stackTab) && ['h', 'w'].every((k) => Number.isFinite(x.stackTab[k]) && x.stackTab[k] > 0 && x.stackTab[k] < 1000))) delete x.stackTab;
  if (x.stack !== undefined && !(isObj(x.stack) && ['h', 'w', 'inset', 'play'].every((k) => Number.isFinite(x.stack[k]) && x.stack[k] >= 0 && x.stack[k] < 1000))) delete x.stack;
  // a pin-hinged lid and its knuckles (milestone 176): a bad record is dropped, the board kept
  if (x.pinLid !== undefined && !(isObj(x.pinLid) && typeof x.pinLid.tray === 'string' && ['pin', 'knuckles', 'play', 'open'].every((k) => Number.isFinite(x.pinLid[k]) && x.pinLid[k] > 0 && x.pinLid[k] < 1000))) delete x.pinLid;
  if (isObj(x.pinLid) && x.pinLid.style !== undefined && x.pinLid.style !== 'ears') delete x.pinLid.style;
  // G1: a lid on the front wall, reaching part of the way: a bad value is dropped, the lid kept on the back, whole
  if (isObj(x.pinLid) && x.pinLid.edge !== undefined && x.pinLid.edge !== 'front') delete x.pinLid.edge;
  if (isObj(x.pinLid) && x.pinLid.span !== undefined && !(Number.isFinite(x.pinLid.span) && x.pinLid.span > 0 && x.pinLid.span < 10000)) delete x.pinLid.span;
  if (x.topRing !== undefined && !(isObj(x.topRing) && typeof x.topRing.tray === 'string')) delete x.topRing;
  if (x.disc !== undefined && !(isObj(x.disc) && typeof x.disc.lid === 'string' && (x.disc.side === 'left' || x.disc.side === 'right'))) delete x.disc;
  if (x.knuckle !== undefined && !(isObj(x.knuckle) && typeof x.knuckle.lid === 'string' && (x.knuckle.on === 'lid' || x.knuckle.on === 'wall') && Number.isInteger(x.knuckle.k) && x.knuckle.k >= 0)) delete x.knuckle;
  // a cleat's board (milestone 179): an unknown kind is dropped, the board kept
  if (x.cleat !== undefined && x.cleat !== 'item' && x.cleat !== 'wall') delete x.cleat;
  // an enclosure's fitting and a board split with keys (milestone 184): an unknown value is dropped, the board kept
  if (x.fitting !== undefined && x.fitting !== 'block' && x.fitting !== 'front' && x.fitting !== 'rail') delete x.fitting;
  if (x.keyed !== undefined && x.keyed !== true) delete x.keyed;
  if (x.lidOf !== undefined && !(isObj(x.lidOf) && typeof x.lidOf.tray === 'string' && (x.lidOf.kind === 'flat' || x.lidOf.kind === 'dropin' || x.lidOf.kind === 'plug' || x.lidOf.kind === 'brim'))) delete x.lidOf;
  if (isObj(x.lidOf) && x.lidOf.hasps !== undefined && !(isObj(x.lidOf.hasps) && [1, 2, 3].includes(x.lidOf.hasps.n) && Number.isFinite(x.lidOf.hasps.hole) && x.lidOf.hasps.hole >= 3 && x.lidOf.hasps.hole <= 20)) delete x.lidOf.hasps;
  if (x.edgeFlaps !== undefined) {
    if (!Array.isArray(x.edgeFlaps)) delete x.edgeFlaps;
    else {
      x.edgeFlaps = x.edgeFlaps.filter((f: any) => isObj(f) && typeof f.id === 'string' && typeof f.edge === 'string' && Number.isFinite(f.len) && f.len > 0 && f.len < 1000);
      // milestone 112: a bad optional field is dropped, the flap kept
      const pair = (v: any, lo: number, hi: number) => Array.isArray(v) && v.length === 2 && v.every((n: any) => Number.isFinite(n) && n >= lo && n <= hi);
      for (const f of x.edgeFlaps as any[]) {
        if (f.shape !== undefined && !['plain', 'tuck', 'dust', 'glue', 'hang', 'lens'].includes(f.shape)) delete f.shape;
        if (f.taper !== undefined && !pair(f.taper, 0, 60)) delete f.taper;
        if (f.inset !== undefined && !pair(f.inset, 0, 1000)) delete f.inset;
        if (f.r !== undefined && !(Number.isFinite(f.r) && f.r >= 0 && f.r < 1000)) delete f.r;
        if (f.angle !== undefined && !(Number.isFinite(f.angle) && f.angle >= 0 && f.angle <= 180)) delete f.angle;
        if (f.dir !== undefined && f.dir !== 'in' && f.dir !== 'out') delete f.dir;
        if (f.hole !== undefined && f.hole !== 'round' && f.hole !== 'euro') delete f.hole;
        if (f.auto !== undefined && f.auto !== true) delete f.auto;
      }
    }
  }
  if (x.foldOvers !== undefined) {
    arr(x.foldOvers, `${where}.foldOvers`).forEach((f, i) => {
      const w = `${where}.foldOvers[${i}]`;
      if (!isObj(f)) fail(w, 'not a fold-over');
      if (badId(f.id)) fail(`${w}.id`, 'bad id');
      str(f.edge, `${w}.edge`);
      if (f.depth !== null) num(f.depth, `${w}.depth`, { min: 0 });
      oneOf(f.lock, ['glue', 'tabs'] as const, `${w}.lock`);
      if (f.locks !== null) num(f.locks, `${w}.locks`, { min: 0, max: 100 });
      if (f.lockDepth !== null) num(f.lockDepth, `${w}.lockDepth`, { min: 0 });
      if (f.ears !== undefined) num(f.ears, `${w}.ears`, { min: 0, max: 1000 });
    });
  }
  if (x.ext !== undefined) {
    if (!isObj(x.ext)) delete x.ext; // derived: solve re-makes it
    else if (!Number.isFinite(x.ext.s) || !Number.isFinite(x.ext.e)) delete x.ext;
  }
  // derived with ext
  if (x.mitre !== undefined && !(isObj(x.mitre) && [x.mitre.s, x.mitre.e].every((v) => Array.isArray(v) && v.length === 2 && v.every((k) => Number.isFinite(k))) && (x.mitre.foot === undefined || Number.isFinite(x.mitre.foot)))) delete x.mitre;
  if (x.hinge !== undefined && !(isObj(x.hinge) && [x.hinge.cuts, x.hinge.adds, x.hinge.holes].every((l) => Array.isArray(l) && l.every((r) => Array.isArray(r) && r.length > 2 && r.every((q) => isObj(q) && Number.isFinite(q.x) && Number.isFinite(q.y)))))) delete x.hinge;
  if (x.reach !== undefined && (!isObj(x.reach) || [x.reach.s, x.reach.e].some((v) => v !== undefined && !Number.isFinite(v)))) delete x.reach;
  if (x.material !== undefined && typeof x.material !== 'string') fail(`${where}.material`, 'not a material id');
  if (x.place !== undefined) {
    const pl = x.place;
    const w = `${where}.place`;
    if (!isObj(pl)) fail(w, 'not a placement');
    if (pl.host !== null && (badId(pl.host) || !own(d.panels, pl.host) || pl.host === key)) pl.host = null; // a host that is gone: the floor
    if (pl.face !== 1 && pl.face !== -1) fail(`${w}.face`, 'not 1 or -1');
    num(pl.x, `${w}.x`);
    num(pl.y, `${w}.y`);
    num(pl.rot, `${w}.rot`, { min: -1e6, max: 1e6 });
    oneOf(pl.pose, ['flat', 'standing'] as const, `${w}.pose`);
    if (pl.side !== undefined && pl.side !== 1 && pl.side !== -1) fail(`${w}.side`, 'not 1 or -1');
  }
  if (x.divider !== undefined) {
    const dv = x.divider;
    const w = `${where}.divider`;
    if (!isObj(dv) || !isObj(x.place) || x.place.pose !== 'standing') fail(w, 'not a divider');
    point(dv.at, `${w}.at`);
    num(dv.rot, `${w}.rot`, { min: -1e6, max: 1e6 });
    if (!Array.isArray(dv.reach) || dv.reach.length !== 2) fail(`${w}.reach`, 'not two numbers');
    num(dv.reach[0], `${w}.reach[0]`, { max: 0 });
    num(dv.reach[1], `${w}.reach[1]`, { min: 0 });
    if (dv.stop !== undefined && !(Array.isArray(dv.stop) && dv.stop.length === 2 && dv.stop.every((v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e5)))) delete dv.stop;
  }
  if (x.part !== undefined) {
    if (!isObj(x.part) || !(PART_KINDS as string[]).includes(x.part.kind) || !isObj(x.part.p) || !isObj(x.part.center)) fail(`${where}.part`, 'invalid part spec');
    point(x.part.center, `${where}.part.center`);
  }
  if (x.mate !== undefined) {
    if (!isObj(x.mate)) fail(`${where}.mate`, 'not a mate');
    str(x.mate.id, `${where}.mate.id`);
    oneOf(x.mate.mode, MATE_MODES, `${where}.mate.mode`);
    featureRef(x.mate.anchor, `${where}.mate.anchor`);
    featureRef(x.mate.mover, `${where}.mate.mover`);
    if (x.mate.flip !== undefined && typeof x.mate.flip !== 'boolean') fail(`${where}.mate.flip`, 'not boolean');
    optNum(x.mate.angleDeg, `${where}.mate.angleDeg`, { min: -3600, max: 3600 });
    optNum(x.mate.gapMm, `${where}.mate.gapMm`, { min: -1000, max: 1000 });
    if (!own(d.panels, x.mate.anchor.panelId) || !own(d.panels, x.mate.mover.panelId)) delete x.mate;
  }
  if (x.mechHelper !== undefined) {
    if (!isObj(x.mechHelper)) fail(`${where}.mechHelper`, 'not a mechanism helper');
    str(x.mechHelper.motionId, `${where}.mechHelper.motionId`);
    oneOf(x.mechHelper.role, HELPER_ROLES, `${where}.mechHelper.role`);
    if (x.mechHelper.customized !== undefined && typeof x.mechHelper.customized !== 'boolean') delete x.mechHelper.customized;
  }
  if (x.cellGrid !== undefined) {
    const g = x.cellGrid;
    const validCore =
      isObj(g) &&
      (CELL_OPS as readonly string[]).includes(g.op) &&
      (CELL_SHAPES as readonly string[]).includes(g.shape) &&
      (CELL_CLIPS as readonly string[]).includes(g.clip) &&
      Number.isFinite(g.size) && g.size >= 1.5 && g.size <= 200 &&
      Number.isFinite(g.web) && g.web >= 0.3 && g.web <= 100 &&
      Number.isFinite(g.border) && g.border >= 0 && g.border <= 200 &&
      Number.isFinite(g.angle) && Math.abs(g.angle) <= 3600;
    if (!validCore) delete x.cellGrid;
    else {
      if (g.sides !== undefined && !(Number.isInteger(g.sides) && g.sides >= 3 && g.sides <= 12)) delete g.sides;
      if (g.irregularity !== undefined && !(Number.isFinite(g.irregularity) && g.irregularity >= 0 && g.irregularity <= 1)) delete g.irregularity;
      if (g.seed !== undefined && !(Number.isInteger(g.seed) && g.seed >= 1 && g.seed <= 999999)) delete g.seed;
      if (g.anchor !== undefined && !(isObj(g.anchor) && Number.isFinite(g.anchor.x) && Number.isFinite(g.anchor.y) && Math.abs(g.anchor.x) <= COORD_LIMIT && Math.abs(g.anchor.y) <= COORD_LIMIT)) delete g.anchor;
    }
  }
}

function edgeRef(r: unknown, where: string) {
  if (!isObj(r)) fail(where, 'not an edge');
  str((r as any).panelId, `${where}.panelId`);
  str((r as any).edge, `${where}.edge`);
}

function finiteDeep(v: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT * 10;
  if (Array.isArray(v)) return v.every((x) => finiteDeep(x, depth + 1));
  if (isObj(v)) return Object.values(v).every((x) => finiteDeep(x, depth + 1));
  return true;
}

const ptOk = (q: unknown) => isObj(q) && Number.isFinite(q.x) && Number.isFinite(q.y) && Math.abs(q.x) <= COORD_LIMIT && Math.abs(q.y) <= COORD_LIMIT;
const polyOk = (p: unknown) => Array.isArray(p) && p.every(ptOk);
const listOk = (v: unknown, f: (x: any) => boolean) => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.panelId === 'string' && f(x));
/** A joint's stored geometry is shaped as `ConnGeom` and finite throughout. */
function geomOk(g: unknown): boolean {
  if (!isObj(g) || !finiteDeep(g)) return false;
  return (
    listOk(g.edges, (e) => typeof e.edge === 'string' && Array.isArray(e.notches) && e.notches.every((n: any) => isObj(n) && [n.s0, n.s1, n.depth].every(Number.isFinite))) &&
    listOk(g.holes, (h) => polyOk(h.poly)) &&
    listOk(g.adds, (a) => polyOk(a.poly)) &&
    listOk(g.scores, (k) => ptOk(k.a) && ptOk(k.b)) &&
    listOk(g.flaps3d, (f) => polyOk(f.poly) && Number.isFinite(f.z0) && Number.isFinite(f.z1)) &&
    (g.cuts === undefined || listOk(g.cuts, (k) => polyOk(k.poly)))
  );
}

function connection(c: unknown, key: string, d: Record<string, any>): boolean {
  const where = `connections.${key}`;
  if (!isObj(c)) fail(where, 'not a joint');
  const x = c as Record<string, any>;
  if (x.id !== key) fail(`${where}.id`, 'does not match its key');
  edgeRef(x.a, `${where}.a`);
  edgeRef(x.b, `${where}.b`);
  // a joint to a board that is not there: nothing to join, dropped
  if (badId(x.a.panelId) || badId(x.b.panelId) || !own(d.panels, x.a.panelId) || !own(d.panels, x.b.panelId)) return false;
  oneOf(x.kind, CONNECTION_KINDS, `${where}.kind`);
  if (x.pref !== undefined) oneOf(x.pref, CONNECTION_KINDS, `${where}.pref`);
  if (typeof x.grown !== 'boolean') fail(`${where}.grown`, 'not true or false');
  num(x.angle, `${where}.angle`, { min: -360, max: 360 });
  oneOf(x.dir, ['up', 'down'] as const, `${where}.dir`);
  num(x.offset, `${where}.offset`);
  if (x.span !== undefined && x.span !== null) {
    const s = arr(x.span, `${where}.span`);
    if (s.length !== 2) fail(`${where}.span`, 'not a range');
    s.forEach((v, i) => num(v, `${where}.span[${i}]`));
  }
  if (x.fingers !== null && x.fingers !== undefined) num(x.fingers, `${where}.fingers`, { min: 0, max: 999 });
  if (x.tabWidth !== undefined && !(Number.isFinite(x.tabWidth) && x.tabWidth > 0 && x.tabWidth < 1000)) delete x.tabWidth;
  if (x.tabs !== null && x.tabs !== undefined) num(x.tabs, `${where}.tabs`, { min: 0, max: 999 });
  if (x.flap !== null && x.flap !== undefined) num(x.flap, `${where}.flap`, { min: 0, max: 1000 });
  oneOf(x.foldDir, ['valley', 'mountain'] as const, `${where}.foldDir`);
  if (x.crease !== undefined && x.crease !== 'score' && x.crease !== 'perf' && x.crease !== 'cutcrease') delete x.crease;
  if (x.flapOut !== undefined && x.flapOut !== true) delete x.flapOut;
  if (x.flapSquare !== undefined && typeof x.flapSquare !== 'boolean') delete x.flapSquare;
  delete x.flapEnds; // worked out
  if (x.tabLen !== undefined) oneOf(x.tabLen, TAB_LOCKS, `${where}.tabLen`);
  if (x.lockDepth !== undefined && x.lockDepth !== null) num(x.lockDepth, `${where}.lockDepth`, { min: 0, max: 1000 });
  if (x.trayId !== undefined && typeof x.trayId !== 'string') fail(`${where}.trayId`, 'not an id');
  if (x.hingeOf !== undefined && typeof x.hingeOf !== 'string') delete x.hingeOf; // derived
  // a made model's seam (milestone 123)
  if (x.seam !== undefined && x.seam !== true) delete x.seam;
  if (x.why !== undefined && typeof x.why !== 'string') delete x.why;
  if (x.picked !== undefined && x.picked !== true) delete x.picked;
  if (x.slant !== undefined && x.slant !== true) delete x.slant;
  if (x.pinSide !== undefined && x.pinSide !== 'in' && x.pinSide !== 'out') delete x.pinSide;
  if (x.flapTaper !== undefined && !(typeof x.flapTaper === 'number' && Number.isFinite(x.flapTaper) && x.flapTaper >= 0 && x.flapTaper < 1000)) delete x.flapTaper;
  if (x.flapTaperB !== undefined && !(typeof x.flapTaperB === 'number' && Number.isFinite(x.flapTaperB) && x.flapTaperB >= 0 && x.flapTaperB < 1000)) delete x.flapTaperB;
  for (const k of ['flapInset', 'flapInsetB'] as const) if (x[k] !== undefined && !(typeof x[k] === 'number' && Number.isFinite(x[k]) && x[k]! >= 0 && x[k]! < 1000)) delete x[k];
  if (x.src !== undefined && typeof x.src !== 'string') delete x.src;
  if (x.seam && x.hingeOf !== undefined && x.hingeOf !== x.a.panelId && x.hingeOf !== x.b.panelId) delete x.hingeOf;
  if (x.cut !== undefined && x.cut !== 'cut' && x.cut !== 'keep') delete x.cut;
  if (x.autoCut !== undefined && x.autoCut !== true) delete x.autoCut;
  if (x.split !== undefined && x.split !== true) delete x.split; // derived
  if (x.bandEnd !== undefined && typeof x.bandEnd !== 'string') delete x.bandEnd; // derived
  // a fold's bend (milestone 63) and a tray's rounded corner (milestone 64)
  if (x.radius !== undefined) num(x.radius, `${where}.radius`, { min: 0, max: 10000 });
  if (x.bend !== undefined) {
    if (!isObj(x.bend)) delete x.bend;
    else {
      if (x.bend.pattern !== undefined && !(PATTERNS as readonly string[]).includes(x.bend.pattern)) delete x.bend.pattern;
      if (x.bend.density !== undefined && ![1, 0.75, 0.5].includes(x.bend.density)) delete x.bend.density;
    }
  }
  if (x.wing !== undefined && x.wing !== true) delete x.wing;
  // the last valid joint geometry: derived, and only kept for a broken joint; a damaged one is dropped
  if (x.geom !== undefined && !geomOk(x.geom)) delete x.geom;
  return true;
}

function tray(t: unknown, key: string, d: Record<string, any>): boolean {
  const where = `trays.${key}`;
  if (!isObj(t)) fail(where, 'not a tray');
  const x = t as Record<string, any>;
  if (x.id !== key) fail(`${where}.id`, 'does not match its key');
  if (badId(x.baseId) || !own(d.panels, x.baseId)) return false; // its base is gone: dropped
  num(x.height, `${where}.height`, { min: 0 });
  oneOf(x.wallKind, CONNECTION_KINDS, `${where}.wallKind`);
  oneOf(x.cornerKind, CONNECTION_KINDS, `${where}.cornerKind`);
  arr(x.openEdges, `${where}.openEdges`).forEach((e, i) => str(e, `${where}.openEdges[${i}]`));
  if (x.tabLen !== undefined) oneOf(x.tabLen, TAB_LOCKS, `${where}.tabLen`);
  if (x.flat !== undefined) oneOf(x.flat, ['auto', 'off'] as const, `${where}.flat`);
  // derived (re-made by solve)
  if (x.fixes !== undefined && !isObj(x.fixes)) delete x.fixes;
  if (x.fixPlan !== undefined && !isObj(x.fixPlan)) delete x.fixPlan;
  if (x.closeAt !== undefined && typeof x.closeAt !== 'string') delete x.closeAt;
  if (x.seamRun !== undefined && x.seamRun !== 'flat') delete x.seamRun;
  // cartons (milestone 68)
  if (x.base !== undefined && x.base !== 'open') delete x.base;
  if (x.top !== undefined && !(TRAY_TOPS as string[]).includes(x.top)) delete x.top;
  if (x.bottom !== undefined && !(TRAY_BOTTOMS as string[]).includes(x.bottom)) delete x.bottom;
  if (x.topWall !== undefined && x.topWall !== 'front') delete x.topWall;
  if (x.curveKind !== undefined && !(CURVE_KINDS as readonly string[]).includes(x.curveKind)) delete x.curveKind;
  // after pacxio: a hang tab and a tear strip (bad ones dropped, the tray kept)
  if (x.hanger !== undefined && !(isObj(x.hanger) && Number.isFinite(x.hanger.h) && x.hanger.h > 0 && x.hanger.h <= 1000 && ['euro', 'round', 'none'].includes(x.hanger.hole))) delete x.hanger;
  if (x.tear !== undefined && !(isObj(x.tear) && Number.isFinite(x.tear.w) && x.tear.w > 0 && x.tear.w <= 1000 && (x.tear.y === undefined || (Number.isFinite(x.tear.y) && Math.abs(x.tear.y) <= COORD_LIMIT)))) delete x.tear;
  if (x.lidOf !== undefined && typeof x.lidOf !== 'string') delete x.lidOf;
  if (x.sleeve !== undefined && x.sleeve !== true) delete x.sleeve;
  if (x.shellOf !== undefined && typeof x.shellOf !== 'string') delete x.shellOf;
  if (x.chest !== undefined && !(isObj(x.chest) && Number.isFinite(x.chest.open) && x.chest.open > 0 && x.chest.open <= 180)) delete x.chest;
  else if (x.chest && x.chest.split !== undefined && !(Number.isFinite(x.chest.split) && x.chest.split > 0)) delete x.chest.split;
  if (x.insideCorners !== undefined && x.insideCorners !== 'finger') delete x.insideCorners;
  if (x.outsideCorners !== undefined && x.outsideCorners !== 'reach') delete x.outsideCorners;
  // G2 and T: slotted corners' reach and tabs along the bends; a bad value is dropped, the tray kept
  if (x.slotCorners !== undefined && !(Number.isFinite(x.slotCorners) && x.slotCorners > 0 && x.slotCorners < 1000)) delete x.slotCorners;
  if (x.cornerRadius !== undefined && !(Number.isFinite(x.cornerRadius) && x.cornerRadius > 0 && x.cornerRadius < 1000)) delete x.cornerRadius;
  if (x.tabWidth !== undefined && !(Number.isFinite(x.tabWidth) && x.tabWidth > 0 && x.tabWidth < 1000)) delete x.tabWidth;
  if (x.bendTabs !== undefined && x.bendTabs !== 'base' && x.bendTabs !== 'seated') delete x.bendTabs;
  if (x.bendWindow !== undefined) {
    const w = x.bendWindow as Record<string, unknown> | null;
    if (!w || typeof w !== 'object' || (w.shape !== 'circle' && w.shape !== 'rect') || !['w', 'h', 'y'].every((k) => typeof w[k] === 'number' && Number.isFinite(w[k] as number) && (w[k] as number) > 0)) delete x.bendWindow;
  }
  if (x.lidAt !== undefined && !(isObj(x.lidAt) && Number.isFinite(x.lidAt.x) && Number.isFinite(x.lidAt.y) && Math.abs(x.lidAt.x) <= COORD_LIMIT && Math.abs(x.lidAt.y) <= COORD_LIMIT)) delete x.lidAt;
  if (x.pin !== undefined) {
    if (!isObj(x.pin)) delete x.pin;
    else for (const k of Object.keys(x.pin)) if (!['hinge', 'own', 'other'].includes(x.pin[k])) delete x.pin[k];
  }
  return true;
}

/**
 * Check (and repair what is safe to repair in) a migrated design, in place.
 * Throws `DamagedError` naming the first field that is wrong.
 */
export function checkDesign(raw: unknown): asserts raw is Design {
  if (!isObj(raw)) fail('design', 'not an object');
  const d = raw as Record<string, any>;
  if (typeof d.id !== 'string') d.id = 'loaded';
  if (typeof d.name !== 'string') d.name = '';
  // size intent (milestone 93): absent is outside; anything else is dropped
  if (d.sizeAs !== undefined && d.sizeAs !== 'inside' && d.sizeAs !== 'crease') delete d.sizeAs;
  // sizes (milestone 88): rows of numbers; a bad one is dropped
  if (d.sizes !== undefined) {
    const n = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < COORD_LIMIT);
    d.sizes = Array.isArray(d.sizes) ? d.sizes.filter((x: any) => isObj(x) && typeof x.id === 'string' && typeof x.name === 'string' && n(x.w) && n(x.d) && n(x.h) && (x.params === undefined || isObj(x.params))).slice(0, 50) : undefined;
    if (!d.sizes?.length) delete d.sizes;
  }
  // the optimised dieline's choice: one this version does not know is dropped, and the design cut as it unfolds
  if (d.dieline !== undefined) {
    const c = d.dieline;
    const raw = isObj(c) && Array.isArray(c.strong) ? (c.strong as unknown[]) : [];
    const over = (['strip', 'net', 'own'] as const).filter((k) => isObj(c) && Array.isArray(c.over) && (c.over as unknown[]).includes(k));
    const strong = (['flaps', 'overlap'] as const).filter((k) => raw.includes(k));
    if (!isObj(c) || (c.form !== 'strip' && c.form !== 'net' && !(c.form === 'own' && strong.length)) || (c.use !== 'optimised' && c.use !== 'original')) delete d.dieline;
    else d.dieline = { form: c.form, ...(c.bottom === 'snap' ? { bottom: 'snap' } : {}), ...(strong.length ? { strong } : {}), ...(over.length ? { over } : {}), use: c.use };
  }
  material(d.material, 'material');
  if (d.materials !== undefined) {
    if (!isObj(d.materials)) fail('materials', 'not a list of materials');
    for (const k of Object.keys(d.materials)) {
      if (badId(k)) fail(`materials.${k}`, 'bad id');
      material(d.materials[k], `materials.${k}`);
    }
  }
  if (!isObj(d.panels)) fail('panels', 'not a list of boards');
  for (const k of Object.keys(d.panels)) if (badId(k)) fail(`panels.${k}`, 'bad id');
  // a board's material must be one the design knows (or a built-in id, resolved by matOf)
  for (const k of Object.keys(d.panels)) panel(d.panels[k], k, d);
  d.order = arr(d.order, 'order').filter((id, i, all) => typeof id === 'string' && own(d.panels, id) && all.indexOf(id) === i);
  for (const k of Object.keys(d.panels)) if (!d.order.includes(k)) d.order.push(k);
  if (!isObj(d.connections)) fail('connections', 'not a list of joints');
  for (const k of Object.keys(d.connections)) {
    if (badId(k)) fail(`connections.${k}`, 'bad id');
    if (!connection(d.connections[k], k, d)) delete d.connections[k];
  }
  if (!isObj(d.trays)) d.trays = {};
  for (const k of Object.keys(d.trays)) {
    if (badId(k)) fail(`trays.${k}`, 'bad id');
    if (!tray(d.trays[k], k, d)) delete d.trays[k];
  }
  // quantities and sheet placements: a bad one falls back to the default (one copy, placed automatically)
  if (!isObj(d.pieces)) d.pieces = {};
  for (const k of Object.keys(d.pieces)) {
    const q = d.pieces[k];
    if (badId(k) || !isObj(q) || !Number.isInteger(q.quantity) || q.quantity < 0 || q.quantity > 999) delete d.pieces[k];
  }
  if (!isObj(d.placements)) d.placements = {};
  for (const k of Object.keys(d.placements)) {
    const q = d.placements[k];
    const ok =
      !badId(k) &&
      isObj(q) &&
      Number.isInteger(q.sheet) &&
      q.sheet >= 0 &&
      q.sheet < 10_000 &&
      Number.isFinite(q.x) &&
      Number.isFinite(q.y) &&
      Math.abs(q.x) <= COORD_LIMIT &&
      Math.abs(q.y) <= COORD_LIMIT &&
      (q.rot === 0 || q.rot === 90 || q.rot === 180 || q.rot === 270) &&
      typeof q.manual === 'boolean' &&
      (q.mat === undefined || typeof q.mat === 'string');
    if (!ok) delete d.placements[k];
    else if (q.nested !== undefined && !(isObj(q.nested) && Number.isFinite(q.nested.w) && Number.isFinite(q.nested.h))) delete q.nested;
    else if (q.nested?.o !== undefined && !(Array.isArray(q.nested.o) && q.nested.o.length === 4 && q.nested.o.every((v: unknown) => Number.isFinite(v)))) delete q.nested.o;
  }
  if (typeof d.sheetSpacing !== 'number' || !Number.isFinite(d.sheetSpacing) || d.sheetSpacing < 0 || d.sheetSpacing > 1000) d.sheetSpacing = 3;
  if (typeof d.sheetMargin !== 'number' || !Number.isFinite(d.sheetMargin) || d.sheetMargin < 0 || d.sheetMargin > 1000) d.sheetMargin = 5;
  if (d.allowRotate !== undefined && typeof d.allowRotate !== 'boolean') d.allowRotate = false;
  if (d.strongFlaps !== undefined && typeof d.strongFlaps !== 'boolean') delete d.strongFlaps;
  if (d.leftovers !== undefined) {
    const side = (v: unknown) => typeof v === 'number' && v >= 20 && v <= COORD_LIMIT;
    d.leftovers = Array.isArray(d.leftovers) ? d.leftovers.filter((l: any) => isObj(l) && !badId(l.id) && typeof l.board === 'string' && side(l.w) && side(l.h)).slice(0, 50) : [];
    if (!d.leftovers.length) delete d.leftovers;
  }
  if (d.split !== undefined && d.split !== 'must' && d.split !== 'save' && d.split !== 'never') delete d.split;
  if (d.noAutoSeams !== undefined) d.noAutoSeams = Array.isArray(d.noAutoSeams) ? d.noAutoSeams.filter((x: unknown) => typeof x === 'string') : [];
  // lids' closures (milestone 67): settings only; a bad one is dropped
  if (d.closures !== undefined) {
    if (!isObj(d.closures)) delete d.closures;
    else
      for (const k of Object.keys(d.closures)) {
        const c = d.closures[k];
        if (!isObj(c) || !['tuck', 'tuckLock', 'tab', 'rest', 'glued', 'roll', 'lock', 'tear'].includes(c.style)) delete d.closures[k];
        else {
          if (c.lip !== undefined && c.lip !== null && !(Number.isFinite(c.lip) && c.lip > 0 && c.lip < 1000)) delete c.lip;
          if (c.thumb !== undefined && typeof c.thumb !== 'boolean') delete c.thumb;
          if (c.dust !== undefined && typeof c.dust !== 'boolean') delete c.dust;
        }
      }
  }
  if (d.contents !== undefined) {
    d.contents = Array.isArray(d.contents)
      ? d.contents.filter(
          (c: any) =>
            isObj(c) &&
            typeof c.id === 'string' &&
            typeof c.object === 'string' &&
            typeof c.baseId === 'string' &&
            own(d.panels, c.baseId) &&
            [c.x, c.y].every((v) => Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT) &&
            [c.count, c.w, c.d, c.h].every((v) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= COORD_LIMIT)),
        )
      : undefined;
  }
  if (d.joints !== undefined && !isObj(d.joints)) delete d.joints;
  if (d.template !== undefined && !(isObj(d.template) && typeof d.template.id === 'string' && isObj(d.template.params))) delete d.template;
  if (d.mission !== undefined) {
    if (!isObj(d.mission) || typeof d.mission.id !== 'string' || !Number.isInteger(d.mission.version ?? 1)) {
      delete d.mission;
    } else {
      const m = d.mission;
      if (m.version === undefined) m.version = 1;
      if (m.answers !== undefined) {
        if (!isObj(m.answers)) delete m.answers;
        else {
          const clean: Record<string, string> = {};
          for (const k of Object.keys(m.answers).slice(0, 20)) {
            if (!badId(k) && typeof m.answers[k] === 'string') clean[k] = m.answers[k].slice(0, 200);
          }
          if (Object.keys(clean).length) m.answers = clean;
          else delete m.answers;
        }
      }
      if (m.solved !== undefined) {
        if (!Array.isArray(m.solved)) delete m.solved;
        else {
          const uniq = [...new Set(m.solved.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0).map((x: string) => x.slice(0, 64)))].slice(0, 20);
          if (uniq.length) m.solved = uniq;
          else delete m.solved;
        }
      }
      if (m.foldTested !== undefined && typeof m.foldTested !== 'boolean') delete m.foldTested;
      if (m.ruler !== undefined) {
        if (!isObj(m.ruler)) delete m.ruler;
        else {
          const r = m.ruler;
          const okFin = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT;
          if (r.max3d !== undefined && !(okFin(r.max3d) && r.max3d >= 0)) delete r.max3d;
          if (r.max2d !== undefined && !(okFin(r.max2d) && r.max2d >= 0)) delete r.max2d;
          if (r.readings3d !== undefined) {
            r.readings3d = Array.isArray(r.readings3d)
              ? r.readings3d
                  .filter(
                    (x: any) =>
                      isObj(x) &&
                      okFin(x.dist) &&
                      x.dist >= 0 &&
                      Array.isArray(x.a) &&
                      x.a.length === 3 &&
                      x.a.every(okFin) &&
                      Array.isArray(x.b) &&
                      x.b.length === 3 &&
                      x.b.every(okFin),
                  )
                  .slice(-30)
              : undefined;
            if (!r.readings3d?.length) delete r.readings3d;
          }
          if (r.readings2d !== undefined) {
            r.readings2d = Array.isArray(r.readings2d)
              ? r.readings2d
                  .filter(
                    (x: any) =>
                      isObj(x) &&
                      okFin(x.dist) &&
                      x.dist >= 0 &&
                      isObj(x.a) &&
                      okFin(x.a.x) &&
                      okFin(x.a.y) &&
                      isObj(x.b) &&
                      okFin(x.b.x) &&
                      okFin(x.b.y),
                  )
                  .slice(-30)
              : undefined;
            if (!r.readings2d?.length) delete r.readings2d;
          }
          if (r.max3d === undefined && r.max2d === undefined && !r.readings3d?.length && !r.readings2d?.length) delete m.ruler;
        }
      }
    }
  }
  if (d.motions !== undefined) {
    if (!isObj(d.motions)) fail('motions', 'not a map of motions');
    for (const k of Object.keys(d.motions)) {
      if (badId(k)) fail(`motions.${k}`, 'bad id');
      const m = d.motions[k];
      const w = `motions.${k}`;
      if (!isObj(m) || m.id !== k) fail(w, 'invalid motion record');
      oneOf(m.kind, MOTION_KINDS, `${w}.kind`);
      str(m.anchorId, `${w}.anchorId`);
      str(m.moverId, `${w}.moverId`);
      oneOf(m.fastener, FASTENERS, `${w}.fastener`);
      if (m.kind === 'spin') {
        point(m.at, `${w}.at`);
        if (m.moverAt !== undefined) point(m.moverAt, `${w}.moverAt`);
        optNum(m.shaftD, `${w}.shaftD`, { min: 0.5, max: 100 });
        if (m.limits !== undefined) {
          const lim = arr(m.limits, `${w}.limits`);
          if (lim.length !== 2) fail(`${w}.limits`, 'not two angles');
          num(lim[0], `${w}.limits[0]`, { min: -3600, max: 3600 });
          num(lim[1], `${w}.limits[1]`, { min: -3600, max: 3600 });
        }
      } else if (m.kind === 'swing') {
        oneOf(m.style, ['crease', 'living', 'knuckle', 'pinLid'] as const, `${w}.style`);
        if (m.limits !== undefined) {
          const lim = arr(m.limits, `${w}.limits`);
          if (lim.length !== 2) fail(`${w}.limits`, 'not two angles');
          num(lim[0], `${w}.limits[0]`, { min: -3600, max: 3600 });
          num(lim[1], `${w}.limits[1]`, { min: -3600, max: 3600 });
        }
      } else {
        if (m.kind === 'slide') oneOf(m.style, ['rails', 'slot', 'tFoot'] as const, `${w}.style`);
        point(m.axis, `${w}.axis`);
        point(m.origin, `${w}.origin`);
        const tr = arr(m.travel, `${w}.travel`);
        if (tr.length !== 2) fail(`${w}.travel`, 'not two distances');
        num(tr[0], `${w}.travel[0]`);
        num(tr[1], `${w}.travel[1]`);
      }
      if (!own(d.panels, m.anchorId) || !own(d.panels, m.moverId)) delete d.motions[k];
    }
  }
  if (d.couplings !== undefined) {
    if (!isObj(d.couplings)) fail('couplings', 'not a map of couplings');
    for (const k of Object.keys(d.couplings)) {
      if (badId(k)) fail(`couplings.${k}`, 'bad id');
      const c = d.couplings[k];
      const w = `couplings.${k}`;
      if (!isObj(c) || c.id !== k) fail(w, 'invalid coupling record');
      oneOf(c.kind, COUPLING_KINDS, `${w}.kind`);
      str(c.driverMotionId, `${w}.driverMotionId`);
      str(c.followerMotionId, `${w}.followerMotionId`);
      num(c.ratio, `${w}.ratio`, { min: -1000, max: 1000 });
      optNum(c.module, `${w}.module`, { min: 0.1, max: 100 });
      optNum(c.z1, `${w}.z1`, { min: 3, max: 500 });
      optNum(c.z2, `${w}.z2`, { min: 3, max: 500 });
      optNum(c.meshPlay, `${w}.meshPlay`, { min: -10, max: 10 });
      optNum(c.phaseDeg, `${w}.phaseDeg`, { min: -360, max: 360 });
      if (!d.motions || !own(d.motions, c.driverMotionId) || !own(d.motions, c.followerMotionId)) delete d.couplings[k];
    }
  }
}

/** After solving: every board's size and frame is finite (a value the check let through can still blow up). */
export function checkSolved(d: Design) {
  for (const id of d.order) {
    const p = d.panels[id];
    if (!Number.isFinite(p.w) || !Number.isFinite(p.h) || Math.abs(p.w) > COORD_LIMIT * 10 || Math.abs(p.h) > COORD_LIMIT * 10) fail(`panels.${id}`, 'size blew up');
    if (![...p.frame.o, ...p.frame.u, ...p.frame.v].every(Number.isFinite)) fail(`panels.${id}.frame`, 'not finite');
    // a wall grown off an edge of no length has no direction
    v3(p.frame.u, `panels.${id}.frame.u`, true);
    v3(p.frame.v, `panels.${id}.frame.v`, true);
  }
}
