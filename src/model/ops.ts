// Pure model operations. Each takes a Design (an immer draft when called
import { HANGER, TEAR } from './cartonRules';
import { planWings, reconcileWings } from './wings';
import { autoFlap } from './seams';
import { strongFlaps } from './strongFlaps';
import { closureCovers, closureOf, reachFor, reconcileClosures } from './closures';
import { endSpec, fitTopLids, planOpenTrays, reconcileHangers, reconcileTearStrips, reconcileTopLids, trayRing } from './cartons';
// from the store) and mutates it. `solve` re-derives everything that is
// owned by connections, so every operation ends with a consistent design.
import { pieceRoot, placementPiece } from './keys';
// shapes feed the edge layer: make sure the own-outline hook is installed
import './outline';
import type { BoardLine, CellGridOp, Connection, ConnectionKind, Design, Detail, DividerRec, LineType, RoundShape, DetailShape, DetailOp, FoldOver, MaterialProfile, P2, Panel, PanelCellGrid, PanelPlace, PinLid, SketchPt, Tray, WallCorner, WallInsert, WallSketch, Closure, EdgeFlap, EndFlap, EndSpec, FlapShape, TrayBottom, TrayTop, V3 } from './types';
import { clampCellGrid } from './cellGrid';
import { insideCornerExtensions, reconcileTrays, trayKinds, trayOf, trayWalls, wallHeight } from './trays';
import { fitSlotCorners, orderSlotCorners, setSlotCorners, slotCornersWhy, slotReachFor, slotTrayOf, slottableCorner } from './slotCorners';
import { reconcileShells } from './drawerShell';
import { FINGER_HOLE, fingerId, flatLip, followHost, freeLidSpot, grownPts as grownPtsOf, LAYER_LIP, lidBesideDefault, LID_RIM, lidOn, placeFlatLid, placeLid, PLUG_FIT, plugOutline, reconcileFlatLids, reconcileLids } from './lid';
import { KNUCKLE_PLAY, KNUCKLES, PIN_OPEN, pinFor, pinHoleId, pinLayout, reconcilePinLids, setBoard } from './pinHinge';
import { applyCornerRadius } from './cornerRadius';
import { applyEarHinges, earPin, earWhy } from './earHinge';
import { CHEST_OPEN, applyChestHinges, chestFrame, chestHaspPlan, chestLidHeight, chestMinLid, reconcileChestDiscs } from './chestHinge';
import { canMatch, copyProfile, leaderOf, linkMatch, pushToLeader, reconcileMatches, unlinkMatch } from './match';
import { edgeFreeSpans, spanFrame, spanOf } from './adapt';
import { pointInPolygon, polygonArea, segDistPoint } from '../geom/vec';
import { v3cross, v3dot, v3sub } from '../geom/v3';
import { cutPinJoints, hingedFrame } from './pinJoint';
import { panelNotches, panelOutline } from './geometry';
import { SCHEMA_VERSION } from './types';
import { edgeFeatureKind, flapDefaultLen } from './edgeFeatures';
import { boardEnding, hingeToFlap, LIP, refreshAutoFlaps, type Ending } from './endings';
import { DEFAULT_MATERIAL, bendOf, connectionsFor, matOf, minWeb, normalizeMaterials, slantFingers, tOf } from './materials';
import { allowedKinds, choiceFor, designKind, dividerKind, faceOrder, groupConnections, isDividerBoard, jointGroup, jointsOf, newTrayKinds, normalizeJoints, ownerMaterial, ownGroupJoints, pairKinds, patchJoints, type JointGroup } from './jointDefaults';
import { edgeLength, frameNormal, growFrame, GROUND_FRAME, matDir as matDirOf, toLocal as toLocalOf, toWorld as toWorldOfFrame, type GrowDir, type Seating } from './frame';
import { panelEdges as panelEdgesOf } from './edges';
import { flapClashes, GROOVE } from './foldChecks';
import { dividerRole, resetDividerPlans } from './dividerJoints';
import { applyTrims, fixFlatNets, fixKind, flatInfo, trayWallOn } from './flatnet';
import { applyCut, fitSplit } from './split';
import { patternWhy } from './bendPatterns';
import { bandOf } from './bands';
import { defaultEnd, defaultSeam, MIN_END, roundPts } from './round';
import { dividerSpan, isDivider, reconcileDividers, setDividerPos } from './dividers';
import { constructionSet, dropOrphansToFloor, dropToFloor, FLOOR_FRAME, flatOnHost, hostedOn, netRoot, placeCycle, placeFrame, removePanelRecord } from './place';
import { motionBoundaryPairs, reconcileMates } from './mate';
import { reconcileMotions } from './motion';
import { TURN_MAX } from './turn';
const toWorldOf = (p: Panel, x: number, y: number) => toWorldOfFrame(p.frame, x, y);
import { baseKey, connectionGeom, cornerAngle, cornerFit, findOpenSeams, minContact, rigidStock, seamContact, seamKey, seamKinds, seamStillFits, seamTypeOf, type OpenSeam } from './seams';
import { keepingStatedSizes } from './boxSize';
import { fitShapeSketch } from '../sketch/cutforge';
import { gaugeLayout, holeCentres, isPiece, partBox, partOutline, partParams, partPlate, puzzleLines, type PartSpec } from './parts';
import { FACE, edgeNeighbours, edgePieces, ek, findEdge, isRectSketch, rectEdgeIndex, rectSketch, segDir, segLength, sketchOf, sketchRing, straightRing, isCurveKey, type EdgeArg, type EdgeSeg } from './edges';
import { grooveUnderFlaps } from './settleDivider';

/** Deep copy that also works on immer drafts (structuredClone cannot clone a draft). */
const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1e6;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${rnd}${counter.toString(36)}`;
}

/** A copy of a design to keep beside it (milestone 86): a new id, its name marked as a copy. */
export function duplicateDesign(d: Design, suffix: string): Design {
  const c = structuredClone(d) as Design;
  c.id = newId('d');
  c.name = `${d.name || ''} ${suffix}`.trim();
  return c;
}

export function createDesign(material: MaterialProfile = DEFAULT_MATERIAL): Design {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('d'),
    name: '',
    material: { ...material },
    panels: {},
    order: [],
    connections: {},
    pieces: {},
    placements: {},
    trays: {},
    sheetSpacing: 3,
    sheetMargin: 5,
    strongFlaps: true,
  };
}

export const MIN_PANEL = 5;

/** Grown connection that makes `panelId` a child, if any. */
export function parentConnection(d: Design, panelId: string): Connection | undefined {
  return Object.values(d.connections).find((c) => c.grown && c.b.panelId === panelId);
}

/** Upright on its parent: a stored angle of 90°. */
export const squareUp = (angle: number) => Math.abs(angle - 90) < 1e-6;

export function seatingOf(kind: ConnectionKind, angle = 90): Seating {
  return kind === 'finger' || (kind === 'tabslot' && !squareUp(angle)) ? 'overlap' : 'onTop';
}

/**
 * The joint holding a board to what it stands on: a grown board's own
 * connection, or a standing board's (and a divider's) edge on its host's face.
 */
export function baseJointOf(d: Design, panelId: string): Connection | undefined {
  const g = parentConnection(d, panelId);
  if (g) return g;
  const host = d.panels[panelId]?.place?.host;
  if (!host) return undefined;
  return Object.values(d.connections).find((c) => !c.grown && ((c.a.panelId === panelId && c.b.panelId === host && c.b.edge === FACE) || (c.b.panelId === panelId && c.a.panelId === host && c.a.edge === FACE)));
}

/** Use the preferred joint when it is allowed here, otherwise the default (first) one. */
export function fitKind(c: Connection, allowed: ConnectionKind[], fallback?: ConnectionKind) {
  c.pref ??= c.kind;
  c.kind = allowed.includes(c.pref) ? c.pref : fallback && allowed.includes(fallback) ? fallback : allowed[0];
}

/**
 * Re-derive everything connections own: child frames and widths (parents
 * first), then every connection's joint geometry. A connection whose panels
 * no longer meet keeps its last valid geometry and is flagged `broken`.
 */
export function solve(d: Design) {
  settle(d);
  // automatic flaps follow their boards (milestone 161), once the boards are sized
  refreshAutoFlaps(d);
  // nets that do not fit their sheet are cut into pieces that do (milestone 69); then solved again
  for (let i = 0; i < 3 && fitSplit(d); i++) {
    settle(d);
    refreshAutoFlaps(d);
  }
  // the glue flaps strong where nothing is in the way, once every joint is where it is
  strongFlaps(d);
}

function settle(d: Design) {
  // inside-corner extensions and tray walls' sizes read the joints' kinds and the trays' flat-net plans as
  // they were at the start of a pass: when a pass changes them, solve again, so a design solved once
  // equals the same design solved twice (and re-opened from a file) (BUGFIX_PLAN B24, B25)
  for (let pass = 0; pass < 3; pass++) {
    const before = extensionInputs(d);
    solveOnce(d);
    // tray nets that would overlap when flat are changed so they lie flat (milestone 35)
    fixFlatNets(d, solveOnce);
    if (extensionInputs(d) === before) return;
  }
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.warn('CutForge: solve did not settle in 3 passes');
}

/**
 * A tray's wall and corner kinds are ones its base's material allows (BUGFIX_PLAN B25): after a
 * material change, the design's choice for that material, else the material's own defaults. Walls
 * are then sized and joined for them in this same pass.
 */
function fitTrayKinds(d: Design) {
  for (const tray of Object.values(d.trays ?? {})) {
    if (!d.panels[tray.baseId]) continue;
    const m = matOf(d, tray.baseId);
    const walls = connectionsFor(m, 90), corners = seamKinds(m, 'corner');
    const def = trayKinds(m);
    if (!walls.includes(tray.wallKind)) tray.wallKind = designKind(d, 'base', walls, m.kind) ?? (walls.includes(def.wallKind) ? def.wallKind : walls[0]);
    if (!corners.includes(tray.cornerKind)) tray.cornerKind = designKind(d, 'corner', corners, m.kind) ?? (corners.includes(def.cornerKind) ? def.cornerKind : corners[0]);
  }
}

/** What a pass reads before it re-fits it: every joint's kind, the trays' kinds and their plans. */
/**
 * The part of a base's edge a tray wall standing `offset` in from it covers: the edge of the ring inset by `offset`.
 * At an outside corner where the next edge also carries a wall of the tray standing in, the wall ends where the two
 * inset lines meet (`offset / tan(θ/2)` from the corner, θ the base's inside angle there); elsewhere (an inside
 * corner, an open side, a wall at the edge) it runs to the corner as before.
 * Null: the whole edge (a wall at the edge, or nothing to shorten).
 */
function insetSpan(d: Design, parent: Panel, edge: string, offset: number, trayId: string): [number, number] | null {
  if (offset <= 1e-6) return null;
  const e = findEdge(parent, edge), nb = edgeNeighbours(parent, edge);
  if (!e || !nb || isCurveKey(e.key)) return null;
  const L = segLength(e);
  const walled = (k: string) => Object.values(d.connections).some((x) => x.grown && x.trayId === trayId && x.a.panelId === parent.id && x.offset > 1e-6 && (x.a.edge === k || findEdge(parent, x.a.edge)?.key === k));
  // the inset at one end: from the turn between the edge and its neighbour there
  const cut = (other: EdgeSeg, before: boolean) => {
    if (isCurveKey(other.key) || !walled(other.key)) return 0;
    const inside = insideAngle(parent, e, other, before);
    if (inside === null) return 0;
    return offset / Math.tan(inside / 2);
  };
  const s0 = cut(nb[0], true), s1 = L - cut(nb[1], false);
  return s1 - s0 > MIN_PANEL && (Math.abs(s0) > 1e-6 || Math.abs(L - s1) > 1e-6) ? [s0, s1] : null;
}

/**
 * The base's inside angle (radians) at the corner between edge `e` and its neighbour `other` (the edge `before` it, or
 * after it). Null at an inside (reflex) corner, or where the two edges run on in line.
 */
function insideAngle(parent: Panel, e: EdgeSeg, other: EdgeSeg, before: boolean): number | null {
  const dir = (s: EdgeSeg) => {
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, n = Math.hypot(dx, dy) || 1;
    return { x: dx / n, y: dy / n };
  };
  const u = dir(e), v = dir(other);
  // the outline's turning direction (counter-clockwise: +1), so a turn reads as an inside angle either way
  const orient = Math.sign(panelEdgesOf(parent).reduce((a, x) => a + x.a.x * x.b.y - x.b.x * x.a.y, 0)) || 1;
  const [p, q] = before ? [v, u] : [u, v];
  const turn = Math.atan2(p.x * q.y - p.y * q.x, p.x * q.x + p.y * q.y);
  const inside = Math.PI - turn * orient;
  return inside >= Math.PI - 1e-6 || inside <= 1e-6 ? null : inside;
}

/**
 * A wall that is no tray's and spans its whole edge ends on a neighbour standing further in from the base's edge
 * than it does (tabs and slots into the base), where that neighbour rises from the same face, reaches the corner and
 * cannot end on this wall's face instead (its end edge is not in this wall's plane: this wall leans across it): at
 * the line of that neighbour's outer face, as it ended on the neighbour's outer face while both stood at the edge.
 * Otherwise it would run on through the neighbour (a wall kept at the edge by a design-wide change, such as a card
 * wall at 70° between two side walls changed to tabs and slots: the two collided and lost their edge-on-face joints).
 * Worked out on every solve, so the wall follows its neighbours back out. Null: the whole edge.
 */
function seatSpan(d: Design, parent: Panel, c: Connection): [number, number] | null {
  // (one cut to meet its neighbours ends on them already)
  if (d.panels[c.b.panelId]?.mitre) return null;
  if (c.trayId || isDividerOffset(d, c)) return null;
  const e = findEdge(parent, c.a.edge), nb = edgeNeighbours(parent, c.a.edge);
  if (!e || !nb || isCurveKey(e.key)) return null;
  const L = segLength(e);
  const pull = (other: EdgeSeg, before: boolean) => {
    if (isCurveKey(other.key)) return 0;
    const n = Object.values(d.connections).find(
      (x) => x.grown && x !== c && x.a.panelId === parent.id && x.dir === c.dir && d.panels[x.b.panelId] && (x.a.edge === other.key || findEdge(parent, x.a.edge)?.key === other.key),
    );
    if (!n || n.offset <= c.offset + 1e-6 || isDividerOffset(d, n)) return 0;
    // the neighbour reaches this corner (a tray wall runs to it unless its own next wall stands in too)
    if (!n.trayId && n.span) {
      const Ln = edgeLength(parent, n.a.edge), [a, b] = spanOf(parent, n.a.edge, n.span);
      if (before ? b < Ln - 1e-6 : a > 1e-6) return 0;
    }
    // the neighbour's end edge lies in this wall's plane (both upright, or it leans between upright walls): its end
    // stands on this wall's face, and this wall runs on past it as before (a back wall standing in between side walls)
    const t = tOf(d, parent.id);
    if (Math.abs(v3dot(frameNormal(growFrame(parent, c.a.edge, c.angle, c.dir, t)), growFrame(parent, n.a.edge, n.angle, n.dir, t).v)) < 1e-3) return 0;
    const inside = insideAngle(parent, e, other, before);
    if (inside === null) return 0;
    // where this wall's line (in by its own offset) meets the neighbour's outer face (in by its offset)
    return (n.offset + c.offset * Math.cos(inside)) / Math.sin(inside);
  };
  const s0 = pull(nb[0], true), s1 = L - pull(nb[1], false);
  return s1 - s0 > MIN_PANEL && (s0 > 1e-6 || L - s1 > 1e-6) ? [s0, s1] : null;
}

function extensionInputs(d: Design): string {
  // every joint's kind (tray walls are sized for theirs before the pass re-fits it), the trays' kinds and plans
  const kinds = Object.values(d.connections)
    .map((c) => `${c.id}:${c.kind}`)
    .sort()
    .join(',');
  const plans = Object.values(d.trays ?? {})
    .map((t) => `${t.id}:${t.wallKind}:${t.cornerKind}:${JSON.stringify(t.fixPlan?.extOn ?? {})}`)
    .sort()
    .join(',');
  return `${kinds}|${plans}`;
}

/** Grown boards that stand at (or, on tabs and slots, just in from) their parent's edge and may be cut to meet a neighbour. */
const meetsNeighbour = (d: Design, c: Connection) => c.grown && !!d.panels[c.b.panelId] && !c.span && c.kind !== 'lean' && c.kind !== 'pins' && !isDividerOffset(d, c);

/**
 * Walls beside a wall turned off square (`Connection.slant`): each of the two ends on the line where their outer faces
 * meet, as two faces of a shape do, so they are joined there along their whole height: the wall beside a leaning one
 * gets a slanted side, and two that lean the same way both do. (The owner, 25 December 2026: until now they stayed
 * rectangles, so a wall turned in cut through its neighbours' face and one turned out left the corner open.)
 */
function mitreWalls(d: Design) {
  for (const id of d.order) if (d.panels[id]?.mitre) delete d.panels[id].mitre;
  const turned = (c: Connection) => !!c.slant && !squareUp(c.angle);
  const walls = Object.values(d.connections).filter((c) => meetsNeighbour(d, c));
  if (!walls.some(turned)) return;
  const frameOf = (c: Connection) => growFrame(d.panels[c.a.panelId], c.a.edge, c.angle, c.dir, tOf(d, c.a.panelId), seatingOf(c.kind, c.angle), c.offset, tOf(d, c.b.panelId));
  // where a wall's outer face meets the other's, across the wall: at its foot and at its top
  const across = (c: Connection, n: Connection): [number, number] | null => {
    const f = frameOf(c), g = frameOf(n), N = frameNormal(g);
    const kx = v3dot(f.u, N), ky = v3dot(f.v, N), k0 = v3dot(v3sub(g.o, f.o), N);
    return Math.abs(kx) < 1e-3 ? null : [k0 / kx, (k0 - ky * d.panels[c.b.panelId].h) / kx];
  };
  // the stretch of its edge a wall covers before it is cut to meet the next
  const spanAt = (c: Connection, w: number) => (c.trayId ? insetSpan(d, d.panels[c.a.panelId], c.a.edge, c.offset, c.trayId) : null) ?? [0, w];
  type Cut = { id: string; by: [number, number] };
  let meets: { ends: Cut; starts: Cut }[] = [];
  for (const c of walls) {
    const parent = d.panels[c.a.panelId], e = findEdge(parent, c.a.edge), nb = edgeNeighbours(parent, c.a.edge);
    if (!e || !nb || isCurveKey(e.key)) continue;
    const n = walls.find((x) => x !== c && x.a.panelId === parent.id && x.dir === c.dir && findEdge(parent, x.a.edge)?.key === nb[1].key);
    // (an outside corner only: at an inside one the walls run past each other)
    if (!n || (!turned(c) && !turned(n)) || insideAngle(parent, e, nb[1], false) === null) continue;
    const end = across(c, n), start = across(n, c);
    if (!end || !start) continue;
    const w = segLength(e), s1 = spanAt(c, w)[1], s0 = spanAt(n, segLength(nb[1]))[0];
    meets.push({ ends: { id: c.b.panelId, by: [end[0] - s1, end[1] - s1] }, starts: { id: n.b.panelId, by: [s0 - start[0], s0 - start[1]] } });
  }
  // a wall whose two sides would cross, or leave next to nothing at its foot or its top, meets neither neighbour
  const least = (id: string) => {
    const e = meets.find((m) => m.ends.id === id)?.ends.by ?? [0, 0], s = meets.find((m) => m.starts.id === id)?.starts.by ?? [0, 0];
    return d.panels[id].w + Math.min(e[0] + s[0], e[1] + s[1]);
  };
  for (;;) {
    const thin = meets.flatMap((m) => [m.ends.id, m.starts.id]).find((id) => least(id) < Math.max(MIN_PANEL, 4 * tOf(d, id)));
    if (!thin) break;
    meets = meets.filter((m) => m.ends.id !== thin && m.starts.id !== thin);
  }
  const put = (x: Cut, side: 's' | 'e') => {
    if (x.by.every((k) => Math.abs(k) < 1e-6)) return;
    const p = d.panels[x.id];
    p.mitre = { s: p.mitre?.s ?? [0, 0], e: p.mitre?.e ?? [0, 0], [side]: x.by };
    dropSideTrim(p, side);
  };
  for (const m of meets) put(m.ends, 'e'), put(m.starts, 's');
}

/**
 * A wall grown after its leaning neighbour had its side trimmed to that board's near face as it was grown (`adaptiveSketch`),
 * and is then cut to meet it as well: twice, which left a spike at its foot and a side no joint fitted (the owner, 26
 * December 2026). Cut to meet it, it keeps only that cut.
 */
function dropSideTrim(p: Panel, side: 's' | 'e') {
  const s = p.sketch, edge = side === 's' ? 'e3' : 'e1';
  if (s?.kind !== 'wall' || !s.inserts?.some((k) => k.id.startsWith(`adapt${edge}_`))) return;
  s.inserts = s.inserts.filter((k) => !k.id.startsWith(`adapt${edge}_`));
  if (!s.inserts.length) delete s.inserts;
  if (s.corners) {
    delete s.corners[side === 's' ? 'bl' : 'br'];
    if (!Object.keys(s.corners).length) delete s.corners;
  }
}

/** A corner between two walls cut to meet (`Panel.mitre`): fingers where its angle takes them, else tabs, unless the student picked its joint. */
function fitMitredCorner(d: Design, c: Connection) {
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (c.grown || c.picked || !(A?.mitre || B?.mitre) || c.a.edge === FACE || c.b.edge === FACE) return;
  if ((c.pref ?? c.kind) !== 'finger') return;
  const fit = findEdge(A, c.a.edge) && findEdge(B, c.b.edge) ? cornerFit(A, c.a.edge, B, c.b.edge) : null;
  if (fit) (c.pref = 'finger'), (c.kind = slantFingers(cornerAngle(fit)) ? 'finger' : 'tabslot');
}

function solveOnce(d: Design) {
  // what the pin hinges take out of the boards is worked out afresh once they stand (`cutPinJoints`)
  for (const id of d.order) if (d.panels[id]?.hinge) delete d.panels[id].hinge;
  normalizeJoints(d);
  normalizeMaterials(d);
  d.trays ??= {};
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    p.sketch ??= parentConnection(d, id) ? { kind: 'wall' } : rectSketch(p.w, p.h);
    // a polygon sketch decides the bounding size
    if (p.sketch.kind === 'poly' && !isRectSketch(p)) {
      // the outline as drawn: a curve can bulge past its points
      const pts = p.sketch.pts.some((q) => q.curve) ? sketchRing(p).map((e) => e.a) : p.sketch.pts;
      p.w = Math.max(...pts.map((q) => q.x));
      p.h = Math.max(...pts.map((q) => q.y));
    }
  }
  reconcileWallSets(d);
  // a drawer's sleeve follows its drawer (7 December 2026)
  reconcileShells(d, (id, w, h) => scaleSketch(d.panels[id], w, h));
  // telescoping lids follow their boxes (milestone 71)
  reconcileLids(d);
  fitTrayKinds(d);
  fitSlotCorners(d);
  reconcileTrays(d, makeTrayWall);
  // cartons (milestone 68): a tuck top's lid, and an open tray's walls folded off each other
  reconcileTopLids(d);
  // a hanger carton's header (after pacxio)
  reconcileHangers(d);
  planOpenTrays(d);
  // round a tray's rounded corners (milestone 64)
  reconcileWings(d);
  dropOrphansToFloor(d);
  insideCornerExtensions(
    d,
    (baseId, key) => {
      const base = d.panels[baseId];
      // (slit slots: a box's walls standing in on tabs run on past each other too)
      const slotted = Object.values(d.trays).find((t) => t.baseId === baseId && t.slotCorners)?.id;
      const c = Object.values(d.connections).find((x) => x.grown && x.a.panelId === baseId && (x.offset === 0 || (!!slotted && x.trayId === slotted)) && Math.abs(x.angle - 90) < 1e-6 && (x.a.edge === key || (base && findEdge(base, x.a.edge)?.key === key)));
      return c?.b.panelId;
    },
    (a, b) => Object.values(d.connections).find((x) => !x.grown && ((x.a.panelId === a && x.b.panelId === b) || (x.a.panelId === b && x.b.panelId === a)))?.kind,
  );
  orderSlotCorners(d);
  mitreWalls(d);
  // dividers find their ends on the boards around them (milestone 44)
  reconcileDividers(d);
  // placed panels (milestone 28) follow their host: hosts first, in the same pass as grown panels (a host may be grown)
  const placed = d.order.filter((id) => d.panels[id]?.place && !parentConnection(d, id));
  const derive = (id: string) => {
    const p = d.panels[id];
    const f = p?.place && placeFrame(d, p.place, p);
    if (f) p.frame = f;
  };
  const done = new Set<string>(d.order.filter((id) => !parentConnection(d, id) && !(d.panels[id]?.place && d.panels[id].place!.host !== null)));
  for (const id of placed) if (d.panels[id].place!.host === null) derive(id);
  const waiting = placed.filter((id) => d.panels[id].place!.host !== null);
  const pending = Object.values(d.connections).filter((c) => c.grown);
  let progress = true;
  while ((pending.length || waiting.length) && progress) {
    progress = false;
    for (let i = 0; i < waiting.length; i++) {
      const id = waiting[i], host = d.panels[id].place!.host!;
      if (d.panels[host] && !done.has(host)) continue;
      waiting.splice(i--, 1);
      progress = true;
      derive(id);
      done.add(id);
    }
    for (let i = 0; i < pending.length; i++) {
      const c = pending[i];
      if (!done.has(c.a.panelId)) continue;
      pending.splice(i--, 1);
      progress = true;
      const parent = d.panels[c.a.panelId], child = d.panels[c.b.panelId];
      if (!parent || !child) continue;
      done.add(child.id);
      // the parent edge is gone (a vertex was deleted): keep the panel where it was, flagged
      if (!findEdge(parent, c.a.edge)) continue;
      const ok = pairKinds(d, c);
      // (a leaning board of a template, or of a design from before the slant joints, stays as it was held)
      const fits = c.slant || squareUp(c.angle) ? ok : ok.filter((k) => k !== 'finger' && k !== 'tabslot');
      fitKind(c, fits, designKind(d, 'base', fits, matOf(d, child.id).kind));
      // turned off square it is joined at the edge itself; upright again, tabs and slots stand in from it as before
      if (c.slant && !c.trayId && !isDividerOffset(d, c)) {
        if (c.kind === 'finger' || (c.kind === 'tabslot' && !squareUp(c.angle))) c.offset = 0;
        else if (c.kind === 'tabslot' && c.offset === 0) c.offset = defaultOffset(d, c.kind, parent.id);
      }
      // a tray wall changed so its net lies flat; a tray wall stands in by its joint's own offset
      if (c.trayId) fixKind(d, c);
      // a fold cut so the net fits its sheet, or where the student asked (milestone 69)
      applyCut(d, c);
      if (c.trayId) c.offset = defaultOffset(d, c.kind, parent.id, c.angle);
      // part of the edge (a partial width); a tray wall standing in from the edge spans the inset ring's edge, so
      // its ends meet its neighbours' instead of running past them (QA 2026-11-20 J-a: with tabs and slots into
      // the base, the walls stood 3 mm in at full length, crossed at the corners and became half-laps)
      // (a board hinged on pins is cut to the walls beside it where they stand: `cutPinJoints`)
      const span = c.kind === 'pins' ? (c.span ?? null) : c.trayId ? insetSpan(d, parent, c.a.edge, c.offset, c.trayId) : (c.span ?? seatSpan(d, parent, c));
      child.frame = (c.kind === 'pins' ? hingedFrame(d, c) : null) ?? spanFrame(parent, c.a.edge, c.angle, c.dir, tOf(d, parent.id), seatingOf(c.kind, c.angle), c.offset, span, tOf(d, child.id));
      const [s0, s1] = spanOf(parent, c.a.edge, span);
      child.w = s1 - s0;
      child.h = Math.max(child.h, MIN_PANEL);
      done.add(child.id);
    }
  }
  // persistent cross-board feature mates (M0) follow their anchors rigidly
  reconcileMates(d);
  // hardware-free moving mechanisms (M1+) derive bores, mortises, rails, and sheet-cut helpers
  reconcileMotions(d);
  // matched walls take their leader's top outline (milestone 71)
  reconcileMatches(d);
  const guides = constructionSet(d);
  // a tuck top's lid reaches the front wall (milestone 68)
  fitTopLids(d);
  // the corners' bands once the walls stand: their kinds (plywood strips keyed shut and for the sheet)
  planWings(d);
  // lids that seal their box get their closure (milestone 67)
  // Flat lids (milestone 79): beside their box, their tabs and slots with its walls
  reconcileFlatLids(d, (t) => trayRing(d, t).map((r) => r.wall));
  // milestone 176: pin-hinged lids on their boxes, their knuckles on the hinge line
  reconcilePinLids(d);
  // boards hinged on pins, and the boards round them (25 December 2026)
  cutPinJoints(d);
  // an integrated hinge's discs in their knuckles (6 December 2026)
  reconcileChestDiscs(d);
  reconcileClosures(d);
  // the dividers' joints are planned afresh (DIVIDER_JOINTS_PLAN.md): the boards may have moved
  resetDividerPlans(d as Design);
  const floors = new Set(Object.values(d.trays).filter((t) => t.base === 'open' && t.net?.through).map((t) => t.baseId));
  for (const c of Object.values(d.connections)) {
    // construction panels are never joined: their connections carry no joint
    // (but a divider's foot in a bottom of flaps is one: its slots go through them)
    if (guides.has(c.a.panelId) || (guides.has(c.b.panelId) && !(floors.has(c.b.panelId) && dividerRole(d as Design, c as Connection)?.foot))) {
      delete c.geom;
      c.broken = false;
      delete c.thin;
      continue;
    }
    // a made model's seam keeps the kind it was made with (milestone 123)
    if (!c.grown && !c.wing && c.kind !== 'closure' && !c.bandEnd && !c.seam) {
      const ok = pairKinds(d, c);
      fitKind(c, ok, choiceFor(d, c, ok, ownerMaterial(d, c).kind));
      // a tray corner made a fold so a wall lies flat beside its neighbour
      if (c.trayId || c.hingeOf) fixKind(d, c);
      fitMitredCorner(d, c);
    }
    const g = connectionGeom(d as Design, c as Connection);
    if (g) {
      c.geom = g;
      c.broken = false;
      delete c.thin;
    } else {
      c.broken = true;
      const contact = seamContact(d as Design, c as Connection);
      if (contact > 0 && contact < minContact(d as Design, c)) c.thin = true;
      else delete c.thin;
    }
  }
  // a carton's tear strip on its walls (after pacxio), once its glue seam's kind is known (the band keeps clear of its flap)
  reconcileTearStrips(d);
  // an integrated hinge's knuckles, pins and clearances, on the joints just worked out
  applyChestHinges(d, (id) => parentConnection(d, id) ?? null);
  // an ear hinge's ears, holes and the back wall lowered under its lid
  applyEarHinges(d, (id) => parentConnection(d, id) ?? null);
  applyCornerRadius(d, (id) => parentConnection(d, id) ?? null);
  applyTrims(d);
}

/** A wall of a wall set derived from `<wallId>` for piece n of its edge: `<wallId>~n`. */
export const derivedOf = (id: string): { base: string; n: number } | null => {
  const m = /^(.*)~(\d+)$/.exec(id);
  return m ? { base: m[1], n: Number(m[2]) } : null;
};

/** World point of a panel-local point. */
const worldAt = (p: Panel, x: number, y: number) => {
  const f = p.frame;
  return [f.o[0] + f.u[0] * x + f.v[0] * y, f.o[1] + f.u[1] * x + f.v[1] * y, f.o[2] + f.u[2] * x + f.v[2] * y] as [number, number, number];
};

/**
 * Wall sets (POLYGONS_AND_CUTS.md §6): a wall is attached to an edge key, and
 * one physical wall stands on each surviving piece of that edge. When a cut
 * splits the edge, wall `<id>~n` is made for piece n with the wall's settings
 * and the shapes whose centre lies on that piece; the set keeps one height,
 * angle and joint. When a piece disappears, its wall is removed if it has no
 * shapes of its own, and otherwise kept and flagged broken.
 */
export function reconcileWallSets(d: Design) {
  for (const c of Object.values(d.connections)) {
    if (!c.grown || c.a.edge.includes('#') || derivedOf(c.b.panelId)) continue;
    const parent = d.panels[c.a.panelId], wall = d.panels[c.b.panelId];
    if (!parent || !wall) continue;
    const pieces = edgePieces(parent, c.a.edge);
    const split = pieces.length > 1 && pieces[0].key.includes('#');
    for (let n = 1; n < (split ? pieces.length : 1); n++) {
      const id = `${wall.id}~${n}`;
      const cid = `${c.id}~${n}`;
      if (!d.panels[id]) {
        const dir = segDir(pieces[0]);
        const s0 = (pieces[n].a.x - pieces[0].a.x) * dir.x + (pieces[n].a.y - pieces[0].a.y) * dir.y;
        const L = segLength(pieces[n]);
        const moved = wall.details.filter((dt) => dt.cx >= s0 - 1e-9 && dt.cx <= s0 + L + 1e-9);
        wall.details = wall.details.filter((dt) => !moved.includes(dt));
        d.panels[id] = { ...plain({ ...wall, details: [] }), id, details: moved.map((dt) => ({ ...dt, cx: dt.cx - s0 })) };
        const at = d.order.indexOf(wall.id);
        d.order.splice(at + n, 0, id);
        d.pieces[id] = { quantity: d.pieces[wall.id]?.quantity ?? 1 };
      }
      d.panels[id].broken = false;
      // (a wall on part of an edge keeps its part on the first piece; the walls on the other pieces take their whole piece)
      if (!d.connections[cid]) d.connections[cid] = { ...plain({ ...c, geom: undefined, span: undefined }), id: cid, a: { panelId: parent.id, edge: `${c.a.edge}#${n}` }, b: { panelId: id, edge: 'e0' } };
      // one set: the same height, angle and joint
      const dc = d.connections[cid];
      Object.assign(dc, { kind: c.kind, pref: c.pref, angle: c.angle, dir: c.dir, offset: c.offset, fingers: c.fingers, tabs: c.tabs, flap: c.flap, foldDir: c.foldDir, trayId: c.trayId });
      if (c.tabWidth) dc.tabWidth = c.tabWidth;
      else delete dc.tabWidth;
      d.panels[id].h = wall.h;
    }
    // derived walls whose piece is gone
    for (const id of [...d.order]) {
      const dv = derivedOf(id);
      if (!dv || dv.base !== wall.id || (split && dv.n < pieces.length)) continue;
      const p = d.panels[id];
      if (!p) continue;
      if (!p.details.length && !Object.values(d.connections).some((x) => x.grown && x.a.panelId === id)) removePanelRecord(d, id);
      else p.broken = true;
    }
  }
}

/** Stand a tray wall on a base edge (reconciliation): stable ids `<tray>/<edge>`. */
function makeTrayWall(d: Design, tray: Tray, edge: string) {
  const base = d.panels[tray.baseId];
  if (!base) return;
  const id = `${tray.id}/${edge}`, cid = `${tray.id}/c/${edge}`;
  const kind = tray.wallKind;
  if (!d.panels[id]) {
    d.panels[id] = { id, name: `${d.order.length + 1}`, w: edgeLength(base, edge), h: Math.max(MIN_PANEL, wallHeight(d, kind, tray.height, base.id)), sketch: { kind: 'wall' }, frame: base.frame, details: [], ...(base.material ? { material: base.material } : {}) };
    d.order.push(id);
    d.pieces[id] = { quantity: 1 };
  }
  if (!d.connections[cid])
    d.connections[cid] = {
      id: cid,
      kind,
      pref: kind,
      a: { panelId: base.id, edge },
      b: { panelId: id, edge: 'e0' },
      grown: true,
      angle: 90,
      dir: 'up',
      offset: defaultOffset(d, kind, base.id),
      fingers: null,
      tabs: null,
      flap: null,
      foldDir: 'valley',
      trayId: tray.id,
    };
}

/**
 * Extrude a base into a tray: a wall at 90° on every straight edge, all at
 * outer height `height`, with the material's default wall and corner joints.
 */
export function addTray(d: Design, baseId: string, height: number, kinds?: Partial<Pick<Tray, 'wallKind' | 'cornerKind' | 'flat' | 'pin' | 'openEdges' | 'tabLen' | 'base' | 'top' | 'bottom' | 'insideCorners'>>): string | null {
  const base = d.panels[baseId];
  if (!base || parentConnection(d, baseId) || Object.values(d.trays ?? {}).some((t) => t.baseId === baseId)) return null;
  // a circle or an oval walled gets its seam flat (milestone 65): a straight place for its one wall, where its strip starts and closes
  if (needsSeam(base)) base.sketch = withSeam(d, base).sketch;
  const id = newId('tr');
  d.trays ??= {};
  // a corrugated round box's wall is its own piece (milestone 66): its strip then lies on the sheet with the flutes up the wall, as a smooth bend needs
  const roundCorr = base.sketch.kind === 'poly' && !!base.sketch.round && matOf(d, baseId).kind === 'corrugated' ? { wallKind: 'tabslot' as const } : {};
  d.trays[id] = { id, baseId, height: Math.max(MIN_PANEL + tOf(d, baseId), height), ...newTrayKinds(d, baseId), ...roundCorr, openEdges: [], ...kinds };
  // an open base (milestone 68): its walls are not joined to it
  if (d.trays[id].base === 'open') d.trays[id].wallKind = 'butt';
  solve(d);
  for (const w of trayWalls(d, id)) connectSeams(d, w);
  // slit slots are the design's choice for corners (a box of its own: a lid's tray is made with its corner joint said)
  if (!kinds?.cornerKind && jointsOf(d, matOf(d, baseId).kind)?.corner === 'halflap') setSlotCorners(d, id, {});
  return id;
}

/**
 * A telescoping lid for a box's tray (milestone 71, PACKAGING_PLAN.md §6.3): a
 * shallow tray of the box's outline grown by its wall's thickness and the
 * clearance, turned over on top of it (a hat-box lid). Its rim is `rim` mm
 * deep. Null when the tray already has one or is a lid itself.
 */
export function addLid(d: Design, trayId: string, rim = LID_RIM): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || !d.panels[box.baseId]) return null;
  const B = d.panels[box.baseId];
  const id = addRootPanel(d, 0, 0, B.w, B.h);
  const lid = d.panels[id];
  if (B.material) lid.material = B.material;
  placeLid(d, lid, box);
  const tid = addTray(d, id, rim + tOf(d, id), { cornerKind: newTrayKinds(d, id).cornerKind });
  if (!tid) return null;
  d.trays[tid].lidOf = trayId;
  // beside the box (milestone 76): moved along until its spot is free
  const free = freeLidSpot(d, box, lid);
  if (free) d.trays[tid].lidAt = free;
  solve(d);
  return tid;
}

/**
 * A Flat lid on a box (milestone 79): one board beside the box, the base's
 * outline grown by the lip, held by tabs on the walls' tops through its slots.
 * Returns the lid's id, or null when the box has a lid of its own already.
 */
export function addFlatLid(d: Design, trayId: string): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || !d.panels[box.baseId] || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId)) return null;
  const B = d.panels[box.baseId];
  const id = addRootPanel(d, 0, 0, B.w, B.h);
  const L = d.panels[id];
  if (B.material) L.material = B.material;
  L.lidOf = { tray: trayId, kind: 'flat' };
  placeFlatLid(d, L, box);
  const free = freeLidSpot(d, box, L, flatLip(d, box));
  if (free) box.lidAt = free;
  solve(d);
  return id;
}

/**
 * A Drop-in lid in a box (milestone 80): one board inside the walls resting on
 * the dividers, with a finger hole clear of them; it lies beside the box.
 * Returns its id, or null when the box has a lid of its own already.
 */
export function addDropinLid(d: Design, trayId: string): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || !d.panels[box.baseId] || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId)) return null;
  const B = d.panels[box.baseId];
  const id = addRootPanel(d, 0, 0, B.w, B.h);
  const L = d.panels[id];
  if (B.material) L.material = B.material;
  L.lidOf = { tray: trayId, kind: 'dropin' };
  L.details.push({ id: fingerId(id), shape: 'circle', op: 'cut', cx: B.w / 2, cy: B.h / 2, w: FINGER_HOLE, h: FINGER_HOLE, rot: 0 } as Detail);
  solve(d);
  if (!d.panels[id]) return null;
  const free = freeLidSpot(d, box, d.panels[id], 0);
  if (free) {
    box.lidAt = free;
    solve(d);
  }
  return id;
}

/**
 * Glue two boards face to face (milestone 173, E1): a `laminate` joint between them, kept whatever the editor's
 * automatic seams do (`auto: false`). Its geometry is found by `solve`; it is broken while they do not lie face to face.
 */
export function laminateBoards(d: Design, a: string, b: string): string | null {
  if (!d.panels[a] || !d.panels[b] || a === b) return null;
  const old = Object.values(d.connections).find((c) => c.kind === 'laminate' && pairKey(c.a.panelId, c.b.panelId) === pairKey(a, b));
  if (old) return old.id;
  const cid = newId('c');
  d.connections[cid] = { id: cid, kind: 'laminate', pref: 'laminate', a: { panelId: a, edge: FACE }, b: { panelId: b, edge: FACE }, grown: false, angle: 0, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: false };
  return cid;
}

/** A board placed on a host's face (1: its material side, -1: its plane), flat or standing on a line there, with an outline of its own. */
export function placeBoardOn(d: Design, host: string, place: Omit<PanelPlace, 'host'>, pts: SketchPt[], id = newId('p')): string {
  const H = d.panels[host];
  const w = Math.max(...pts.map((q) => q.x)), h = Math.max(...pts.map((q) => q.y));
  d.panels[id] = {
    id,
    name: `${d.order.length + 1}`,
    w,
    h,
    sketch: { kind: 'poly', pts, edgeIds: pts.map((_, i) => `e${i}`) },
    frame: H.frame,
    details: [],
    place: { host, ...place },
    ...(H.material ? { material: H.material } : {}),
  };
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  const f = placeFrame(d, d.panels[id].place!, d.panels[id]);
  if (f) d.panels[id].frame = f;
  return id;
}

/** A standing board's side: the one that puts its material towards `inward` (host-local) from its line. */
export function sideTowards(d: Design, host: string, place: Omit<PanelPlace, 'host' | 'side'>, inward: P2): 1 | -1 {
  const H = d.panels[host];
  const f = placeFrame(d, { host, ...place, side: 1 });
  if (!f || !H) return 1;
  const w: V3 = [0, 1, 2].map((k) => H.frame.u[k] * inward.x + H.frame.v[k] * inward.y) as V3;
  const m = matDirOf(f);
  return m[0] * w[0] + m[1] * w[1] + m[2] * w[2] >= 0 ? 1 : -1;
}

/** How deep a brim's strips stand under its lid (mm), for a box this tall inside. */
export const brimDepth = (h: number, t: number) => Math.round(Math.max(8, 2 * t + 2, Math.min(20, h / 4)));

/**
 * A layered lid on a box (milestone 173, UniversalBox's *flat* and *flatbrim*; plywood): one board as large as the box
 * and a hair (`LAYER_LIP`), lying beside it as the other lids of its own do, and under it either a *plug* (a board the
 * box's inside less the play, glued face to face) or a *brim* (four strips standing under it just inside the walls,
 * in slots, stopping short of each other at the corners). Returns the top's id, or null.
 */
export function addLayeredLid(d: Design, trayId: string, kind: 'plug' | 'brim'): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || !d.panels[box.baseId] || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId)) return null;
  const B = d.panels[box.baseId];
  if (B.sketch.kind !== 'poly') return null;
  const id = addRootPanel(d, 0, 0, B.w, B.h);
  const L = d.panels[id];
  if (B.material) L.material = B.material;
  L.lidOf = { tray: trayId, kind };
  placeFlatLid(d, L, box);
  const t = tOf(d, box.baseId);
  if (kind === 'plug') {
    const o = plugOutline(d, box);
    if (!o) return id;
    const plug = placeBoardOn(d, id, { face: -1, x: o.x0 + LAYER_LIP, y: o.y0 + LAYER_LIP, rot: 0, pose: 'flat' }, o.pts.map((q) => ({ ...q })));
    laminateBoards(d, id, plug);
  } else {
    // the strips' outer faces the play inside the walls; each stops a gap short of the strips across its ends
    const W = B.w, D = B.h, s = t + PLUG_FIT, gap = 2, c = s + t + gap;
    const hb = brimDepth(box.height - t, t);
    const strip = (x: number, y: number, rot: number, len: number, inward: P2) => {
      if (len < 10) return;
      const pl = { face: -1 as const, x: x + LAYER_LIP, y: y + LAYER_LIP, rot, pose: 'standing' as const };
      placeBoardOn(d, id, { ...pl, side: sideTowards(d, id, pl, inward) }, [{ x: 0, y: 0 }, { x: len, y: 0 }, { x: len, y: hb }, { x: 0, y: hb }]);
    };
    strip(c, s, 0, W - 2 * c, { x: 0, y: 1 });
    strip(c, D - s, 0, W - 2 * c, { x: 0, y: -1 });
    strip(s, c, 90, D - 2 * c, { x: 1, y: 0 });
    strip(W - s, c, 90, D - 2 * c, { x: -1, y: 0 });
  }
  placeFlatLid(d, L, box);
  followHost(d, id);
  const free = freeLidSpot(d, box, L, LAYER_LIP);
  if (free) box.lidAt = free;
  solve(d);
  if (kind === 'brim') for (const p of d.order.filter((x) => d.panels[x]?.place?.host === id)) connectSeams(d, p);
  solve(d);
  return id;
}

/**
 * A lid hinged on pins (milestone 176, BOXES_PLYWOOD_PLAN.md E5; plywood): a board on the walls' tops, flush outside,
 * and two hinges behind the back wall, each of knuckles standing on the back wall's outer face and on the lid's top
 * face in turn, a hole for a pin `pin` mm across through them all (src/model/pinHinge.ts). Each knuckle is held in
 * slots; the lid rests on the walls and is joined to none of them. Returns the lid's id, or null when the box is not
 * a walled rectangle with room for the hinges, or already has a lid.
 */
export function addPinLid(d: Design, trayId: string, o: { pin?: number; knuckles?: number; play?: number; open?: number; edge?: 'front'; span?: number } = {}): string | null {
  const box = d.trays?.[trayId];
  // G1: a second lid only on the other wall (two lids meeting over a divider)
  const same = (P: Panel | undefined) => P?.pinLid?.tray === trayId && (P.pinLid.edge ?? 'back') === (o.edge ?? 'back');
  if (!box || box.lidOf || lidOn(d, trayId) || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId || same(d.panels[id]))) return null;
  const B = d.panels[box.baseId];
  if (!B) return null;
  const h: PinLid = { tray: trayId, pin: o.pin ?? pinFor(tOf(d, B.id)), knuckles: o.knuckles ?? KNUCKLES, play: o.play ?? KNUCKLE_PLAY, open: o.open ?? PIN_OPEN };
  if (o.edge) h.edge = o.edge;
  if (o.span !== undefined) h.span = o.span;
  const lay = pinLayout(d, trayId, h);
  if (!lay) return null;
  const board = (pts: P2[], fr: Panel['frame']) => {
    const id = addFreePanel(d, { frame: { o: fr.o, u: fr.u, v: fr.v }, side: 1, outer: pts });
    if (!id) return null;
    if (B.material) d.panels[id].material = B.material;
    setBoard(d.panels[id], fr, pts);
    return id;
  };
  const lid = board(lay.lid.pts, lay.lid.frame);
  if (!lid) return null;
  d.panels[lid].pinLid = h;
  const ks: string[] = [];
  for (const k of lay.knuckles) {
    const id = board(k.pts, k.frame);
    if (!id) continue;
    const K = d.panels[id];
    K.knuckle = { lid, on: k.on, k: k.k };
    K.details.push({ id: pinHoleId(id), shape: 'circle', op: 'cut', cx: 0, cy: 0, w: lay.hole, h: lay.hole });
    ks.push(id);
  }
  solve(d);
  for (const id of ks) connectSeams(d, id);
  solve(d);
  return lid;
}

/**
 * A lid on an ear hinge (the owner, 29 December 2026; src/model/earHinge.ts): one board on the walls' tops with a pin
 * cut on each back corner, turning in an ear on each side wall. Plywood, four straight walls. Returns the lid's id, or
 * null when the box already has a lid or is not such a box.
 */
export function addEarLid(d: Design, trayId: string, pin?: number): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId || d.panels[id]?.pinLid?.tray === trayId)) return null;
  const B = d.panels[box.baseId];
  if (!B || earWhy(d, trayId, pin)) return null;
  const h: PinLid = { tray: trayId, pin: pin ?? earPin(tOf(d, B.id)), knuckles: 1, play: KNUCKLE_PLAY, open: PIN_OPEN, style: 'ears' };
  const lay = pinLayout(d, trayId, h);
  const id = lay && addFreePanel(d, { frame: { o: lay.lid.frame.o, u: lay.lid.frame.u, v: lay.lid.frame.v }, side: 1, outer: lay.lid.pts });
  if (!lay || !id) return null;
  if (B.material) d.panels[id].material = B.material;
  setBoard(d.panels[id], lay.lid.frame, lay.lid.pts);
  d.panels[id].pinLid = h;
  solve(d);
  return d.panels[id]?.pinLid ? id : null;
}

/**
 * A lid on an integrated hinge (the owner, 6 December 2026; src/model/chestHinge.ts, after boxes.py's
 * IntegratedHingeBox): a shallow tray of the box's own outline, `h` mm tall, standing on its walls, hinged on knuckles
 * at the side walls' back top corners, with a disc in each. Plywood, a walled rectangle. Returns the lid tray's id, or
 * null when the box already has a lid or is not such a box.
 */
export function addChestLid(d: Design, trayId: string, h?: number): string | null {
  const box = d.trays?.[trayId];
  if (!box || box.lidOf || lidOn(d, trayId) || !d.panels[box.baseId] || d.order.some((id) => d.panels[id]?.lidOf?.tray === trayId || d.panels[id]?.pinLid?.tray === trayId)) return null;
  if (matOf(d, box.baseId).kind !== 'plywood' || !chestFrame(d, trayId)) return null;
  const B = d.panels[box.baseId];
  const t = tOf(d, B.id);
  const id = addRootPanel(d, 0, 0, B.w, B.h);
  if (B.material) d.panels[id].material = B.material;
  // made beside the box, as a cap is, so its walls join only each other and its top; then put on the box
  placeLid(d, d.panels[id], box);
  const mc = matOf(d, B.id).clearance;
  const tid = addTray(d, id, Math.max(chestMinLid(t, mc), h ?? chestLidHeight(t, mc)), { cornerKind: newTrayKinds(d, id).cornerKind });
  if (!tid) return null;
  d.trays[tid].lidOf = trayId;
  d.trays[tid].chest = { open: CHEST_OPEN };
  // the discs, one in each side wall's knuckle, with the slot the lid's pin sits in (placed by `solve`)
  for (const side of ['left', 'right'] as const) {
    const did = addFreePanel(d, { frame: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] }, side: 1, outer: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] });
    if (!did) continue;
    const D = d.panels[did];
    if (B.material) D.material = B.material;
    D.disc = { lid: tid, side };
    D.details.push({ id: `${did}:slot`, shape: 'rect', op: 'cut', cx: 5, cy: 5, w: 1, h: 1 });
  }
  solve(d);
  return tid;
}

/**
 * 6c: padlock hasps on an integrated-hinge lid (`chestHaspPlan`): `n` boards standing on the box's base behind its
 * front wall, tabbed into the base, each through a slot in the lid's top with a padlock's hole above it. Returns their
 * ids (left to right), or null when they do not fit.
 */
export function addChestHasps(d: Design, lidTray: string, n: number, hole = 8): string[] | null {
  const lid = d.trays?.[lidTray];
  const P = lid?.chest ? chestHaspPlan(d, lid, n, hole) : null;
  if (!lid || !P) return null;
  const { F } = P;
  const Lt = d.panels[lid.baseId];
  // the board's material from a0 forward: along u × v (u the line, v up) or against it
  const side = v3dot(v3cross(F.dir, F.up), F.fwd) >= 0 ? 1 : -1;
  const ids: string[] = [];
  for (const [s0, s1] of P.spans) {
    // the slot in the lid's top: the board's span and the play along the line, the slot's run across it
    const c0 = toLocalOf(Lt.frame, F.at(s0 - P.fit, P.slot[0], 0)), c1 = toLocalOf(Lt.frame, F.at(s1 + P.fit, P.slot[1], 0));
    addDetail(d, Lt.id, 'rect', 'cut', (c0.x + c1.x) / 2, (c0.y + c1.y) / 2, Math.abs(c1.x - c0.x), Math.abs(c1.y - c0.y));
    const w = s1 - s0, h = P.top - P.foot, cy = P.holeB - P.foot;
    const ring = Array.from({ length: 36 }, (_, k) => ({ x: w / 2 + (P.hole / 2) * Math.cos((k * Math.PI) / 18), y: cy + (P.hole / 2) * Math.sin((k * Math.PI) / 18) }));
    const id = addFreePanel(d, { frame: { o: F.at(s0, P.a0, P.foot), u: F.dir, v: F.up }, side, outer: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], holes: [ring] });
    if (!id) return null;
    if (d.panels[lid.baseId].material) d.panels[id].material = d.panels[lid.baseId].material;
    ids.push(id);
  }
  solve(d);
  for (const id of ids) connectSeams(d, id);
  solve(d);
  return ids;
}

/**
 * A handle on a lid's top (milestone 173, UniversalBox's lid handle; plywood): a board standing across the lid's
 * middle, held in slots, its top corners rounded and a hand hole through it. Returns its id, or null.
 */
export function addLidHandle(d: Design, lidId: string): string | null {
  const L = d.panels[lidId];
  if (!L) return null;
  const t = tOf(d, lidId);
  const hw = Math.round(Math.min(120, Math.max(40, L.w * 0.5)));
  if (hw > L.w - 4 * t - 10) return null;
  const hh = Math.round(Math.max(28, 4 * t + 16)), r = Math.min(10, hh / 3);
  const pl = { face: 1 as const, x: (L.w - hw) / 2, y: L.h / 2 - t / 2, rot: 0, pose: 'standing' as const };
  const pts: SketchPt[] = [{ x: 0, y: 0 }, { x: hw, y: 0 }, { x: hw, y: hh, curve: 'round', r }, { x: 0, y: hh, curve: 'round', r }];
  const id = placeBoardOn(d, lidId, { ...pl, side: sideTowards(d, lidId, pl, { x: 0, y: 1 }) }, pts);
  // the hand hole: a web over the tabs below it and under the rounded top
  const web = Math.max(5, t + 2), hole = 14;
  d.panels[id].details.push({ id: `${id}-hole`, shape: 'roundrect', op: 'cut', cx: hw / 2, cy: hh - web - hole / 2, w: Math.round(hw * 0.6), h: hole, rot: 0 } as Detail);
  solve(d);
  connectSeams(d, id);
  solve(d);
  return id;
}

/**
 * A base that overhangs the walls (milestone 173, boxes.py's BasedBox; plywood): a plate as large as the base and
 * `over` more all round, glued face to face under it (`laminate`), so the walls keep their own joints with the base.
 * The box is lifted by the plate's thickness so it stands on it. Returns the plate's id, or null.
 */
export function addBasePlate(d: Design, trayId: string, over: number, corner: PlateCorner = 'square'): string | null {
  const box = d.trays?.[trayId];
  const B = box && d.panels[box.baseId];
  // (4b: a base with rounded corners too: its plate's corners round about the same centres)
  if (!box || !B || B.sketch.kind !== 'poly' || B.sketch.round || B.sketch.pts.some((q) => q.curve && q.curve !== 'round')) return null;
  const t = tOf(d, B.id);
  const grown = plateCorners(grownPtsOf(B.sketch.pts, over), over, corner);
  const x0 = Math.min(...grown.map((q) => q.x)), y0 = Math.min(...grown.map((q) => q.y));
  const id = placeBoardOn(d, B.id, { face: -1, x: x0, y: y0, rot: 0, pose: 'flat' }, grown.map((q) => ({ ...q, x: q.x - x0, y: q.y - y0 })));
  laminateBoards(d, B.id, id);
  // the box stands on its plate: lifted by its thickness
  const up = matDirOf(B.frame);
  B.frame = { ...B.frame, o: [B.frame.o[0] + up[0] * t, B.frame.o[1] + up[1] * t, B.frame.o[2] + up[2] * t] };
  solve(d);
  // the walls' finger ends come through the base onto the plate: glued there too, nothing cut (edge to face)
  for (const s of findOpenSeams(d, id)) if (s.type === 'face') connectSeam(d, s, 'butt');
  solve(d);
  return id;
}

/** A rim ring's web (mm, 4c): what it leaves outside the walls and inside them, past their thickness. */
export const ringWeb = (m: MaterialProfile) => Math.max(minWeb(m), m.thickness) + 2;

/**
 * A rim ring on a box's walls (PLYWOOD_ENGINE_PLAN.md 4c; plywood): a board lying on the walls' tops, its outline the
 * base's grown by a web, its hole the base's shrunk by the walls' thickness and a web. The walls' tops are held in it
 * by tabs; a bend's tabs (`Tray.bendTabs`) reach up into slots in it too (wings.ts). Returns its id, or null where the
 * box has a lid, or its base is not an outline of straight and rounded corners.
 */
export function addTopRing(d: Design, trayId: string): string | null {
  const box = d.trays?.[trayId];
  const B = box && d.panels[box.baseId];
  if (!box || !B || B.sketch.kind !== 'poly' || B.sketch.round || B.sketch.pts.some((q) => q.curve && q.curve !== 'round') || lidOn(d, trayId)) return null;
  const m = matOf(d, B.id), t = m.thickness, web = ringWeb(m);
  const walls = trayRing(d, box).map((r) => d.panels[r.wall]).filter((P): P is Panel => !!P);
  if (!walls.length) return null;
  const top = Math.max(...walls.map((P) => Math.max(toWorldOfFrame(P.frame, 0, P.h)[1], toWorldOfFrame(P.frame, P.w, P.h)[1])));
  const flat = (pts: SketchPt[]) => sketchRing({ w: 1, h: 1, sketch: { kind: 'poly', pts, edgeIds: pts.map((_, i) => `e${i}`) } }).map((e) => ({ x: e.a.x, y: e.a.y }));
  const inner = grownPtsOf(B.sketch.pts, -(t + web)).map((q) => (q.curve === 'round' && (q.r ?? 0) <= 0.5 ? { x: q.x, y: q.y } : q));
  const o = toWorldOfFrame(B.frame, 0, 0);
  const id = addFreePanel(d, { frame: { o: [o[0], top, o[2]], u: B.frame.u, v: B.frame.v }, side: 1, outer: flat(grownPtsOf(B.sketch.pts, web)), holes: [flat(inner)] });
  if (!id) return null;
  if (B.material) d.panels[id].material = B.material;
  d.panels[id].topRing = { tray: trayId };
  solve(d);
  connectSeams(d, id);
  solve(d);
  return id;
}

/** The corners of a base plate (PLYWOOD_ENGINE_PLAN.md G3): square (as before), rounded about the box's corner, or cut off. */
export type PlateCorner = 'square' | 'round' | 'chamfer';

/**
 * A grown outline's corners made round (radius `over`, about the box's own corner) or cut off `over` along each edge.
 * The cut line passes the corner at 0.7·over at a right angle, so it never reaches the box standing `over` inside.
 */
export function plateCorners(pts: SketchPt[], over: number, corner: PlateCorner): SketchPt[] {
  if (corner === 'square') return pts;
  // (4b: a corner already rounded, grown from the box's, stays so)
  if (corner === 'round') return pts.map((q) => (q.curve ? q : { ...q, curve: 'round' as const, r: over }));
  const n = pts.length, out: SketchPt[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    if (p.curve) {
      out.push(p);
      continue;
    }
    const toward = (q: P2) => {
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      const c = Math.min(over, L / 3);
      return { x: p.x + ((q.x - p.x) * c) / L, y: p.y + ((q.y - p.y) * c) / L };
    };
    out.push(toward(a), toward(b));
  }
  return out;
}

/** Padlock hasps on a Flat lid (milestone 82): how many along the front (null: none), and the hole (mm). */
export function setLidHasps(d: Design, lidId: string, n: 1 | 2 | 3 | null, hole?: number) {
  const L = d.panels[lidId];
  if (!L?.lidOf || L.lidOf.kind !== 'flat') return;
  if (n === null) delete L.lidOf.hasps;
  else L.lidOf.hasps = { n, hole: hole ?? L.lidOf.hasps?.hole ?? 8 };
  solve(d);
}

/** An arched lid's flat strip across the top (mm) and its front flap below the arch (mm). */
export const ARCH_STRIP = 4, ARCH_FLAP = 15;

/**
 * An arched lid on a box (milestone 71, PACKAGING_PLAN.md §6.3): folded off
 * the hinge wall's top (the back wall by default) with a radius, a narrow flat
 * strip across the top, and folded down with the same radius into a flap that
 * tucks inside the front wall. The arch keeps the box's envelope: its radius
 * is half the box's inside depth less the strip, and leaves the front flap
 * room above the base (a deeper or lower box gets a flat-topped barrel). The end walls are cut to
 * the arch where its bands cross them (milestone 63). Card and corrugated bend
 * it smoothly or with the pattern the radius needs; plywood with a living
 * hinge. Returns the lid's id, or null when the box has no wall across from
 * the hinge wall.
 */
export function addArchedLid(d: Design, trayId: string, hingeWall?: string): string | null {
  const t = d.trays?.[trayId];
  if (!t || !d.panels[t.baseId]) return null;
  const back = hingeWall ?? trayWallOn(d, t, 'e2');
  const W = back && d.panels[back];
  if (!W || W.sketch.kind !== 'wall') return null;
  const th = tOf(d, back);
  // a short lid first, so it does not close the box before its flap is on
  const L = growPanel(d, back, 'e2', { height: 10, angle: 90, dir: 'up', kind: 'fold' });
  if (!L) return null;
  const lid = d.panels[L.panelId];
  const reach = reachFor(d, lid, back, L.connectionId);
  if (!reach) {
    deletePanel(d, L.panelId);
    return null;
  }
  const depth = reach.yIn;
  // the flap below the arch must end above the base: a low box gets a flatter arch
  // never tighter than the material bends with a pattern; then the flap below must still end above the base
  // the height inside, above the base (a finger-jointed wall stands down beside the base)
  const inside = W.h - tOf(d, t.baseId);
  const Ro = Math.max(th + 1, bendOf(matOf(d, back)).patternR + th, Math.min((depth - ARCH_STRIP) / 2, inside - ARCH_FLAP - 2));
  const flap = Math.min(ARCH_FLAP, inside - Ro - 2);
  if (flap < 5 || 2 * Ro > depth) {
    deletePanel(d, L.panelId);
    return null;
  }
  const F = growPanel(d, L.panelId, 'e2', { height: Ro + flap, angle: 90, dir: 'up', kind: 'fold' });
  if (!F) {
    deletePanel(d, L.panelId);
    return null;
  }
  d.panels[L.panelId].h = depth;
  const m = matOf(d, back);
  for (const id of [L.connectionId, F.connectionId]) {
    setConnection(d, id, { radius: Ro - th });
    // corrugated is perforated or kiss-scored across the bend where that reaches (a smooth bend may crack its liner across the flutes)
    const b = m.kind === 'corrugated' ? bandOf(d, d.connections[id]) : null;
    const ctx = b && { m, r: b.r, len: b.span[1] - b.span[0], width: b.lb, turn: b.phi };
    const pick = ctx && (['perf', 'kiss'] as const).find((p) => !patternWhy(p, ctx));
    if (pick) d.connections[id].bend = { pattern: pick };
  }
  // the hinge wall is cut back to the arch: its corners glued, so no slot lands where the band takes its top
  for (const c of Object.values(d.connections))
    if (!c.grown && c.trayId === trayId && (c.a.panelId === back || c.b.panelId === back) && c.kind === 'tabslot' && pairKinds(d, c).includes('glue')) setConnection(d, c.id, { kind: 'glue' });
  solve(d);
  autoConnect(d);
  return L.panelId;
}

/** Change a tray's shared outer height (walls with their own height keep it). */
export function setTrayHeight(d: Design, trayId: string, height: number) {
  const tray = d.trays?.[trayId];
  if (!tray) return;
  tray.height = Math.max(MIN_PANEL + tOf(d, tray.baseId), height);
  solve(d);
}

/** Change a tray's wall-to-base or corner joint (or its tab length) for all its walls and corners. */
export function setTrayKinds(d: Design, trayId: string, patch: Partial<Pick<Tray, 'wallKind' | 'cornerKind' | 'tabLen'>>) {
  const tray = d.trays?.[trayId];
  if (!tray) return;
  // slit slots are the corners' reach, not a joint of a corner's own (src/model/slotCorners.ts)
  const { cornerKind, ...rest } = patch;
  if (cornerKind === 'halflap' || (cornerKind && tray.slotCorners)) {
    if (Object.keys(rest).length) setTrayKinds(d, trayId, rest);
    if (cornerKind === 'halflap' ? !tray.slotCorners : true) setSlotCorners(d, trayId, cornerKind === 'halflap' ? {} : null, cornerKind);
    return;
  }
  // the walls' own start for their reach follows their joint with the base; a reach set by hand stays
  const ownReach = !!tray.slotCorners && Math.abs(tray.slotCorners - slotReachFor(d, tray)) < 1e-6;
  Object.assign(tray, patch);
  if (ownReach) tray.slotCorners = slotReachFor(d, tray);
  if (patch.tabLen) for (const c of Object.values(d.connections)) if (c.trayId === trayId && !c.grown) {
    if (patch.tabLen !== 'flush') c.tabLen = patch.tabLen;
    else delete c.tabLen;
  }
  for (const c of Object.values(d.connections)) {
    if (c.trayId !== trayId) continue;
    if (c.grown && patch.wallKind) {
      c.kind = c.pref = patch.wallKind;
      c.offset = defaultOffset(d, patch.wallKind, c.a.panelId);
    } else if (!c.grown && patch.cornerKind && pairKinds(d, c).includes(patch.cornerKind)) c.kind = c.pref = patch.cornerKind;
  }
  solve(d);
}

/** A box's corner radius (its free corners) or the width of its tabs (mm), for the whole box; null: square corners, tabs shared out. */
export function setTrayShape(d: Design, trayId: string, patch: { cornerRadius?: number | null; tabWidth?: number | null }) {
  const t = d.trays?.[trayId];
  if (!t) return;
  for (const k of ['cornerRadius', 'tabWidth'] as const) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null || v <= 0) delete t[k];
    else t[k] = v;
  }
  // the width is the whole box's: a joint's own gives way
  if (patch.tabWidth !== undefined) for (const c of Object.values(d.connections)) if (c.trayId === trayId) delete c.tabWidth;
  solve(d);
}

/** Put a wall back on an open tray edge. */
export function wallIt(d: Design, trayId: string, edge: string) {
  const tray = d.trays?.[trayId];
  if (!tray) return;
  tray.openEdges = tray.openEdges.filter((k) => k !== edge);
  solve(d);
  const w = `${trayId}/${edge}`;
  if (d.panels[w]) connectSeams(d, w);
}

/** A tray wall's own height on or off (off: back to the tray's height). */
export function setCustomHeight(d: Design, wallId: string, on: boolean) {
  const w = d.panels[wallId];
  if (!w) return;
  if (on) w.customHeight = true;
  else delete w.customHeight;
  solve(d);
}

export function addRootPanel(d: Design, x: number, z: number, w: number, h: number): string {
  const id = newId('p');
  const n = d.order.length + 1;
  const pw = Math.max(MIN_PANEL, w), ph = Math.max(MIN_PANEL, h);
  d.panels[id] = { id, name: `${n}`, w: pw, h: ph, sketch: rectSketch(pw, ph), frame: GROUND_FRAME(x, z), details: [] };
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  return id;
}

/** `pref`: the joint wanted whenever the angle allows it (default: `kind`). */
export type GrowOpts = {
  height: number;
  angle: number;
  dir: GrowDir;
  kind: ConnectionKind;
  offset?: number;
  pref?: ConnectionKind;
  /** Part of the parent edge to stand on ([s0, s1] mm from its start); absent: the whole edge. */
  span?: [number, number] | null;
  /** Made by hand (`Connection.slant`): off square, it is joined as a corner of that angle. */
  slant?: boolean;
  /** The new panel's outline (wall corners and inserts), e.g. trimmed to its neighbours. */
  sketch?: WallSketch | null;
};

/** Default distance from the edge for a tab-and-slot wall: leaves a safe web outside its slots. */
export function defaultOffset(d: Design, kind: ConnectionKind, parentId?: string, angle = 90): number {
  if (!squareUp(angle)) return 0;
  // the parent's material: the web is left in it, outside its slots
  const m = parentId ? matOf(d, parentId) : d.material;
  // the slots grow by half the clearance: the web outside them stays at least the material's minimum
  return kind === 'tabslot' ? Math.max(minWeb(m) + m.clearance / 2, m.thickness) : 0;
}

export function growPanel(d: Design, parentId: string, edgeArg: EdgeArg, opts: GrowOpts): { panelId: string; connectionId: string } | null {
  const parent = d.panels[parentId];
  const edge = ek(edgeArg);
  if (!parent || !findEdge(parent, edge) || isCurveKey(edge)) return null;
  const offset = opts.offset ?? defaultOffset(d, opts.kind, parentId, opts.angle);
  const L = edgeLength(parent, edge);
  const partial = opts.span && spanOf(parent, edge, opts.span)[1] - spanOf(parent, edge, opts.span)[0] < L - 1e-6 ? spanOf(parent, edge, opts.span) : null;
  if (offset === 0) {
    // the edge (or the part asked for) must be free
    const want = partial ?? [0, L];
    const free = edgeFreeSpans(d, parentId, edge);
    if (!free.some(([a, b]) => a <= want[0] + 1e-6 && b >= want[1] - 1e-6)) return null;
  }
  const id = newId('p');
  d.panels[id] = {
    id,
    name: `${d.order.length + 1}`,
    w: partial ? partial[1] - partial[0] : L,
    h: Math.max(MIN_PANEL, opts.height),
    sketch: { kind: 'wall', ...(opts.sketch ? plain({ corners: opts.sketch.corners, inserts: opts.sketch.inserts }) : {}) },
    frame: spanFrame(parent, edge, opts.angle, opts.dir, tOf(d, parentId), seatingOf(opts.kind, opts.angle), offset, partial),
    details: [],
    // a grown board takes its parent's material
    ...(parent.material ? { material: parent.material } : {}),
  };
  const ws = d.panels[id].sketch as WallSketch;
  if (!ws.corners) delete ws.corners;
  if (!ws.inserts) delete ws.inserts;
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  const cid = newId('c');
  d.connections[cid] = {
    id: cid,
    kind: opts.kind,
    pref: opts.pref ?? opts.kind,
    a: { panelId: parentId, edge },
    b: { panelId: id, edge: 'e0' },
    grown: true,
    angle: opts.angle,
    dir: opts.dir,
    offset,
    fingers: null,
    tabs: null,
    flap: null,
    foldDir: opts.dir === 'up' ? 'valley' : 'mountain',
    ...(partial ? { span: [partial[0], partial[1]] as [number, number] } : {}),
    ...(opts.slant ? { slant: true as const } : {}),
  };
  solve(d);
  // an angled plywood panel is held by side walls: connect to any that are there
  if (opts.kind === 'lean') connectSeams(d, id);
  return { panelId: id, connectionId: cid };
}

/** Connection using this edge at the edge itself (not a divider standing in from it). */
export function edgeConnection(d: Design, panelId: string, edgeArg: EdgeArg): Connection | undefined {
  const edge = ek(edgeArg);
  return Object.values(d.connections).find(
    (c) => (c.a.panelId === panelId && c.a.edge === edge && !(c.grown && c.offset > 0)) || (c.b.panelId === panelId && c.b.edge === edge),
  );
}

/**
 * Connect an open seam with the given (or default) kind. `auto` seams were
 * made by the editor and go away again when the panels stop meeting; a seam
 * the student connects by hand is kept (flagged broken) instead, and lifts
 * any earlier "don't join these" choice for the pair.
 */
export function connectSeam(d: Design, seam: OpenSeam, kind?: ConnectionKind, auto = true): string | null {
  const asked = kind;
  const nets = netState(d);
  const kinds = seamKinds(matOf(d, seam.a.panelId), seam.type, matOf(d, seam.b.panelId));
  // tray corners use the tray's corner joint
  const ta = trayOf(d, seam.a.panelId), tb = trayOf(d, seam.b.panelId);
  const tray = ta && tb && ta.id === tb.id && ta.baseId !== seam.a.panelId && ta.baseId !== seam.b.panelId ? ta : undefined;
  if (!kind && tray && seam.type === 'corner') kind = tray.cornerKind;
  // otherwise the design's choice for dividers (a divider's ends and its foot), for corners or for edges on a face
  const mk = matOf(d, seam.a.panelId).kind;
  const divider = isDividerBoard(d, seam.a.panelId) || isDividerBoard(d, seam.b.panelId);
  if (!kind && seam.type !== 'cross') kind = (divider ? designKind(d, 'divider', kinds, mk) : undefined) ?? designKind(d, seam.type === 'corner' ? 'corner' : 'base', kinds, mk);
  // a board leaning in angled slots is held by tabs in its side walls (`leanSupported`), whatever the material's first
  // kind (6 December 2026: glue flaps first on every corrugated board, 4 mm too)
  const leaning = [seam.a.panelId, seam.b.panelId].some((id) => parentConnection(d, id)?.kind === 'lean');
  if (!kind && leaning && kinds.includes('tabslot')) kind = 'tabslot';
  const k = kind && kinds.includes(kind) ? kind : kinds[0];
  const cid = newId('c');
  // fingers: `a` must be the earlier panel, which owns the corners
  // a seam is kept on whole edges: its joint lays out over every piece of an edge a cut split
  let a = { ...seam.a, edge: baseKey(seam.a.edge) }, b = { ...seam.b, edge: baseKey(seam.b.edge) };
  if (seam.type === 'corner' && d.order.indexOf(a.panelId) > d.order.indexOf(b.panelId)) [a, b] = [b, a];
  d.connections[cid] = { id: cid, kind: k, pref: k, a, b, grown: false, angle: 90, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto, ...(tray ? { trayId: tray.id } : {}), ...(tray?.tabLen && tray.tabLen !== 'flush' ? { tabLen: tray.tabLen } : {}) };
  if (!auto && d.noAutoSeams) d.noAutoSeams = d.noAutoSeams.filter((x) => x !== pairKey(a.panelId, b.panelId));
  solve(d);
  // an edge on a face: tabs and slots if they can be made there, else a glue flap, else a slide fit
  if (!asked && seam.type === 'face') fallBack(d, cid, kinds, nets);
  return cid;
}

/**
 * Can a connection's joint be made as it is: laid out at all, and, for tabs
 * and slots, every slot inside its panel with the material's web around it?
 */
export function jointWorks(d: Design, c: Connection): boolean {
  if (c.broken || !c.geom) return false;
  if (c.kind !== 'tabslot') return true;
  for (const h of c.geom.holes) {
    const p = d.panels[h.panelId];
    if (!p) continue;
    const outline = panelOutline(p, panelNotches(d, p));
    const min = minWeb(matOf(d, p.id));
    if (!h.poly.every((q) => pointInPolygon(q, outline))) return false;
    for (let i = 0; i < h.poly.length; i++)
      for (let j = 0; j < outline.length; j++) if (segDistPoint(h.poly[i], outline[j], outline[(j + 1) % outline.length]) < min - 1e-6) return false;
  }
  return true;
}

/** How the trays' nets lie flat (their fixes): a joint that changes this would not fit in its net. */
const netState = (d: Design) => JSON.stringify(Object.values(d.trays ?? {}).map((t) => [t.id, t.fixes ?? null]));

/**
 * Try the next kind in the face order of the joint's board (`faceOrder`: a glue flap first on card and corrugated,
 * tabs and slots first otherwise; among `allowed`) while the joint cannot be
 * made, while it makes a tray's net need changing to lie flat (`nets`: the
 * nets before it was added), or while its glue flap lands on another or over a
 * hole (`flapClashes`).
 */
export function fallBack(d: Design, cid: string, allowed: ConnectionKind[], nets?: string) {
  const c = d.connections[cid];
  if (!c) return;
  const chain = faceOrder(ownerMaterial(d, c)).filter((k) => allowed.includes(k));
  let i = chain.indexOf(c.kind);
  if (i < 0) return;
  // a glue flap that lands on another or over a hole is no fit either (6 December 2026: glue first on card and corrugated)
  // a divider's flaps are laid out round what they meet (DIVIDER_JOINTS_PLAN.md): one that has no room says so on its
  // card, it does not turn into tabs unasked
  const planned = !!dividerRole(d, c);
  const fits = () => jointWorks(d, d.connections[cid]) && (nets === undefined || netState(d) === nets) && !(d.connections[cid].kind === 'glue' && !planned && flapClashes(d, cid));
  while (!fits() && ++i < chain.length) {
    d.connections[cid].kind = chain[i];
    d.connections[cid].pref = chain[i];
    solve(d);
  }
}

export const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/**
 * Keep panels that meet joined, so the student does not have to: plywood
 * corners get finger joints, edges on a face tabs and slots, card and
 * corrugated corners glue flaps (so a folded tray stays one net). Run after
 * every edit. Automatic seams whose panels no longer meet are removed (and
 * come back when they meet again); seams the student made or changed by hand
 * are kept; pairs the student unjoined are left alone.
 */
export function autoConnect(d: Design) {
  let removed = false;
  // a lid's closure stands for its joints with the walls it covers (milestone 67): any other there goes
  const covered = closureCovers(d);
  for (const c of Object.values(d.connections))
    if (c.auto !== false && !c.grown && !c.wing && c.kind !== 'closure' && ((c.broken && !c.thin) || !seamStillFits(d, c) || covered.has(pairKey(c.a.panelId, c.b.panelId)))) {
      delete d.connections[c.id];
      removed = true;
    }
  if (removed) solve(d);
  if (d.noAutoSeams?.length) d.noAutoSeams = d.noAutoSeams.filter((k) => k.split('|').every((id) => d.panels[id]));
  const skip = new Set([...(d.noAutoSeams ?? []), ...motionBoundaryPairs(d)]);
  const tried = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const s = findOpenSeams(d).find((x) => !skip.has(pairKey(x.a.panelId, x.b.panelId)) && !tried.has(seamKey(x)));
    if (!s) break;
    tried.add(seamKey(s));
    const cid = connectSeam(d, s);
    // a seam that cannot be made (broken as soon as it is joined, e.g. a corner another joint already holds)
    // is not kept: it would be removed and found again on every edit (BUGFIX_PLAN B23)
    const c = cid ? d.connections[cid] : undefined;
    if (c?.broken && !c.thin) {
      delete d.connections[c.id];
      solve(d);
    }
  }
  // and none left broken by a seam joined after it: the next run would remove it again
  let late = false;
  for (const c of Object.values(d.connections))
    if (c.auto !== false && !c.grown && !c.wing && c.kind !== 'closure' && c.broken && !c.thin) {
      delete d.connections[c.id];
      late = true;
    }
  if (late) solve(d);
}

/** Connect every open seam of a panel with default kinds (or `cornerKind` on corners, where allowed). */
export function connectSeams(d: Design, panelId: string, cornerKind?: ConnectionKind) {
  for (const s of findOpenSeams(d as Design, panelId)) connectSeam(d, s, s.type === 'corner' ? cornerKind : undefined);
}

/** Remove a connection. Unjoining meeting panels by hand also stops them being joined automatically. */
export function deleteConnection(d: Design, id: string) {
  const c = d.connections[id];
  if (!c) return;
  delete d.connections[id];
  if (!c.grown) d.noAutoSeams = [...new Set([...(d.noAutoSeams ?? []), pairKey(c.a.panelId, c.b.panelId)])];
  solve(d);
}

/**
 * Add a divider standing on `baseId`, parallel to `edge`, `position` mm in
 * from it (to its near face), reaching across the whole base. Its joints are
 * made together: tabs into base slots (plywood) or resting on the base
 * (paper), ends into the walls, half-laps with the dividers it crosses.
 */
export function addDivider(d: Design, baseId: string, edge: EdgeArg, position: number, height: number): string | null {
  const base = d.panels[baseId];
  const key = ek(edge);
  if (!base || !findEdge(base, key)) return null;
  const kind = dividerKind(d, baseId);
  const offset = Math.max(0.5, position);
  // where a divider grown from the edge would stand (as dividers were made before milestone 44)
  const f = spanFrame(base, key, 90, 'up', tOf(d, baseId), seatingOf(kind), offset, null);
  const L = edgeLength(base, key);
  const t = tOf(d, baseId);
  const ux = f.u[0] * base.frame.u[0] + f.u[1] * base.frame.u[1] + f.u[2] * base.frame.u[2], uy = f.u[0] * base.frame.v[0] + f.u[1] * base.frame.v[1] + f.u[2] * base.frame.v[2];
  const rot = (Math.atan2(uy, ux) * 180) / Math.PI;
  const mid = toLocalOf(base.frame, toWorldOfFrame(f, L / 2, 0, t / 2));
  const r = Math.max(L / 4, L / 2 - 1);
  return addDividerRec(d, baseId, { at: mid, rot, reach: [-r, r] }, height, f.side);
}

/**
 * Make a divider from what was drawn (`rec`, base-local). Its ends are found
 * by `solve`; then it is joined to everything it meets. Null when it cannot
 * be laid out (its anchor is off the base, or it would be too short).
 */
export function addDividerRec(d: Design, baseId: string, rec: DividerRec, height: number, side: 1 | -1 = 1): string | null {
  const base = d.panels[baseId];
  if (!base) return null;
  const t = tOf(d, baseId);
  const before = new Set(d.order.filter((x) => isDivider(d.panels[x]) && d.panels[x].place?.host === baseId));
  // a divider is made only where it can be joined: not meeting a board at less than 30° (milestone 44)
  const sp = dividerSpan(d, baseId, rec, t, side, before);
  if (!sp || sp.shallow) return null;
  const nets = netState(d);
  const id = newId('p');
  const h = Math.max(MIN_PANEL, height);
  d.panels[id] = {
    id,
    name: `${d.order.length + 1}`,
    w: MIN_PANEL,
    h,
    sketch: rectSketch(MIN_PANEL, h),
    frame: base.frame,
    details: [],
    place: { host: baseId, face: 1, x: rec.at.x, y: rec.at.y, rot: rec.rot, pose: 'standing', side },
    divider: { at: { x: rec.at.x, y: rec.at.y }, rot: rec.rot, reach: [Math.min(0, rec.reach[0]), Math.max(0, rec.reach[1])] },
    // a divider takes its base's material
    ...(base.material ? { material: base.material } : {}),
  };
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  solve(d);
  connectSeams(d, id);
  dividerFallBack(d, id, nets);
  // a groove for each flap that comes in as the box closes in its way (6 December 2026: it was made lower instead)
  if (grooveUnderFlaps(d, id)) solve(d);
  return id;
}

/** A divider along the line a → b drawn on a base (base-local): its middle, direction and reach. */
export function dividerFromLine(a: P2, b: P2): DividerRec {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  return { at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, reach: [-L / 2, L / 2] };
}

/** Make a divider along a line drawn on a base (base-local). */
export function addDividerLine(d: Design, baseId: string, a: P2, b: P2, height: number): string | null {
  return addDividerRec(d, baseId, dividerFromLine(a, b), height);
}

/**
 * Glue the feet of dividers that cross another too (`glue`), or only their ends (`ends`, the default: the half-lap
 * slots hold them; DIVIDER_JOINTS_PLAN.md step 5). The working material's choice; the joints keep their kind.
 */
export function setDividerFeet(d: Design, feet: 'ends' | 'glue') {
  patchJoints(d, { dividerFeet: feet === 'ends' ? null : feet });
}

/** A divider's joint with its base: the next kind along its face order while it cannot be made. */
function dividerFallBack(d: Design, panelId: string, nets?: string) {
  const baseId = d.panels[panelId]?.place?.host;
  const c = baseJointOf(d, panelId);
  if (!baseId || !c) return;
  const m = matOf(d, baseId);
  fallBack(d, c.id, connectionsFor(m, 90).filter((k) => seamKinds(m, 'face').includes(k)), nets);
}

/** A face picked on the stage: the panel, which face (1: its material side, z = t; −1: its plane, z = 0), and the world point clicked. */
export type FacePick = { panelId: string; side: 1 | -1; point: [number, number, number] };
export type BetweenPlan =
  | { ok: true; baseId: string; rec: DividerRec; height: number }
  | { ok: false; reason: 'notParallel' | 'notFacing' | 'notSameBase' | 'tooClose' };

/** Gap between a divider's top and the lower of the two walls it is made between (mm). */
export const DIVIDER_GAP = 5;

/**
 * Can a divider be made between two picked faces? They must be parallel
 * (within 1°), face each other, and belong to panels standing on the same
 * base; the divider stands square to both, from a base edge that runs that
 * way, centred on the second click.
 */
export function planDividerBetween(d: Design, a: FacePick, b: FacePick): BetweenPlan {
  const A = d.panels[a.panelId], B = d.panels[b.panelId];
  if (!A || !B || A.id === B.id) return { ok: false, reason: 'notFacing' };
  // what a board stands on: its parent, or its host (a divider, a standing board)
  const baseOf = (p: Panel) => parentConnection(d, p.id)?.a.panelId ?? (p.place?.pose === 'standing' ? p.place.host : null) ?? null;
  const t = tOf(d, baseOf(A) ?? A.id);
  const out = (p: Panel, side: 1 | -1) => {
    const m = matDirOf(p.frame);
    return [m[0] * side, m[1] * side, m[2] * side] as [number, number, number];
  };
  const nA = out(A, a.side), nB = out(B, b.side);
  const dot = nA[0] * nB[0] + nA[1] * nB[1] + nA[2] * nB[2];
  if (Math.abs(dot) < Math.cos(Math.PI / 180)) return { ok: false, reason: 'notParallel' };
  const ab = [b.point[0] - a.point[0], b.point[1] - a.point[1], b.point[2] - a.point[2]];
  if (dot > 0 || ab[0] * nA[0] + ab[1] * nA[1] + ab[2] * nA[2] <= 1e-6) return { ok: false, reason: 'notFacing' };
  const ba = baseOf(A), bb = baseOf(B);
  if (!ba || ba !== bb) return { ok: false, reason: 'notSameBase' };
  const base = d.panels[ba];
  // the faces' normal along the base (they must stand on it, square to it)
  const nl = { x: nA[0] * base.frame.u[0] + nA[1] * base.frame.u[1] + nA[2] * base.frame.u[2], y: nA[0] * base.frame.v[0] + nA[1] * base.frame.v[1] + nA[2] * base.frame.v[2] };
  const ll = Math.hypot(nl.x, nl.y);
  if (ll < 0.99) return { ok: false, reason: 'notParallel' };
  const gap = ab[0] * nA[0] + ab[1] * nA[1] + ab[2] * nA[2];
  if (gap < t + 2) return { ok: false, reason: 'tooClose' };
  // the divider runs square to both faces through the second pick, halfway between them (milestone 44: its ends find the walls)
  const pb = toLocalOf(base.frame, b.point);
  const at = { x: pb.x - (nl.x / ll) * (gap / 2), y: pb.y - (nl.y / ll) * (gap / 2) };
  const rot = (Math.atan2(nl.y, nl.x) * 180) / Math.PI;
  // reaching almost to both picked faces: dividers between them are crossed
  const r = Math.max(0.5, gap / 2 - 0.5);
  const rec: DividerRec = { at, rot, reach: [-r, r] };
  // the lower wall's top, above the base's top face
  const top = (p: Panel) => {
    const m = matDirOf(base.frame);
    let hi = -Infinity;
    for (const [x, y] of [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]]) {
      const w = toWorldOf(p, x, y);
      hi = Math.max(hi, (w[0] - base.frame.o[0]) * m[0] + (w[1] - base.frame.o[1]) * m[1] + (w[2] - base.frame.o[2]) * m[2]);
    }
    return hi;
  };
  const height = Math.round(Math.min(top(A), top(B)) - t - DIVIDER_GAP);
  if (height < MIN_PANEL) return { ok: false, reason: 'tooClose' };
  // it must reach both: its ends are the two picked boards
  const before = new Set(d.order.filter((x) => isDivider(d.panels[x]) && d.panels[x].place?.host === base.id));
  const sp = dividerSpan(d, base.id, rec, t, 1, before);
  if (!sp || !sp.ends.every((e) => e.board === A.id || e.board === B.id)) return { ok: false, reason: 'notFacing' };
  // under the flaps that come in as the box closes
  // as tall as the walls let it be: grooved for the flaps that come in as the box closes once it is made (addDividerRec)
  return { ok: true, baseId: base.id, rec, height };
}

/**
 * The divider between two selected walls (milestone 32): each wall's face
 * towards the other, at the middle of the stretch where the two overlap along
 * their length (a divider counts as a wall).
 */
export function wallPicks(d: Design, aId: string, bId: string): [FacePick, FacePick] | null {
  const A = d.panels[aId], B = d.panels[bId];
  if (!A || !B || aId === bId) return null;
  const centre = (p: Panel) => toWorldOfFrame(p.frame, p.w / 2, p.h / 2);
  const ca = centre(A), cb = centre(B);
  const toward = (p: Panel, other: [number, number, number]): 1 | -1 => {
    const m = matDirOf(p.frame), o = p.frame.o;
    return (other[0] - o[0]) * m[0] + (other[1] - o[1]) * m[1] + (other[2] - o[2]) * m[2] >= tOf(d, p.id) / 2 ? 1 : -1;
  };
  // along the walls' length (A's u): where both reach
  const u = A.frame.u;
  const along = (p: Panel) => {
    const xs = [toWorldOfFrame(p.frame, 0, 0), toWorldOfFrame(p.frame, p.w, 0)].map((w) => w[0] * u[0] + w[1] * u[1] + w[2] * u[2]);
    return [Math.min(...xs), Math.max(...xs)];
  };
  const [a0, a1] = along(A), [b0, b1] = along(B);
  const lo = Math.max(a0, b0), hi = Math.min(a1, b1);
  const mid = hi > lo ? (lo + hi) / 2 : (a0 + a1 + b0 + b1) / 4;
  const at = (p: Panel, side: 1 | -1, c: [number, number, number]): [number, number, number] => {
    const s0 = c[0] * u[0] + c[1] * u[1] + c[2] * u[2];
    const m = matDirOf(p.frame), z = side === 1 ? tOf(d, p.id) : 0;
    const base = [c[0] + u[0] * (mid - s0), c[1] + u[1] * (mid - s0), c[2] + u[2] * (mid - s0)];
    // onto the face: the material side or the plane, through the centre
    const o = p.frame.o;
    const depth = (base[0] - o[0]) * m[0] + (base[1] - o[1]) * m[1] + (base[2] - o[2]) * m[2];
    return [base[0] + m[0] * (z - depth), base[1] + m[1] * (z - depth), base[2] + m[2] * (z - depth)];
  };
  const sa = toward(A, cb), sb = toward(B, ca);
  return [
    { panelId: aId, side: sa, point: at(A, sa, ca) },
    { panelId: bId, side: sb, point: at(B, sb, cb) },
  ];
}

/** Can a divider go between these two walls, and where (or why not)? */
export function planDividerFor(d: Design, aId: string, bId: string): BetweenPlan {
  const picks = wallPicks(d, aId, bId);
  return picks ? planDividerBetween(d, picks[0], picks[1]) : { ok: false, reason: 'notFacing' };
}

/** + Divider: halfway between two facing walls on one base; its ends are joined to both. */
export function addDividerFor(d: Design, aId: string, bId: string): string | null {
  const picks = wallPicks(d, aId, bId);
  return picks ? addDividerBetween(d, picks[0], picks[1]) : null;
}

/** Make the divider `planDividerBetween` describes; its ends are joined to the two walls. */
export function addDividerBetween(d: Design, a: FacePick, b: FacePick): string | null {
  const plan = planDividerBetween(d, a, b);
  if (!plan.ok) return null;
  return addDividerRec(d, plan.baseId, plan.rec, plan.height);
}

/** Move a divider along its normal so its slab starts at `pos` (milestone 44: `dividerRow` measures it). */
export function setDividerOffset(d: Design, panelId: string, pos: number) {
  setDividerPos(d, panelId, pos);
  solve(d);
}

/**
 * Add a pair of side walls at 90° to the base on the edges next to `edge`,
 * tall enough to hold a panel leaning at `angle` with the given height.
 */
export function addSideWalls(d: Design, baseId: string, edge: EdgeArg, angle: number, leanHeight: number, dir: GrowDir = 'up'): string[] {
  const base = d.panels[baseId];
  const nb = base && edgeNeighbours(base, edge);
  if (!nb) return [];
  const m = matOf(d, baseId), t = m.thickness;
  const h = Math.ceil(t + leanHeight * Math.sin((angle * Math.PI) / 180) + 5);
  const kind = designKind(d, 'base', connectionsFor(m, 90), m.kind) ?? (m.kind === 'plywood' ? 'finger' : 'fold');
  const made: string[] = [];
  for (const e of [nb[1].key, nb[0].key]) {
    if (edgeConnection(d, baseId, e)) continue;
    const r = growPanel(d, baseId, e, { height: h, angle: 90, dir, kind });
    if (r) made.push(r.panelId);
  }
  // hold any panels already leaning on this base
  for (const c of Object.values(d.connections)) if (c.grown && c.kind === 'lean' && c.a.panelId === baseId) connectSeams(d, c.b.panelId);
  return made;
}

/** Side walls exist next to `edge` of the base (panels at 90° on both neighbouring edges, on the `dir` face). */
export function hasSideWalls(d: Design, baseId: string, edge: EdgeArg, dir: GrowDir = 'up'): boolean {
  const base = d.panels[baseId];
  const nb = base && edgeNeighbours(base, edge);
  if (!nb) return false;
  return [nb[1].key, nb[0].key].every((e) => {
    const c = edgeConnection(d, baseId, e);
    return !!c && c.grown && c.a.panelId === baseId && Math.abs(c.angle - 90) < 1e-6 && c.dir === dir;
  });
}

/** A leaning panel needs tab-and-slot seams on both side edges to be held. */
export function leanSupported(d: Design, panelId: string): boolean {
  return ['e1', 'e3'].every((e) =>
    Object.values(d.connections).some((c) => !c.grown && c.kind === 'tabslot' && !c.broken && c.a.panelId === panelId && c.a.edge === e),
  );
}

/**
 * Resize a panel. A connected child's width is owned by its parent's edge,
 * so a width change on a child is applied to the parent edge instead.
 */
export function setPanelSize(d: Design, panelId: string, w: number | undefined, h: number | undefined) {
  const p = d.panels[panelId];
  if (!p) return;
  // a top laid across a box from one wall to the one facing it (a closed box) spans the box again once it is resized
  const spans = spanningTops(d, panelId);
  const loose = looseInBox(d, panelId);
  const w0 = p.w, h0 = p.h;
  if (w !== undefined) {
    const pc = parentConnection(d, panelId);
    if (pc) {
      const parent = d.panels[pc.a.panelId];
      if (parent) {
        const i = isRectSketch(parent) ? rectEdgeIndex(pc.a.edge) : null;
        if (i !== null) setPanelSize(d, parent.id, i % 2 === 0 ? w : undefined, i % 2 === 1 ? w : undefined);
        else setEdgeLength(d, parent.id, pc.a.edge, w);
      }
    } else if (p.sketch.kind === 'poly' && p.sketch.round) remakeRound(p, Math.max(MIN_PANEL, w), p.sketch.round.shape === 'circle' ? Math.max(MIN_PANEL, w) : p.h);
    else scaleSketch(p, Math.max(MIN_PANEL, w), p.h);
  }
  if (h !== undefined) {
    // a divider's grooves for flaps run down from its top edge: they go up and down with it (6 December 2026)
    const was = p.h;
    const grooves = p.details.filter((x) => x.id.startsWith(GROOVE));
    const pc = parentConnection(d, panelId);
    const tray = pc?.trayId ? d.trays?.[pc.trayId] : undefined;
    // push-pull on a tray wall changes the whole tray, unless the wall has its own height
    if (pc && tray && !p.customHeight) tray.height = Math.max(MIN_PANEL, h) + (pc.kind === 'finger' ? 0 : tOf(d, pc.a.panelId));
    else if (pc) p.h = Math.max(MIN_PANEL, h);
    else if (p.sketch.kind === 'poly' && p.sketch.round) remakeRound(p, p.sketch.round.shape === 'circle' ? Math.max(MIN_PANEL, h) : p.w, Math.max(MIN_PANEL, h));
    else scaleSketch(p, p.w, Math.max(MIN_PANEL, h));
    for (const g of grooves) g.cy += p.h - was;
  }
  solve(d);
  let spanned = false;
  for (const sp of spans) {
    const P = d.panels[sp.id];
    const dl = sp.across === 'h' ? p.h - h0 : p.w - w0;
    if (!P || Math.abs(dl) < 1e-9) continue;
    P.h = Math.max(MIN_PANEL, P.h + dl);
    spanned = true;
  }
  // boards set into the box's walls (a divider tray's loose dividers) follow the walls that moved
  const dw = p.w - w0, dh = p.h - h0;
  for (const L of loose) {
    const P = d.panels[L.id];
    if (!P || P.sketch.kind !== 'poly' || (Math.abs(dw) < 1e-9 && Math.abs(dh) < 1e-9)) continue;
    const f = p.frame;
    const move = L.at.map((q) => {
      const dx = q.x > w0 - L.m ? dw : 0, dy = q.y > h0 - L.m ? dh : 0;
      return [f.u[0] * dx + f.v[0] * dy, f.u[1] * dx + f.v[1] * dy, f.u[2] * dx + f.v[2] * dy] as V3;
    });
    if (move.every((m) => Math.hypot(...m) < 1e-9)) continue;
    const same = move.every((m) => Math.hypot(m[0] - move[0][0], m[1] - move[0][1], m[2] - move[0][2]) < 1e-9);
    if (same) {
      P.frame = { ...P.frame, o: [P.frame.o[0] + move[0][0], P.frame.o[1] + move[0][1], P.frame.o[2] + move[0][2]] };
    } else {
      // only a board the move lies in can be stretched
      const n = frameNormal(P.frame);
      if (move.some((m) => Math.abs(m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) > 1e-6)) continue;
      const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      P.sketch.pts = P.sketch.pts.map((q, i) => ({ ...q, x: q.x + dot(move[i], P.frame.u), y: q.y + dot(move[i], P.frame.v) }));
      normalizeSketch(P);
    }
    spanned = true;
  }
  if (spanned) solve(d);
}

/**
 * Free boards set into a box's walls (joined to them, not grown, not placed on a host): their outline's points in the
 * base's plane, and how near the base's far sides a point is taken to be in the wall there (`m`).
 */
function looseInBox(d: Design, baseId: string): { id: string; at: { x: number; y: number }[]; m: number }[] {
  const tray = Object.values(d.trays ?? {}).find((t) => t.baseId === baseId);
  const B = d.panels[baseId];
  if (!tray || !B) return [];
  const walls = new Set(trayRing(d, tray).map((r) => r.wall));
  const ids = new Set<string>();
  for (const c of Object.values(d.connections)) {
    if (c.grown) continue;
    for (const [x, y] of [[c.a.panelId, c.b.panelId], [c.b.panelId, c.a.panelId]])
      if (walls.has(x) && !walls.has(y) && d.panels[y] && !d.panels[y].place?.host && !parentConnection(d, y) && !Object.values(d.trays ?? {}).some((t) => t.baseId === y)) ids.add(y);
  }
  const m = 3 * tOf(d, baseId) + 3;
  return [...ids].flatMap((id) => {
    const P = d.panels[id];
    if (P.sketch.kind !== 'poly') return [];
    return [{ id, at: P.sketch.pts.map((q) => toLocalOf(B.frame, toWorldOfFrame(P.frame, q.x, q.y, 0))), m }];
  });
}

/**
 * The boards grown off the top edge of a box's wall that reach across to a wall facing it and are joined there (a
 * closed box's top): each with the base's size it spans (`h`: off a front or back wall, across the depth).
 */
function spanningTops(d: Design, baseId: string): { id: string; across: 'w' | 'h' }[] {
  const tray = Object.values(d.trays ?? {}).find((t) => t.baseId === baseId);
  if (!tray) return [];
  const ring = trayRing(d, tray);
  const walls = new Map(ring.map((r) => [r.wall, r.edge]));
  const out: { id: string; across: 'w' | 'h' }[] = [];
  for (const c of Object.values(d.connections)) {
    if (!c.grown || !walls.has(c.a.panelId) || c.a.edge !== 'e2' || !d.panels[c.b.panelId]) continue;
    const top = c.b.panelId;
    const joined = Object.values(d.connections).some((k) => !k.grown && ((k.a.panelId === top && walls.has(k.b.panelId) && k.b.panelId !== c.a.panelId) || (k.b.panelId === top && walls.has(k.a.panelId) && k.a.panelId !== c.a.panelId)));
    if (!joined) continue;
    const e = walls.get(c.a.panelId)!;
    out.push({ id: top, across: e === 'e0' || e === 'e2' ? 'h' : 'w' });
  }
  return out;
}

/** Stretch a root panel's sketch to a new bounding size. */
function scaleSketch(p: Panel, w: number, h: number) {
  const s = sketchOf(p);
  if (s.kind === 'poly') {
    const ow = p.w, oh = p.h;
    const pts0 = s.pts;
    // each point keeps what it carries (a rounded corner's curve and radius: the bug hunt, 7 December 2026, found a
    // round-ended box's corners made sharp by a resize)
    const at = (sx: number, sy: number) => pts0.map((q) => ({ ...q, x: q.x * sx, y: q.y * sy }));
    let sx = w / ow, sy = h / oh;
    s.pts = pts0.map((q) => ({ ...q, x: (q.x / ow) * w, y: (q.y / oh) * h }));
    p.sketch = s;
    if (pts0.some((q) => q.curve)) {
      // a rounded corner keeps its radius, so the outline does not grow as its points do (a round-ended box asked 20 mm
      // wider came out 36 mm wider): each next step by the rate the last one showed, to the size asked
      const extent = () => {
        const ring = sketchRing(p).map((e) => e.a);
        return [Math.max(...ring.map((q) => q.x)) - Math.min(...ring.map((q) => q.x)), Math.max(...ring.map((q) => q.y)) - Math.min(...ring.map((q) => q.y))];
      };
      let px = 1, py = 1, pw = ow, ph = oh;
      for (let i = 0; i < 6; i++) {
        const [mw, mh] = extent();
        if (Math.abs(mw - w) < 1e-6 && Math.abs(mh - h) < 1e-6) break;
        const rx = (mw - pw) / (sx - px), ry = (mh - ph) / (sy - py);
        [px, py, pw, ph] = [sx, sy, mw, mh];
        if (Math.abs(mw - w) >= 1e-6 && Number.isFinite(rx) && rx > 1e-6) sx += (w - mw) / rx;
        if (Math.abs(mh - h) >= 1e-6 && Number.isFinite(ry) && ry > 1e-6) sy += (h - mh) / ry;
        s.pts = at(sx, sy);
        p.sketch = s;
      }
      // its outline starts at the board's origin again (the frame moves with it, so the left and front stay put)
      normalizeSketch(p);
    }
  }
  p.w = w;
  p.h = h;
}

/** Lengthen or shorten one straight edge of a root polygon by moving its end vertex along it. */
export function setEdgeLength(d: Design, panelId: string, key: string, length: number): boolean {
  const p = d.panels[panelId];
  const e = p && findEdge(p, key);
  if (!p || !e || p.sketch.kind !== 'poly' || parentConnection(d, panelId)) return false;
  const i = p.sketch.edgeIds.indexOf(key);
  if (i < 0) return false;
  const dir = segDir(e);
  const L = Math.max(MIN_PANEL, length);
  const n = p.sketch.pts.length;
  const was = p.sketch.pts[(i + 1) % n];
  p.sketch.pts[(i + 1) % n] = { ...was, x: e.a.x + dir.x * L, y: e.a.y + dir.y * L };
  // an outline that would cross itself is refused, as moveVertex does (BUGFIX_PLAN B10)
  if (!isSimplePolygon(sketchRing(p).map((x) => x.a))) {
    p.sketch.pts[(i + 1) % n] = was;
    return false;
  }
  normalizeSketch(p);
  return true;
}

/** Keep a root polygon's bounding box at the local origin (moving the frame to match) and its edges CCW. */
export function normalizeSketch(p: Panel) {
  const s = p.sketch;
  if (s.kind !== 'poly') return;
  // the outline as drawn: a curve can bulge past its points
  const ring = s.pts.some((q) => q.curve) ? sketchRing(p).map((e) => e.a) : s.pts;
  const minX = Math.min(...ring.map((q) => q.x)), minY = Math.min(...ring.map((q) => q.y));
  if (Math.abs(minX) > 1e-9 || Math.abs(minY) > 1e-9) {
    s.pts = s.pts.map((q) => ({ ...q, x: q.x - minX, y: q.y - minY }));
    const f = p.frame;
    p.frame = { ...f, o: [f.o[0] + f.u[0] * minX + f.v[0] * minY, f.o[1] + f.u[1] * minX + f.v[1] * minY, f.o[2] + f.u[2] * minX + f.v[2] * minY] };
    // a placed panel's origin is its place on the host: moved the same way (a standing one only along its line)
    const pl = p.place;
    if (pl) {
      const a = (pl.rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
      const my = pl.pose === 'flat' ? minY : 0;
      pl.x += c * minX - sn * my;
      pl.y += sn * minX + c * my;
    }
    for (const dt of p.details) {
      dt.cx -= minX;
      dt.cy -= minY;
    }
  }
  const after = s.pts.some((q) => q.curve) ? sketchRing(p).map((e) => e.a) : s.pts;
  p.w = Math.max(...after.map((q) => q.x));
  p.h = Math.max(...after.map((q) => q.y));
}

/** Normalise an angle to (−180, 180] degrees, rounded to 1e-9. */
export const normDeg = (a: number) => {
  let x = ((a % 360) + 360) % 360;
  if (x > 180) x -= 360;
  return Math.round(x * 1e9) / 1e9;
};

/**
 * Turn shapes by `deg` (counter-clockwise, in their panels' own coordinates)
 * about a pivot on the first shape's panel (default: the centre of the
 * shapes' boxes): each shape's centre moves round the pivot and its `rot`
 * changes by the same angle.
 */
export function rotateDetails(d: Design, ids: string[], deg: number, pivot?: P2) {
  const found = ids.map((id) => findDetail(d, id)).filter((f): f is NonNullable<typeof f> => !!f);
  if (!found.length || !deg) return;
  if (!pivot) {
    const pts = found.flatMap((f) => [{ x: f.detail.cx, y: f.detail.cy }]);
    pivot = { x: (Math.min(...pts.map((q) => q.x)) + Math.max(...pts.map((q) => q.x))) / 2, y: (Math.min(...pts.map((q) => q.y)) + Math.max(...pts.map((q) => q.y))) / 2 };
  }
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (const { detail } of found) {
    const x = detail.cx - pivot.x, y = detail.cy - pivot.y;
    if (found.length > 1) {
      detail.cx = pivot.x + x * c - y * s;
      detail.cy = pivot.y + x * s + y * c;
    }
    const r = normDeg((detail.rot ?? 0) + deg);
    if (r) detail.rot = r;
    else delete detail.rot;
  }
}

/** A floor panel's turn about the vertical, in degrees (0 = as drawn): from its frame's u axis. */
export function panelYaw(p: Panel): number {
  // a placed panel: its turn on its host
  if (p.place) return normDeg(p.place.rot);
  return normDeg((Math.atan2(-p.frame.u[2], p.frame.u[0]) * 180) / Math.PI);
}

/**
 * Turn a floor panel (and everything grown on it, which follows through
 * `solve`) about the vertical by `deg`, counter-clockwise seen from above,
 * around a world pivot (default: the panel's centre).
 */
export function rotatePanel(d: Design, panelId: string, deg: number, pivot?: [number, number]) {
  const p = d.panels[panelId];
  if (!p || parentConnection(d, panelId) || !deg) return;
  if (p.place) {
    // in its host's plane: about a floor pivot (world x, z) on the floor, else about its centre
    const pl = p.place;
    const piv = pivot && pl.host === null ? { x: pivot[0], y: -pivot[1] } : placedCentre(p);
    rotatePlaced(d, panelId, deg, piv);
    return;
  }
  const f = p.frame;
  const centre = (): [number, number] => [f.o[0] + f.u[0] * (p.w / 2) + f.v[0] * (p.h / 2), f.o[2] + f.u[2] * (p.w / 2) + f.v[2] * (p.h / 2)];
  const [px, pz] = pivot ?? centre();
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // counter-clockwise from above (y up): x' = x c + z s, z' = −x s + z c
  const turn = (x: number, z: number): [number, number] => [x * c + z * s, -x * s + z * c];
  const clean = (x: number) => (Math.abs(x) < 1e-12 ? 0 : Math.round(x * 1e12) / 1e12);
  const [ox, oz] = turn(f.o[0] - px, f.o[2] - pz);
  const [ux, uz] = turn(f.u[0], f.u[2]);
  const [vx, vz] = turn(f.v[0], f.v[2]);
  p.frame = { ...f, o: [clean(px + ox), f.o[1], clean(pz + oz)], u: [clean(ux), f.u[1], clean(uz)], v: [clean(vx), f.v[1], clean(vz)] };
  solve(d);
}

/**
 * Roll or tilt a board placed on another board (or on the floor) off it, in degrees, each kept within ±TURN_MAX (the
 * owner, 5 December 2026: "rotate added boards and dividers in all axes"; src/model/turn.ts). A divider only leans (its
 * ends run from wall to wall), and one that crosses another only on stock stiff enough for slots along the lean
 * (`leanBlocked`). Returns whether it was turned.
 */
export function setPlacedTurn(d: Design, panelId: string, turn: { roll?: number; tilt?: number }): boolean {
  const p = d.panels[panelId];
  const pl = p?.place;
  if (!p || !pl || parentConnection(d, panelId)) return false;
  const clamp = (v: number) => Math.round(Math.max(-TURN_MAX, Math.min(TURN_MAX, v)) * 10) / 10;
  const roll = turn.roll === undefined ? (pl.roll ?? 0) : clamp(turn.roll);
  const tilt = turn.tilt === undefined ? (pl.tilt ?? 0) : clamp(turn.tilt);
  if (p.divider && (roll || (tilt && !pl.tilt && leanBlocked(d, panelId)))) return false;
  const next: PanelPlace = { ...pl };
  delete next.roll;
  delete next.tilt;
  if (roll) next.roll = roll;
  if (tilt) next.tilt = tilt;
  p.place = next;
  solve(d);
  return true;
}

/** Does a divider cross another in half-slots? */
export const dividerCrossing = (d: Design, panelId: string): boolean =>
  Object.values(d.connections).some((c) => c.kind === 'halflap' && (c.a.panelId === panelId || c.b.panelId === panelId));

/** Does a divider have to stand upright: it crosses another, and one of the two is too thin to slot along a lean (`rigidStock`)? */
export const leanBlocked = (d: Design, panelId: string): boolean =>
  Object.values(d.connections).some((c) => c.kind === 'halflap' && (c.a.panelId === panelId || c.b.panelId === panelId) && ![c.a, c.b].every((e) => rigidStock(matOf(d, e.panelId))));

/** Set a floor panel's turn about the vertical to `deg` (about its centre). */
export function setPanelYaw(d: Design, panelId: string, deg: number) {
  const p = d.panels[panelId];
  if (!p) return;
  rotatePanel(d, panelId, normDeg(deg - panelYaw(p)));
}

export function movePanel(d: Design, panelId: string, dx: number, dz: number) {
  const p = d.panels[panelId];
  if (!p || parentConnection(d, panelId)) return;
  // a lid of its own (milestone 76) stays where the student puts it, kept as its place beside its box
  const lidT = Object.values(d.trays ?? {}).find((t) => t.lidOf && t.baseId === panelId);
  // a cap keeps its place on its own tray; a Flat lid (milestone 79) on its box's
  const holder = lidT ?? (p.lidOf ? d.trays?.[p.lidOf.tray] : undefined);
  const box = lidT?.lidOf ? d.trays[lidT.lidOf] : p.lidOf ? d.trays?.[p.lidOf.tray] : undefined;
  const B = box && d.panels[box.baseId];
  if (holder && box && B) {
    const at = holder.lidAt ?? lidBesideDefault(d, box, lidT ? undefined : flatLip(d, box));
    holder.lidAt = { x: at.x + dx * B.frame.u[0] + dz * B.frame.u[2], y: at.y + dx * B.frame.v[0] + dz * B.frame.v[2] };
    solve(d);
    return;
  }
  if (p.place) {
    // a world move on the floor, carried into the host's plane
    const H = p.place.host === null ? FLOOR_FRAME : d.panels[p.place.host]?.frame;
    if (!H) return;
    movePlaced(d, panelId, dx * H.u[0] + dz * H.u[2], dx * H.v[0] + dz * H.v[2]);
    return;
  }
  p.frame.o = [p.frame.o[0] + dx, p.frame.o[1], p.frame.o[2] + dz];
  solve(d);
}

/** Move a placed panel in its host's plane (host-local mm). */
export function movePlaced(d: Design, panelId: string, dx: number, dy: number) {
  const p = d.panels[panelId];
  const pl = p?.place;
  if (!pl) return;
  // a divider moves the line it was drawn as; its ends are found again (milestone 44)
  if (p.divider) p.divider = { ...p.divider, at: { x: p.divider.at.x + dx, y: p.divider.at.y + dy } };
  else {
    pl.x += dx;
    pl.y += dy;
  }
  solve(d);
}

/** A placed panel's centre in its host's coordinates (a standing one: the middle of its bottom line). */
export function placedCentre(p: Panel): P2 {
  const pl = p.place!;
  const a = (pl.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const hx = p.w / 2, hy = pl.pose === 'flat' ? p.h / 2 : 0;
  return { x: pl.x + c * hx - s * hy, y: pl.y + s * hx + c * hy };
}

/** Turn a placed panel about its host's normal by `deg` (counter-clockwise in host coordinates) about `pivot` (host-local; default its centre). */
export function rotatePlaced(d: Design, panelId: string, deg: number, pivot?: P2): boolean {
  const p = d.panels[panelId];
  const pl = p?.place;
  if (!p || !pl || !deg) return false;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const clean = (v: number) => Math.round(v * 1e9) / 1e9;
  if (p.divider) {
    // a divider turns the line it was drawn as, about its middle (milestone 44)
    const piv = pivot ?? p.divider.at;
    const x = p.divider.at.x - piv.x, y = p.divider.at.y - piv.y;
    const next = { ...p.divider, at: { x: clean(piv.x + x * c - y * s), y: clean(piv.y + x * s + y * c) }, rot: normDeg(p.divider.rot + deg) };
    // a turn that would meet a board at under 30° is refused there (milestone 70), not left unjoined
    const host = pl.host;
    if (host && d.panels[host]) {
      const before = new Set(d.order.slice(0, d.order.indexOf(panelId)).filter((q) => isDivider(d.panels[q]) && d.panels[q].place?.host === host));
      const sp = dividerSpan(d, host, next, tOf(d, panelId), pl.side ?? 1, before, panelId);
      if (sp?.shallow) return false;
    }
    p.divider = next;
    solve(d);
    return true;
  }
  const piv = pivot ?? placedCentre(p);
  const x = pl.x - piv.x, y = pl.y - piv.y;
  pl.x = clean(piv.x + x * c - y * s);
  pl.y = clean(piv.y + x * s + y * c);
  pl.rot = normDeg(pl.rot + deg);
  solve(d);
  return true;
}

/**
 * A panel placed on the floor or a face of another panel (milestone 28): flat
 * (a w × h rectangle from its origin) or standing on a line (w long, h tall).
 * It is a net of its own in the working material. A standing panel is joined
 * to its host's face like any edge on a face; a flat one is not joined.
 */
export function addPlacedPanel(d: Design, place: PanelPlace, w: number, h: number, opts: { construction?: boolean } = {}): string | null {
  if (place.host !== null && !d.panels[place.host]) return null;
  const id = newId('p');
  const pw = Math.max(MIN_PANEL, w), ph = Math.max(MIN_PANEL, h);
  const frame = placeFrame(d, place);
  if (!frame) return null;
  d.panels[id] = { id, name: `${d.order.length + 1}`, w: pw, h: ph, sketch: rectSketch(pw, ph), frame, details: [], place: { ...place }, ...(opts.construction ? { construction: true as const } : {}) };
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  solve(d);
  if (!opts.construction) connectSeams(d, id);
  return id;
}

/**
 * A board of any footprint lying on another board's face (milestone 75, the
 * Shapes tool's *Board* drawn on a board): a polygon (host-local points), a
 * round outline or a rounded rectangle in a box from (x, y). Null when it
 * cannot be made.
 */
export function addPlacedOutline(
  d: Design,
  host: string,
  face: 1 | -1,
  shape: { kind: 'poly'; pts: P2[] } | { kind: 'round'; x: number; y: number; w: number; h: number; round: RoundShape } | { kind: 'rounded'; x: number; y: number; w: number; h: number; r: number },
): string | null {
  if (!d.panels[host]) return null;
  let x: number, y: number, w: number, h: number;
  let sketch: Panel['sketch'];
  if (shape.kind === 'poly') {
    let q = shape.pts.map((p) => ({ x: p.x, y: p.y }));
    if (q.length < 3 || !isSimplePolygon(q)) return null;
    if (polygonArea(q) < 0) q = q.reverse();
    x = Math.min(...q.map((p) => p.x));
    y = Math.min(...q.map((p) => p.y));
    q = q.map((p) => ({ x: p.x - x, y: p.y - y }));
    w = Math.max(...q.map((p) => p.x));
    h = Math.max(...q.map((p) => p.y));
    sketch = { kind: 'poly', pts: q, edgeIds: q.map((_, i) => `e${i}`) };
  } else {
    ({ x, y, w, h } = shape);
    if (w < MIN_PANEL || h < MIN_PANEL) return null;
    if (shape.kind === 'round') {
      const rs: RoundShape = shape.round.shape === 'oval' ? { shape: 'oval', rEnd: shape.round.rEnd ?? defaultEnd(w, h) } : { shape: shape.round.shape };
      const r = roundPts(w, h, rs);
      sketch = { kind: 'poly', pts: r.pts, edgeIds: r.edgeIds, round: rs };
    } else {
      const v = Math.max(MIN_END, Math.round(shape.r * 100) / 100);
      sketch = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }].map((q) => ({ ...q, curve: 'round' as const, r: v })), edgeIds: ['e0', 'e1', 'e2', 'e3'] };
    }
  }
  if (w < MIN_PANEL || h < MIN_PANEL) return null;
  const place: PanelPlace = { host, face, x, y, rot: 0, pose: 'flat' };
  const frame = placeFrame(d, place);
  if (!frame) return null;
  const id = newId('p');
  d.panels[id] = { id, name: `${d.order.length + 1}`, w, h, sketch, frame, details: [], place };
  normalizeSketch(d.panels[id]);
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  solve(d);
  connectSeams(d, id);
  return id;
}

/** Put a placed panel on another host (null: the floor), keeping its place there; refused when it would rest on itself. */
export function rehost(d: Design, panelId: string, place: PanelPlace): boolean {
  const p = d.panels[panelId];
  if (!p || parentConnection(d, panelId) || placeCycle(d, panelId, place.host)) return false;
  p.place = { ...place };
  solve(d);
  return true;
}

/**
 * Make a panel's whole net a construction guide, or real again (milestone 28).
 * As a guide its joints go (its own grown ones stay, carrying no joint); made
 * real, it is joined like any panel.
 */
export function setConstruction(d: Design, panelId: string, on: boolean) {
  const root = netRoot(d, panelId);
  const r = d.panels[root];
  if (!r) return;
  if (on) {
    r.construction = true;
    const net = constructionSet(d);
    for (const c of Object.values(d.connections)) if (!c.grown && (net.has(c.a.panelId) || net.has(c.b.panelId))) delete d.connections[c.id];
    solve(d);
    return;
  }
  const net = [...constructionSet(d)].filter((id) => netRoot(d, id) === root);
  delete r.construction;
  solve(d);
  for (const id of net) if (d.panels[id]) connectSeams(d, id);
}

/** Is a closed polygon simple (no two non-adjacent edges cross or touch) with some area? */
export function isSimplePolygon(pts: P2[]): boolean {
  const n = pts.length;
  if (n < 3 || Math.abs(polygonArea(pts)) < 1) return false;
  const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const hit = (p1: P2, p2: P2, q1: P2, q2: P2) => {
    const d1 = cross(q1, q2, p1), d2 = cross(q1, q2, p2), d3 = cross(p1, p2, q1), d4 = cross(p1, p2, q2);
    if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
    const on = (a: P2, b: P2, c: P2, dd: number) => Math.abs(dd) <= 1e-9 && Math.min(a.x, b.x) - 1e-9 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-9;
    return on(q1, q2, p1, d1) || on(q1, q2, p2, d2) || on(p1, p2, q1, d3) || on(p1, p2, q2, d4);
  };
  for (let i = 0; i < n; i++) {
    if (Math.hypot(pts[(i + 1) % n].x - pts[i].x, pts[(i + 1) % n].y - pts[i].y) < 1e-6) return false;
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (hit(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false;
    }
  }
  return true;
}

/** Vertices of a regular n-gon of circumradius r around (0, 0), with its first edge level at the bottom (turned by `rot` radians). */
export function regularPolygon(n: number, r: number, rot = 0): P2[] {
  const k = Math.max(3, Math.min(12, Math.round(n)));
  const a0 = -Math.PI / 2 - Math.PI / k + rot;
  return Array.from({ length: k }, (_, i) => ({ x: r * Math.cos(a0 + (2 * Math.PI * i) / k), y: r * Math.sin(a0 + (2 * Math.PI * i) / k) }));
}

/**
 * A base panel on the floor from a polygon (floor-local points: x along world
 * X, y along world −Z, relative to world (x, z)). Refused when it crosses itself.
 */
export function addPolygonPanel(d: Design, x: number, z: number, pts: P2[]): string | null {
  let q = pts.map((p) => ({ x: p.x, y: p.y }));
  if (!isSimplePolygon(q)) return null;
  if (polygonArea(q) < 0) q = q.reverse();
  const minX = Math.min(...q.map((p) => p.x)), minY = Math.min(...q.map((p) => p.y));
  q = q.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  const id = addRootPanel(d, x + minX, z - minY, 10, 10);
  const p = d.panels[id];
  p.sketch = { kind: 'poly', pts: q, edgeIds: q.map((_, i) => `e${i}`) };
  normalizeSketch(p);
  solve(d);
  return id;
}

/** Next unused sketch edge id of a polygon. */
export function nextEdgeId(ids: string[]): string {
  let n = 0;
  for (const k of ids) {
    const m = /^e(\d+)$/.exec(k);
    if (m) n = Math.max(n, Number(m[1]) + 1);
  }
  return `e${n}`;
}

/** Move vertex i of a root polygon (local coordinates). Refused if the outline would cross itself. */
export function moveVertex(d: Design, panelId: string, i: number, to: P2): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || parentConnection(d, panelId)) return false;
  const pts = p.sketch.pts.map((q, k) => (k === i ? { ...q, x: to.x, y: to.y } : q));
  if (!isSimplePolygon(pts) || polygonArea(pts) <= 0) return false;
  p.sketch.pts = pts;
  // a round base edited by its points is an outline of points from now on (milestone 62)
  delete p.sketch.round;
  normalizeSketch(p);
  solve(d);
  return true;
}

/**
 * Insert a vertex on edge i of a root polygon at fraction `t` along it. The
 * first half keeps the edge's id, the second half gets a new one.
 */
export function insertVertex(d: Design, panelId: string, i: number, t = 0.5): string | null {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || parentConnection(d, panelId)) return null;
  const s = p.sketch;
  delete s.round;
  const n = s.pts.length;
  const a = s.pts[i], b = s.pts[(i + 1) % n];
  const id = nextEdgeId(s.edgeIds);
  const key = s.edgeIds[i];
  const L0 = Math.hypot(b.x - a.x, b.y - a.y) * t;
  s.pts.splice(i + 1, 0, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  s.edgeIds.splice(i + 1, 0, id);
  // a wall on the edge splits too: the second half gets a copy with the shapes whose centre is on it
  for (const c of Object.values(d.connections)) {
    if (!c.grown || c.a.panelId !== panelId || c.a.edge !== key) continue;
    const wall = d.panels[c.b.panelId];
    if (!wall) continue;
    const nid = newId('p'), cid = newId('c');
    const moved = wall.details.filter((dt) => dt.cx > L0);
    wall.details = wall.details.filter((dt) => dt.cx <= L0);
    d.panels[nid] = { ...plain({ ...wall, details: [] }), id: nid, name: `${d.order.length + 1}`, details: moved.map((dt) => ({ ...dt, cx: dt.cx - L0 })) };
    d.order.push(nid);
    d.pieces[nid] = { quantity: d.pieces[wall.id]?.quantity ?? 1 };
    d.connections[cid] = { ...plain({ ...c, geom: undefined }), id: cid, a: { panelId, edge: id }, b: { panelId: nid, edge: 'e0' } };
  }
  solve(d);
  return id;
}

/** Delete vertex i of a root polygon (at least three stay); the edge before it absorbs the edge after it. */
export function deleteVertex(d: Design, panelId: string, i: number): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || p.sketch.pts.length <= 3 || parentConnection(d, panelId)) return false;
  const s = p.sketch;
  const pts = s.pts.filter((_, k) => k !== i);
  if (!isSimplePolygon(pts) || polygonArea(pts) <= 0) return false;
  delete s.round;
  const n = s.pts.length;
  const keep = s.edgeIds[(i + n - 1) % n], gone = s.edgeIds[i];
  const start = s.pts[(i + n - 1) % n], end = s.pts[(i + 1) % n];
  s.pts = pts;
  s.edgeIds.splice(i, 1);
  // walls on the two edges merge into one on the merged edge, keeping both walls' shapes
  const on = (k: string) => Object.values(d.connections).find((c) => c.grown && c.a.panelId === panelId && c.a.edge === k && !(c.offset > 0 && !c.trayId && c.kind !== 'tabslot'));
  const cKeep = on(keep), cGone = on(gone);
  if (cGone && !cKeep) cGone.a.edge = keep;
  else if (cGone && cKeep) {
    const W1 = d.panels[cKeep.b.panelId], W2 = d.panels[cGone.b.panelId];
    if (W1 && W2) {
      // shapes keep their place in space, measured along the merged edge
      const ws = worldAt(p, start.x, start.y), we = worldAt(p, end.x, end.y);
      const len = Math.hypot(we[0] - ws[0], we[1] - ws[1], we[2] - ws[2]);
      const u = [(we[0] - ws[0]) / len, (we[1] - ws[1]) / len, (we[2] - ws[2]) / len];
      for (const dt of W2.details) {
        const w = worldAt(W2, dt.cx, dt.cy);
        W1.details.push({ ...dt, cx: (w[0] - ws[0]) * u[0] + (w[1] - ws[1]) * u[1] + (w[2] - ws[2]) * u[2] });
      }
      for (const c of Object.values(d.connections)) if (c.grown && c.a.panelId === W2.id) c.a.panelId = W1.id;
      deletePanel(d, W2.id);
    }
  }
  normalizeSketch(p);
  solve(d);
  return true;
}

/** A grown wall's sketch, if the panel is one. */
function wallSketch(d: Design, wallId: string): WallSketch | null {
  const p = d.panels[wallId];
  return p && p.sketch.kind === 'wall' && parentConnection(d, wallId) ? p.sketch : null;
}

/**
 * Move a free corner of a wall (offsets from its rectangle corner). The
 * bottom corners slide only along the attached edge (dy stays 0).
 */
export function setWallCorner(d: Design, wallId: string, corner: WallCorner, off: { dx: number; dy: number }): boolean {
  const s = wallSketch(d, wallId);
  if (!s) return false;
  const bottom = corner === 'bl' || corner === 'br';
  const curve = s.corners?.[corner]?.curve;
  const v = { dx: Math.round(off.dx * 100) / 100, dy: bottom ? 0 : Math.round(off.dy * 100) / 100, ...(curve ? { curve } : {}) };
  const before = s.corners ? plain(s.corners) : undefined;
  s.corners = { ...(s.corners ?? {}), [corner]: v };
  if (!v.dx && !v.dy && !curve) delete s.corners[corner];
  if (!Object.keys(s.corners).length) delete s.corners;
  // an outline that would cross itself is refused, as moveVertex does (BUGFIX_PLAN B10)
  if (!isSimplePolygon(sketchRing(d.panels[wallId]).map((e) => e.a))) {
    if (before) s.corners = before;
    else delete s.corners;
    return false;
  }
  // a matched wall's top is its leader's: written back there (milestone 46)
  pushToLeader(d, wallId);
  solve(d);
  return true;
}

/** Insert a point on a free edge of a wall at fraction t along it, pushed `off` mm outward (a gable: e2, 0.5, 30). */
export function addWallInsert(d: Design, wallId: string, edge: WallInsert['edge'], t: number, off = 0): string | null {
  const s = wallSketch(d, wallId);
  if (!s) return null;
  const id = newId('i');
  s.inserts = [...(s.inserts ?? []), { id, edge, t: Math.max(0.01, Math.min(0.99, t)), off }];
  pushToLeader(d, wallId);
  solve(d);
  return id;
}

export function moveWallInsert(d: Design, wallId: string, insertId: string, patch: Partial<Pick<WallInsert, 't' | 'off'>>) {
  const s = wallSketch(d, wallId);
  const ins = s?.inserts?.find((x) => x.id === insertId);
  if (!ins) return;
  if (patch.t !== undefined) ins.t = Math.max(0.01, Math.min(0.99, patch.t));
  if (patch.off !== undefined) ins.off = Math.round(patch.off * 100) / 100;
  pushToLeader(d, wallId);
  solve(d);
}

export function deleteWallInsert(d: Design, wallId: string, insertId: string) {
  const s = wallSketch(d, wallId);
  if (!s?.inserts) return;
  s.inserts = s.inserts.filter((x) => x.id !== insertId);
  if (!s.inserts.length) delete s.inserts;
  pushToLeader(d, wallId);
  solve(d);
}

/** An outline point that can be curved: a base polygon's vertex (index), a wall's top corner or inserted point (id). */
export type OutlinePoint = number | 'tl' | 'tr' | string;

/** The edge keys either side of an outline point (from the straight sketch), or null when it has none. */
function pointEdges(p: Panel, pt: OutlinePoint): string[] | null {
  const ring = straightRing(p);
  const s = p.sketch;
  let at: P2 | undefined;
  if (s.kind === 'poly') at = typeof pt === 'number' ? s.pts[pt] : undefined;
  else if (pt === 'tl' || pt === 'tr') at = ring.find((e) => e.key === (pt === 'tr' ? 'e2' : 'e3'))?.a;
  else at = ring.find((e) => e.key === pt)?.a;
  if (!at) return null;
  const same = (q: P2) => Math.hypot(q.x - at!.x, q.y - at!.y) < 1e-6;
  return ring.filter((e) => same(e.a) || same(e.b)).map((e) => e.key);
}

/**
 * Why an outline point cannot become a curve, or null: an edge either side of
 * it carries a joint, a grown panel or a fold-over (a curved edge holds none).
 */
export function curveBlocked(d: Design, panelId: string, pt: OutlinePoint): 'joined' | 'none' | null {
  const p = d.panels[panelId];
  const keys = p && pointEdges(p, pt);
  if (!p || !keys) return 'none';
  const set = new Set(keys);
  const on = (r: { panelId: string; edge: string }) => r.panelId === panelId && set.has(baseKey(r.edge));
  if (Object.values(d.connections).some((c) => on(c.a) || on(c.b))) return 'joined';
  if ((p.foldOvers ?? []).some((f) => set.has(f.edge))) return 'joined';
  return null;
}

/** Is this outline point an auto curve? */
export function pointCurve(d: Design, panelId: string, pt: OutlinePoint): boolean {
  const s = d.panels[panelId]?.sketch;
  if (!s) return false;
  if (s.kind === 'poly') return typeof pt === 'number' && !!s.pts[pt]?.curve;
  if (pt === 'tl' || pt === 'tr') return !!s.corners?.[pt]?.curve;
  return !!s.inserts?.find((x) => x.id === pt)?.curve;
}

/** Make an outline point a smooth (auto) curve or a corner again. Refused while an edge beside it is joined. */
export function setPointCurve(d: Design, panelId: string, pt: OutlinePoint, on: boolean): boolean {
  const p = d.panels[panelId];
  if (!p) return false;
  if (on && curveBlocked(d, panelId, pt)) return false;
  const s = p.sketch;
  if (s.kind === 'poly') {
    if (typeof pt !== 'number' || !s.pts[pt] || parentConnection(d, panelId)) return false;
    const q = { ...s.pts[pt] };
    delete q.r;
    if (on) q.curve = 'auto';
    else delete q.curve;
    s.pts = s.pts.map((x, k) => (k === pt ? q : x));
    delete s.round;
    normalizeSketch(p);
  } else if (pt === 'tl' || pt === 'tr') {
    const c = { dx: 0, dy: 0, ...s.corners?.[pt] };
    if (on) c.curve = 'auto';
    else delete c.curve;
    s.corners = { ...(s.corners ?? {}), [pt]: c };
    if (!c.dx && !c.dy && !c.curve) delete s.corners[pt];
    if (!Object.keys(s.corners).length) delete s.corners;
  } else {
    const ins = s.inserts?.find((x) => x.id === pt);
    if (!ins) return false;
    if (on) ins.curve = 'auto';
    else delete ins.curve;
  }
  if (s.kind === 'wall') pushToLeader(d, panelId);
  solve(d);
  return true;
}

/** Can this wall edge take a fold-over: card or corrugated, a grown wall, a free edge? */
export function canFoldOver(d: Design, wallId: string, edge: string): boolean {
  const p = d.panels[wallId];
  if (!p || matOf(d, wallId).kind === 'plywood' || !parentConnection(d, wallId) || !findEdge(p, edge)) return false;
  if (edge === 'e0' || edgeConnection(d, wallId, edge)) return false;
  // one feature per edge (milestone 112): not where a flap is
  if ((p.edgeFlaps ?? []).some((f) => findEdge(p, f.edge)?.key === findEdge(p, edge)?.key)) return false;
  return !(p.foldOvers ?? []).some((f) => f.edge === edge);
}

/** Add a fold-over on a wall's free edge (default: its top). Lock tabs on corrugated, glue on card. */
export function addFoldOver(d: Design, wallId: string, edge = 'e2'): string | null {
  if (!canFoldOver(d, wallId, edge)) return null;
  const p = d.panels[wallId];
  const id = newId('f');
  p.foldOvers = [...(p.foldOvers ?? []), { id, edge, depth: null, lock: matOf(d, wallId).kind === 'corrugated' ? 'tabs' : 'glue', locks: null, lockDepth: null }];
  solve(d);
  return id;
}

export function updateFoldOver(d: Design, wallId: string, id: string, patch: Partial<Omit<FoldOver, 'id' | 'edge'>>) {
  const f = d.panels[wallId]?.foldOvers?.find((x) => x.id === id);
  if (!f) return;
  Object.assign(f, patch);
  if (f.depth !== null) f.depth = Math.max(5, f.depth);
  if (f.locks !== null) f.locks = Math.max(1, Math.min(4, Math.round(f.locks)));
  if (f.lockDepth !== null) f.lockDepth = Math.max(2, f.lockDepth);
  solve(d);
}

export function removeFoldOver(d: Design, wallId: string, id: string) {
  const p = d.panels[wallId];
  if (!p?.foldOvers) return;
  p.foldOvers = p.foldOvers.filter((x) => x.id !== id);
  if (!p.foldOvers.length) delete p.foldOvers;
  solve(d);
}

export function deletePanel(d: Design, panelId: string) {
  // deleting a tray wall opens that side of the tray
  const tc = Object.values(d.connections).find((c) => c.grown && c.b.panelId === panelId && c.trayId);
  const tray = tc && d.trays?.[tc.trayId!];
  if (tc && tray) {
    const base = d.panels[tc.a.panelId];
    const key = (base && findEdge(base, tc.a.edge)?.key) ?? tc.a.edge;
    tray.openEdges = [...new Set([...tray.openEdges, key])];
  }
  for (const t of Object.values(d.trays ?? {})) if (t.baseId === panelId) delete d.trays[t.id];
  // its dividers go with it (milestone 44)
  for (const id of hostedOn(d, panelId)) if (d.panels[id]?.divider) removePanelRecord(d, id);
  // panels placed on it drop to the floor where they are (milestone 28); its joints, quantity and placements go
  removePanelRecord(d, panelId);
  solve(d);
}

export function addDetail(d: Design, panelId: string, shape: DetailShape, op: DetailOp, cx: number, cy: number, w: number, h: number, fixedId?: string, through = false): string | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const id = fixedId ?? newId('x');
  const dt: Detail = { id, shape, op, cx, cy, w: Math.max(0.5, w), h: Math.max(0.5, shape === 'circle' ? w : h) };
  if (shape === 'roundrect') dt.r = Math.min(dt.w, dt.h) / 4;
  if (through && op === 'cut') dt.through = true;
  p.details.push(dt);
  return id;
}

/** Place a text shape (engraved by default) centred at (cx, cy). */
export function addText(d: Design, panelId: string, cx: number, cy: number, value: string, op: DetailOp = 'engrave', font = 'rubik', size = 10, fixedId?: string): string | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const id = fixedId ?? newId('x');
  p.details.push({ id, shape: 'text', op, cx, cy, w: size * value.length * 0.55, h: size, text: { value, font, size } });
  return id;
}

/** Place an imported vector shape (polygons in a unit box) at (cx, cy), w × h mm. */
export function addPathShape(d: Design, panelId: string, polys: { x: number; y: number }[][], cx: number, cy: number, w: number, h: number, op: DetailOp): string | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const id = newId('x');
  p.details.push({ id, shape: 'path', op, cx, cy, w, h, path: { polys } });
  return id;
}

/**
 * A polygon shape on a panel from panel-local points, stored like an imported
 * path (points in a unit box scaled to w × h), so move, resize, array, align
 * and snapping treat it like any other shape.
 */
export function addPolygonShape(d: Design, panelId: string, pts: P2[], op: DetailOp, regular?: number, fixedId?: string, through = false): string | null {
  const p = d.panels[panelId];
  if (!p || !isSimplePolygon(pts)) return null;
  const q = polygonArea(pts) < 0 ? [...pts].reverse() : pts;
  const xs = q.map((v) => v.x), ys = q.map((v) => v.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = Math.max(0.5, maxX - minX), h = Math.max(0.5, maxY - minY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const id = fixedId ?? newId('x');
  const dt: Detail = { id, shape: 'polygon', op, cx, cy, w, h, path: { polys: [q.map((v) => ({ x: (v.x - cx) / w, y: (v.y - cy) / h }))] } };
  if (regular) dt.regular = { n: regular };
  if (through && op === 'cut') dt.through = true;
  p.details.push(dt);
  return id;
}

export function setText(d: Design, detailId: string, patch: Partial<{ value: string; font: string; size: number }>) {
  const f = findDetail(d, detailId);
  if (!f || !f.detail.text) return;
  Object.assign(f.detail.text, patch);
  f.detail.text.size = Math.max(1, Math.min(500, f.detail.text.size));
}

export function findDetail(d: Design, detailId: string): { panel: Panel; detail: Detail } | null {
  for (const id of d.order) {
    const panel = d.panels[id];
    const detail = panel?.details.find((x) => x.id === detailId);
    if (panel && detail) return { panel, detail };
  }
  return null;
}

export function updateDetail(d: Design, detailId: string, patch: Partial<Pick<Detail, 'cx' | 'cy' | 'w' | 'h' | 'r' | 'op' | 'through' | 'rot'>>) {
  const f = findDetail(d, detailId);
  if (!f) return;
  const dt = f.detail;
  const w0 = dt.w, h0 = dt.h, cx0 = dt.cx, cy0 = dt.cy;
  Object.assign(dt, patch);
  dt.w = Math.max(0.5, dt.w);
  dt.h = Math.max(0.5, dt.h);
  if (dt.shape === 'circle') {
    if (patch.h !== undefined && patch.w === undefined) dt.w = dt.h;
    dt.h = dt.w;
  }
  if (dt.r !== undefined) dt.r = Math.max(0, Math.min(dt.r, dt.w / 2, dt.h / 2));
  // only a Cut goes through
  if (dt.op !== 'cut' || !dt.through) delete dt.through;
  if (!dt.through) delete dt.spare;
  // a kept outline graph follows the new size (milestone 104)
  if (patch.w !== undefined || patch.h !== undefined) fitShapeSketch(dt);
  // a part stretched by its box is a plain shape from now on (milestone 183): its sizes no longer draw it
  if (dt.part && (patch.w !== undefined || patch.h !== undefined) && (Math.abs(dt.w - w0) > 1e-6 || Math.abs(dt.h - h0) > 1e-6)) delete dt.part;
  // a drill gauge's engraved sizes go with it
  if (dt.part?.kind === 'gauge') {
    if (patch.rot !== undefined) drawPartLabels(d, f.panel, dt);
    else if (dt.cx !== cx0 || dt.cy !== cy0) for (const x of f.panel.details) if (x.labelOf === dt.id) (x.cx += dt.cx - cx0), (x.cy += dt.cy - cy0);
  }
}

// ---------------------------------------------------------------------------
// Parts (milestone 183, BOXES_PLYWOOD_PLAN.md E10): shapes drawn from their sizes (`model/parts.ts`)

/** Draw a part's outline into its shape: `path` in a unit box, `w` × `h` its box, centred where it is. */
function drawPart(dt: Detail) {
  if (!dt.part) return;
  const o = partOutline(dt.part);
  const b = partBox(o.polys);
  dt.part = { kind: dt.part.kind, p: partParams(dt.part) };
  dt.shape = 'path';
  dt.w = b.w;
  dt.h = b.h;
  dt.path = { polys: o.polys.map((q) => q.map((v) => ({ x: (v.x - b.cx) / b.w, y: (v.y - b.cy) / b.h }))) };
  delete dt.sketch;
  delete dt.regular;
  delete dt.r;
}

/** A drill gauge's sizes, engraved under its holes: text shapes that follow it (`labelOf`). */
function drawPartLabels(d: Design, panel: Panel, dt: Detail) {
  panel.details = panel.details.filter((x) => x.labelOf !== dt.id);
  if (dt.part?.kind !== 'gauge') return;
  const q = partParams(dt.part);
  const L = gaugeLayout(Number(q.from), Number(q.to), Number(q.step));
  const b = partBox(partOutline(dt.part).polys);
  const a = ((dt.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (const l of L.labels) {
    const x = l.x - b.cx, y = l.y - b.cy;
    const id = addText(d, panel.id, dt.cx + x * c - y * s, dt.cy + x * s + y * c, l.text, 'engrave', 'rubik', l.size);
    const t = id ? panel.details.find((z) => z.id === id) : null;
    if (t) {
      t.labelOf = dt.id;
      if (dt.rot) t.rot = dt.rot;
    }
  }
}

/** Put a part on a board, centred at (cx, cy) in its coordinates. Returns its id. */
export function addPartShape(d: Design, panelId: string, spec: PartSpec, cx: number, cy: number, op: DetailOp, fixedId?: string, through = false): string | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const id = fixedId ?? newId('x');
  const dt: Detail = { id, shape: 'path', op, cx, cy, w: 1, h: 1, part: { kind: spec.kind, p: { ...spec.p } } };
  drawPart(dt);
  if (through && op === 'cut') dt.through = true;
  p.details.push(dt);
  drawPartLabels(d, p, dt);
  return id;
}

/** Change a part's sizes: its outline is drawn again (and a drill gauge's engraved sizes). */
export function updatePart(d: Design, detailId: string, patch: Record<string, number | string>) {
  const f = findDetail(d, detailId);
  if (!f?.detail.part) return;
  f.detail.part = { kind: f.detail.part.kind, p: { ...f.detail.part.p, ...patch } };
  drawPart(f.detail);
  drawPartLabels(d, f.panel, f.detail);
}

/**
 * A square grid of holes filling a rectangle as a live array (milestone 183: the hole pattern "as one shape or a live
 * array"): one round hole and its copies, which the array card then edits. Null when the part is not one.
 */
export function partToArray(d: Design, detailId: string): string | null {
  const f = findDetail(d, detailId);
  const dt = f?.detail;
  if (!f || !dt?.part || dt.part.kind !== 'holes') return null;
  const q = partParams(dt.part);
  if (q.grid !== 'square' || q.area !== 'rect') return null;
  const cs = holeCentres('square', 'rect', Number(q.width), Number(q.height), Number(q.hole), Number(q.pitch));
  if (!cs.length) return null;
  const xs = [...new Set(cs.map((c) => Math.round(c.x * 1000)))].sort((a, b) => a - b), ys = [...new Set(cs.map((c) => Math.round(c.y * 1000)))].sort((a, b) => a - b);
  const pitch = Math.max(Number(q.pitch), Number(q.hole) + 0.5);
  const b = partBox(partOutline(dt.part).polys);
  const x0 = xs[0] / 1000 - b.cx, y0 = ys[0] / 1000 - b.cy;
  const hole: Detail = { id: dt.id, shape: 'circle', op: dt.op, cx: dt.cx + x0, cy: dt.cy + y0, w: Number(q.hole), h: Number(q.hole), ...(dt.through ? { through: true as const } : {}) };
  if (xs.length > 1 || ys.length > 1) hole.array = { nx: xs.length, ny: ys.length, dx: pitch, dy: pitch };
  if (dt.rot) hole.rot = dt.rot;
  f.panel.details = f.panel.details.map((x) => (x.id === dt.id ? hole : x));
  return hole.id;
}

/**
 * A part made a board of its own on the floor, centred at world (x, z): a piece's outline is the board and its bore a
 * hole cut in it; a pattern is cut in a plate round it (`partPlate`), and stays a part there, its sizes editable.
 * Returns the board's id, or null.
 */
export function addPartBoard(d: Design, spec: PartSpec, x: number, z: number): string | null {
  const o = partOutline(spec);
  const outer = isPiece(spec.kind) ? o.polys[0] : partPlate(spec);
  const id = addPolygonPanel(d, x, z, outer);
  if (!id) return null;
  const minX = Math.min(...outer.map((q) => q.x)), minY = Math.min(...outer.map((q) => q.y));
  const p = d.panels[id];
  p.part = { kind: spec.kind, p: { ...spec.p }, center: { x: -minX, y: -minY } };
  if (isPiece(spec.kind)) for (const h of o.polys.slice(1)) addPolygonShape(d, id, h.map((q) => ({ x: q.x - minX, y: q.y - minY })), 'cut');
  else {
    const b = partBox(o.polys);
    addPartShape(d, id, spec, b.cx - minX, b.cy - minY, 'cut');
  }
  return id;
}

/**
 * Jigsaw lines over a board (milestone 183: a puzzle cut, as milestone 83's lines): pieces about `piece` mm, two
 * across and two down at least, over the board's box (clipped to its outline where it is not a rectangle). Each line
 * cuts the board into pieces on purpose (`pieces`). Returns the lines' ids.
 */
export function addPuzzle(d: Design, panelId: string, piece = 40): string[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const ring = panelOutline(p, {});
  const xs = ring.map((q) => q.x), ys = ring.map((q) => q.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const cols = Math.max(2, Math.round(w / Math.max(10, piece))), rows = Math.max(2, Math.round(h / Math.max(10, piece)));
  const group = newId('pz');
  const ids: string[] = [];
  for (const l of puzzleLines(w, h, cols, rows)) {
    const id = addLine(d, panelId, l.map((q) => ({ ...q, x: q.x + x0, y: q.y + y0 })), 'cut', group);
    const ln = id ? p.lines?.find((z) => z.id === id) : null;
    if (ln) {
      ln.pieces = true;
      ids.push(ln.id);
    }
  }
  return ids;
}

export function deleteDetail(d: Design, detailId: string) {
  for (const id of d.order) {
    const p = d.panels[id];
    if (p) p.details = p.details.filter((x) => x.id !== detailId && x.labelOf !== detailId);
  }
}

export function setMaterial(d: Design, m: MaterialProfile) {
  // a box stated by its inside (or crease to crease) keeps that size on the new board (milestone 93)
  keepingStatedSizes(d, () => {
    const was = d.material.kind;
    const prev = d.material;
    d.material = { ...m };
    // a fold bending away from its score goes back to the new board's own preference (the Cut plan's choice)
    if (m.id !== prev.id) delete d.backFold;
    // boards naming the old working material keep it
    normalizeMaterials(d, prev);
    if (m.kind !== was) toNewBoard(d, m);
    solve(d);
    if (m.kind !== was) applyJointChoices(d);
  });
}

/** The least radius a box's walls bend round in a board at a height (`roundedMin`, set by `easy/recipes`: it probes boxes). */
let roundMinOf: ((m: MaterialProfile, height: number) => number) | null = null;
export function setRoundMinOf(f: typeof roundMinOf) {
  roundMinOf = f;
}

/**
 * What a change of board kind does besides the board (milestone 139, the owner's report of 20 November: an open card
 * box with rounded corners turned into "a ridiculous object" on plywood). Joints the new board allows but would never
 * choose for a whole box (a card box's walls fold off its base; on plywood each became a living hinge, and the net lay
 * over itself) take the new board's defaults, unless set by hand; and rounded corners tighter than the new board
 * bends grow to its least radius.
 */
function toNewBoard(d: Design, m: MaterialProfile) {
  const ply = m.kind === 'plywood';
  for (const t of Object.values(d.trays ?? {})) {
    const base = d.panels[t.baseId];
    if (!base || base.material) continue;
    const k = newTrayKinds(d, t.baseId);
    if (!connectionsFor(m, 90).includes(t.wallKind) || (ply && t.wallKind === 'fold' && t.base !== 'open')) {
      t.wallKind = k.wallKind;
      // the walls' own wish was the old board's default: it goes with it (a joint set by hand keeps its wish)
      for (const c of Object.values(d.connections)) if (c.grown && c.trayId === t.id && c.a.panelId === t.baseId && !c.picked) c.pref = c.kind = k.wallKind;
    }
    if (!seamKinds(m, 'corner').includes(t.cornerKind)) t.cornerKind = k.cornerKind;
    const s = base.sketch;
    const min = roundMinOf && !t.lidOf ? roundMinOf(m, t.height) : 0;
    if (min && s.kind === 'poly' && !s.round && s.pts.some((q) => q.curve === 'round' && (q.r ?? 0) < min - 1e-6)) {
      s.pts = s.pts.map((q) => (q.curve === 'round' && (q.r ?? 0) < min ? { ...q, r: min } : q));
      normalizeSketch(base);
    }
  }
  // a wall grown by hand that folds off its board by default (card): plywood's own joint instead, unless picked
  if (ply)
    for (const c of Object.values(d.connections))
      if (c.grown && !c.trayId && !c.picked && c.kind === 'fold' && !c.radius && !d.panels[c.b.panelId]?.material) {
        const k = connectionsFor(m, c.angle).find((x) => x !== 'fold');
        if (k) c.pref = c.kind = k;
      }
}

/**
 * Give boards their own material (milestone 36), or put them back on the
 * working material (`m` null, or the working material itself). Their colour,
 * thickness and joints follow; a joint whose kind the new pair of materials
 * does not allow falls back (its wish is kept, so switching back restores it),
 * and a board leaving its fold net's material is cut as its own piece.
 * Returns the joints that changed kind because of it.
 */
export function setPanelMaterial(d: Design, ids: string[], m: MaterialProfile | null): { id: string; from: ConnectionKind; to: ConnectionKind }[] {
  const before = new Map(Object.values(d.connections).map((c) => [c.id, c.kind]));
  for (const id of ids) {
    const p = d.panels[id];
    if (!p) continue;
    if (!m || m.id === d.material.id) delete p.material;
    else {
      d.materials ??= {};
      // the design keeps its own copy of a profile (edited in the drawer)
      d.materials[m.id] ??= { ...m };
      p.material = m.id;
    }
  }
  solve(d);
  // thicker or thinner boards may now meet others differently
  for (const id of ids) if (d.panels[id]) connectSeams(d, id);
  const out: { id: string; from: ConnectionKind; to: ConnectionKind }[] = [];
  for (const c of Object.values(d.connections)) {
    const was = before.get(c.id);
    if (was && was !== c.kind && (ids.includes(c.a.panelId) || ids.includes(c.b.panelId))) out.push({ id: c.id, from: was, to: c.kind });
  }
  return out;
}

/** Change one of the design's other materials (kerf, clearance, …: the drawer lists every material in use). */
export function editMaterial(d: Design, id: string, patch: Partial<MaterialProfile>) {
  if (id !== d.material.id && !d.materials?.[id]) return;
  keepingStatedSizes(d, () => {
    if (id === d.material.id) Object.assign(d.material, patch);
    else Object.assign(d.materials![id], patch);
    solve(d);
  });
}

/** Apply the current material's stored joint choices to every joint (after a change of material kind). */
export function applyJointChoices(d: Design) {
  const j = jointsOf(d);
  for (const g of ['base', 'corner', 'divider'] as const) {
    const k = j?.[g];
    // a joint the student set by hand keeps its kind (milestone 135, REPORT.md §10.1 #7)
    if (k) setAllJoints(d, g, k, { keepPicked: true });
  }
}

export type ConnPatch = Partial<Pick<Connection, 'kind' | 'fingers' | 'tabs' | 'flap' | 'flapSquare' | 'foldDir' | 'crease' | 'angle' | 'offset' | 'dir' | 'tabLen' | 'lockDepth'>> & {
  /** How wide its tabs are (mm); null: its box's, or shared out along the edge. */
  tabWidth?: number | null;
  /** A fold's inner bend radius (milestone 63); null: the material's default (a crease, or plywood's living hinge). */
  radius?: number | null;
  /** A band's pattern and density (milestone 63); null: automatic. */
  bend?: Connection['bend'] | null;
  /** The angle was set by hand (`Connection.slant`). */
  slant?: true;
  /** A pin hinge: sunk between its side walls, or over them with ears. */
  pinSide?: 'in' | 'out';
};

export function setConnection(d: Design, connectionId: string, patch: ConnPatch) {
  const c = d.connections[connectionId];
  if (!c) return;
  // slit slots are every corner's of a box at once: on or off from any one of them
  const slotBox = patch.kind && patch.kind !== c.kind && (patch.kind === 'halflap' || c.kind === 'halflap') ? slottableCorner(d, c) : undefined;
  if (slotBox) return setTrayKinds(d, slotBox.id, { cornerKind: patch.kind });
  if (patch.angle !== undefined && c.grown) {
    c.angle = patch.angle;
    fitKind(c, pairKinds(d, c));
    // turned by hand: joined and met as a corner of a shape (`Connection.slant`)
    if (patch.slant) c.slant = true;
  }
  if (patch.kind) {
    const allowed = pairKinds(d, c);
    if (allowed.includes(patch.kind)) {
      if (c.grown && !squareUp(c.angle) && (patch.kind === 'finger' || patch.kind === 'tabslot')) c.slant = true;
      applyKind(d, c, patch.kind, patch.offset !== undefined);
      c.auto = false;
      // set by hand: a change of material keeps it (milestone 135)
      c.picked = true;
    }
  }
  if (patch.fingers !== undefined) c.fingers = patch.fingers === null ? null : Math.max(3, Math.round(patch.fingers) | 1);
  if (patch.tabs !== undefined) c.tabs = patch.tabs === null ? null : Math.max(1, Math.round(patch.tabs));
  if (patch.tabWidth !== undefined) {
    if (patch.tabWidth === null) delete c.tabWidth;
    else c.tabWidth = Math.max(2, Math.min(500, patch.tabWidth));
  }
  if (patch.flap !== undefined) c.flap = patch.flap === null ? null : Math.max(3, patch.flap);
  if ('flapSquare' in patch) {
    if (patch.flapSquare === undefined) delete c.flapSquare;
    else c.flapSquare = patch.flapSquare;
  }
  if (patch.foldDir) c.foldDir = patch.foldDir;
  // how a crease is cut (milestone 85): an explicit undefined is automatic again
  if ('crease' in patch) {
    if (patch.crease) c.crease = patch.crease;
    else delete c.crease;
  }
  if (patch.tabLen) {
    if (patch.tabLen !== 'flush') c.tabLen = patch.tabLen;
    else delete c.tabLen;
    c.auto = false;
  }
  if (patch.pinSide === 'out') c.pinSide = 'out';
  else if (patch.pinSide) delete c.pinSide;
  if (patch.lockDepth !== undefined) c.lockDepth = patch.lockDepth === null ? null : Math.max(2, patch.lockDepth);
  if (patch.dir && c.grown) c.dir = patch.dir;
  if (patch.offset !== undefined && c.grown) c.offset = Math.max(0, patch.offset);
  if (patch.radius !== undefined) {
    if (patch.radius === null) delete c.radius;
    else c.radius = Math.max(0, Math.round(patch.radius * 100) / 100);
  }
  if (patch.bend !== undefined) {
    const b = { ...(c.bend ?? {}), ...(patch.bend ?? {}) };
    if (!patch.bend || ((!b.pattern || b.pattern === 'auto') && (!b.density || b.density === 1))) delete c.bend;
    else c.bend = { ...(b.pattern && b.pattern !== 'auto' ? { pattern: b.pattern } : {}), ...(b.density && b.density !== 1 ? { density: b.density } : {}) };
  }
  solve(d);
  if (c.grown && c.kind === 'lean') connectSeams(d, c.b.panelId);
}

/** Set a joint's kind (and wish), moving a grown panel to or from the tab-and-slot stand-in. */
function applyKind(d: Design, c: Connection, kind: ConnectionKind, keepOffset = false) {
  c.kind = kind;
  c.pref = kind;
  // a made model's joint picked by the student (milestone 125): kept through a change of material
  if (c.src) {
    c.picked = true;
    // its reason was the chooser's (ONE_FRAME_PLAN.md U4): now it is the student's
    if (c.why) c.why = 'joint.why.yours';
  }
  if (c.grown && c.kind !== 'tabslot' && !keepOffset && c.offset > 0 && !isDividerOffset(d, c)) c.offset = 0;
  if (c.grown && c.kind === 'tabslot' && c.offset === 0) c.offset = defaultOffset(d, 'tabslot', c.a.panelId, c.angle);
}

/**
 * What a design-wide joint change did (milestone 135), counted after the design is solved, so it is what the boards
 * now have: `changed` joints took the kind; `kept` could not take it (angle, seam type); `held` took it and were set
 * back by the box itself (a wall made to fold flat beside its neighbour, an open carton); `other` are on boards of
 * another material, which keep that material's choices. `dividers` (*Wall to base* only, since 5 December 2026):
 * dividers' joints of another kind, left as they are because the dividers have their own list.
 */
export type JointChange = { changed: number; kept: number; held: number; dividers: number; other: number };

/**
 * Design-wide joint kind for a group (*Wall to base*, *Corners* or *Dividers*):
 * every joint of the group that may take `kind` takes it, including joints set
 * by hand (the choice is for all of them, so a hand pick is cleared); trays
 * take it for their walls or corners where a tray allows it; and it becomes the
 * default for new joints of the group. `keepPicked` (a change of material
 * re-applying the stored choices) leaves joints set by hand as they are.
 *
 * The dividers have their own list (the owner, 5 December 2026): *Wall to base*
 * leaves their joints as they are and says how many it left (`dividers`). The
 * first time it does, a design without a *Dividers* choice keeps its dividers'
 * one kind as that choice, so a divider added later matches the others instead
 * of following the walls (a new divider without a choice takes *Wall to base*'s).
 */
export function setAllJoints(d: Design, group: JointGroup, kind: ConnectionKind, o: { keepPicked?: boolean } = {}): JointChange {
  let kept = 0, other = 0, dividers = 0;
  if (group === 'base') {
    const own = ownGroupJoints(d, 'divider');
    dividers = own.filter((c) => c.kind !== kind).length;
    const one = [...new Set(own.map((c) => c.kind))];
    if (!o.keepPicked && !jointsOf(d)?.divider && one.length === 1 && one[0] !== kind) patchJoints(d, { divider: one[0] });
  }
  // the joints asked to change, by the boards they join (the solve may make a joint again under a new id)
  const asked = new Map<string, ConnectionKind>();
  // slit slots, on or off: a box's corners change together, as its walls run on past each other or stop there
  if (group === 'corner')
    for (const tray of Object.values(d.trays ?? {})) {
      if (matOf(d, tray.baseId).kind !== d.material.kind) continue;
      const cs = Object.values(d.connections).filter((c) => !c.grown && slottableCorner(d, c)?.id === tray.id);
      const turn = kind === 'halflap' ? !tray.slotCorners && slotCornersWhy(d, tray.id) === null : !!tray.slotCorners && seamKinds(matOf(d, tray.baseId), 'corner').includes(kind);
      if (!turn || (o.keepPicked && cs.some((c) => c.picked))) continue;
      for (const c of cs) asked.set(pairKey(c.a.panelId, c.b.panelId), c.kind);
      setSlotCorners(d, tray.id, kind === 'halflap' ? {} : null, kind);
    }
  for (const c of groupConnections(d, group)) {
    // (those just made)
    if (c.kind === kind && asked.has(pairKey(c.a.panelId, c.b.panelId))) continue;
    // the working material's choice: joints carried by boards of another material kind keep that kind's choices
    if (ownerMaterial(d, c).kind !== d.material.kind) {
      if (c.kind !== kind) other++;
      continue;
    }
    if (o.keepPicked && c.picked) continue;
    if (!allowedKinds(d, c).includes(kind) || (c.kind !== kind && (kind === 'halflap' || slotTrayOf(d, c)))) {
      if (c.kind !== kind) kept++;
      continue;
    }
    asked.set(pairKey(c.a.panelId, c.b.panelId), c.kind);
    applyKind(d, c, kind);
    if (!o.keepPicked) delete c.picked;
  }
  for (const tray of Object.values(d.trays ?? {})) {
    const tm = matOf(d, tray.baseId);
    if (tm.kind !== d.material.kind) continue;
    // a plywood tray folded round living hinges keeps them for walls put back later, as its walls keep theirs (groupOf)
    const hinged = tm.kind === 'plywood' && tray.wallKind === 'fold';
    if (group === 'base' && !hinged && connectionsFor(tm, 90).includes(kind)) tray.wallKind = kind;
    if (group === 'corner' && seamKinds(tm, 'corner').includes(kind)) tray.cornerKind = kind;
  }
  patchJoints(d, { [group]: kind });
  solve(d);
  const now = new Map(Object.values(d.connections).map((c) => [pairKey(c.a.panelId, c.b.panelId), c]));
  let changed = 0, held = 0;
  for (const [k, was] of asked) {
    const c = now.get(k);
    if (c?.kind !== kind) held++;
    else if (was !== kind) changed++;
  }
  return { changed, kept, held, dividers, other };
}

/** The design's glue flap width (mm), replacing the automatic width on joints without their own; null: automatic. */
export function setDefaultFlap(d: Design, width: number | null) {
  patchJoints(d, { flap: width === null ? null : Math.max(3, Math.min(100, width)) });
  solve(d);
}

/** A grown connection standing well inside its parent (a divider), not at the edge. */
function isDividerOffset(d: Design, c: Connection) {
  const m = matOf(d, c.a.panelId);
  return c.offset > 2 * m.thickness + minWeb(m);
}

/** A tray's flat height on a base and the walls changed at `height` (milestone 35; see `flatInfo`). */
export function trayFlatInfo(d: Design, baseId: string, height: number) {
  return flatInfo(d, baseId, height, (probe, b, h, spec) => addTray(probe, b, h, spec), solve);
}

/** Keep a tray's net whole (`off`, the export check reports any overlap) or let the app make it lie flat (`auto`). */
export function setTrayFlat(d: Design, trayId: string, flat: 'auto' | 'off') {
  const t = d.trays?.[trayId];
  if (!t) return;
  if (flat === 'auto') delete t.flat;
  else t.flat = 'off';
  solve(d);
}

/** The student's choice for a wall the app changed so the net lies flat (null: the app's choice). */
export function setTrayPin(d: Design, trayId: string, edge: string, pin: 'hinge' | 'own' | 'other' | null) {
  const t = d.trays?.[trayId];
  if (!t) return;
  const p = { ...(t.pin ?? {}) };
  if (pin) p[edge] = pin;
  else delete p[edge];
  if (Object.keys(p).length) t.pin = p;
  else delete t.pin;
  solve(d);
}

/** Lay a placed panel flat on its face or stand it up on its bottom line (milestone 29); it keeps its place and size. */
/**
 * Put a standing placed panel's material on the other side of its line
 * (milestone 42, *Flip side*): the line it stands on stays where it is.
 */
export function flipPlacedSide(d: Design, panelId: string) {
  const p = d.panels[panelId];
  if (!p?.place || p.place.pose !== 'standing') return;
  p.place = { ...p.place, side: p.place.side === -1 ? 1 : -1 };
  solve(d);
}

export function setPlacedPose(d: Design, panelId: string, pose: 'flat' | 'standing') {
  const p = d.panels[panelId];
  if (!p?.place || p.place.pose === pose) return;
  // laid flat, a divider is a plain board
  if (pose === 'flat') delete p.divider;
  p.place = { ...p.place, pose, ...(pose === 'standing' ? { side: p.place.side ?? 1 } : {}) };
  if (pose === 'flat') delete p.place.side;
  // a flat panel is not joined to its host
  if (pose === 'flat') for (const c of Object.values(d.connections)) if (!c.grown && p.place.host && ((c.a.panelId === panelId && c.b.panelId === p.place.host) || (c.b.panelId === panelId && c.a.panelId === p.place.host))) delete d.connections[c.id];
  solve(d);
  if (pose === 'standing') connectSeams(d, panelId);
}

// ---------------------------------------------------------------------------
// Round outlines (milestone 62, PACKAGING_PLAN.md §6.2).

const needsSeam = (p: Panel) => p.sketch.kind === 'poly' && !!p.sketch.round && p.sketch.round.shape !== 'stadium' && !p.sketch.round.seam;

/**
 * A base as `addTray` will wall it: a circle or an oval with the seam flat
 * its one wall starts and closes at (milestone 65), so the Extrude ghost can
 * show that wall before ✓; any other base as it is.
 */
export function withSeam(d: Design, base: Panel): Panel {
  if (!needsSeam(base) || base.sketch.kind !== 'poly' || !base.sketch.round) return base;
  // a JSON copy: the base may be a draft (addTray) or frozen (the stage)
  const p = JSON.parse(JSON.stringify(base)) as Panel;
  if (p.sketch.kind !== 'poly' || !p.sketch.round) return base;
  p.sketch.round = { ...p.sketch.round, seam: defaultSeam(matOf(d, base.id).kind) };
  remakeRound(p, p.w, p.h);
  return p;
}

/** Make a round base's points again at a new size (its shape and end radius kept). */
function remakeRound(p: Panel, w: number, h: number) {
  const s = p.sketch;
  if (s.kind !== 'poly' || !s.round) return;
  const r = roundPts(w, h, s.round);
  s.pts = r.pts;
  s.edgeIds = r.edgeIds;
  normalizeSketch(p);
}

/** A round floor panel (a circle, a four-centre oval or a stadium) filling w × h, its corner at (x, z) as `addRootPanel`. */
export function addRoundPanel(d: Design, x: number, z: number, w: number, h: number, round: RoundShape): string | null {
  if (w < MIN_PANEL || h < MIN_PANEL) return null;
  const id = addRootPanel(d, x, z, w, h);
  const p = d.panels[id];
  const shape: RoundShape = { ...(round.shape === 'oval' ? { shape: 'oval', rEnd: round.rEnd ?? defaultEnd(w, h) } : { shape: round.shape }), ...(round.seam && round.shape !== 'stadium' ? { seam: round.seam, ...(round.seamB ? { seamB: round.seamB } : {}) } : {}) };
  const r = roundPts(w, h, shape);
  p.sketch = { kind: 'poly', pts: r.pts, edgeIds: r.edgeIds, round: shape };
  normalizeSketch(p);
  solve(d);
  return id;
}

/** Change a round base's shape, end radius or size; it is made again from them. */
export function setRoundShape(d: Design, panelId: string, patch: Partial<RoundShape> & { w?: number; h?: number }): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || !p.sketch.round) return false;
  const cur = p.sketch.round;
  const shape = patch.shape ?? cur.shape;
  let w = Math.max(MIN_PANEL, patch.w ?? p.w), h = Math.max(MIN_PANEL, patch.h ?? p.h);
  // a circle is as wide as it is deep: the size typed (or the larger, from another shape)
  if (shape === 'circle') w = h = patch.w ?? patch.h ?? Math.max(w, h);
  const rEnd = shape === 'oval' ? (patch.rEnd ?? (cur.shape === 'oval' ? cur.rEnd : undefined) ?? defaultEnd(w, h)) : undefined;
  p.sketch.round = { shape, ...(rEnd !== undefined ? { rEnd: Math.max(MIN_END, Math.round(rEnd * 100) / 100) } : {}), ...(cur.seam && shape !== 'stadium' ? { seam: cur.seam, ...(cur.seamB ? { seamB: cur.seamB } : {}) } : {}) };
  remakeRound(p, w, h);
  solve(d);
  return true;
}

/** Turn a round base into an outline of points (rounded corners) for free editing: one way. */
export function convertToPoints(d: Design, panelId: string): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || !p.sketch.round) return false;
  delete p.sketch.round;
  solve(d);
  return true;
}

/**
 * Round a base's point with a tangent arc of radius r (null: a corner again).
 * Unlike an auto curve, a rounded corner keeps the straight edges either side
 * (shorter), so it is allowed beside a joined edge.
 */
export function setPointRound(d: Design, panelId: string, i: number, r: number | null): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || parentConnection(d, panelId)) return false;
  const s = p.sketch;
  if (!s.pts[i]) return false;
  const q = { ...s.pts[i] };
  if (r === null || r <= 0) {
    if (q.curve === 'round') delete q.curve;
    delete q.r;
  } else {
    q.curve = 'round';
    q.r = Math.round(r * 100) / 100;
  }
  s.pts = s.pts.map((x, k) => (k === i ? q : x));
  delete s.round;
  normalizeSketch(p);
  solve(d);
  return true;
}

/**
 * Round every outside corner of a box's base to `r` (milestone 138, REPORT.md C3): the walls stay, and a bend takes
 * the place of each corner joint (a living hinge on plywood, glued lips on card). False when there is nothing to
 * round (a round base, or no straight corner).
 */
export function roundTrayCorners(d: Design, trayId: string, r: number): boolean {
  const t = d.trays?.[trayId];
  const p = t && d.panels[t.baseId];
  if (!p) return false;
  if (p.sketch.kind !== 'poly') p.sketch = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: p.w, y: 0 }, { x: p.w, y: p.h }, { x: 0, y: p.h }], edgeIds: ['e0', 'e1', 'e2', 'e3'] };
  const s = p.sketch;
  if (s.kind !== 'poly' || s.round) return false;
  const n = s.pts.length;
  const area = s.pts.reduce((a, q, i) => a + q.x * s.pts[(i + 1) % n].y - s.pts[(i + 1) % n].x * q.y, 0);
  // outside corners only: an inside corner of an L cannot be bent round from the outside
  const convex = (i: number) => {
    const a = s.pts[(i + n - 1) % n], b = s.pts[i], c = s.pts[(i + 1) % n];
    return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) === Math.sign(area);
  };
  const v = Math.max(MIN_END, Math.round(r * 100) / 100);
  let any = false;
  s.pts = s.pts.map((q, i) => {
    if (q.curve || !convex(i)) return q;
    any = true;
    return { ...q, curve: 'round' as const, r: v };
  });
  if (!any) return false;
  normalizeSketch(p);
  solve(d);
  return true;
}

/** Set every rounded corner of a base to radius r (its other points stay as they are). */
export function setCornerRadius(d: Design, panelId: string, r: number): boolean {
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || p.sketch.round || !p.sketch.pts.some((q) => q.curve === 'round')) return false;
  const v = Math.max(MIN_END, Math.round(r * 100) / 100);
  p.sketch.pts = p.sketch.pts.map((q) => (q.curve === 'round' ? { ...q, r: v } : q));
  normalizeSketch(p);
  solve(d);
  return true;
}

/** A rectangle with every corner rounded to r, its corner at (x, z) as `addRootPanel` (the Rounded preset). */
export function addRoundedRect(d: Design, x: number, z: number, w: number, h: number, r: number): string | null {
  if (w < MIN_PANEL || h < MIN_PANEL) return null;
  const id = addRootPanel(d, x, z, w, h);
  const p = d.panels[id];
  const v = Math.max(MIN_END, Math.round(r * 100) / 100);
  p.sketch = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }].map((q) => ({ ...q, curve: 'round' as const, r: v })), edgeIds: ['e0', 'e1', 'e2', 'e3'] };
  normalizeSketch(p);
  solve(d);
  return id;
}

/** Every rounded corner of a tray joined one way (milestone 64): one piece, glued, keyed or plain, where allowed; plywood strips are still keyed shut and for the sheet. */
export function setTrayCorners(d: Design, trayId: string, kind: ConnectionKind) {
  for (const c of Object.values(d.connections))
    if (c.wing && c.trayId === trayId) {
      c.pref = kind;
      c.auto = true;
    }
  solve(d);
}

/** Where a plywood strip all round a tray is keyed shut (milestone 64): at the corner after this wall; null for the default (the back left). */
export function setClosingCorner(d: Design, trayId: string, wallId: string | null) {
  const t = d.trays[trayId];
  if (!t) return;
  if (wallId) t.closeAt = wallId;
  else delete t.closeAt;
  solve(d);
}

/** What holds a tray's curved walls to its base (milestone 65): glue teeth, tabs in curved slots, or nothing; null: by the base and material. */
export function setTrayCurveKind(d: Design, trayId: string, kind: Tray['curveKind'] | null) {
  const t = d.trays[trayId];
  if (!t) return;
  if (kind) t.curveKind = kind;
  else delete t.curveKind;
  solve(d);
}

/** A lid's closure settings (milestone 67): its style, lip length, thumb notch, dust flaps; kept while it does not seal. */
export function setClosure(d: Design, lidId: string, patch: Partial<Closure>) {
  if (!d.panels[lidId]) return;
  d.closures ??= {};
  const cur = d.closures[lidId] ?? closureOf(d, lidId);
  const next: Closure = { ...cur, ...patch };
  if (patch.lip === null) delete next.lip;
  // (the lip back on the far edge: as if never moved)
  if (next.lipOn === 'e2') delete next.lipOn;
  d.closures[lidId] = next;
  solve(d);
  autoConnect(d);
}

/**
 * Add a flap on a board's free edge (milestone 67; shaped in 112): a number is
 * its length (a plain flap, as before), or a shape with an optional length.
 * Refused on plywood, on a joined edge and on an edge with a fold-over. A flap
 * already on the edge is replaced.
 */
export function addEdgeFlap(d: Design, panelId: string, edge: string, opt?: number | { shape?: FlapShape; len?: number; auto?: boolean }): string | null {
  const p = d.panels[panelId];
  const e = p && findEdge(p, edge);
  if (!p || !e || edgeFeatureKind('flap').blocked!(d, p, edge)) return null;
  const o = typeof opt === 'number' ? { len: opt } : (opt ?? {});
  const shape = o.shape && o.shape !== 'plain' ? o.shape : undefined;
  const id = newId('fl');
  const f: EdgeFlap = { id, edge, len: o.len ?? flapDefaultLen(d, p, e, shape ?? 'plain'), ...(shape ? { shape } : {}), ...(o.len === undefined && o.auto ? { auto: true as const } : {}) };
  p.edgeFlaps = [...(p.edgeFlaps ?? []).filter((x) => x.edge !== edge), f];
  solve(d);
  return id;
}

/**
 * Change a flap (milestone 67; 112): a number is its length, null removes it,
 * an object patches its fields (undefined clears one back to its shape's
 * default). A new shape starts from that shape's defaults, keeping the length
 * only when it is given.
 */
export function setEdgeFlap(d: Design, panelId: string, edge: string, patch: number | null | Partial<Omit<EdgeFlap, 'id' | 'edge'>>) {
  const p = d.panels[panelId];
  if (!p?.edgeFlaps) return;
  if (patch === null) p.edgeFlaps = p.edgeFlaps.filter((f) => f.edge !== edge);
  else
    p.edgeFlaps = p.edgeFlaps.map((f) => {
      if (f.edge !== edge) return f;
      if (typeof patch === 'number') {
        const { auto: _auto, ...rest } = f;
        return { ...rest, len: Math.max(2, patch) };
      }
      let next: EdgeFlap = { ...f };
      if ('shape' in patch && (patch.shape ?? 'plain') !== (f.shape ?? 'plain')) {
        const e = findEdge(p, edge);
        const shape = patch.shape && patch.shape !== 'plain' ? patch.shape : undefined;
        // an automatic flap stays automatic in its new shape (milestone 161)
        next = { id: f.id, edge: f.edge, len: patch.len ?? (e ? flapDefaultLen(d, p, e, shape ?? 'plain') : f.len), ...(shape ? { shape } : {}), ...(f.auto && patch.len === undefined ? { auto: true as const } : {}) };
      }
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'shape') continue;
        if (v === undefined) delete (next as Record<string, unknown>)[k];
        else (next as Record<string, unknown>)[k] = k === 'len' ? Math.max(2, v as number) : v;
      }
      // a plain flap keeps milestone 67's outline; it may be turned (milestone 161)
      if (next.shape === undefined) for (const k of ['taper', 'inset', 'r', 'hole'] as const) delete next[k];
      if (next.shape === undefined && !next.angle) delete next.dir;
      if (next.shape === undefined && next.angle === 0) delete next.angle;
      // a length given is the student's (milestone 161): it stops following the board
      if (typeof patch === 'object' && patch.len !== undefined && !('auto' in patch)) delete next.auto;
      return next;
    });
  if (!p.edgeFlaps.length) delete p.edgeFlaps;
  solve(d);
}

/**
 * The ends of a board (milestone 161, GROW_ENDINGS_PLAN.md; the rules are in
 * `src/model/endings.ts`). Put an ending on a free edge: what was there (a flap
 * or a fold-over) comes off in the same edit, and the new one starts at its
 * automatic length. False when the edge is not a free end of the board or the
 * ending cannot go there.
 */
export function setEnding(d: Design, panelId: string, edge: string, ending: Ending): boolean {
  const p = d.panels[panelId];
  const row = boardEnding(d, panelId, edge);
  if (!p || !row || row.kind !== 'free' || row.why[ending]) return false;
  if (row.ending === ending) return true;
  const key = row.edge;
  const flap = p.edgeFlaps?.find((f) => findEdge(p, f.edge)?.key === key);
  // a flap changing shape starts from the new shape's starting values, at its automatic length
  if (flap && ending !== 'none' && ending !== 'foldover') {
    setEdgeFlap(d, panelId, flap.edge, { shape: ending === 'plain' ? undefined : ending });
    const f2 = d.panels[panelId].edgeFlaps?.find((f) => f.id === flap.id);
    if (f2) f2.auto = true;
    solve(d);
    return true;
  }
  if (flap) p.edgeFlaps = p.edgeFlaps!.filter((f) => f.id !== flap.id);
  if (!p.edgeFlaps?.length) delete p.edgeFlaps;
  const fo = p.foldOvers?.find((f) => findEdge(p, f.edge)?.key === key);
  if (fo) {
    p.foldOvers = p.foldOvers!.filter((f) => f.id !== fo.id);
    if (!p.foldOvers.length) delete p.foldOvers;
  }
  if (ending === 'none') {
    solve(d);
    return true;
  }
  const made = ending === 'foldover' ? addFoldOver(d, panelId, key) : addEdgeFlap(d, panelId, key, { shape: ending, auto: true });
  if (!made) solve(d);
  return !!made;
}

/**
 * An end's length (milestone 161): a flap's reach, a fold-over's liner, a
 * lip's width. A number is the student's; null makes it automatic again.
 */
export function setEndingLength(d: Design, panelId: string, edge: string, len: number | null): boolean {
  const p = d.panels[panelId];
  const row = boardEnding(d, panelId, edge);
  if (!p || !row) return false;
  if (row.kind === 'meets') {
    if (row.joint !== LIP) return false;
    setConnection(d, row.conn, { flap: len === null ? null : Math.round(len * 10) / 10 });
    return true;
  }
  if (row.ending === 'none') return false;
  if (row.ending === 'foldover') {
    const fo = p.foldOvers!.find((f) => findEdge(p, f.edge)?.key === row.edge)!;
    // a liner set to its full depth is the automatic one
    const full = p.h - tOf(d, panelId);
    updateFoldOver(d, panelId, fo.id, { depth: len === null || len >= full - 0.05 ? null : len });
    return true;
  }
  const f = p.edgeFlaps!.find((x) => findEdge(p, x.edge)?.key === row.edge)!;
  if (len === null) {
    f.auto = true;
    solve(d);
  } else setEdgeFlap(d, panelId, f.edge, Math.round(len * 10) / 10);
  return true;
}

/** How far a flap folds (milestone 161), as a grown fold's number: 180 flat, 90 square towards the material side, past 180 the other way. */
export function setEndingHinge(d: Design, panelId: string, edge: string, h: number): boolean {
  const p = d.panels[panelId];
  const row = boardEnding(d, panelId, edge);
  if (!p || !row || row.kind !== 'free' || row.hinge === null) return false;
  const f = p.edgeFlaps!.find((x) => findEdge(p, x.edge)?.key === row.edge)!;
  const { angle, dir } = hingeToFlap(h);
  setEdgeFlap(d, panelId, f.edge, { angle, dir: dir === 'in' ? undefined : dir });
  return true;
}

/** The joint where an edge meets another board (milestone 161): a lip (a glue flap) or one of the seam's other joints. */
export function setEndingJoint(d: Design, panelId: string, edge: string, kind: ConnectionKind): boolean {
  const row = boardEnding(d, panelId, edge);
  if (!row || row.kind !== 'meets' || !row.options.includes(kind)) return false;
  if (row.joint !== kind) setConnection(d, row.conn, { kind });
  return true;
}

/**
 * A tray as a carton (milestone 68): its base cut or open (a tube whose walls
 * fold off each other, glued at one corner), and how its top and an open
 * bottom close. An open base's walls are not joined to it.
 */
/**
 * A carton's hang tab (after pacxio, `Tray.hanger`): `off` takes it away; otherwise its hole (`none`: a plain tab) and
 * height (20–100 mm). Only a tuck top keeps one.
 */
export function setTrayHanger(d: Design, trayId: string, patch: { hole?: 'off' | 'euro' | 'round' | 'none'; h?: number }) {
  const t = d.trays[trayId];
  if (!t) return;
  if (patch.hole === 'off') delete t.hanger;
  else t.hanger = { h: Math.min(HANGER.max, Math.max(HANGER.min, patch.h ?? t.hanger?.h ?? HANGER.h)), hole: patch.hole ?? t.hanger?.hole ?? 'euro' };
  solve(d);
}

/**
 * A carton's tear strip (after pacxio, `Tray.tear`): `on` false takes it away; otherwise its width (4–20 mm) and its
 * centre's height above the bottom crease (`y` null: half way up; kept clear of the glue flap's ends by `tearBand`).
 */
export function setTrayTear(d: Design, trayId: string, patch: { on?: boolean; w?: number; y?: number | null }) {
  const t = d.trays[trayId];
  if (!t) return;
  if (patch.on === false) delete t.tear;
  else {
    const w = Math.min(TEAR.max, Math.max(TEAR.min, patch.w ?? t.tear?.w ?? TEAR.w));
    const y = patch.y === null ? undefined : (patch.y ?? t.tear?.y);
    t.tear = { w, ...(y !== undefined && Number.isFinite(y) ? { y: Math.max(0, y) } : {}) };
  }
  solve(d);
}

export function setTrayEnds(d: Design, trayId: string, patch: { base?: 'cut' | 'open'; top?: 'open' | TrayTop; bottom?: 'open' | TrayBottom }) {
  const t = d.trays[trayId];
  if (!t) return;
  if (patch.base === 'open') {
    t.base = 'open';
    t.wallKind = 'butt';
  } else if (patch.base === 'cut') {
    delete t.base;
    delete t.bottom;
    delete t.fixPlan;
    t.wallKind = newTrayKinds(d, t.baseId).wallKind;
  }
  if (patch.top) {
    if (patch.top === 'open') delete t.top;
    else t.top = patch.top;
  }
  if (patch.bottom) {
    if (patch.bottom === 'open') delete t.bottom;
    else if (t.base === 'open') t.bottom = patch.bottom;
  }
  // the walls' joints with the base take the new kind
  for (const c of Object.values(d.connections)) if (c.grown && c.trayId === trayId) (c.kind = t.wallKind), (c.pref = t.wallKind);
  solve(d);
  autoConnect(d);
}

/**
 * One wall's flap at a tube's end (milestone 149): the end becomes a list of its own (starting from its named style's),
 * with this wall's flap changed; `null` goes back to the named style. A list that is a named style again keeps the list
 * (it is drawn the same); `endStyleOf` names it.
 */
export function setEndFlap(d: Design, trayId: string, end: 'top' | 'bottom', role: Exclude<keyof EndSpec, 'outside'>, flap: EndFlap | null) {
  const t = d.trays[trayId];
  if (!t) return;
  if (flap === null) {
    if (t.ends) delete t.ends[end];
    if (t.ends && !t.ends.top && !t.ends.bottom) delete t.ends;
  } else {
    const from = endSpec(t, end) ?? { front: { kind: 'none' }, back: { kind: 'none' }, left: { kind: 'none' }, right: { kind: 'none' } };
    t.ends = { ...(t.ends ?? {}), [end]: { ...from, [role]: { ...flap } } };
  }
  solve(d);
  autoConnect(d);
}

/** A fold's cut pin (milestone 69): cut the net here, keep it whole, or let the app decide (only when the net does not fit its sheet). */
export function setFoldCut(d: Design, connId: string, v: 'auto' | 'cut' | 'keep') {
  const c = d.connections[connId];
  if (!c) return;
  if (v === 'auto') delete c.cut;
  else c.cut = v;
  solve(d);
}

/** Apply *Save material*'s plan (milestone 69): its folds pinned as cut, the earlier nesting dropped. */
export function applySavePlan(d: Design, cuts: string[]) {
  for (const id of cuts) if (d.connections[id]) d.connections[id].cut = 'cut';
  d.placements = Object.fromEntries(Object.entries(d.placements).filter(([, p]) => p.manual && !p.nested));
  solve(d);
}

/** Make wall `id` follow `leader`'s top outline (milestone 46, CURVED_WALLS.md §7.2): parallel walls facing each other only. */
export function matchWall(d: Design, id: string, leader: string): boolean {
  if (!linkMatch(d, id, leader)) return false;
  solve(d);
  return true;
}

/** *Own outline*: a matched wall keeps its shape as its own and stops following. */
export function ownOutline(d: Design, id: string): boolean {
  if (!unlinkMatch(d, id)) return false;
  solve(d);
  return true;
}

/** *Copy outline from…*: give a wall another wall's top outline once (any two walls; no link). */
export function copyOutlineFrom(d: Design, id: string, from: string): boolean {
  const a = d.panels[id], b = d.panels[from];
  if (!a || !b || a.sketch.kind !== 'wall' || b.sketch.kind !== 'wall' || id === from) return false;
  copyProfile(d, from, id);
  pushToLeader(d, id);
  solve(d);
  return true;
}

export { canMatch, leaderOf };

// ---------------------------------------------------------------------------
// Lines drawn on a board (milestone 83, LIDS_LINES_PROJECTS_PLAN.md Part B)

/** Draw a line on a board (local points; at least two). Returns its id. */
export function addLine(d: Design, panelId: string, pts: (P2 & { bulge?: number })[], type: LineType, group?: string): string | null {
  const p = d.panels[panelId];
  if (!p || pts.length < 2) return null;
  const id = newId('l');
  (p.lines ??= []).push({ id, pts: pts.map((q) => ({ x: q.x, y: q.y, ...(q.bulge ? { bulge: q.bulge } : {}) })), type, ...(group ? { group } : {}) });
  return id;
}

/** The board a line is on, and the line. */
export function findLine(d: Design, lineId: string): { panel: Panel; line: BoardLine } | null {
  for (const id of d.order) {
    const p = d.panels[id];
    const line = p?.lines?.find((l) => l.id === lineId);
    if (line) return { panel: p, line };
  }
  return null;
}

/** Change a line: its type, its points. */
export function updateLine(d: Design, lineId: string, patch: Partial<Pick<BoardLine, 'type' | 'pts'>>) {
  const f = findLine(d, lineId);
  if (!f) return;
  Object.assign(f.line, patch);
}

/** Delete a line (and the lines drawn in the same stroke with it). */
export function deleteLine(d: Design, lineId: string) {
  const f = findLine(d, lineId);
  if (!f) return;
  const g = f.line.group;
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p?.lines) continue;
    p.lines = p.lines.filter((l) => l.id !== lineId && !(g && l.group === g));
    if (!p.lines.length) delete p.lines;
  }
}

/** A free board (milestone 123): any outline, on any plane in 3D. */
export type FreePanelSpec = {
  /** A stable id (a made model derives it from the face's key), else a new one. */
  id?: string;
  name?: string;
  /** The face's plane: `o` on it, `u` and `v` in it (unit, at right angles). */
  frame: { o: V3; u: V3; v: V3 };
  /** Which side of the plane the material is on: 1 along u × v, -1 against it. */
  side: 1 | -1;
  /** The outline in (u, v), edge i from point i to point i + 1; either winding. */
  outer: P2[];
  /** Each outline edge's name (default `e<i>`): a made board trimmed where it meets another keeps its face's edge names (milestone 187). */
  edgeIds?: string[];
  /** Holes through it, each made a cut-out shape. */
  holes?: P2[][];
  /** The face of a shape it was made from. */
  src?: string;
};

/**
 * Add a free board (SHAPES_TO_DIELINES_PLAN.md §4.3, E1 and E5): a root polygon on the
 * given plane, its material side up (v turned round when the material is against u × v),
 * edge i of the outline as given always named `e<i>`, its holes cut-out shapes. Not
 * solved: the caller solves once when every board is in. Null when the outline crosses itself.
 */
export function addFreePanel(d: Design, spec: FreePanelSpec): string | null {
  let pts = spec.outer.map((p) => ({ x: p.x, y: p.y }));
  let holes = (spec.holes ?? []).map((h) => h.map((p) => ({ x: p.x, y: p.y })));
  let v = spec.frame.v;
  if (pts.length < 3 || !isSimplePolygon(pts)) return null;
  // the material side up (side 1), as every board the app makes: its folds turn towards the scored face
  if (spec.side === -1) {
    pts = pts.map((p) => ({ x: p.x, y: -p.y }));
    holes = holes.map((h) => h.map((p) => ({ x: p.x, y: -p.y })));
    v = [-v[0], -v[1], -v[2]];
  }
  // counter-clockwise, each edge keeping its name (edge i runs from point i to point i + 1 as given)
  const names = spec.edgeIds?.length === pts.length ? spec.edgeIds : pts.map((_, i) => `e${i}`);
  let edgeIds = names.slice();
  if (polygonArea(pts) < 0) {
    const n = pts.length;
    pts = pts.map((_, j) => pts[(n - j) % n]);
    edgeIds = pts.map((_, j) => names[(2 * n - j - 1) % n]);
  }
  const side = 1 as const;
  const id = spec.id && !d.panels[spec.id] ? spec.id : newId('p');
  const p: Panel = {
    id,
    name: spec.name ?? `${d.order.length + 1}`,
    w: 10,
    h: 10,
    sketch: { kind: 'poly', pts, edgeIds },
    frame: { o: [...spec.frame.o] as V3, u: [...spec.frame.u] as V3, v: [...v] as V3, side },
    details: [],
    ...(spec.src ? { src: { face: spec.src } } : {}),
  };
  d.panels[id] = p;
  d.order.push(id);
  d.pieces[id] = { quantity: 1 };
  // the outline's own corner at (0, 0): the frame moves, not the board
  const minX = Math.min(...pts.map((q) => q.x)), minY = Math.min(...pts.map((q) => q.y));
  normalizeSketch(p);
  holes.forEach((h, i) => {
    const hx = h.map((q) => q.x - minX), hy = h.map((q) => q.y - minY);
    const x0 = Math.min(...hx), x1 = Math.max(...hx), y0 = Math.min(...hy), y1 = Math.max(...hy);
    const w = x1 - x0, hh = y1 - y0;
    if (w < 1e-6 || hh < 1e-6) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    p.details.push({ id: `${id}-h${i}`, shape: 'polygon', op: 'cut', cx, cy, w, h: hh, path: { polys: [hx.map((x, k) => ({ x: (x - cx) / w, y: (hy[k] - cy) / hh }))] } });
  });
  return id;
}

/** Set or remove a panel's cellular grid pattern. */
export function setPanelCellGrid(d: Design, panelId: string, grid: PanelCellGrid | undefined) {
  const p = d.panels[panelId];
  if (!p) return;
  if (!grid) delete p.cellGrid;
  else p.cellGrid = clampCellGrid(grid);
}

/** Update fields on an existing panel cellular grid pattern. */
export function updatePanelCellGrid(d: Design, panelId: string, patch: Partial<PanelCellGrid>) {
  const p = d.panels[panelId];
  if (!p?.cellGrid) return;
  p.cellGrid = clampCellGrid({ ...p.cellGrid, ...patch });
}
