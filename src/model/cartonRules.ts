// A carton's automatic proportions, after pacxio (PACXIO_PORT_PLAN.md §3.2; pacxio-dev/pacxio at e33ff31, MIT,
// src/pacxio/styles/components/carton.py and styles/fefco_0201.py; the rules written fresh). pacxio calibrated them
// against published dielines (80 × 50 × 120 and 150 × 60 × 80 tuck cartons) and sample folds; each is a starting
// value the student can change where the card offers it.
//
// The names: `across` is how far a flap reaches over the end (the box's inside depth for a tuck or a front flap, its
// width for a side's), `height` the box's inside height, `t` the board's thickness.

/** A tuck's length (the lip that turns down inside the opposite wall): 0.2·depth + 6, at most 25 and half the height, at least 10; never as tall as the wall. */
export function tuckLength(across: number, height = Infinity): number {
  return Math.min(Math.max(10, Math.min(0.2 * across + 6, 25, 0.5 * height)), height - 1);
}

/** A tuck's corner radius: 5, or half its length on a short tuck. */
export const tuckRadius = (len: number) => Math.min(5, len / 2);

/** A dust flap's depth (in from its wall, across the box's width): 0.4 of the width, no deeper than the box, and clear of the other side's (half the width less 1). */
export function dustDepth(width: number, depth: number): number {
  return Math.max(8, Math.min(0.4 * width, depth, 0.5 * width - 1));
}

/** A regular slotted container's flaps (FEFCO 0201): half the box's smaller side, plus half a thickness, less half the 2 mm gap where the outer flaps meet. */
export const slottedFlap = (smaller: number, t: number) => Math.max(8, 0.5 * smaller + 0.5 * t - 1);

/** The slot between two slotted flaps: twice the board, at least 3 mm. */
export const slottedSlot = (t: number) => Math.max(3, 2 * t);
