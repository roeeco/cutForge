// The rules a made model's seam folds follow, shared by the unfolder and the engine so the
// net the unfolder checks is the net the engine lays (papercraft's lesson: one layout, not
// two). Pure, with no imports, so the unfold Worker can take it.

/** Dihedrals a seam fold is laid out for (degrees inside the solid): sharper or more reflex folds are cut. */
export const SEAM_MIN = 5, SEAM_MAX = 355;

/**
 * Folds this close to flat (degrees) are kept but not scored: the board bends there by
 * itself, as a faceted sphere's or a shallow cone's facets do (papercraft's "soft hidden"
 * edges, 3° by default there too).
 */
export const SOFT_FOLD = 3;

/** Can the engine lay a seam fold at this dihedral? */
export const seamFoldable = (dihedral: number) => dihedral >= SEAM_MIN && dihedral <= SEAM_MAX;

/**
 * Where a crease lies once a fold closes past square (DECISIONS.md, "An acute fold bends"):
 * `sP`, `sC` how far inside each part's edge the crease lies, measured along its developed
 * mid-surface, as `creaseDepths` gives them.
 *
 * Up to a square fold the mid-surface turns at a point, where the two mid-planes meet (the
 * mitre, the packaging rule *inside size plus one thickness*). Closing further, that point
 * runs off outside the edges, about t / tan θ past them, and the net would stretch without
 * limit. A real crease bends instead: its mid-surface turns round an arc tangent to both
 * mid-planes, of radius
 *   r = (t/2)·cos θ, θ the angle between the parts:
 *       0 at 90° (the crushed crease folds sharp: the mitre, as before), and
 *       t/2 folded flat (the parts lie on each other, their mid-planes one thickness apart, and
 *       the half circle joining them has its inner faces touching),
 * but never past the arc whose tangents together span the mitre's corner outside the edges,
 * so a bend only rounds off what lies outside the parts. Where the crease lies inside them
 * (a convex made seam) the mitre stays: a bend would only shorten the faces further. The arc
 * is shorter than the mitre's corner by r·(2·tan(φ/2) − φ), φ = 180° − θ the turn; both
 * depths move in by half of it, so the crease, and the score, stay in the arc's middle.
 *
 * In the fold's cross-section: `x`, `y` where C's edge (on its mid-plane) lies from P's, `x`
 * into P and `y` across P's mid-plane towards the side C leans to; `k`, `s` the cosine and
 * sine (≥ 0) of θ, the angle between the directions from each edge into its part; `t` the
 * parts' mean thickness. For a fold closing past square (k > 0): at 90° and wider the mitre
 * needs none of this. Worked so it stays exact as the parts close; folded flat (s → 0) it is
 * the limit, so the net does not jump at 0°.
 */
export function bentDepths(x: number, y: number, k: number, s: number, t: number): { sP: number; sC: number } {
  if (s < 1e-9) {
    // folded flat: a half circle round the gap between the mid-planes (one thickness when the
    // parts rest on each other), and any length C's edge stands past P's
    const g = Math.abs(y);
    const a = (Math.PI / 2) * g + (g > t - 1e-9 ? Math.max(0, -x) : 0);
    return { sP: (x - a) / 2, sC: (-x - a) / 2 };
  }
  // the mitre's corner outside the edges, −(sP + sC) at the mitre
  const out = ((1 + k) * y) / s - x;
  // the bend's radius: the crease's own, or the arc spanning that corner if smaller
  const r = out > 0 ? Math.min((t / 2) * k, y / 2 - (x * s) / (2 * (1 + k))) : 0;
  // the corner outside the edges with the bend (r = 0: the mitre's)
  const a = -x + ((1 + k) * (y - 2 * r)) / s + r * (Math.PI - Math.atan2(s, k));
  // sP − sC, which the bend leaves as it is
  const diff = x + (y * s) / (1 + k);
  return { sP: (diff - a) / 2, sC: (-diff - a) / 2 };
}

/**
 * How deep inside the two edges a crease lies, summed (mm): where the mid-planes of two
 * boards (thicknesses tP, tC, material on the solid's inside) meet across a fold of
 * `dihedral` degrees, bent as `bentDepths` bends a fold closing past square. The closed form
 * of `creaseDepths` for a made seam; negative past 180° (an inside corner: the crease lies
 * outside the edges).
 */
export function creaseSum(tP: number, tC: number, dihedral: number): number {
  const a = (dihedral * Math.PI) / 180;
  const s = Math.sin(a), c = Math.cos(a);
  // closed to 0°, a convex seam's mitre runs off inside the boards: no bend, no limit
  if (Math.abs(s) < 1e-9 && dihedral < 180) return 0;
  if (c > 1e-9) {
    // the cross-section `creaseDepths` works in: P along +x from the edge, its mid-plane at tP/2;
    // C's edge, on its mid-plane, tC/2 inside C's face
    const b = bentDepths((tC / 2) * s, (s < 0 ? 1 : -1) * ((tC / 2) * c + tP / 2), c, Math.abs(s), (tP + tC) / 2);
    return b.sP + b.sC;
  }
  // laid flat (180°): no corner
  if (Math.abs(s) < 1e-9) return 0;
  // in the fold's cross-section: P along +x, C at angle a, each mid-plane half its thickness inside
  const r = (tP / 2 + (tC / 2) * c) / s;
  return r + (r * c + (tC / 2) * s);
}

/**
 * A flap sized for the board it is glued to may narrow by up to this much of its seam at each
 * end (a long wedge on a sliver of a face); the engine lays it so when both its tapers are stored.
 */
export const TAPER_MAX = 0.45;
