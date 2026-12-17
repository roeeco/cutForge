// Holding bridges (SHAPES_STUDIO_PLAN.md E8): small gaps left uncut in each piece's outline, so a piece stays in its
// sheet until the whole sheet is cut (plywood pieces can drop through the bed's slats and be cut again, or tip into
// the head). Snapped out by hand after, and sanded. An export option: the design is not changed.
import type { Contour, LineSeg, Seg, TaggedContour, Vec2 } from '../geom/types';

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
