// Rectangles that may touch, on as few sheets as they take (KITS_PLAN.md): each has a few shapes to choose from. Every
// free rectangle of a sheet is kept, overlapping ones too (the "maximal rectangles" way), and a rectangle goes to the free
// one it leaves the thinnest strip of; tried in many orders, the best kept. The same input always gives the same layout.

type Size = { w: number; h: number };
type Free = { x: number; y: number; w: number; h: number };
/** Where a rectangle lies: its sheet, its corner nearest the sheet's top left (y down), which of its shapes, turned or not. */
export type RectPut = { sheet: number; x: number; y: number; shape: number; turned: boolean };

const EPS = 1e-6;
const inside = (a: Free, b: Free) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;

/** What is free once `r` is taken. */
function take(free: Free[], r: Free): Free[] {
  const out: Free[] = [];
  for (const f of free) {
    if (r.x >= f.x + f.w - EPS || r.x + r.w <= f.x + EPS || r.y >= f.y + f.h - EPS || r.y + r.h <= f.y + EPS) {
      out.push(f);
      continue;
    }
    if (r.x > f.x + EPS) out.push({ ...f, w: r.x - f.x });
    if (r.x + r.w < f.x + f.w - EPS) out.push({ ...f, x: r.x + r.w, w: f.x + f.w - r.x - r.w });
    if (r.y > f.y + EPS) out.push({ ...f, h: r.y - f.y });
    if (r.y + r.h < f.y + f.h - EPS) out.push({ ...f, y: r.y + r.h, h: f.y + f.h - r.y - r.h });
  }
  return out.filter((a, i) => !out.some((b, j) => i !== j && inside(a, b) && (!inside(b, a) || j < i)));
}

/**
 * `items`: the shapes each rectangle may have, the first its usual one; each must fit a whole sheet. `room(n)`: sheet `n`'s
 * free size, whole ones from `first` on (leftovers before them, which are filled first and need not hold everything).
 */
export function packRects(items: Size[][], room: (sheet: number) => Size, first: number, turn: boolean, tries = 1500): RectPut[] {
  const least = items.map((s) => Math.min(...s.map((q) => q.w * q.h)));
  const run = (order: number[]) => {
    const bins: Free[][] = [], taken: number[] = [], puts: RectPut[] = [];
    const open = () => (bins.push([{ x: 0, y: 0, ...room(bins.length) }]), taken.push(0));
    for (let i = 0; i <= first; i++) open();
    for (const i of order) {
      for (let from = 0; ; from = bins.length - 1) {
        let best: (RectPut & { w: number; h: number; score: number }) | null = null;
        for (let sheet = from; sheet < bins.length; sheet++) {
          items[i].forEach((q, shape) => {
            for (const turned of turn && Math.abs(q.w - q.h) > EPS ? [false, true] : [false]) {
              const w = turned ? q.h : q.w, h = turned ? q.w : q.h, more = Math.sqrt(q.w * q.h) - Math.sqrt(least[i]);
              for (const f of bins[sheet]) {
                if (w > f.w + EPS || h > f.h + EPS) continue;
                // the thinnest strip left beside it, then the shorter one the other way; a shape larger than it needs costs its size
                const a = Math.max(0, f.w - w), b = Math.max(0, f.h - h), score = Math.min(a, b) + 0.02 * Math.max(a, b) + 2 * more + 1e-4 * (f.x + f.y);
                if (!best || score < best.score - 1e-9) best = { sheet, x: f.x, y: f.y, shape, turned, w, h, score };
              }
            }
          });
          // (a leftover is filled before a whole sheet is begun)
          if (best && sheet < first) break;
        }
        if (best) {
          const { w, h, score: _, ...put } = best as RectPut & { w: number; h: number; score: number };
          bins[put.sheet] = take(bins[put.sheet], { x: put.x, y: put.y, w, h });
          taken[put.sheet] += w * h;
          puts[i] = put;
          break;
        }
        open();
      }
    }
    const whole = [...new Set(puts.map((p) => p.sheet))].filter((s) => s >= first);
    // on as many sheets, the emptiest one emptier: more of it is left in one part
    return { puts, taken, whole, last: whole.length ? Math.min(...whole.map((s) => taken[s])) : 0 };
  };
  const size = (f: (q: Size) => number) => items.map((s, i) => ({ i, v: f(s[0]) })).sort((a, b) => b.v - a.v || a.i - b.i).map((q) => q.i);
  const starts = [size((q) => q.w * q.h), size((q) => Math.max(q.w, q.h)), size((q) => Math.min(q.w, q.h)), size((q) => q.h), size((q) => q.w)];
  let best = run(starts[0]), order = starts[0];
  const least1 = items.reduce((a, _, i) => a + least[i], 0) / (room(first).w * room(first).h);
  // a small generator of its own: the same class gives the same sheets every time
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 1; k < tries && items.length > 1; k++) {
    let next: number[] | undefined = starts[k];
    if (!next) {
      // those on the emptiest sheet first, and a few others moved
      const thin = best.whole.length ? best.whole.reduce((a, b) => (best.taken[b] < best.taken[a] ? b : a)) : -1;
      next = [...order];
      if (k % 3 === 0) next = [...next.filter((i) => best.puts[i].sheet === thin), ...next.filter((i) => best.puts[i].sheet !== thin)];
      for (let n = 1 + Math.floor(rnd() * 4); n > 0; n--) next.splice(Math.floor(rnd() * next.length), 0, ...next.splice(Math.floor(rnd() * next.length), 1));
    }
    const x = run(next);
    if (x.whole.length < best.whole.length || (x.whole.length === best.whole.length && x.last <= best.last)) {
      best = x;
      order = next;
    }
    // no fewer sheets are possible, and the last holds one rectangle
    if (best.whole.length <= 1 || (best.whole.length <= Math.ceil(least1 - EPS) && k > tries / 2)) break;
  }
  // the emptiest sheet last
  const whole = [...best.whole].sort((a, b) => best.taken[b] - best.taken[a] || a - b), to = new Map(whole.map((s, i) => [s, first + i]));
  return best.puts.map((p) => ({ ...p, sheet: to.get(p.sheet) ?? p.sheet }));
}
