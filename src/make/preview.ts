// What each Make would give (ONE_FRAME_PLAN.md U5): a dry run of the face graph, the unfold and the reassembler on a
// copy of the design, as `makeNow` would run them, so the workbench can show each way of making the form (a small
// picture and one line, *1 piece · card*, *7 boards · plywood*) before anything is made. The design is not changed
// and no undo step is added. Each answer is kept for its shapes, open sides, material and Make, so a second look
// costs nothing.
import type { Design, MakeSpec, MaterialProfile } from '../model/types';
import { kernelNow } from '../sculpt/kernel';
import { solidKey } from '../sculpt/build';
import { reassemble } from '../model/reassemble';
import { autoConnect, setMaterial, solve } from '../model/ops';
import { buildPieces } from '../model/pieces';
import { designPicture } from '../views/picture';
import { materialFor } from './can';
import { facesFromKeys, isOpenKey, LID_OPEN } from './faces';
import { polyFor, unfoldFor } from './run';

export type OutcomePreview = { n: number; material: MaterialProfile; picture: string | null };
type As = 'fold' | 'boards';

/** The Make a dry run uses: the design's last of this kind, or its lid by a cut alone (as `makeNow` keeps it). */
function specFor(d: Design, as: As): MakeSpec {
  const prev = d.make?.as === as ? d.make : undefined;
  const kept: Partial<MakeSpec> = d.make && !prev && d.make.lid ? { lid: d.make.lid } : {};
  return { ...(prev ?? kept), as, shapeKey: d.sculpt ? solidKey(d.sculpt) : '' };
}

/** What a dry run depends on: its answer is kept under this. */
export function previewKey(d: Design, as: As): string {
  const { shapeKey, ...spec } = specFor(d, as);
  return `${as}|${shapeKey}|${JSON.stringify(d.faces ?? {})}|${d.material.id}:${d.material.thickness}|${JSON.stringify(spec)}`;
}

const kept = new Map<string, Promise<OutcomePreview | null>>();

/** The dry run of Make `as` for the design (null when there is nothing to make, or before the kernel is ready). */
export function dryMake(d: Design, as: As, size: { w: number; h: number } = { w: 120, h: 84 }): Promise<OutcomePreview | null> {
  if (!d.sculpt?.order.length || !kernelNow()) return Promise.resolve(null);
  const key = `${previewKey(d, as)}|${size.w}x${size.h}`;
  let p = kept.get(key);
  if (!p) {
    p = run(d, as, size).catch(() => null);
    kept.set(key, p);
    // a handful of recent answers is enough (each edit makes a new key)
    if (kept.size > 16) kept.delete(kept.keys().next().value as string);
  }
  return p;
}

async function run(d0: Design, as: As, size: { w: number; h: number }): Promise<OutcomePreview | null> {
  const spec = specFor(d0, as);
  // a plain copy: the store's design is frozen
  const d = structuredClone(d0) as Design;
  const swap = materialFor(as, d0.material);
  if (swap) setMaterial(d, swap);
  const { P } = polyFor(d, spec);
  if (!P || !Object.keys(P.faces).length) return null;
  // the faces left open, as Make leaves them
  const open = new Set([...Object.keys(P.faces).filter((k) => !LID_OPEN.includes(k) && isOpenKey({ faces: d0.faces }, k)), ...(spec.lid ? LID_OPEN : [])]);
  if (open.size) spec.open = [...open];
  else delete spec.open;
  const u = await unfoldFor(d, P, spec);
  const f = facesFromKeys(spec.open ?? []);
  if (f) d.faces = f;
  else delete d.faces;
  reassemble(d, P, spec, u);
  solve(d);
  autoConnect(d);
  return { n: buildPieces(d).length, material: d.material, picture: designPicture(d, size.w, size.h) };
}
