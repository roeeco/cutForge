// Design-wide joint kinds (milestone 23). Joints fall in three groups: *wall to
import { pinHosts } from './pinJoint';
import { wingKindsFor } from './wings';
// base* (a grown panel on the panel it grows from, and an edge standing on a
// face: edge-on-face seams), *corners* (wall-to-wall closing seams) and
// *dividers* (a divider's foot and ends, 5 December 2026: before, dividers were
// in *wall to base*, and a divider's own choice still falls back to that one).
// Crossing half-laps are in none. Each group's list offers the kinds the
// material allows for at least one of its joints; the design's choice is the
// default for new joints of that group where allowed.
import type { Connection, ConnectionKind, Design, DesignJoints, MaterialKind, MaterialProfile } from './types';
import { connectionsFor, connectionsForPair, gluesByDefault, matOf, minWeb } from './materials';
import { autoFlap, gussetFits, seamKinds, seamTypeOf, tubeSeam } from './seams';
import { trayKinds } from './trays';
import { cornerKindsOf, slotTrayOf, slottableCorner } from './slotCorners';

/**
 * The design-wide joint lists: *Wall to base*, *Corners*, and *Dividers* (the owner, 5 December: every divider of a
 * box takes a glue flap in one choice, without the walls changing with them).
 */
export type JointGroup = 'base' | 'corner' | 'divider';

const KINDS: MaterialKind[] = ['plywood', 'card', 'corrugated'];

/**
 * Read an older file's flat joint choices (`{ base, corner, flap }`) into the
 * current material's slot, and drop empty slots. Run on load and by `solve`.
 */
export function normalizeJoints(d: Design) {
  const j = d.joints as (Record<string, unknown> & DesignJoints) | undefined;
  if (!j) return;
  if ('base' in j || 'corner' in j || 'flap' in j) {
    const flat: DesignJoints = {};
    if (j.base) flat.base = j.base;
    if (j.corner) flat.corner = j.corner;
    if (j.flap !== undefined) flat.flap = j.flap;
    delete j.base;
    delete j.corner;
    delete j.flap;
    const k = d.material.kind;
    (j as Record<string, DesignJoints>)[k] = { ...flat, ...((j as Record<string, DesignJoints>)[k] ?? {}) };
  }
  for (const k of Object.keys(j)) if (!KINDS.includes(k as MaterialKind) || !Object.keys((j as Record<string, object>)[k] ?? {}).length) delete (j as Record<string, unknown>)[k];
  if (!Object.keys(j).length) delete d.joints;
}

/** The current material's joint choices (or another material kind's: a board of its own material). */
export function jointsOf(d: Design, kind: MaterialKind = d.material.kind): DesignJoints | undefined {
  return d.joints?.[kind];
}

/** Change the current material's joint choices (an empty set is removed). */
export function patchJoints(d: Design, patch: Partial<Record<keyof DesignJoints, unknown>>) {
  const cur: DesignJoints = { ...jointsOf(d) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined) delete cur[k as keyof DesignJoints];
    else (cur as Record<string, unknown>)[k] = v;
  }
  const all = { ...d.joints };
  if (Object.keys(cur).length) all[d.material.kind] = cur;
  else delete all[d.material.kind];
  if (Object.keys(all).length) d.joints = all;
  else delete d.joints;
}

/**
 * Why a group's list does not show the design's choice, for the settings card:
 * the current material's choice does not fit any of these joints (`here`), or
 * another material's choice is kept for when the design goes back to it
 * (`other`). Null: nothing to say.
 */
export function inactiveChoice(d: Design, group: JointGroup): { kind: ConnectionKind; used: ConnectionKind | undefined; material: MaterialKind | null } | null {
  const kinds = groupKinds(d, group);
  const used = groupShown(d, group);
  const mine = jointsOf(d)?.[group];
  if (mine) return kinds.includes(mine) ? null : { kind: mine, used, material: null };
  for (const k of KINDS) {
    if (k === d.material.kind) continue;
    const theirs = d.joints?.[k]?.[group];
    if (theirs && !kinds.includes(theirs)) return { kind: theirs, used, material: k };
  }
  return null;
}

/** The group a connection belongs to, or null (a half-lap). */
export function jointGroup(c: Pick<Connection, 'grown' | 'kind' | 'b'> & { wing?: true }): JointGroup | null {
  // a tray's rounded corner (milestone 64) is chosen corner by corner; a lid's closure on its card (milestone 67)
  if (c.wing || c.kind === 'closure') return null;
  if (c.grown) return 'base';
  const type = seamTypeOf(c);
  return type === 'corner' ? 'corner' : type === 'face' ? 'base' : null;
}

/**
 * Kinds this connection may take in a design-wide change (by its angle or seam
 * type and the material). A divider (a grown panel standing in from the edge)
 * takes only the kinds an edge on a face can have.
 */
export function allowedKinds(d: Design, c: Connection): ConnectionKind[] {
  // a box's corner that is slit slots or can be: its box's corners change together (slotCorners.ts)
  const box = slottableCorner(d, c);
  if (box) return cornerKindsOf(d, box.id);
  if (!c.grown) return pairKinds(d, c);
  // (a pin hinge only where a wall at each side can hold its pins)
  const k = pairKinds(d, c).filter((x) => x !== 'pins' || c.kind === 'pins' || !!pinHosts(d, c));
  if (!standsOnFace(d, c)) return k;
  const face = seamKinds(matOf(d, c.b.panelId), 'face', matOf(d, c.a.panelId));
  const both = k.filter((x) => face.includes(x));
  return both.length ? both : k;
}

/**
 * Kinds a joint may take by its angle or seam type and the materials of its two
 * boards (milestone 36): the feature-carrying board's material decides, and a
 * pair of different materials drops what needs both the same (fingers, folds).
 */
export function pairKinds(d: Design, c: Pick<Connection, 'grown' | 'angle' | 'kind' | 'a' | 'b'> & { wing?: true; id?: string }): ConnectionKind[] {
  if (c.wing && c.id && d.connections[c.id]) return wingKindsFor(d, d.connections[c.id]);
  if (c.kind === 'closure') return ['closure'];
  const ma = matOf(d, c.a.panelId), mb = matOf(d, c.b.panelId);
  // (a pin hinge is a joint a board that stands can be given, never one it is grown with: it needs the walls beside it)
  if (c.grown) return [...(ma === mb ? connectionsFor(mb, c.angle) : connectionsForPair(mb, ma, c.angle)), ...(ma.kind === 'plywood' && mb.kind === 'plywood' && c.angle > 90 - 1e-6 ? ['pins' as const] : [])];
  // milestone 154: a gusset only where the corner can be one (a square corner of walls folded off one board)
  const ks = seamKinds(ma, seamTypeOf(c), mb);
  return ks.includes('gusset') && !gussetFits(d, c) ? ks.filter((k) => k !== 'gusset') : ks;
}

/** The material carrying a joint's features: the grown board, or a closing seam's first edge. */
export function ownerMaterial(d: Design, c: Pick<Connection, 'grown' | 'a' | 'b'>): MaterialProfile {
  return matOf(d, c.grown ? c.b.panelId : c.a.panelId);
}

/** The kinds a new joint of the group could take, in the material's order. */
function groupDefaults(d: Design, group: JointGroup): ConnectionKind[] {
  const m = d.material;
  // (slit slots last: a choice for the boxes made next; where there are corners already, only if one can take it)
  if (group === 'corner') return m.kind === 'plywood' ? [...seamKinds(m, 'corner'), 'halflap'] : seamKinds(m, 'corner');
  // a divider stands on the base and ends on the walls: edges on a face, in the order a new one tries them
  if (group === 'divider') return [...faceOrder(m).filter((k) => seamKinds(m, 'face').includes(k)), ...seamKinds(m, 'face')];
  return [...connectionsFor(m, 90), ...seamKinds(m, 'face')];
}

/** A board that is a divider (milestone 44): one drawn with the Divider tool, or a template's spaces. */
export const isDividerBoard = (d: Design, id: string): boolean => !!d.panels[id]?.divider;

/** A board a tray makes for one of its ends (a carton's tuck top, a hinged lid's top): `<tray>/…`, set on the box's own card. */
const isTrayPart = (d: Design, id: string): boolean => Object.keys(d.trays ?? {}).some((t) => id.startsWith(`${t}/`));

/**
 * The group a joint belongs to in a design:
 * - a divider's joints (into the base, the walls and the dividers it ends on) are *Dividers* (the owner, 5 December),
 *   so all of a box's dividers change at once and *Wall to base* leaves them alone; their half-laps stay in no list;
 * - on a board grown off a grown board (milestone 135), a fold is a lid's or a flap's hinge (a carton's tuck top, a
 *   hinged lid, a mailer's lid, a gable's roof, a plywood living hinge), and a tray's own end part is set on the box's
 *   card: those are in no list (REPORT.md §10.1 #6: *Wall to base → Glue* turned a tuck top's fold into a glue flap);
 * - any other joint there (a top, a lid, a roof or a wall joined to a grown board with fingers, tabs or glue) is
 *   *wall to base*, as the grow card made it. It used to be in no list at all, so no design-wide change reached it
 *   (the owner, 5 December: "when changing joint type in a custom or altered preset some of the joints won't change");
 * - a plywood living hinge grown off a base is in no list either: it is chosen joint by joint (milestone 63), so
 *   *Wall to base → Fingers* must not turn a flex door's hinge into fingers. A card or corrugated fold off a base (a
 *   tray wall folded up) stays in *wall to base*: there a fold is the ordinary wall joint.
 */
export function groupOf(d: Design, c: Connection): JointGroup | null {
  // a box's corner of slit slots is a corner, though its joint is two boards crossing
  if (slotTrayOf(d, c)) return 'corner';
  const g = jointGroup(c);
  // (a pin hinge is one board's, and stays when the others' joints are changed together)
  if (!g || c.kind === 'pins') return null;
  if (isDividerBoard(d, c.a.panelId) || isDividerBoard(d, c.b.panelId)) return 'divider';
  if (g !== 'base' || !c.grown) return g;
  if ((c.kind === 'fold' || c.pref === 'fold') && ownerMaterial(d, c).kind === 'plywood') return null;
  const onGrown = Object.values(d.connections).some((x) => x.grown && x.b.panelId === c.a.panelId);
  if (!onGrown) return 'base';
  return c.kind === 'fold' || c.pref === 'fold' || isTrayPart(d, c.b.panelId) ? null : 'base';
}

/** Connections in a group. */
export function groupConnections(d: Design, group: JointGroup): Connection[] {
  return Object.values(d.connections).filter((c) => groupOf(d, c) === group);
}

/** A group's joints carried by boards of the working material: the ones its list sets (milestone 135). */
export function ownGroupJoints(d: Design, group: JointGroup): Connection[] {
  return groupConnections(d, group).filter((c) => ownerMaterial(d, c).kind === d.material.kind);
}

/**
 * The kinds offered for a group: those allowed for at least one of its joints
 * of the working material (all a new joint could take while there are none),
 * without repeats, in the material's order. A kind only another material's
 * boards could take is not offered: choosing it would change nothing
 * (milestone 135, REPORT.md §10.1 #2).
 */
export function groupKinds(d: Design, group: JointGroup): ConnectionKind[] {
  const cs = ownGroupJoints(d, group);
  const order = [...groupDefaults(d, group), ...cs.flatMap((c) => allowedKinds(d, c))];
  const ok = new Set(cs.length ? cs.flatMap((c) => allowedKinds(d, c)) : order);
  // a plywood living hinge is chosen joint by joint, never for every wall at once (milestone 63); a pin hinge too
  const perJoint = (k: ConnectionKind) => k === 'pins' || (k === 'fold' && d.material.kind === 'plywood');
  return [...new Set(order)].filter((k) => ok.has(k) && !perJoint(k));
}

/** How many of a group's joints (of the working material) have each kind, most first: more than one entry is a mixed group. */
export function groupMix(d: Design, group: JointGroup): { kind: ConnectionKind; n: number }[] {
  const n = new Map<ConnectionKind, number>();
  for (const c of ownGroupJoints(d, group)) n.set(c.kind, (n.get(c.kind) ?? 0) + 1);
  return [...n].map(([kind, k]) => ({ kind, n: k })).sort((a, b) => b.n - a.n);
}

/**
 * The design's choice for the list a joint is in, among `allowed` (the choices of `kind`, a material kind): a
 * divider's joint without a *Dividers* choice takes the *Wall to base* one, as every divider did before dividers had
 * a list of their own. Undefined: no choice that fits, or a joint in no list.
 */
export function choiceFor(d: Design, c: Connection, allowed: ConnectionKind[], kind?: MaterialKind): ConnectionKind | undefined {
  const g = groupOf(d, c);
  if (!g) return undefined;
  return designKind(d, g, allowed, kind) ?? (g === 'divider' ? designKind(d, 'base', allowed, kind) : undefined);
}

/** The design's default kind for a group (the choices of `kind`, a material kind; default the working material's), if set and among `allowed`. */
export function designKind(d: Design, group: JointGroup, allowed: ConnectionKind[], kind?: MaterialKind): ConnectionKind | undefined {
  const k = jointsOf(d, kind)?.[group];
  return k && allowed.includes(k) ? k : undefined;
}

/**
 * What a group's list shows: the kind its joints have (milestone 135: what they are, not what was last chosen).
 * Undefined when they differ (the list shows *Mixed*, so choosing any kind applies it). A group with no joints shows
 * the design's choice, else the first kind a new joint would take.
 */
export function groupShown(d: Design, group: JointGroup): ConnectionKind | undefined {
  const mix = groupMix(d, group);
  if (mix.length > 1) return undefined;
  if (mix.length === 1) return mix[0].kind;
  const kinds = groupKinds(d, group);
  // no divider yet: the kind the next one will take
  if (group === 'divider') {
    const next = dividerKind(d);
    if (kinds.includes(next)) return next;
  }
  return designKind(d, group, kinds) ?? kinds[0];
}

/**
 * *No glue* (one switch for slit locks at every corner) is on when no corner is glued and at least one locks with
 * slits. A carton's corners that fold stay folds when it is chosen (the box keeps them), so the corners are then
 * mixed, and the switch is still on.
 */
export function noGlueOn(d: Design): boolean {
  const mix = groupMix(d, 'corner');
  if (!mix.length) return groupShown(d, 'corner') === 'lock';
  return mix.some((x) => x.kind === 'lock') && !mix.some((x) => x.kind === 'glue');
}

/** Glue flap width for a joint: its own, else the design's, else the material's. */
export function flapWidth(d: Design, c: Pick<Connection, 'flap'> & Partial<Pick<Connection, 'grown' | 'a' | 'b'>>): number {
  const m = c.a && c.b ? ownerMaterial(d, c as Connection) : d.material;
  return c.flap ?? jointsOf(d, m.kind)?.flap ?? (c.a && c.b && 'kind' in c ? tubeSeam(d, c as Connection)?.depth : undefined) ?? autoFlap(m);
}

/** Why a glue joint's flap is as wide as it is, when a rule of pacxio's set it (a tube's side seam, `tubeSeam`). */
export function flapWhy(d: Design, c: Connection): string | null {
  const m = ownerMaterial(d, c);
  return c.flap == null && jointsOf(d, m.kind)?.flap == null ? (tubeSeam(d, c)?.why ?? null) : null;
}

/** A grown panel standing well in from its parent's edge (a divider): it stands on the face. */
export function standsOnFace(d: Design, c: Pick<Connection, 'grown' | 'offset'> & Partial<Pick<Connection, 'a'>>): boolean {
  const m = c.a ? matOf(d, c.a.panelId) : d.material;
  return c.grown && c.offset > 2 * m.thickness + minWeb(m);
}

/** The order joints are tried where an edge meets a face: tabs and slots, a glue flap, then a slide fit (no joint) last. */
export const FACE_ORDER: ConnectionKind[] = ['tabslot', 'glue', 'slide'];
/** The same on card and corrugated board (`gluesByDefault`): a glue flap first. */
export const FACE_ORDER_GLUE: ConnectionKind[] = ['glue', 'tabslot', 'slide'];
/** The order a board of this material tries where an edge meets a face. */
export const faceOrder = (m: MaterialProfile): ConnectionKind[] => (gluesByDefault(m) ? FACE_ORDER_GLUE : FACE_ORDER);

/**
 * Kinds for a new divider (an edge standing on a face at 90°): the design's *Dividers* choice, else its *Wall to base*
 * choice where a divider can take it (as every divider did before dividers had a list of their own, so older designs
 * make the same dividers), else tabs and slots, a glue flap, a slide fit.
 */
export function dividerKind(d: Design, baseId?: string): ConnectionKind {
  const m = baseId ? matOf(d, baseId) : d.material;
  const face = seamKinds(m, 'face');
  const ok = connectionsFor(m, 90).filter((k) => face.includes(k));
  return designKind(d, 'divider', face, m.kind) ?? designKind(d, 'base', ok, m.kind) ?? faceOrder(m).find((k) => ok.includes(k)) ?? ok[0] ?? 'butt';
}

/** A new tray's joints: the design's choices where a tray allows them, else the material's. */
export function newTrayKinds(d: Design, baseId?: string): { wallKind: ConnectionKind; cornerKind: ConnectionKind } {
  const m = baseId ? matOf(d, baseId) : d.material;
  const k = trayKinds(m);
  return { wallKind: designKind(d, 'base', connectionsFor(m, 90), m.kind) ?? k.wallKind, cornerKind: designKind(d, 'corner', seamKinds(m, 'corner'), m.kind) ?? k.cornerKind };
}
