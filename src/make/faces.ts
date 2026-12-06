// A shape's faces left open, before or after Make (ONE_FRAME_PLAN.md U2). Light, with no kernel: the shape stage, the
// Make card and a board's card all read and write `Design.faces` through these.
import type { ClosureStyle, Design, FaceChoice } from '../model/types';
import { keyParts } from '../model/polyhedron';

/** `<shapeId>:<role>`; a lid by a cut's faces `lid/<shapeId>:<role>`; a hole's `hole:<shapeId>:<role>`. */
export type FaceRef = string;

/** The faces a lid by a cut leaves open: Make's, never the student's. */
export const LID_OPEN = ['cut', 'lid/cut'];

/** The parts a face key joins (`a:+z+b:+z` → both; `a:top*1`, a face cut in two, → `a:top`). */
export function refsOf(key: string): FaceRef[] {
  const lid = key.startsWith('lid/');
  return keyParts(key.replace(/^lid\//, '').replace(/\*\d+$/, '')).map((p) => (lid ? `lid/${p}` : p));
}

/** A hole's face: it cannot be left open (the hole is already a cut-out). */
export const isHoleRef = (r: FaceRef) => r.replace(/^lid\//, '').startsWith('hole:');

/** The shape a face belongs to. */
export const shapeOfRef = (r: FaceRef) => r.replace(/^lid\//, '').replace(/^hole:/, '').split(':')[0];

/** The faces the student left open. */
export const openRefs = (d: Pick<Design, 'faces'>): FaceRef[] => Object.keys(d.faces ?? {}).filter((r) => d.faces![r]?.state === 'open');

/** Is a made face (a face key, maybe merged) open? Open when any of its parts is. */
export const isOpenKey = (d: Pick<Design, 'faces'>, key: string) => refsOf(key).some((r) => d.faces?.[r]?.state === 'open');

/** The open faces as `Design.faces` holds them, from a list of face keys (Make's `open`, less a lid by a cut's). */
export function facesFromKeys(keys: string[]): Record<FaceRef, FaceChoice> | undefined {
  const out: Record<FaceRef, FaceChoice> = {};
  for (const k of keys) if (!LID_OPEN.includes(k)) for (const r of refsOf(k)) if (!isHoleRef(r)) out[r] = { state: 'open' };
  return Object.keys(out).length ? out : undefined;
}

/** Open or close faces (closing a merged face clears every part it joins). */
export function setFacesOpen(d: Design, refs: FaceRef[], open: boolean) {
  const f = { ...(d.faces ?? {}) };
  for (const r of refs) {
    if (open && !isHoleRef(r)) f[r] = { state: 'open' };
    else delete f[r];
  }
  if (Object.keys(f).length) d.faces = f;
  else delete d.faces;
}

/**
 * The open faces or the lids changed since the model was made (a side opened, closed or made a lid on the shape): a
 * Make button makes it again, as for changed shapes.
 */
export function facesChanged(d: Design): boolean {
  if (!d.make) return false;
  const made = new Set(Object.keys(facesFromKeys(d.make.open ?? []) ?? {}));
  const now = openRefs(d);
  if (now.length !== made.size || now.some((r) => !made.has(r))) return true;
  // the lids: each made one still a lid, on the same hinge and closure; and no other face made one since
  const covered = new Set<string>();
  for (const [k, l] of Object.entries(d.make.lids ?? {})) {
    const now = lidOfKey(d, k);
    if (!now || !refsOf(l.hinge).includes(now.lid.hinge) || (now.lid.closure ?? '') !== (l.closure ?? '')) return true;
    for (const r of refsOf(k)) covered.add(r);
  }
  return lidRefs(d).some((r) => !covered.has(r));
}

/** A face made a lid (ONE_FRAME_PLAN.md U3). */
export type LidChoice = Extract<FaceChoice, { state: 'lid' }>;

/** The faces made lids. */
export const lidRefs = (d: Pick<Design, 'faces'>): FaceRef[] => Object.keys(d.faces ?? {}).filter((r) => d.faces![r]?.state === 'lid');

/** A made face's lid choice (when one of its parts is made a lid), with that part. */
export function lidOfKey(d: Pick<Design, 'faces'>, key: string): { ref: FaceRef; lid: LidChoice } | null {
  for (const r of refsOf(key)) {
    const c = d.faces?.[r];
    if (c?.state === 'lid') return { ref: r, lid: c };
  }
  return null;
}

/** Make a face a lid hinged across `hinge` (a neighbour's `FaceRef`), or take it back (`hinge` null: closed again). */
export function setFaceLid(d: Design, ref: FaceRef, hinge: FaceRef | null, closure?: ClosureStyle) {
  const f = { ...(d.faces ?? {}) };
  if (hinge && !isHoleRef(ref)) f[ref] = closure ? { state: 'lid', hinge, closure } : { state: 'lid', hinge };
  else delete f[ref];
  if (Object.keys(f).length) d.faces = f;
  else delete d.faces;
}

/**
 * The lids for a Make (`MakeSpec.lids`), from the design's faces: each made face (one of `keys`) with a part made a lid,
 * hinged on the made face holding its hinge's part. A lid whose hinge is not on this model is left out.
 */
export function lidsFor(faces: Design['faces'], keys: string[]): Record<string, { hinge: string; closure?: ClosureStyle }> | undefined {
  const out: Record<string, { hinge: string; closure?: ClosureStyle }> = {};
  for (const k of keys) {
    const l = lidOfKey({ faces }, k);
    if (!l || refsOf(k).some((r) => faces?.[r]?.state === 'open')) continue;
    const h = keys.find((x) => x !== k && refsOf(x).includes(l.lid.hinge));
    if (h) out[k] = l.lid.closure ? { hinge: h, closure: l.lid.closure } : { hinge: h };
  }
  return Object.keys(out).length ? out : undefined;
}

/** An older file's open faces (`make.open` only), read into `faces`. */
export function migrateFaces(d: Design) {
  if (d.faces === undefined && d.make?.open?.length) {
    const f = facesFromKeys(d.make.open);
    if (f) d.faces = f;
  }
}
