// Dividers crossing in half-slots go together by sliding, one group into another. Upright, every crossing slides the
// same way (straight down), so any grid goes together. A leaning divider's slides along its lean: a set of crossings
// goes together only if it can be parted, again and again, into two groups all of whose crossings slide one way. A
// grid with leaning dividers both ways cannot (each crossing is fine alone), so it is reported (`val.crossLocked`).
import type { Design, V3 } from './types';
import { crossAny, crossFit } from './seams';
import { tOf } from './materials';
import { v3dot } from '../geom/v3';

/** The cosine from which two slides run the same way. */
const SAME = 0.99999;

/** One crossing: `over` slides off `under` along `dir`. */
type Slide = { under: string; over: string; dir: V3 };

function slides(d: Design): Slide[] {
  const out: Slide[] = [];
  for (const c of Object.values(d.connections)) {
    if (c.kind !== 'halflap') continue;
    const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
    if (!A?.divider || !B?.divider) continue;
    const tA = tOf(d, A.id), tB = tOf(d, B.id);
    if (crossFit(A, B, tA, tB)) out.push({ under: A.id, over: B.id, dir: A.frame.v });
    else {
      const any = crossAny(A, B, tA, tB);
      if (any) out.push({ under: A.id, over: B.id, dir: any.dir });
    }
  }
  return out;
}

/** The strongly joined groups of `ids`, following `next` (each reached from each other). */
function groups(ids: string[], next: Map<string, Set<string>>): string[][] {
  const reach = (from: string) => {
    const seen = new Set([from]), todo = [from];
    while (todo.length) for (const n of next.get(todo.pop()!) ?? []) if (!seen.has(n)) seen.add(n), todo.push(n);
    return seen;
  };
  const r = new Map(ids.map((id) => [id, reach(id)]));
  const out: string[][] = [], done = new Set<string>();
  for (const id of ids) {
    if (done.has(id)) continue;
    const g = ids.filter((o) => r.get(id)!.has(o) && r.get(o)!.has(id));
    g.forEach((o) => done.add(o));
    out.push(g);
  }
  return out;
}

/** The part of `ids` that cannot be slid apart, or null when all of it can. */
function stuck(ids: string[], all: Slide[]): string[] | null {
  if (ids.length < 2) return null;
  const inS = new Set(ids), es = all.filter((e) => inS.has(e.under) && inS.has(e.over));
  if (!es.length) return null;
  for (const { dir } of es) {
    // lifted along `dir`, a board takes with it what lies over it that way, and all it is slotted to any other way
    const next = new Map(ids.map((id) => [id, new Set<string>()]));
    for (const e of es) {
      const k = v3dot(e.dir, dir);
      if (k > -SAME) next.get(e.under)!.add(e.over);
      if (k < SAME) next.get(e.over)!.add(e.under);
    }
    const g = groups(ids, next);
    if (g.length > 1) {
      for (const x of g) {
        const s = stuck(x, es);
        if (s) return s;
      }
      return null;
    }
  }
  return ids;
}

/** Sets of crossing dividers, some leaning, that cannot be slid together. */
export function lockedCrossings(d: Design): string[][] {
  const leans = (id: string) => !!d.panels[id]?.place?.tilt;
  if (!d.order.some((id) => d.panels[id]?.divider && leans(id))) return [];
  const all = slides(d);
  const both = new Map<string, Set<string>>();
  for (const e of all) for (const [a, b] of [[e.under, e.over], [e.over, e.under]]) both.set(a, (both.get(a) ?? new Set()).add(b));
  return groups([...both.keys()], both)
    .filter((g) => g.some(leans))
    .map((g) => stuck(g, all))
    .filter((g): g is string[] => !!g);
}
