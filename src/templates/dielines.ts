// Known dielines that fit (PACXIO_PORT_PLAN.md §4, Part B; OWNER_REVIEW_PLAN.md §5.3 N1). A box however it was made
// (joined board by board, grown wall by wall round a base, or from a structure's words) is read as its inside sizes,
// its footprint and whether it closes; every known style of box, carton, tray or drawer that keeps those in the
// design's material is built on a copy at the same inside sizes and checked clean; each is measured against the design
// (pieces, board, cut length, joints by kind, sheets) and by what it is good for (phase 5: reclosable, no glue, a
// locking bottom, double walls, …). Those with an advantage are offered, never applied by themselves; using one swaps
// the design for it in one step, the student's holes, text and drawings moving with their wall.
import type { Design, Detail, MaterialProfile, Panel } from '../model/types';
import type { Params, TemplateDef } from './types';
import { defaults, generate, studentDetails, templateById } from './registry';
import { STYLES, styleOf, type StyleDef } from './styles';
import { recognise } from './catalogue';
import { recordOf, recordKey, type PresetRecord } from './records';
import { mainTray } from './structures/box';
import { scopeBox } from './layoutScope';
import { recogniseFreehandBox, type FreehandBox } from '../model/freehandBox';
import { hasLowFront, LOW_FRONT } from '../model/displayTray';
import { lidOn } from '../model/lid';
import { tOf } from '../model/materials';
import { intentFromBox, isStyleAllowedForIntent, paretoFilter } from './layoutRank';
import { boxSize, type SizeAs } from '../model/boxSize';
import { trayRing } from '../model/cartons';
import { boxLid } from '../easy/lid';
import { validate } from '../model/validate';
import { settleUnderFlaps } from '../model/settleDivider';
import { GROOVE } from '../model/foldChecks';
import { NOTE_KEYS } from '../easy/notes';
import { joints } from '../model/split';
import { layoutOf } from '../model/layout';
import { layoutCost } from '../model/split';
import { contourArea, flattenContour } from '../geom/vec';
import { constructionSet } from '../model/place';
import { foldsAsCarton } from '../model/materials';
import { closureId, closureOf } from '../model/closures';
import { toWorld } from '../model/frame';
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';
import { addDividerRec, solve } from '../model/ops';
import { dividersOn } from '../model/dividers';
import { jointsOf, patchJoints } from '../model/jointDefaults';
import type { DividerRec, V3 } from '../model/types';

/** What a box's opening is: open at the top, or closed (by a lid, a tuck, flaps, a roof or a sleeve). */
export type Opening = 'open' | 'closed';

/** A box as read for the offer: its main tray, inside sizes, footprint and opening, in its material; the dividers in it. */
export type BoxRead = {
  tray: string;
  w: number;
  d: number;
  h: number;
  opening: Opening;
  material: MaterialProfile;
  record: PresetRecord;
  dividers?: DividerCarry[];
  removableLid?: boolean;
  openFront?: boolean;
  frontRatio?: number;
  capRimMm?: number;
  sizeAs?: SizeAs;
  freehand?: FreehandBox;
};

/**
 * A divider as a swap carries it from box to box: what was drawn on the base, its middle measured from the base's
 * middle (both boxes keep their inside there); its height, side, material and name; the student's shapes on it.
 */
export type DividerCarry = { id: string; name: string; rec: DividerRec; h: number; side: 1 | -1; material?: string; w: number; shapes: Detail[] };

/** The structures whose styles are boxes a design can be swapped for (not a stand, a shelf or a bookend). */
const BOX_STRUCTURES = new Set(['box', 'tray', 'carton', 'drawer']);

/** Whether a record closes: a tube with a top, a lid of any kind, a drawer's sleeve. */
export function openingOf(r: PresetRecord): Opening {
  if (r.relation === 'drawer') return 'closed';
  if (r.body === 'tube') return r.top ? 'closed' : 'open';
  return r.lid && r.lid !== 'none' ? 'closed' : 'open';
}

/**
 * Read a design as a box: one main tray on a rectangle (a cross with walls on its four edges, or a tube with a
 * bottom), its inside sizes; null for anything else (no tray, another footprint, a sleeve open at both ends).
 */
export function readBox(d: Design): BoxRead | null {
  if (d.sculpt || d.make) return null;
  const tray = mainTray(d);
  if (tray) {
    const t = d.trays[tray];
    if (trayRing(d, t).length !== 4) {
      const fb = recogniseFreehandBox(d);
      return fb ? freehandAsBoxRead(d, fb) : null;
    }
    const r = recordOf(d);
    if (r.footprint && r.footprint !== 'rect') return null;
    if (r.body === 'tube' && !r.bottom) return null;
    const i = boxSize(d, tray, 'inside');
    if (!i) return null;
    const low = hasLowFront(d, tray);
    let frontRatio: number | undefined;
    if (low) {
      const ring = trayRing(d, t);
      const fw = d.panels[ring.find((x) => x.edge === 'e0')?.wall ?? ''];
      const sw = d.panels[ring.find((x) => x.edge === 'e1')?.wall ?? ''];
      frontRatio = fw && sw && sw.h > 0 ? Math.round((fw.h / sw.h) * 1000) / 1000 : LOW_FRONT;
    }
    const cap = lidOn(d, tray);
    const capRimMm = cap ? Math.round((cap.height - tOf(d, cap.baseId)) * 100) / 100 : undefined;
    return {
      tray,
      w: i.w,
      d: i.d,
      h: i.h,
      opening: openingOf(r),
      material: d.material,
      record: r,
      dividers: dividersOf(d, tray, null),
      removableLid: r.lid === 'liftoff' || r.relation === 'drawer',
      openFront: low || (r.open ?? 0) > 0,
      ...(frontRatio !== undefined ? { frontRatio } : {}),
      ...(capRimMm !== undefined ? { capRimMm } : {}),
      sizeAs: d.sizeAs ?? 'inside',
    };
  }
  const fb = recogniseFreehandBox(d);
  return fb ? freehandAsBoxRead(d, fb) : null;
}

function freehandAsBoxRead(d: Design, fb: FreehandBox): BoxRead {
  const record: PresetRecord = {
    body: 'cross',
    footprint: 'rect',
    lid: fb.opening === 'closed' ? (fb.removableLid ? 'liftoff' : 'hinged') : 'none',
    ...(fb.capRimMm !== undefined ? { rim: fb.capRimMm >= fb.h * 0.75 ? 'full' : 'half' } : {}),
    ...(fb.openFront ? { slope: true, ...(fb.frontRatio !== undefined ? { display: true } : { open: 1 }) } : {}),
    ...(fb.dividers.length ? { spaces: true } : {}),
  };
  return {
    tray: fb.baseId,
    w: fb.w,
    d: fb.d,
    h: fb.h,
    opening: fb.opening,
    material: d.material,
    record,
    dividers: fb.dividers,
    removableLid: fb.removableLid,
    openFront: fb.openFront,
    ...(fb.frontRatio !== undefined ? { frontRatio: fb.frontRatio } : {}),
    ...(fb.capRimMm !== undefined ? { capRimMm: fb.capRimMm } : {}),
    sizeAs: d.sizeAs ?? 'inside',
    freehand: fb,
  };
}

/** The dividers standing on a box's base, as a swap carries them (`fresh`: the design as its template made it, to tell the student's shapes). */
function dividersOf(d: Design, tray: string, fresh: Design | null): DividerCarry[] {
  const B = d.panels[d.trays[tray]?.baseId];
  if (!B) return [];
  return dividersOn(d, B.id).map((id) => {
    const P = d.panels[id];
    const r = P.divider!;
    return {
      id,
      name: P.name,
      rec: { at: { x: r.at.x - B.w / 2, y: r.at.y - B.h / 2 }, rot: r.rot, reach: [r.reach[0], r.reach[1]] },
      h: P.h,
      side: P.place?.side ?? 1,
      ...(P.material ? { material: P.material } : {}),
      w: P.w,
      // (not its grooves for the old box's flaps: the new box's are cut afresh)
      shapes: mine(d, id, fresh).filter((x) => !x.id.startsWith(GROOVE)),
    };
  });
}

/**
 * Stand the dividers in a box as they stood in the old one: the same line from the base's middle, the same height
 * (no taller than the box's inside), side and material. Each runs to the walls as drawn dividers do. Those that find
 * no place (a box without a base of its own, or a line it cannot lay out) are named.
 */
function placeDividers(d: Design, xs: DividerCarry[]): { placed: { from: DividerCarry; id: string }[]; left: DividerCarry[] } {
  const tray = mainTray(d);
  const t = tray ? d.trays[tray] : undefined;
  const B = t && t.base !== 'open' ? d.panels[t.baseId] : undefined;
  const inside = tray ? boxSize(d, tray, 'inside') : null;
  const placed: { from: DividerCarry; id: string }[] = [], left: DividerCarry[] = [];
  for (const x of xs) {
    const rec: DividerRec = { at: { x: x.rec.at.x + (B?.w ?? 0) / 2, y: x.rec.at.y + (B?.h ?? 0) / 2 }, rot: x.rec.rot, reach: [x.rec.reach[0], x.rec.reach[1]] };
    const id = B ? addDividerRec(d, B.id, rec, Math.min(x.h, inside?.h ?? x.h), x.side) : null;
    if (!id) {
      left.push(x);
      continue;
    }
    d.panels[id].name = x.name;
    if (x.material && x.material !== d.panels[id].material) d.panels[id].material = x.material;
    placed.push({ from: x, id });
  }
  if (placed.some((p) => p.from.material)) solve(d);
  // under the flaps that come in as the new style closes (a mailer's lid tucks in where the old box had none)
  for (const p of placed) settleUnderFlaps(d, p.id);
  return { placed, left };
}

/** What a box is good for (phase 5), said in words of its structure; no load figure is claimed. */
export type Trait = 'reclosable' | 'noGlue' | 'lockingBottom' | 'doubleWalls' | 'cornerLocks' | 'hangs' | 'window' | 'flatPacks' | 'tearStrip';
export const TRAITS: Trait[] = ['reclosable', 'noGlue', 'lockingBottom', 'doubleWalls', 'cornerLocks', 'hangs', 'window', 'flatPacks', 'tearStrip'];

/** Is anything glued: a glue joint not held in a roll, a glued closure, a glued end's band, a glue web or a glue flap on a free edge (L13: a pillow pack's side). */
function glued(d: Design): boolean {
  if (joints({ ...d, pieces: {} }) > 0) return true;
  if (Object.values(d.panels).some((p) => p.edgeFlaps?.some((f) => f.shape === 'glue'))) return true;
  return Object.values(d.connections).some((c) => (c.geom?.glueAt?.length ?? 0) > 0);
}

/** A design's traits, measured from its record and its joints. */
export function traitsOf(d: Design): Trait[] {
  const r = recordOf(d);
  const out = new Set<Trait>();
  const noGlue = !glued(d);
  // closes again: a tuck (L6: or a side tuck), a lid that lifts off or is hinged (not one torn open), a drawer
  const lid = r.lid ?? 'none';
  if (r.top === 'tuck' || r.top === 'sideTuck' || r.top === 'sideTuckBack' || r.relation === 'drawer' || ((lid === 'hinged' || lid === 'liftoff' || lid === 'follow' || lid === 'arched') && r.close !== 'tear')) out.add('reclosable');
  // (L13: a folded piece closed by a tuck flap, a pillow pack's tongue; or by a lid's tuck closure, the folder box's)
  if (r.body === 'folded' && Object.values(d.panels).some((p) => p.edgeFlaps?.some((f) => f.shape === 'tuck') || (d.connections[closureId(p.id)] && closureOf(d, p.id).style === 'tuck'))) out.add('reclosable');
  if (noGlue) out.add('noGlue');
  if (r.bottom === 'snap' || r.bottom === 'snapBack' || r.bottom === 'crash') out.add('lockingBottom');
  if (r.rolled || Object.values(d.panels).some((p) => (p.foldOvers?.length ?? 0) > 0)) out.add('doubleWalls');
  // corners that lock: a slit lock's tongues, or a tray whose corners lock (pacxio's tray_lock)
  if (r.corner === 'lock' || d.joints?.[d.material.kind]?.corner === 'lock' || Object.values(d.connections).some((c) => c.kind === 'lock')) out.add('cornerLocks');
  if (r.hanger || r.hang) out.add('hangs');
  if (r.window) out.add('window');
  // ships flat: folded board, a tube glued at its one seam or nothing glued at all
  // (L13: or a folded piece whose folds all lie shut, glued as it lies: a pillow pack)
  const shut = r.body === 'folded' && Object.values(d.connections).every((c) => !c.grown || Math.abs(c.angle) < 1e-6);
  if (foldsAsCarton(d.material, 7) && (r.body === 'tube' || noGlue || shut)) out.add('flatPacks');
  if (r.close === 'tear' || Object.values(d.trays ?? {}).some((t) => !!t.tear)) out.add('tearStrip');
  return TRAITS.filter((x) => out.has(x));
}

/** A design's cost, one of each piece: pieces, sheets, board area (mm²), cut length (mm), glue and tab joints. */
export type Measure = { pieces: number; sheets: number; board: number; cut: number; glue: number; tabs: number; traits: Trait[] };

const TAB_KINDS = new Set(['tabslot', 'finger', 'lock', 'halflap', 'key', 'lean']);

export function measure(d: Design): Measure {
  // one box: every piece once, laid out afresh, on whole sheets
  const one: Design = { ...d, pieces: {}, placements: {}, leftovers: undefined };
  const { copies, placements } = layoutOf(one);
  const { sheets } = layoutCost(one, copies, placements);
  let board = 0, cut = 0;
  for (const c of copies) {
    for (const x of c.contours) {
      if (x.role === 'outer') board += Math.abs(contourArea(x.contour));
      if (x.op !== 'cut') continue;
      const pts = flattenContour(x.contour, 0.1);
      for (let i = 1; i < pts.length; i++) cut += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
  }
  const guides = constructionSet(d);
  const tabs = Object.values(d.connections).filter((c) => TAB_KINDS.has(c.kind) && !guides.has(c.a.panelId) && !guides.has(c.b.panelId) && d.panels[c.a.panelId]).length;
  return { pieces: copies.length, sheets: Math.max(1, sheets), board, cut, glue: joints(one), tabs, traits: traitsOf(d) };
}

/** One advantage of a candidate over the design, for its line (*No glue · 18% less board · Closes again*). */
export type Advantage =
  | { kind: 'fewerPieces'; n: number }
  | { kind: 'noGlue' }
  | { kind: 'lessGlue'; n: number }
  | { kind: 'fewerJoints'; n: number }
  | { kind: 'lessBoard'; pct: number }
  | { kind: 'fewerSheets'; n: number }
  | { kind: 'shorterCut'; pct: number }
  | { kind: 'trait'; trait: Trait };

/** One thing a candidate costs more than the design, named beside its advantages (*But: 1 more piece*). */
export type Drawback =
  | { kind: 'morePieces'; n: number }
  | { kind: 'needsGlue' }
  | { kind: 'moreGlue'; n: number }
  | { kind: 'moreJoints'; n: number }
  | { kind: 'moreBoard'; pct: number }
  | { kind: 'moreSheets'; n: number }
  | { kind: 'longerCut'; pct: number };

/** Board and cut differ enough to name: 5% of the board, 10% of the cut. */
const BOARD_PCT = 5, CUT_PCT = 10;
const pct = (a: number, b: number) => (a > 0 ? Math.round((100 * (a - b)) / a) : 0);

/** What a candidate does better than the design: less of what costs, and what it is good for that the design is not. */
export function advantages(cur: Measure, c: Measure): Advantage[] {
  const out: Advantage[] = [];
  if (c.pieces < cur.pieces) out.push({ kind: 'fewerPieces', n: cur.pieces - c.pieces });
  if (cur.glue > 0 && c.glue === 0 && c.traits.includes('noGlue')) out.push({ kind: 'noGlue' });
  else if (c.glue < cur.glue) out.push({ kind: 'lessGlue', n: cur.glue - c.glue });
  if (c.glue + c.tabs < cur.glue + cur.tabs && !out.some((a) => a.kind === 'noGlue' || a.kind === 'lessGlue')) out.push({ kind: 'fewerJoints', n: cur.glue + cur.tabs - c.glue - c.tabs });
  const less = pct(cur.board, c.board);
  if (less >= BOARD_PCT) out.push({ kind: 'lessBoard', pct: less });
  if (c.sheets < cur.sheets) out.push({ kind: 'fewerSheets', n: cur.sheets - c.sheets });
  const shorter = pct(cur.cut, c.cut);
  if (shorter >= CUT_PCT) out.push({ kind: 'shorterCut', pct: shorter });
  for (const t of c.traits) if (!cur.traits.includes(t) && t !== 'noGlue') out.push({ kind: 'trait', trait: t });
  return out;
}

/** What a candidate costs more than the design (the same measures the other way round). */
export function drawbacks(cur: Measure, c: Measure): Drawback[] {
  const out: Drawback[] = [];
  if (c.pieces > cur.pieces) out.push({ kind: 'morePieces', n: c.pieces - cur.pieces });
  if (cur.glue === 0 && c.glue > 0) out.push({ kind: 'needsGlue' });
  else if (c.glue > cur.glue) out.push({ kind: 'moreGlue', n: c.glue - cur.glue });
  if (c.glue + c.tabs > cur.glue + cur.tabs && !out.some((a) => a.kind === 'needsGlue' || a.kind === 'moreGlue')) out.push({ kind: 'moreJoints', n: c.glue + c.tabs - cur.glue - cur.tabs });
  const more = -pct(cur.board, c.board);
  if (more >= BOARD_PCT) out.push({ kind: 'moreBoard', pct: more });
  if (c.sheets > cur.sheets) out.push({ kind: 'moreSheets', n: c.sheets - cur.sheets });
  const longer = -pct(cur.cut, c.cut);
  if (longer >= CUT_PCT) out.push({ kind: 'longerCut', pct: longer });
  return out;
}

/**
 * A known dieline that fits the design: its style, the words it is built from, its measure, what it does better and
 * what it costs more. `better`: it does something better and that makes up for what it costs, keeping all the design
 * is good for; otherwise it is one of the other styles that fit, shown with its trade-off (the owner, 6 December 2026:
 * "sometimes one option is available"). `loses`: what the design is good for that it is not. `same`: the design's own
 * kind of box, made the known way (a box glued from five boards, offered as its tray folded from one piece).
 */
export type Candidate = { style: StyleDef; params: Params; variant: string | null; measure: Measure; advantages: Advantage[]; drawbacks: Drawback[]; better: boolean; loses: Trait[]; same: boolean };

/** The styles that might fit a box in this material: box structures that make it, shown, not told apart by sizes alone. */
export function candidateStyles(m: MaterialProfile): StyleDef[] {
  return STYLES.filter((s) => {
    if (!BOX_STRUCTURES.has(s.structure) || s.fits || s.status === 'planned') return false;
    const def = templateById(s.structure);
    return !!def && makes(def, m);
  });
}

const makes = (def: TemplateDef, m: MaterialProfile) => (def.canMake ? def.canMake(m) : def.materials.includes(m.kind));

/**
 * The words a style is built from at the box's inside sizes, or null where it cannot take them: its own words on its
 * structure's defaults, each word it sets shown and allowed on this material (as `styleListed` asks, but only of the
 * style's own words: resolving every word of the structure, as `chooseStyle` does, takes a build each).
 */
export function paramsFor(s: StyleDef, box: Pick<BoxRead, 'w' | 'd' | 'h' | 'material' | 'sizeAs' | 'frontRatio' | 'capRimMm'>): Params | null {
  const def = templateById(s.structure);
  const m = box.material;
  if (!def || s.status === 'planned' || !makes(def, m)) return null;
  const sizeAs = box.sizeAs ?? 'inside';
  const p: Params = {
    ...defaults(def),
    ...(s.sizes ?? {}),
    ...s.words,
    width: round(box.w),
    depth: round(box.d),
    height: round(box.h),
    sizeAs,
    ...(box.frontRatio !== undefined && s.words.display === 'low' ? { frontRatio: box.frontRatio } : {}),
    ...(box.capRimMm !== undefined && (s.id === 'rolledTwoPiece' || s.id === 'twoPiece') ? { capRimMm: box.capRimMm } : {}),
  };
  if (styleOf(def.id, p)?.id !== s.id) return null;
  for (const [k, v] of Object.entries(s.words)) {
    const w = def.params.find((x) => x.key === k);
    if (!w) continue;
    if (w.when && !w.when(p, m)) return null;
    if (w.type === 'choice' && w.allowed && !w.allowed(v, p, m)) return null;
  }
  return p;
}
const round = (x: number) => Math.round(x * 100) / 100;

/** A style built at a box's sizes, with what is asked of it each time (its measure, its variant, its record's key). */
export type Built = { style: StyleDef; design: Design; measure: Measure; variant: string | null; record: string };

const built = new Map<string, Built | null>();
/**
 * A style built at the box's sizes, if it keeps them (±0.1 mm inside), its opening and footprint, and checks clean
 * (cached by style, material and sizes: the offer asks again after every edit).
 */
export function buildStyle(s: StyleDef, box: BoxRead): Built | null {
  const p = paramsFor(s, box);
  if (!p) return null;
  const as = box.sizeAs ?? 'inside';
  const divs = box.dividers ?? [];
  const key = JSON.stringify([s.id, box.material, p, box.opening, as, divs.map((x) => [x.rec, x.h, x.side, x.material])]);
  if (built.has(key)) return built.get(key) ?? null;
  let out: Built | null = null;
  try {
    const d = generate(templateById(s.structure)!, box.material, p);
    // the box's dividers stand in it too: it is measured and checked with them (a box that has no room for them is not offered)
    const kept = divs.length ? placeDividers(d, divs) : { left: [] };
    const tray = mainTray(d);
    const i = tray ? boxSize(d, tray, as) : null;
    const r = recordOf(d);
    const fits = !!i && Math.abs(i.w - box.w) <= 0.1 && Math.abs(i.d - box.d) <= 0.1 && Math.abs(i.h - box.h) <= 0.1;
    if (fits && !kept.left.length && openingOf(r) === box.opening && (r.footprint ?? 'rect') === 'rect' && !(r.body === 'tube' && !r.bottom) && validate(d).every((x) => NOTE_KEYS.has(x.key)))
      out = { style: s, design: d, measure: measure(d), variant: recognise(d)?.v.id ?? null, record: recordKey(r) };
  } catch {
    out = null;
  }
  if (built.size > 400) built.clear();
  built.set(key, out);
  return out;
}
export const buildCandidate = (s: StyleDef, box: BoxRead): Design | null => buildStyle(s, box)?.design ?? null;

/** The design's own variant (when it is one), so it is not offered to itself. */
export function ownVariant(d: Design): string | null {
  return d.template ? (recognise(d)?.v.id ?? null) : null;
}

/**
 * The offer from styles built for a box. The better ones first: those that keep everything the design is good for (a
 * box that closes again is not offered one that does not as better) and do something better whose advantages at least
 * make up for their drawbacks (a hand-made box is lean on board: a carton round it costs more board and more cutting,
 * and is better only for what it does). With `all`, then the other styles that fit its sizes and opening, each with
 * its trade-off and what it loses (6 December 2026: the offer had often one style, and nothing said why not others).
 * One per kind of box (two styles building the same record are one) and one per line (two that read the same, as a
 * reverse and a straight tuck do, are one). The design's own kind of box is offered when the known way of making it
 * does better (6 December 2026: a box glued from five boards was never offered its own tray folded from one piece,
 * since it read the same). Best first: the most advantages over drawbacks, then the least board, then the fewest
 * joints.
 */
export function offer(box: BoxRead, cur: Measure, own: string | null, xs: (Built | null)[], o: { all?: boolean } = {}): Candidate[] {
  const mine = recordKey(box.record);
  const intent = intentFromBox(box);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const b of xs) {
    if (!b || (own && b.variant === own) || seen.has(b.record)) continue;
    const allowed = isStyleAllowedForIntent(b.style, intent);
    if (!allowed && !o.all) continue;
    const advs = advantages(cur, b.measure);
    const same = b.record === mine;
    // the design's own kind of box, made no better: it is the design
    if (same && !advs.length) continue;
    seen.add(b.record);
    const loses = cur.traits.filter((t) => !b.measure.traits.includes(t));
    const meaningfulAdvs = advs.filter(
      (a) =>
        a.kind !== 'trait' ||
        !((a.trait === 'window' && !intent.hasWindow) || (a.trait === 'hangs' && !intent.hasHanger) || (a.trait === 'tearStrip' && !intent.hasTearStrip)),
    );
    const c: Candidate = { style: b.style, params: b.design.template!.params, variant: b.variant, measure: b.measure, advantages: advs, drawbacks: drawbacks(cur, b.measure), better: false, loses, same };
    c.better = allowed && !loses.length && meaningfulAdvs.length > 0 && net({ advantages: meaningfulAdvs, drawbacks: c.drawbacks }) >= 0;
    if (c.better || o.all) out.push(c);
  }
  const { nonDominated, dominated } = paretoFilter(out.filter((c) => c.better), intent, { sameFamily: true });
  for (const d of dominated) d.better = false;
  const globalFront = new Set(paretoFilter(nonDominated, intent).nonDominated);
  const lines = new Set<string>();
  // the others (when `all`): those that keep what the design is good for first, then intent-preserving first
  const rest = o.all ? out.filter((c) => !c.better) : [];
  const others = o.all
    ? rankCandidates(rest).sort((x, y) => {
        const l = x.loses.length - y.loses.length;
        if (l !== 0) return l;
        return (isStyleAllowedForIntent(x.style, intent) ? 0 : 1) - (isStyleAllowedForIntent(y.style, intent) ? 0 : 1);
      })
    : [];
  const betterFront = rankCandidates(nonDominated.filter((c) => globalFront.has(c)));
  const betterTail = rankCandidates(nonDominated.filter((c) => !globalFront.has(c)));
  const ranked = [...betterFront, ...betterTail, ...others];
  return ranked.filter((c) => {
    const k = JSON.stringify([c.advantages, c.drawbacks, c.loses, c.better]);
    if (lines.has(k)) return false;
    lines.add(k);
    return true;
  });
}

/** The known dielines that fit a box, best first (see `offer`; `all`: the others that fit after them); built all at once (the card builds them a few at a time). */
export function candidatesFor(d: Design, box: BoxRead | null = readBox(d), cur: Measure | null = box ? measure(d) : null, o: { all?: boolean } = {}): Candidate[] {
  if (!box || !cur) return [];
  return offer(box, cur, ownVariant(d), candidateStyles(box.material).map((s) => buildStyle(s, box)), o);
}

/** Advantages less drawbacks, each one, the cut's length a half (it costs the cutter's time, not the box's use). */
const weight = (a: Advantage | Drawback) => (a.kind === 'shorterCut' || a.kind === 'longerCut' ? 0.5 : 1);
export const net = (c: Pick<Candidate, 'advantages' | 'drawbacks'>) => c.advantages.reduce((s, a) => s + weight(a), 0) - c.drawbacks.reduce((s, a) => s + weight(a), 0);
export const rankCandidates = (xs: Candidate[]) => [...xs].sort((a, b) => net(b) - net(a) || a.measure.board - b.measure.board || a.measure.glue + a.measure.tabs - (b.measure.glue + b.measure.tabs));

// ---------------------------------------------------------------------------------------------------------------------
// Using one

/** A board's place in a box: its base, a wall by the base edge it stands on, or its lid. */
type Role = 'base' | 'lid' | `wall-${string}`;

/** The boards of a design's box by role. */
export function rolesOf(d: Design): Map<Role, string> {
  const out = new Map<Role, string>();
  const tray = mainTray(d);
  if (!tray) {
    const fb = recogniseFreehandBox(d);
    if (!fb) return out;
    out.set('base', fb.baseId);
    for (const e of ['e0', 'e1', 'e2', 'e3'] as const) if (fb.wallIds[e]) out.set(`wall-${e}`, fb.wallIds[e]!);
    if (fb.lidId) out.set('lid', fb.lidId);
    return out;
  }
  const t = d.trays[tray];
  // an open base is no board of the box (it only places the walls)
  if (t.base !== 'open' && d.panels[t.baseId]) out.set('base', t.baseId);
  for (const r of trayRing(d, t)) out.set(`wall-${r.edge}`, r.wall);
  const lid = boxLid(d, tray);
  const lidId = 'lid' in lid ? lid.lid : 'top' in lid ? lid.top : null;
  if (lidId && d.panels[lidId]) out.set('lid', lidId);
  return out;
}

/** The boards of the target box and its owned lid/sleeve, which a swap replaces (never unrelated trays or custom boards). */
function boxBoards(d: Design): Set<string> {
  return new Set(scopeBox(d)?.ownedPanels ?? []);
}

/** The student's shapes on a board: all of a hand-made board's; those a template did not make itself (excluding derived motion cuts). */
function mine(d: Design, id: string, fresh: Design | null): Detail[] {
  const P = d.panels[id];
  if (!P) return [];
  const raw = fresh ? studentDetails(P.details, fresh.panels[id]?.details ?? []).mine : P.details;
  return raw.filter((dt) => !dt.id.startsWith('mot:'));
}

/** What a swap cannot take along (boards by id in the old design): boards outside the box, and shapes on a board the new box has no place for. */
export type LeftBehind = { boards: string[]; shapes: { board: string; n: number }[] };

/** What using `params` of `structure` for the design would leave behind (named before the swap). */
export function leftBehind(d: Design, structure: string, params: Params): LeftBehind {
  const def = templateById(structure);
  if (!def) return { boards: [], shapes: [] };
  const next = generate(def, d.material, params);
  const divs = oldDividers(d);
  const { left } = carry(d, next, divs);
  left.boards.push(...withDividerJoint(d, next, () => placeDividers(next, divs)).left.map((x) => x.id));
  return left;
}

/** The dividers in a design's box, as a swap carries them. */
function oldDividers(d: Design): DividerCarry[] {
  const tray = mainTray(d);
  if (tray) return dividersOf(d, tray, freshOf(d));
  return recogniseFreehandBox(d)?.dividers ?? [];
}

/** The joint the student chose for dividers goes with them (one material, so it is one the new box can make). */
function withDividerJoint<T>(old: Design, next: Design, fn: () => T): T {
  const j = jointsOf(old)?.divider;
  if (j && jointsOf(next)?.divider !== j) patchJoints(next, { divider: j });
  return fn();
}

/** The design as it was made by its template at its words (its own shapes), when it was made by one. */
function freshOf(d: Design): Design | null {
  const t = d.template && templateById(d.template.id);
  return t ? generate(t, d.material, d.template!.params) : null;
}

function carry(old: Design, next: Design, divs: DividerCarry[]): { moves: { to: string; shapes: Detail[] }[]; left: LeftBehind } {
  const fresh = freshOf(old);
  const from = rolesOf(old), to = rolesOf(next);
  // the box's dividers are carried on their own (placeDividers)
  const inBox = new Set([...boxBoards(old), ...divs.map((x) => x.id)]);
  const left: LeftBehind = { boards: [], shapes: [] };
  const moves: { to: string; shapes: Detail[] }[] = [];
  for (const id of old.order) {
    const P = old.panels[id];
    if (!P || inBox.has(id)) continue;
    // a board the student added (a template's own boards go with its box)
    if (!fresh || !fresh.panels[id]) left.boards.push(id);
  }
  for (const [role, id] of from) {
    const shapes = mine(old, id, fresh);
    if (!shapes.length) continue;
    const q = to.get(role);
    if (!q) {
      left.shapes.push({ board: id, n: shapes.length });
      continue;
    }
    const P = old.panels[id], Q = next.panels[q];
    const [pu, pv] = unit(P.frame), [qu, qv] = unit(Q.frame);
    const sameAxes = v3dot(pu, qu) > 0.9999 && v3dot(pv, qv) > 0.9999;
    const mapped = shapes.map((x) => {
      const copy = JSON.parse(JSON.stringify(x)) as Detail;
      if (sameAxes) {
        copy.cx = x.cx - P.w / 2 + Q.w / 2;
        copy.cy = x.cy - P.h / 2 + Q.h / 2;
        return copy;
      }
      const dx = x.cx - P.w / 2, dy = x.cy - P.h / 2;
      const wOff = v3add(v3mul(pu, dx), v3mul(pv, dy));
      copy.cx = Q.w / 2 + v3dot(wOff, qu);
      copy.cy = Q.h / 2 + v3dot(wOff, qv);
      const ang = (Math.atan2(v3dot(pu, qv), v3dot(pu, qu)) * 180) / Math.PI;
      if (Math.abs(ang) > 1e-4) copy.rot = (((copy.rot ?? 0) + ang) % 360 + 360) % 360 || undefined;
      return copy;
    });
    moves.push({ to: q, shapes: mapped });
  }
  return { moves, left };
}

const unit = (f: Panel['frame']): [V3, V3, V3] => {
  const u = v3norm(f.u), v = v3norm(f.v);
  return [u, v, v3norm(v3cross(u, v))];
};

/**
 * The design swapped for a known dieline (`structure` at `params`): built afresh at its words, set where the old box
 * stood (its base's middle and turn), the student's shapes moved onto the same boards of the new box; the design's
 * name, sheet settings, mission and quantities kept. Returns it and what was left behind.
 */
export function swapForDieline(old: Design, structure: string, params: Params): { design: Design; left: LeftBehind } | null {
  const scope = scopeBox(old);
  if (scope && scope.unrelatedTrays.length > 0) return null;
  const def = templateById(structure);
  if (!def) return null;
  const d = generate(def, old.material, params);
  d.id = old.id;
  d.name = old.name;
  d.sheetMargin = old.sheetMargin;
  d.sheetSpacing = old.sheetSpacing;
  d.strongFlaps = old.strongFlaps;
  d.allowRotate = old.allowRotate;
  if (old.leftovers) d.leftovers = old.leftovers.map((l) => ({ ...l }));
  if (old.backFold) d.backFold = old.backFold;
  if (old.split) d.split = old.split;
  if (old.sizes) d.sizes = JSON.parse(JSON.stringify(old.sizes));
  if (old.mission) d.mission = { ...old.mission };
  if (old.materials) d.materials = JSON.parse(JSON.stringify(old.materials));
  // where the old box stood: its base's middle and axes
  const ot = mainTray(old), nt = mainTray(d);
  const fb = !ot ? recogniseFreehandBox(old) : null;
  const ob = ot ? old.panels[old.trays[ot].baseId] : fb ? old.panels[fb.baseId] : undefined;
  const nb = nt && d.panels[d.trays[nt].baseId];
  if (ob && nb) {
    const co = toWorld(ob.frame, ob.w / 2, ob.h / 2, 0), cn = toWorld(nb.frame, nb.w / 2, nb.h / 2, 0);
    const bo = unit(ob.frame), bn = unit(nb.frame);
    const turn = (x: V3): V3 => bn.reduce<V3>((s, b, i) => v3add(s, v3mul(bo[i], v3dot(x, b))), [0, 0, 0]);
    const roots = new Set(d.order.filter((id) => !Object.values(d.connections).some((c) => c.grown && c.b.panelId === id)));
    for (const id of roots) {
      const f = d.panels[id].frame;
      d.panels[id].frame = { ...f, o: v3add(co, turn(v3sub(f.o, cn))), u: turn(f.u), v: turn(f.v) };
    }
    solve(d);
  }
  // what goes inside it stands on the new base
  if (old.contents && nt) d.contents = old.contents.map((c) => ({ ...c, baseId: d.trays[nt].baseId }));
  const divs = oldDividers(old);
  const { moves, left } = carry(old, d, divs);
  for (const m of moves) d.panels[m.to].details.push(...m.shapes.map((x, i) => ({ ...x, id: `${x.id}-m${i}` })));
  solve(d);
  // the dividers stand in the new box where they stood in the old, the student's shapes on them the same place from
  // their middle; one that finds no place there is named with what is left behind
  const pd = withDividerJoint(old, d, () => placeDividers(d, divs));
  for (const { from, id } of pd.placed) {
    const Q = d.panels[id];
    if (from.shapes.length) Q.details.push(...from.shapes.map((x, i) => ({ ...JSON.parse(JSON.stringify(x)), id: `${x.id}-m${i}`, cx: x.cx - from.w / 2 + Q.w / 2, cy: x.cy - from.h / 2 + Q.h / 2 })));
  }
  left.boards.push(...pd.left.map((x) => x.id));
  // one box was asked for as many times as the old one's base
  const qtyBase = ot ? old.trays[ot].baseId : fb?.baseId;
  const q = qtyBase ? old.pieces[qtyBase]?.quantity : undefined;
  if (q && q > 1) for (const id of d.order) d.pieces[id] = { ...(d.pieces[id] ?? {}), quantity: q } as Design['pieces'][string];
  solve(d);
  return { design: d, left };
}

/** Put a swapped design in place of the one in the store's draft (every key of it, none of the old left over). */
export function replaceWith(x: Design, next: Design): void {
  const fresh = JSON.parse(JSON.stringify(next)) as Design;
  for (const k of Object.keys(x)) if (!(k in fresh)) delete (x as Record<string, unknown>)[k];
  Object.assign(x, fresh);
}
