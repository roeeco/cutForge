// The one click (milestones 126, 127; SHAPES_TO_DIELINES_PLAN.md decision 0): the shapes'
// face graph, the unfolder (in a Worker for larger forms), the reassembler, one undo step,
// then the made model folding together in 3D. Every choice is made automatically; the
// Make card only refines it afterwards.
import { useStore } from '../store/store';
import type { Design, MakeSpec, MaterialProfile } from '../model/types';
import { kernelNow } from '../sculpt/kernel';
import { boardsSculpt, autoFacets, DEFAULT_FACETS, shapePolyhedron, splitPolyhedra, type Facets } from '../sculpt/polyhedron';
import { lostCount, offsetPolyForInside, reassemble, unfoldFlaps, unfoldSpecOf, type Lost, type MakeIssue } from '../model/reassemble';
import { solidKey } from '../sculpt/build';
import { unfold, type Unfolding, type UnfoldSpec } from '../model/unfold';
import { setMaterial } from '../model/ops';
import { canMake, materialFor, shapesChanged } from './can';
import { okToSwitch } from './ask';
import { facesFromKeys, isOpenKey, lidOfKey, lidsFor, LID_OPEN } from './faces';
import { mergePoly, movePoly, polyBounds, type Polyhedron } from '../model/polyhedron';
import { create } from 'zustand';
import { playAssembly } from '../easy/assemble';
import { coverage, uncoveredOf } from './coverage';

/** What the last Make left for the card: its issues, and whether it is still working. */
/** `changedFor`: the design the material note is about; the next edit makes it old, and it is not shown (milestone 137). */
/**
 * `issuesFor`: the Make (`design.make`) the issues and the lost faces are about. An undo or redo to another Make, or
 * a Make of the other kind, leaves them unshown (exploratory test report, finding 3: board problems in the Fold it card).
 */
/** `cover`: the share of the shape the last made model covers (E2, 0–1; the dev probe's table reads it). */
export const useMake = create<{ issues: MakeIssue[]; busy: boolean; changed: number | null; changedFor?: unknown; lost: Lost | null; issuesFor?: unknown; cover?: number }>(() => ({ issues: [], busy: false, changed: null, lost: null }));

// the light parts (no kernel): what a Make asks of its material, and shapes changed since they were made (can.ts)
export { canMake, materialFor, shapesChanged };

/** The material each design was last made with (not saved: a reload takes the material it opens with). */
export const madeWith = new Map<string, string>();
export const matKey = (d: Pick<Design, 'material'>) => `${d.material.id}:${d.material.thickness}`;


/**
 * Faces around a curve for this Make: the number set on the Make card for every curve, else
 * each curve's own from its size and the material (milestone 188, `autoFacets`). `set` is the
 * card's number, undefined while it is automatic.
 */
export function facetsFor(spec: Pick<MakeSpec, 'as' | 'facets'>, m: Pick<MaterialProfile, 'thickness'>): { n: Facets; set: number | undefined; byShape: Record<string, number> } {
  const set = spec.as === 'fold' ? spec.facets?.card : spec.facets?.boards;
  const dflt = spec.as === 'fold' ? DEFAULT_FACETS.card : DEFAULT_FACETS.boards;
  return { n: set ?? ((s) => autoFacets(s, spec.as, m) ?? dflt), set, byShape: spec.facets?.byShape ?? {} };
}

/** The counts the design's curved shapes get (automatic or set), each once, smallest first. */
export function facetCounts(d: Design, spec: Pick<MakeSpec, 'as' | 'facets'>, m: Pick<MaterialProfile, 'thickness'> = d.material): number[] {
  const f = facetsFor(spec, m);
  const out = new Set<number>();
  for (const [id, s] of Object.entries(d.sculpt?.shapes ?? {})) {
    if (autoFacets(s, spec.as, m) === undefined) continue;
    out.add(f.byShape[id] ?? s.facets ?? (typeof f.n === 'number' ? f.n : f.n(s)));
  }
  return [...out].sort((a, b) => a - b);
}

/** The face graph of the design's shapes for a Make spec (null before the kernel loads). With a lid by a cut, the box and the lid beside it, both open at the cut. */
export function polyOf(d: Design, spec: Pick<MakeSpec, 'as' | 'facets' | 'lid'>): Polyhedron | null {
  return polyFor(d, spec).P;
}

/**
 * `polyOf`, and a lid by a cut that does not fit (U1, T8: the whole shape was made with no lid, and nothing said so):
 * the deepest lid that would (`max`, mm) and one to offer (`fit`, a third of the shape's height, as deep as fits).
 */
export function polyFor(d: Design, spec: Pick<MakeSpec, 'as' | 'facets' | 'lid'>): { P: Polyhedron | null; lidMiss?: { max: number; fit: number } } {
  const k = kernelNow();
  if (!k || !d.sculpt) return { P: null };
  const f = facetsFor(spec, d.material);
  const sculpt = spec.as === 'boards' ? boardsSculpt(d.sculpt) : d.sculpt;
  const whole = shapePolyhedron(k, sculpt, f.n, f.byShape);
  if (!spec.lid || !Object.keys(whole.faces).length) return { P: whole };
  const b = polyBounds(whole);
  const cut = b.max[1] - spec.lid;
  const h = b.max[1] - b.min[1];
  // the cut stays over 1 mm above the bottom; whole millimetres, under that
  const max = Math.max(0, Math.ceil(h - 1) - 1);
  const miss = { max, fit: Math.max(Math.min(2, max), Math.min(max, Math.round(h / 3))) };
  if (!(cut > b.min[1] + 1)) return { P: whole, lidMiss: miss };
  const parts = splitPolyhedra(k, sculpt, cut, f.n, f.byShape);
  if (!parts) return { P: whole, lidMiss: miss };
  // the lid set down beside the box, 20 mm clear (ROADMAP.md §2 decision 1), its cut on the floor
  return { P: mergePoly(parts.box, movePoly(parts.lid, [b.max[0] - b.min[0] + 20, -cut, 0])) };
}
/** The faces a lid by a cut leaves open. */
export { LID_OPEN };

/** Forms with more faces than this unfold in a Worker. */
const WORKER_FACES = 40;

function unfoldSpec(d: Design, P: Polyhedron, spec: MakeSpec): { spec: Omit<UnfoldSpec, 'flap'>; flaps: Record<string, number> } {
  return { spec: unfoldSpecOf(d, d.material, spec, P), flaps: unfoldFlaps(P, d.material, spec) };
}

/** Unfold off the main thread when the form is large and Workers exist; else here. */
export async function unfoldFor(d: Design, P: Polyhedron, spec: MakeSpec): Promise<Unfolding | undefined> {
  if (spec.as !== 'fold') return undefined;
  const { spec: us, flaps } = unfoldSpec(d, P, spec);
  if (Object.keys(P.faces).length <= WORKER_FACES || typeof Worker === 'undefined') return unfold(P, { ...us, flap: (e) => flaps[e.key] ?? 0 });
  return new Promise((resolve) => {
    const w = new Worker(new URL('./unfold.worker.ts', import.meta.url), { type: 'module' });
    const done = (u: Unfolding | undefined) => (w.terminate(), resolve(u));
    w.onmessage = (ev) => done({ ...ev.data, folds: new Set(ev.data.folds) });
    // a Worker that cannot start: unfold here instead
    w.onerror = () => done(unfold(P, { ...us, flap: (e) => flaps[e.key] ?? 0 }));
    w.postMessage({ P, spec: us, flaps });
  });
}

/** Play the made model folding together (the fold slider 0 → 1 over about 1.5 s). */
function playFold() {
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 1500);
    // eased: slow at both ends
    useStore.getState().set({ foldT: k < 1 ? 0.5 - Math.cos(k * Math.PI) / 2 : 1 });
    if (k < 1) requestAnimationFrame(step);
  };
  useStore.getState().set({ foldT: 0 });
  requestAnimationFrame(step);
}

/**
 * Make the design's shapes into `as` with its spec (the last one, or the defaults): one undo
 * step, then the made model on the 3D stage folding together. Resolves to false when the
 * kernel is not ready or there is nothing to make.
 */
export async function makeNow(as: 'fold' | 'boards', over: Partial<MakeSpec> = {}, opts: { play?: boolean } = {}): Promise<boolean> {
  // a shape just placed, its height still open (✓ not pressed): the click on Make takes it as it stands, so the
  // shape is kept (it used to be made, then thrown away with the ghost, leaving a model of a shape that was gone)
  // one Make at a time: a click while one is still working is not started over it (exploratory test report, finding 5)
  if (useMake.getState().busy) return false;
  if (useStore.getState().pending) useStore.getState().confirmPending();
  const st = useStore.getState();
  const view0 = st.view;
  const d0 = st.design;
  if (!d0.sculpt?.order.length || !kernelNow()) return false;
  const prev = d0.make?.as === as ? d0.make : undefined;
  // what belongs to the shape, not to one kind of Make, comes along when the kind changes (U1, T4: faces left open
  // were closed again by a change from Fold it to Build from boards): its openings and its lid by a cut
  // (the open faces are the design's own, `Design.faces`, since U2: they come along by themselves)
  const kept: Partial<MakeSpec> = d0.make && !prev ? { ...(d0.make.lid ? { lid: d0.make.lid } : {}) } : {};
  // the shapes' key when made (milestone 129): Update from shape shows when it changes
  const spec: MakeSpec = { ...(prev ?? kept), ...over, as, shapeKey: solidKey(d0.sculpt) };
  if ('lid' in spec && spec.lid === undefined) delete spec.lid;
  // the faces left open (ONE_FRAME_PLAN.md U2): an `open` list asked for in this call is the whole list, and becomes
  // the design's faces; otherwise the design's faces, opened before Make on the shape or after it on a board
  const faces = over.open ? facesFromKeys(over.open) : d0.faces;
  // the material: the design's when it can make this, else card or plywood 3 mm (decision 0)
  const swap = materialFor(as, d0.material);
  const d1: Design = swap ? { ...JSON.parse(JSON.stringify(d0)), material: { ...swap } } : d0;
  const { P, lidMiss } = polyFor(d1, spec);
  if (!P || !Object.keys(P.faces).length) return false;
  // each made face open when any of the parts it joins is, and a lid by a cut's two cut faces
  const open = new Set([...Object.keys(P.faces).filter((k) => !LID_OPEN.includes(k) && isOpenKey({ faces }, k)), ...(spec.lid ? LID_OPEN : [])]);
  if (open.size) spec.open = [...open];
  else delete spec.open;
  // the faces made lids (ONE_FRAME_PLAN.md U3), each hinged on the made face holding its hinge
  const lids = lidsFor(faces, Object.keys(P.faces).filter((k) => !open.has(k)));
  if (lids) spec.lids = lids;
  else delete spec.lids;
  const startKey = solidKey(d0.sculpt);
  const startFaces = JSON.stringify(d0.faces ?? null);
  useMake.setState({ busy: true });
  const u = await unfoldFor(d1, P, spec);
  // another design opened or shapes/faces changed while it worked: abort commit instead of overwriting newer edits
  const curAfter = useStore.getState().design;
  if (
    curAfter.id !== d0.id ||
    !curAfter.sculpt ||
    solidKey(curAfter.sculpt) !== startKey ||
    JSON.stringify(curAfter.faces ?? null) !== startFaces
  ) {
    useMake.setState({ busy: false });
    return false;
  }
  let issues: MakeIssue[] = [];
  let lost: Lost | undefined;
  let cover: number | undefined;
  st.apply((d) => {
    if (swap) setMaterial(d as Design, swap);
    // the faces as made: the open ones and the lids that are on this model (one undo step with the Make)
    const f = { ...(facesFromKeys(spec.open ?? []) ?? {}) };
    for (const k of Object.keys(spec.lids ?? {})) {
      const l = lidOfKey({ faces }, k);
      if (l) f[l.ref] = l.lid;
    }
    if (Object.keys(f).length) (d as Design).faces = f;
    else delete (d as Design).faces;
    const r = reassemble(d as Design, P, spec, u);
    // E2: the made model must cover the shape; what it leaves out is kept with it, a problem until it is made again
    const m = (d as Design).make;
    if (m) {
      const covP = spec.as === 'boards' && (d as Design).sizeAs === 'inside' ? offsetPolyForInside(P, (d as Design).material.thickness, open) : P;
      const c = coverage(d as Design, covP, m);
      cover = c.pct;
      const left = uncoveredOf(covP, c);
      if (left) m.uncovered = left;
      else delete m.uncovered;
    }
    issues = r.issues;
    lost = r.lost;
  });
  // a lid by a cut that does not fit: said, with a depth that would (the shape is made whole meanwhile)
  if (lidMiss) issues = [{ kind: 'lid', ...lidMiss }, ...issues];
  useMake.setState({ lost: lost && lostCount(lost) ? lost : null });
  madeWith.set(useStore.getState().design.id, matKey(useStore.getState().design));
  useMake.setState({ busy: false, issues, changed: null, issuesFor: useStore.getState().design.make, cover });
  const pendingDest = useStore.getState().sculpt.pendingDestination ?? null;
  useStore.getState().setSculpt({ stage: 'make', pendingDestination: null, returnSelection: null });
  // Honor requested destination after a successful build; never auto-download on completion.
  if (pendingDest === 'cut') {
    useStore.getState().select(null);
    useStore.getState().setStep('cut');
  } else if (pendingDest === 'export') {
    useStore.getState().select(null);
    useStore.getState().setStep('cut');
    useStore.getState().set({ exportOpen: true });
  } else {
    // the made model on the 3D stage, unless the student went to another view while it worked
    if (useStore.getState().view === view0) useStore.getState().setView('3d');
    // E3: the camera frames the made model (it framed the shapes, which can be far smaller or larger)
    if (useStore.getState().view === '3d') useStore.getState().frameAll();
    useStore.getState().select(null);
    // folds fold up; boards come in one after another, the one that closes last last (milestone 40's animation)
    if (opts.play !== false) as === 'fold' ? playFold() : playAssembly();
  }
  return true;
}

/**
 * *Make a lid* (ONE_FRAME_PLAN.md U6, the Shape step's add bar): the form made with a lid by a cut a third of its height
 * deep (as the Make card's lid offers), asking first when the board must change. Resolves to false when there is
 * nothing to make.
 */
export async function makeWithLid(as: 'fold' | 'boards'): Promise<boolean> {
  const d = useStore.getState().design;
  const { P } = polyFor(d, { as, facets: d.make?.facets });
  if (!P || !Object.keys(P.faces).length) return false;
  const b = polyBounds(P);
  const lid = Math.max(2, Math.round((b.max[1] - b.min[1]) / 3));
  return makeAsked(as, { lid });
}

/**
 * A Make from a button (U1, T3; decision 10): when the design's material cannot make it, the student is asked first
 * whether to switch to the board it needs, never switched silently.
 */
export async function makeAsked(as: 'fold' | 'boards', over: Partial<MakeSpec> = {}, opts: { play?: boolean } = {}): Promise<boolean> {
  if (useMake.getState().busy || !(await okToSwitch(as))) return false;
  return makeNow(as, over, opts);
}
