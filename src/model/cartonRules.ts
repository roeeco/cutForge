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

/**
 * An overlap slotted container's flaps (FEFCO 0202, pacxio's `styles/slotted_variants.py`): all the same depth, the outer
 * pair overlapping by 20 mm across the smaller side (by less on a small box: never more than half of it), plus half a
 * thickness.
 */
export const overlapFlap = (smaller: number, t: number) => Math.max(8, 0.5 * (smaller + Math.min(20, smaller / 2)) + 0.5 * t);

/**
 * A snap-lock (1-2-3) bottom's big flaps (pacxio's `styles/components/lockbottom.py`): each 0.75 of the box's depth
 * deep, so they overlap in the middle; the notched one has a notch 0.45 of the width across and 0.3 of the flap deep in
 * its free edge, the other narrows from its crease corners to a tongue 0.42 of the width across (at least 1 narrower
 * than the notch) and 0.32 of the flap long, its corners rounded min(3, a third of it). Both stand clear of the corner
 * creases by half the board + 0.5. `across`: the flap's width (the box's, along the front); `reach`: the box's depth.
 */
export function snapMajor(across: number, reach: number, t: number) {
  const major = 0.75 * reach, notchW = 0.45 * across, tongueLen = 0.32 * major;
  return {
    relief: 0.5 * t + 0.5,
    major,
    notchW,
    notchD: 0.3 * major,
    tongueW: Math.min(0.42 * across, notchW - 1),
    tongueLen,
    tongueR: Math.min(3, tongueLen / 3),
  };
}

/**
 * A snap-lock bottom's side flaps (pacxio's `lockbottom.py`): half the box's depth deep, clear of the other side's (half
 * the width less 1); the edge beside the notched flap slants in 0.45 of the depth by three quarters of the way out, then
 * turns back in a barb min(3, 0.06 of the depth). `along`: the side's inside length (the box's depth); `reach`: the box's
 * width.
 */
export function snapMinor(along: number, reach: number) {
  const minor = Math.max(8, Math.min(0.5 * along, 0.5 * reach - 1));
  return { minor, slant: 0.45 * along, slantAt: 0.75 * minor, barb: Math.min(3, 0.06 * along) };
}

/**
 * A hanger carton's header (pacxio's `styles/hanger.py` and `components/holes.py`): standing straight up off the back
 * wall, 35 mm by default (20–100), its top corners rounded 4; its hang hole 10 mm below its top, kept 3 mm inside it: a
 * euro slot (a 32 × 6 capsule with a round rise of 3 in the middle of its top edge) or a 6 mm round hole.
 */
export const HANGER = { h: 35, min: 20, max: 100, r: 4, top: 10, margin: 3, euro: { w: 32, h: 6, rise: 3 }, round: 6 } as const;

/** A euro slot's outline, centred on its box (`w` across, its capsule `h` tall, the rise above it), counter-clockwise. */
export function euroSlot(w: number = HANGER.euro.w, h: number = HANGER.euro.h, rise: number = HANGER.euro.rise): { x: number; y: number }[] {
  const r = h / 2, tall = h + rise, y0 = -tall / 2 + r, top = y0 + r, ends = w / 2 - r;
  const arc = (cx: number, cy: number, rr: number, a0: number, a1: number, n = 8) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
      return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) };
    });
  return [...arc(ends, y0, r, -90, 90), ...arc(0, top, rise, 0, 180), ...arc(-ends, y0, r, 90, 270)];
}

/**
 * A carton's tear strip (pacxio's `styles/carton.py`, after its self-sealing tear-strip mailer): two perforation lines
 * `w` apart (8 mm; 4–20 here) around the body, centred half way up unless placed, kept 5 mm clear of the glue flap's
 * tapered ends; each a 3 mm cut and a 2 mm bridge, a bridge left at both ends of every run (either side of a crease);
 * a half-round pull tab cut 12 mm in from the front's left edge, where the front's perforations start.
 */
export const TEAR = { w: 8, min: 4, max: 20, cut: 3, bridge: 2, margin: 5, tab: 12 } as const;

/** A perforation's cuts from `x0` to `x1` (pacxio's `_perf`): a bridge in from each end, whole cuts only. */
export function perfRuns(x0: number, x1: number, cut: number = TEAR.cut, bridge: number = TEAR.bridge): [number, number][] {
  const out: [number, number][] = [];
  for (let x = x0 + bridge; x + cut <= x1 - bridge + 1e-9; x += cut + bridge) out.push([x, x + cut]);
  return out;
}

/**
 * A card tray's locking corners (pacxio's `tray_lock`, `styles/regular_tray.py`): each corner flap 20 deep, or 0.3 of
 * the wall it lies on (here never under the card's glue flap, 10), starting 1 in from each end of the corner and
 * chamfered 2 at its far corners; at its far edge an arrow tongue 8 long, its neck min(10, 0.35 of the flap's base less
 * twice the relief), shoulders 1.5 wide at 0.6 of its length; through a slot in the wall it lies on, at the flap's far
 * edge, the neck + 0.6 long and max(1, 2t + 0.5) wide.
 */
export const LOCK = { depth: 20, ratio: 0.3, least: 10, relief: 1, bevel: 2, len: 8, hook: 1.5, at: 0.6, neck: 10, neckRatio: 0.35, clearance: 0.6 } as const;

/** A locking corner flap's depth on a wall `across` wide (along the flap). */
export const lockFlapDepth = (across: number) => Math.min(LOCK.depth, Math.max(LOCK.least, LOCK.ratio * across));

/** A locking corner's tongue on a flap whose base is `base` long, of board `t` thick, and the slot it goes through. */
export function lockTongue(base: number, t: number) {
  const neck = Math.max(0, Math.min(LOCK.neck, LOCK.neckRatio * (base - 2 * LOCK.relief)));
  return { neck, len: LOCK.len, hook: LOCK.hook, at: LOCK.at, slotW: Math.max(1, 2 * t + 0.5), slotL: neck + LOCK.clearance };
}

/**
 * A roll-end mailer's sizes (pacxio's `fefco_0427`, `styles/fefco_0427.py`, its first values): the ears on the front and
 * back 0.4 of the inside width deep (at least 15, at most half the width less 2, so the two in one side wall miss);
 * the lugs on the inner side walls through slots in the base max(5, t + 2) across, here also at least 1.75t (a fold-over
 * tab's clearance of 0.75t), and on card max(1, 2t + 0.5) as a locking corner's slot.
 */
export const ROLL = { earRatio: 0.4, earMin: 15, earClear: 2, slotMin: 5, slotExtra: 2, shoulder: 1, chamfer: 2.5, tuckEar: 0.89, tuckEarMin: 10, lidFlap: 0.8, lidFlapMin: 10, lidFlapTaper: 20 } as const;

/**
 * The roll-end mailer's cover (pacxio's `fefco_0427`): a tuck as deep as the front wall, its wider parts 1 from the
 * lid's crease and its free corners chamfered 2.5; at each of its ends an ear 0.89 of its depth along the crease (the
 * tuck's depth less the shoulder and the chamfer) long, at least 10; on each of the lid's ends a dust flap min(the
 * height less t, 0.8 of the inside width) deep, at least 10, its ends tapered 20°. Here the tuck goes in behind the
 * front wall rather than round it (CutForge's tucks do), its ears into the side walls' pockets as pacxio's do; the
 * tuck ears are also kept within half the inside width less 2, as the ears are.
 */
export function rollCover(frontH: number, t: number, wi: number, lip?: number | null) {
  const tuck = lip ?? Math.max(10, frontH - t - 1);
  const earH = tuck - ROLL.shoulder - ROLL.chamfer;
  const earL = Math.min(ROLL.tuckEar * earH, 0.5 * wi - ROLL.earClear);
  const flap = Math.min(frontH - t, ROLL.lidFlap * wi);
  return { tuck, earH, earL: earL >= ROLL.tuckEarMin && earH >= 4 ? earL : 0, flap: flap >= ROLL.lidFlapMin ? flap : 0 };
}

/** A roll-end mailer's ear depth for an inside width `wi` (along the side wall). */
export const earDepth = (wi: number) => Math.max(Math.min(ROLL.earMin, 0.5 * wi - ROLL.earClear), Math.min(0.5 * wi - ROLL.earClear, Math.max(ROLL.earMin, ROLL.earRatio * wi)));

/** How wide across a fold-over's lock tab goes through the base: pacxio's lug slot. */
export const lugSlot = (kind: string, t: number) => (kind === 'corrugated' ? Math.max(ROLL.slotMin, t + ROLL.slotExtra, 1.75 * t) : Math.max(1, 2 * t + 0.5, 1.75 * t));
