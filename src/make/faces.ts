// A shape's faces left open, before or after Make (ONE_FRAME_PLAN.md U2). Light, with no kernel: the shape stage, the
// Make card and a board's card all read and write `Design.faces` through these.
import type { Design, FaceChoice } from '../model/types';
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
 * The open faces changed since the model was made (a side opened or closed on the shape): a Make button makes it
 * again, as for changed shapes.
 */
export function facesChanged(d: Design): boolean {
  if (!d.make) return false;
  const made = new Set(Object.keys(facesFromKeys(d.make.open ?? []) ?? {}));
  const now = openRefs(d);
  return now.length !== made.size || now.some((r) => !made.has(r));
}

/** An older file's open faces (`make.open` only), read into `faces`. */
export function migrateFaces(d: Design) {
  if (d.faces === undefined && d.make?.open?.length) {
    const f = facesFromKeys(d.make.open);
    if (f) d.faces = f;
  }
}
