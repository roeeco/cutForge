// Holding bridges (SHAPES_STUDIO_PLAN.md E8): small gaps left uncut in each piece's outline, so a piece stays in its
// sheet until the whole sheet is cut (plywood pieces can drop through the bed's slats and be cut again, or tip into
// the head). Snapped out by hand after, and sanded. An export option: the design is not changed.
import type { Contour, LineSeg, Seg, TaggedContour, Vec2 } from '../geom/types';
import { flattenContour, pointInPolygon } from '../geom/vec';

/** About how far apart the bridges go round an outline (mm). */
export const BRIDGE_EVERY = 150;
/** The most and the fewest bridges an outline gets. */
const MOST = 8, FEWEST = 2;

/** How wide a bridge is in a sheet this thick: thin enough to snap, thick enough to hold (mm). */
export const bridgeWidth = (t: number) => Math.round(Math.max(0.4, 0.15 * t) * 10) / 10;

const len = (s: LineSeg) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
const at = (s: LineSeg, u: number): Vec2 => ({ x: s.a.x + (s.b.x - s.a.x) * u, y: s.a.y + (s.b.y - s.a.y) * u });

/**
 * A closed outline with `w`-wide gaps left in it: on its straight runs long enough to take one well clear of their ends
 * (3w and 3 mm each side), the longer of those where it has some, as near evenly round the outline as they allow. Null when no run is long enough (a round
 * piece: it keeps its whole outline). The rest of the outline is returned as open chains.
 */
export function bridged(c: Contour, w: number): Contour[] | null {
  if (!c.closed || !c.segs.length) return null;
  const clear = Math.max(3 * w, 3);
  // the straight runs that can take a bridge, and where each sits along the whole outline
  let s0 = 0;
  const all: { i: number; L: number; from: number; to: number }[] = [];
  const total = c.segs.reduce((acc, s, i) => {
    const L = s.k === 'L' ? len(s) : Math.abs(s.r * angleOf(s));
    if (s.k === 'L' && L >= 2 * clear + w) all.push({ i, L, from: s0 + clear + w / 2, to: s0 + L - clear - w / 2 });
    s0 += L;
    return acc + L;
  }, 0);
  if (!all.length) return null;
  // the longer runs, where there are some: a board's plain edges rather than its fingers' and tabs' sides, which meet
  // another board (a nub there is sanded off, but better none)
  const longest = Math.max(...all.map((r) => r.L));
  const runs = all.filter((r) => r.L >= Math.min(0.5 * longest, 40));
  const n = Math.max(FEWEST, Math.min(MOST, Math.round(total / BRIDGE_EVERY)));
  // the places wanted, evenly round, each moved to the nearest place a run allows; one bridge per place, none twice
  const picks: { i: number; s: number }[] = [];
  for (let k = 0; k < n; k++) {
    const want = ((k + 0.5) * total) / n;
    let best: { i: number; s: number; d: number } | null = null;
    for (const r of runs) {
      const s = Math.min(r.to, Math.max(r.from, want));
      const d = Math.abs(s - want);
      if (!best || d < best.d) best = { i: r.i, s, d };
    }
    if (best && !picks.some((p) => Math.abs(p.s - best!.s) < 2 * clear)) picks.push({ i: best.i, s: best.s });
  }
  if (!picks.length) return null;
  // walk the outline, cutting each picked run round its bridge
  const chains: Seg[][] = [[]];
  let pos = 0;
  c.segs.forEach((s, i) => {
    const L = s.k === 'L' ? len(s) : Math.abs(s.r * angleOf(s));
    const here = picks.filter((p) => p.i === i).map((p) => p.s - pos).sort((a, b) => a - b);
    if (s.k !== 'L' || !here.length) chains[chains.length - 1].push(s);
    else {
      let u0 = 0;
      for (const m of here) {
        const ua = (m - w / 2) / L, ub = (m + w / 2) / L;
        chains[chains.length - 1].push({ k: 'L', a: at(s, u0), b: at(s, ua) });
        chains.push([]);
        u0 = ub;
      }
      chains[chains.length - 1].push({ k: 'L', a: at(s, u0), b: s.b });
    }
    pos += L;
  });
  // the outline is closed: its last chain runs on into its first
  const last = chains.pop()!;
  chains[0] = [...last, ...chains[0]];
  return chains.filter((x) => x.length).map((segs) => ({ segs, closed: false }));
}

function angleOf(s: Extract<Seg, { k: 'A' }>): number {
  const a0 = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x), a1 = Math.atan2(s.b.y - s.c.y, s.b.x - s.c.x);
  let d = a1 - a0;
  if (s.ccw && d <= 0) d += 2 * Math.PI;
  if (!s.ccw && d >= 0) d -= 2 * Math.PI;
  return d;
}

/** A piece's contours with bridges in each outline it cuts (its holes and lines as they were). */
export function withBridges(contours: TaggedContour[], w: number): TaggedContour[] {
  return contours.flatMap((tc) => {
    if (tc.op !== 'cut' || tc.role !== 'outer') return [tc];
    const parts = bridged(tc.contour, w);
    return parts ? parts.map((contour) => ({ ...tc, contour })) : [tc];
  });
}

/** Tabs that hold a part in its kit's frame: how wide each gap is, about how far apart, and what they keep off (points where creases end, glue flaps). */
export type TabOpts = { gap: number; every: number; creases?: Vec2[]; flaps?: Vec2[][] };
/** The most tabs one outline gets, and how far apart (mm) the places looked at are. */
const TABS = 16, LOOK = 1.5;
/** From this far off (mm) a corner no longer weakens a tab. */
const FAR = 15;

/** A corner rounded by no more than this (mm) is still a corner: a glue flap's, a handle's. */
const SMALL = 6;

/**
 * A closed outline with gaps left in it to hold the part, near evenly round it: on straight runs clear of the corners
 * and creases, off the glue flaps, where the outline has such places nearby; else on what it has, round outlines too, so
 * every part is held (by two, but for one too small for that).
 */
export function tabbed(c: Contour, { gap, every, creases = [], flaps = [] }: TabOpts): Contour[] {
  const lens = c.segs.map((s) => (s.k === 'L' ? len(s) : Math.abs(s.r * angleOf(s))));
  const total = lens.reduce((a, b) => a + b, 0);
  if (!c.closed || total < 6 * gap) return [c];
  const starts: number[] = [];
  lens.reduce((a, l, i) => ((starts[i] = a), a + l), 0);
  const place = (s: number): Vec2 => {
    let i = 0;
    while (i < lens.length - 1 && s >= starts[i] + lens[i]) i++;
    const g = c.segs[i], u = lens[i] ? (s - starts[i]) / lens[i] : 0;
    return g.k === 'L' ? at(g, u) : turned(g, u);
  };
  // the corners: where the outline turns by more than 20° within a millimetre either way (the kerf rounds them a little)
  const dir = (s: Seg, end: boolean) => {
    if (s.k === 'L') return Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
    const p = end ? s.b : s.a;
    return Math.atan2(p.y - s.c.y, p.x - s.c.x) + (s.ccw ? Math.PI / 2 : -Math.PI / 2);
  };
  const real = c.segs.map((_, i) => i).filter((i) => lens[i] > 1e-6);
  const around = (a: number, b: number) => Math.min((a - b + 2 * total) % total, (b - a + 2 * total) % total);
  const turns = real.flatMap((i, k) => {
    const s = c.segs[i], t = dir(s, false) - dir(c.segs[real[(k + real.length - 1) % real.length]], true);
    return [{ s: starts[i], t: Math.atan2(Math.sin(t), Math.cos(t)) }, ...(s.k === 'A' && (lens[i] < 2 || s.r <= SMALL) ? [{ s: starts[i] + lens[i] / 2, t: angleOf(s) }] : [])];
  }).filter((q) => Math.abs(q.t) > 1e-4);
  const corners = turns.filter((q) => Math.abs(turns.reduce((a, x) => a + (around(x.s, q.s) <= 1 ? x.t : 0), 0)) > Math.PI / 9 || Math.abs(q.t) > Math.PI / 9).map((q) => q.s);
  const run = (s: number) => {
    if (!corners.length) return total;
    const next = Math.min(...corners.map((q) => (q - s + total) % total || total)), last = Math.min(...corners.map((q) => (s - q + total) % total || total));
    return next + last;
  };
  const near = (p: Vec2, poly: Vec2[]) => poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length], L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2)) : 0;
    return Math.hypot(p.x - a.x - (b.x - a.x) * u, p.y - a.y - (b.y - a.y) * u) < 0.6;
  });
  // is there board of the part's own close outside its edge?
  const ring = flattenContour(c, 0.2), way = ring.reduce((a, p, i) => ((q) => a + p.x * q.y - q.x * p.y)(ring[(i + 1) % ring.length]), 0) > 0 ? 1 : -1;
  const narrow = (s: number) => {
    const a = place(Math.max(0, s - 0.05)), b = place(Math.min(total, s + 0.05)), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, p = place(s);
    return [0.4, 1, 2, 3.5, 5].some((k) => pointInPolygon({ x: p.x + (way * (b.y - a.y) * k) / l, y: p.y - (way * (b.x - a.x) * k) / l }, ring));
  };
  const clear = gap / 2 + Math.max(2.5 * gap, 3);
  const n = Math.max(1, Math.round(total / LOOK)), longest = Math.max(total / 8, ...corners.map((q) => run(q + 1e-6)));
  const looks = Array.from({ length: n }, (_, k) => {
    const s = ((k + 0.5) * total) / n, p = place(s), corner = Math.min(Infinity, ...corners.map((q) => around(s, q)));
    let bad = 0;
    if (corner < gap / 2 + 0.2) bad += 100;
    else if (corner < clear) bad += 4;
    if (creases.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < clear)) bad += 6;
    if (flaps.some((f) => near(p, f))) bad += 4;
    if (run(s) < Math.min(0.5 * longest, 40)) bad += 1;
    // the further from a corner the better it holds; in a slot, or where another edge is as near, it holds nothing
    if (corner < FAR) bad += 2.5 * (1 - corner / FAR);
    if (narrow(s)) bad += 8;
    return { s, bad };
  });
  const want = total < 40 * gap || total < 24 ? 1 : Math.max(2, Math.min(TABS, Math.round(total / every)));
  const picks: number[] = [];
  const pick = (from: typeof looks, by: (x: (typeof looks)[number]) => number) => {
    const x = from.filter((q) => q.bad < 100 && picks.every((s) => around(s, q.s) > 6 * gap)).sort((a, b) => by(a) - by(b))[0];
    if (x) picks.push(x.s);
  };
  for (let k = 0; k < want; k++) {
    const mid = ((k + 0.5) * total) / want, half = total / want / 2;
    // the best place in its share of the outline; one beside a corner or a crease, or on a glue flap, only where nothing else holds the part
    pick(looks.filter((q) => q.bad < 4 && around(q.s, mid) <= half), (q) => q.bad + around(q.s, mid) / half);
  }
  for (let k = picks.length; k < Math.min(want, 2); k++) pick(looks, (q) => q.bad - (picks.length ? around(q.s, picks[0]) / total : 0));
  return picks.length ? gapped(c, lens, starts, picks.sort((a, b) => a - b), gap) : [c];
}

/** The point `u` (0 to 1) of the way along an arc. */
function turned(s: Extract<Seg, { k: 'A' }>, u: number): Vec2 {
  const a = Math.atan2(s.a.y - s.c.y, s.a.x - s.c.x) + angleOf(s) * u;
  return { x: s.c.x + s.r * Math.cos(a), y: s.c.y + s.r * Math.sin(a) };
}

/** A closed outline without the pieces `gap` long centred at `mids` (along it, in order, clear of its start). */
function gapped(c: Contour, lens: number[], starts: number[], mids: number[], gap: number): Contour[] {
  const total = lens.reduce((a, b) => a + b, 0);
  // what stays, from the end of one gap to the start of the next: the last runs past the outline's start
  return mids.map((m, k) => {
    const from = m + gap / 2, to = (k + 1 < mids.length ? mids[k + 1] : mids[0] + total) - gap / 2;
    const segs: Seg[] = [];
    for (const lap of [0, total])
      c.segs.forEach((s, i) => {
        const a = Math.max(from, starts[i] + lap), b = Math.min(to, starts[i] + lens[i] + lap);
        if (b - a < 1e-7) return;
        const u = (a - lap - starts[i]) / lens[i], v = (b - lap - starts[i]) / lens[i];
        const p = u < 1e-9 ? s.a : s.k === 'L' ? at(s, u) : turned(s, u), q = v > 1 - 1e-9 ? s.b : s.k === 'L' ? at(s, v) : turned(s, v);
        segs.push({ ...s, a: p, b: q });
      });
    return { segs, closed: false };
  });
}
