// Show how it goes together (milestone 40): the nets fold up, then each
// separate piece comes in from above to its place, one at a time; milestone 152:
// then it closes (folded lids and a carton's open top flaps fold shut). View only.
import * as THREE from 'three';
import { create } from 'zustand';
import type { Design } from '../model/types';
import { netGroups } from '../model/pieces';
import { frameNormal, toWorld } from '../model/frame';
import { closingFace } from '../model/jointChoice';
import { useStore } from '../store/store';

const FOLD = 0.35;
/** Where the closing starts (milestone 152): the last part of the animation. */
const CLOSE = 0.82;

/** How far its lids and top flaps have closed at a point of the animation (0 open as shown, 1 shut). */
export const assembleClose = (a: number) => Math.max(0, Math.min(1, (a - CLOSE) / (1 - CLOSE)));

/** The fold slider's value at a point of the animation. */
export const assembleFold = (a: number) => Math.min(1, a / FOLD);

const sequences = new WeakMap<Design, string[][] | null>();

/**
 * The pieces of a model built from boards (*Build from shapes*), in the order they go together: the one it stands on,
 * then always the one with the most joints to those already there (the lower first), the one that closes it at the end.
 * Null for everything else, which folds or drops in as below.
 */
export function boardSequence(d: Design): string[][] | null {
  let seq = sequences.get(d);
  if (seq === undefined) sequences.set(d, (seq = sequenceOf(d)));
  return seq;
}

function sequenceOf(d: Design): string[][] | null {
  if (d.make?.as !== 'boards' || d.outcome !== 'boards') return null;
  const groups = netGroups(d).map((g) => g.map((p) => p.panelId));
  if (groups.length < 2) return null;
  const of = new Map(groups.flatMap((g, i) => g.map((id) => [id, i] as const)));
  const joins = groups.map(() => new Set<number>());
  for (const c of Object.values(d.connections)) {
    const a = of.get(c.a.panelId), b = of.get(c.b.panelId);
    if (c.broken || a === undefined || b === undefined || a === b) continue;
    joins[a].add(b);
    joins[b].add(a);
  }
  // a made board's outer side is the one its frame's normal points away from
  const faces = groups.map((g, i) => {
    const p = d.panels[g[0]];
    const n = frameNormal(p.frame);
    return { key: String(i), n: [-n[0], -n[1], -n[2]] as [number, number, number], area: p.w * p.h, y: toWorld(p.frame, p.w / 2, p.h / 2)[1] };
  });
  const lowest = (xs: typeof faces) => xs.reduce((a, b) => (b.y < a.y - 1e-6 ? b : a));
  const down = faces.filter((f) => f.n[1] < -0.9);
  const first = Number(lowest(down.length ? down : faces).key);
  const closing = closingFace(faces.filter((f) => Number(f.key) !== first));
  const last = closing === null ? -1 : Number(closing);
  const out = [first];
  const left = new Set(groups.map((_, i) => i).filter((i) => i !== first && i !== last));
  while (left.size) {
    let best = -1, score = -1;
    for (const i of left) {
      const k = out.filter((j) => joins[i].has(j)).length;
      if (k > score || (k === score && faces[i].y < faces[best].y - 1e-6)) [best, score] = [i, k];
    }
    out.push(best);
    left.delete(best);
  }
  if (last >= 0) out.push(last);
  return out.map((i) => groups[i]);
}

/** Where the panels slider stands, 1 (the first board alone) to `n` (all of them), at a point of the animation; and back. */
export const panelsAt = (a: number, n: number) => 1 + Math.max(0, Math.min(1, a)) * (n - 1);
export const assembleAt = (v: number, n: number) => Math.max(0, Math.min(1, (v - 1) / (n - 1)));

/** The boards still to come at a point of the animation: they are not shown yet. */
export function assembleWaiting(d: Design, a: number): string[] {
  const seq = boardSequence(d);
  if (!seq) return [];
  const v = panelsAt(a, seq.length);
  return seq.slice(Math.ceil(v - 1e-6)).flat();
}

/** A board on its way in comes from the side it closes, straight at its place: the way its joints let it in. */
function boardSlide(d: Design, seq: string[][], a: number): Map<string, THREE.Matrix4> {
  const out = new Map<string, THREE.Matrix4>();
  const v = panelsAt(a, seq.length);
  const k = Math.ceil(v - 1e-6) - 1;
  const left = k + 1 - v;
  const first = seq[k] && d.panels[seq[k][0]];
  if (!first || left < 1e-6) return out;
  const box = new THREE.Box3();
  for (const id of seq.flat()) {
    const p = d.panels[id];
    if (p) for (const [x, y] of [[0, 0], [p.w, 0], [0, p.h], [p.w, p.h]]) box.expandByPoint(new THREE.Vector3(...toWorld(p.frame, x, y)));
  }
  const size = box.getSize(new THREE.Vector3());
  const far = Math.max(40, 0.6 * Math.max(size.x, size.y, size.z));
  // out from its outer side
  const n = new THREE.Vector3(...frameNormal(first.frame)).multiplyScalar(-far * left ** 1.5);
  for (const id of seq[k]) out.set(id, new THREE.Matrix4().makeTranslation(n.x, n.y, n.z));
  return out;
}

/** Each panel's lift at a point of the animation: pieces (nets) come in one after another. */
export function assembleLift(d: Design, a: number): Map<string, THREE.Matrix4> {
  const seq = boardSequence(d);
  if (seq) return boardSlide(d, seq, a);
  const groups = netGroups(d);
  const n = groups.length;
  const out = new Map<string, THREE.Matrix4>();
  const p = Math.max(0, Math.min(1, (a - FOLD) / (CLOSE - FOLD))) * n;
  groups.forEach((g, k) => {
    const local = Math.max(0, Math.min(1, p - k));
    const ease = 1 - (1 - local) ** 3;
    const lift = (1 - ease) * 140;
    for (const np of g) out.set(np.panelId, new THREE.Matrix4().makeTranslation(0, lift, 0));
  });
  return out;
}

let raf = 0;
let settle: ReturnType<typeof setTimeout> | undefined;
/** Is the animation running? The buttons that start it show Pause while it does. */
export const useAssembling = create<{ on: boolean }>(() => ({ on: false }));
/** Stop it where it is (paused, or the panels slider taken hold of). */
export function stopAssembly() {
  cancelAnimationFrame(raf);
  clearTimeout(settle);
  useAssembling.setState({ on: false });
}

/**
 * The Play buttons: a model of boards pauses where it is, and goes on from there; everything else has no slider to be
 * left halfway on, and starts again.
 */
export function toggleAssembly() {
  const st = useStore.getState();
  if (!useAssembling.getState().on || !boardSequence(st.design)) return playAssembly();
  stopAssembly();
  // paused as the last board landed: it is whole
  if (st.assemble !== null && st.assemble >= 1) st.set({ assemble: null });
}

/** Play the animation (about a second for the folds and half a second a piece). */
export function playAssembly() {
  stopAssembly();
  const d = useStore.getState().design;
  const seq = boardSequence(d);
  // a model of boards goes on from where its slider stands
  const from = seq ? (useStore.getState().assemble ?? 0) : 0;
  const total = seq ? 700 * (seq.length - 1) : 1600 + 500 * netGroups(d).length;
  const t0 = performance.now() - from * total;
  useAssembling.setState({ on: true });
  const step = () => {
    const a = Math.min(1, (performance.now() - t0) / total);
    useStore.getState().set({ assemble: a });
    if (a < 1) raf = requestAnimationFrame(step);
    else
      settle = setTimeout(() => {
        useAssembling.setState({ on: false });
        useStore.getState().set({ assemble: null });
      }, 400);
  };
  raf = requestAnimationFrame(step);
}
