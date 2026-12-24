// *Optimise* for a whole project (OPTIMISE_PLAN.md §4): each design's form chosen with the others in view. Fewest parts,
// then fewest glue flaps; a design takes more flaps only where that saves everyone a whole sheet.
// It starts from each design's best form. While the board could fit on fewer sheets it changes one design at a time to
// another of its forms, keeps what brings the last sheet closer to empty, and at the end takes back each change the
// saved sheet does not need. It gives the page a turn between layouts, and stops at `budget`.
import type { Design, DielineChoice, SheetPlacement } from '../model/types';
import { contourArea } from '../geom/vec';
import { createDesign } from '../model/ops';
import { pieceCopies, sheetCount, type PieceCopy } from '../model/pack';
import { layoutShared } from '../model/nest';
import { productionKey } from '../export/batch';
import { dielinesFor } from './optimise';
import { measure } from './dielines';

/** One way to cut a design: its own dieline (`choice` null) or an optimised one. */
type Way = { choice: DielineChoice | null; copies: PieceCopy[]; area: number; glue: number; pieces: number };
export type ProjectTotal = { sheets: number; glue: number; pieces: number };
export type ProjectPlan = {
  /** By design id: what to cut, null for the design's own dieline. */
  choices: Map<string, DielineChoice | null>;
  /** As it is now, with the fewest flaps for each design alone, and as chosen here. */
  now: ProjectTotal;
  alone: ProjectTotal;
  next: ProjectTotal;
};

const total = (ways: Way[], sheets: number): ProjectTotal => ({ sheets, glue: ways.reduce((s, w) => s + w.glue, 0), pieces: ways.reduce((s, w) => s + w.pieces, 0) });
const outer = (cs: PieceCopy[]) => cs.reduce((s, c) => s + c.contours.reduce((a, t) => a + (t.role === 'outer' ? Math.abs(contourArea(t.contour)) : 0), 0), 0);

function way(d: Design, cut: Design, choice: DielineChoice | null): Way {
  // as many as are made
  const copies = pieceCopies(cut), m = measure(cut);
  const n = Math.max(1, ...Object.values(d.pieces).map((p) => p.quantity));
  return { choice, copies, area: outer(copies), glue: m.glue * n, pieces: copies.length };
}

/** The designs that share sheets, laid out: how many sheets, and how much of the last one is free (mm). */
function lay(first: Design, ways: Way[]): { n: number; free: number } {
  const synth = createDesign(first.material);
  synth.sheetMargin = first.sheetMargin;
  synth.sheetSpacing = first.sheetSpacing;
  synth.allowRotate = first.allowRotate;
  const copies = ways.flatMap((w, i) => w.copies.map((c): PieceCopy => ({ ...c, mat: first.material.id, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}`, mirrored: !!c.kiss })));
  if (!copies.length) return { n: 0, free: 0 };
  const pl: Record<string, SheetPlacement> = layoutShared(synth, copies), n = sheetCount(pl);
  return { n, free: Math.min(...Object.values(pl).filter((p) => p.sheet === n - 1).map((p) => p.y)) };
}

const put = (ws: Way[], i: number, w: Way) => ws.map((x, k) => (k === i ? w : x));
const turn = () => new Promise<void>((r) => setTimeout(r, 0));

export async function optimiseProject(designs: Design[], opt: { budget?: number; onStep?: (share: number) => void; stopped?: () => boolean } = {}): Promise<ProjectPlan | null> {
  const until = Date.now() + (opt.budget ?? 20_000);
  const groups = new Map<string, Design[]>();
  for (const d of designs) {
    const k = productionKey(d, 'nominal');
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  const plan: ProjectPlan = { choices: new Map(), now: total([], 0), alone: total([], 0), next: total([], 0) };
  const add = (t: ProjectTotal, x: ProjectTotal) => ((t.sheets += x.sheets), (t.glue += x.glue), (t.pieces += x.pieces));
  let read = 0;
  for (const ds of groups.values()) {
    const all: Way[][] = [], was: Way[] = [];
    for (const d of ds) {
      const c = d.dieline, own = way(d, d, null);
      const better = dielinesFor(d, c?.bottom, c?.strong).map((o) =>
        way(d, o.design, { form: o.form, ...(c?.bottom && o.form === 'strip' ? { bottom: c.bottom } : {}), ...(c?.strong ? { strong: c.strong } : {}), use: 'optimised' }));
      all.push([...better, own]);
      was.push((c?.use === 'optimised' && better.find((w) => w.choice!.form === c.form)) || own);
      opt.onStep?.((0.5 * ++read) / designs.length);
      await turn();
      if (opt.stopped?.()) return null;
    }
    const now = lay(ds[0], was);
    const best = all.map((ws) => ws[0]);
    let cur = [...best], at = lay(ds[0], cur);
    const alone = at;
    // the fewest sheets the board itself could fill, whatever the forms
    const { sheetW, sheetH } = ds[0].material, m = ds[0].sheetMargin;
    const least = Math.ceil(all.reduce((s, ws) => s + Math.min(...ws.map((w) => w.area)), 0) / ((sheetW - 2 * m) * (sheetH - 2 * m)));
    const start = at.n;
    let moved = true;
    while (moved && at.n > least && Date.now() < until) {
      moved = false;
      // the changes that free most board for each flap they add, first
      const tries = all
        .flatMap((ws, i) => ws.filter((w) => w !== cur[i] && w.pieces <= cur[i].pieces).map((w) => ({ i, w, gain: (cur[i].area - w.area) / Math.max(1, w.glue - cur[i].glue) })))
        .sort((a, b) => b.gain - a.gain);
      for (const { i, w } of tries) {
        if (Date.now() >= until) break;
        const next = put(cur, i, w), r = lay(ds[0], next);
        await turn();
        if (opt.stopped?.()) return null;
        opt.onStep?.(0.5 + 0.5 * Math.min(1, 1 - (until - Date.now()) / (opt.budget ?? 20_000)));
        if (r.n < at.n || (r.n === at.n && r.free > at.free + 1)) {
          (cur = next), (at = r), (moved = true);
          break;
        }
      }
    }
    if (at.n >= start) (cur = best), (at = alone);
    else
      // a sheet is saved: every change it does not need is taken back, the dearest in flaps first
      for (const i of cur.map((_, i) => i).filter((i) => cur[i] !== best[i]).sort((a, b) => cur[b].glue - best[b].glue - (cur[a].glue - best[a].glue))) {
        const back = put(cur, i, best[i]), r = lay(ds[0], back);
        await turn();
        if (opt.stopped?.()) return null;
        if (r.n <= at.n) (cur = back), (at = r);
      }
    // never more sheets than now
    if (at.n > now.n) (cur = was), (at = now);
    ds.forEach((d, i) => plan.choices.set(d.id, cur[i].choice));
    add(plan.now, total(was, now.n));
    add(plan.alone, total(best, alone.n));
    add(plan.next, total(cur, at.n));
  }
  opt.onStep?.(1);
  return plan;
}
