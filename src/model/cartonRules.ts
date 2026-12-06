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
 * ECMA 11's reduced flaps (L6, pacxio's `slotted.py` `flap_depths`, `REDUCED_W_RATIO`): 0.4 of the box's depth (its
 * inside, front to back), glued under the one flap that reaches right across; the side flaps no deeper than a slotted
 * flap.
 */
export const REDUCED = { ratio: 0.4 };
export const reducedFlap = (depth: number) => REDUCED.ratio * depth;

/**
 * ECMA 40's side tuck (L6, pacxio's `engine/side_tuck.py`, starting values there): a lid across the depth with a wing
 * at each end, as wide as a tuck is long (`tuckLength`; no wider than the side wall less 1 or the height less 2), its
 * length the lid's less a clearance of 1.5 boards (at least 1), its far outer corner rounded (5, or a third of the
 * wing); the inner flap off the opposite wall set in by the clearance and a board at each side, as deep as a wing is
 * long, its sides tapered 10° (less where the box is narrow, so 10 mm is left at its tip).
 */
export const SIDE_TUCK = { clearT: 1.5, radius: 5, taperDeg: 10, innerTip: 10 };
export function sideTuckDims(width: number, depth: number, height: number, t: number) {
  const clear = Math.max(1, SIDE_TUCK.clearT * t);
  const wing = Math.max(5, Math.min(tuckLength(width, height), depth - 1, height - 2));
  const len = depth - clear, inset = clear + t;
  const room = width - 2 * inset - SIDE_TUCK.innerTip;
  const taper = Math.max(0, Math.min(len * Math.tan((SIDE_TUCK.taperDeg * Math.PI) / 180), room / 2));
  return { clear, wing, len, radius: Math.min(SIDE_TUCK.radius, wing / 3), inset, taper };
}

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

/**
 * A sealed (glued) end (pacxio's `seal_end.py`, its `components/glue_end.py`): the front's and the back's flaps each
 * (depth + 10) / 2 deep, so they overlap by 10 across the end and are glued there (a 5 mm glue band on the inner one, 1
 * in from its edge); the sides' min(half the depth, half the inside width less 1); every flap relieved 1 at each end.
 */
export const SEAL = { overlap: 10, relief: 1, band: 5 } as const;
export const sealMajor = (depth: number) => (depth + SEAL.overlap) / 2;
export const sealMinor = (width: number, depth: number) => Math.max(1, Math.min(depth / 2, width / 2 - SEAL.relief));

/**
 * A tube's glued side seam, its manufacturer's joint (pacxio): on card 15 wide (`components/carton.py`'s glue flap,
 * `sleeve.py`'s and `drawer.py`'s), at most the wall it lies on less 2; on corrugated 35 (`fefco_0201.py`; 40 on
 * double wall, here board 6 thick or more), at most half that wall; 3 at least. Its ends: a card carton's cut back 5
 * along the crease to its corners (`GLUE_BEVEL_MM`), a card sleeve's set in 2 and a corrugated joint's a board's
 * thickness, each then bevelled 15° (`glue_bevel_deg`, `joint_bevel_deg`).
 */
export const JOINT = { card: 15, cardMargin: 2, corr: 35, corrDouble: 40, doubleFrom: 6, corrRatio: 0.5, least: 3, bevel: 5, inset: 2, angle: 15 } as const;
export function tubeJoint(kind: 'card' | 'corrugated', t: number, wallW: number, ends: boolean): { depth: number; inset: number; taper: (depth: number) => number } {
  const slant = (depth: number) => depth * Math.tan((JOINT.angle * Math.PI) / 180);
  if (kind === 'card') {
    const depth = Math.max(JOINT.least, Math.min(JOINT.card, wallW - JOINT.cardMargin));
    return ends ? { depth, inset: 0, taper: () => JOINT.bevel } : { depth, inset: JOINT.inset, taper: slant };
  }
  const depth = Math.max(JOINT.least, Math.min(t >= JOINT.doubleFrom ? JOINT.corrDouble : JOINT.corr, JOINT.corrRatio * wallW));
  return { depth, inset: t, taper: slant };
}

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
export const ROLL = { earRatio: 0.4, earMin: 15, earClear: 2, slotMin: 5, slotExtra: 2, shoulder: 1, chamfer: 2.5, tuckEar: 0.89, tuckEarMin: 10, lidFlap: 0.8, lidFlapMin: 10, lidFlapTaper: 20, lidFlapR: 15, lidFlapRRatio: 0.25 } as const;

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

/**
 * pacxio's other mailer closures over the rolled tray (`mailer_tuck.py`, `mailer_closures.py`; engineering starting
 * values, as pacxio says): an inner tuck, a front lock (an apron outside the front, two tabs through slots in it) and
 * a tear-off seal (a connecting flap, a perforated strip and a pad stuck to the front).
 */
export const MAILER = {
  tuckMax: 25, tuckRatio: 0.55, tuckInset: 2, radius: 4, dustMax: 25, dustRatio: 0.5, dustTaper: 20,
  frontGap: 0.5, apronMax: 20, apronRatio: 0.32, neckMin: 10, neckMax: 24, neckRatio: 0.1, tabMax: 20, tabRatio: 0.2,
  lockClear: 0.8, hookMin: 1, spacing: 0.44, bevel: 1, edge: 1, headMin: 3, tabGap: 6, lockMinH: 30,
  headerMax: 12, headerRatio: 0.18, headerMin: 4, tear: 6, adhesive: 8, adhesiveMargin: 2, adhesiveInset: 8, adhesiveMinL: 20, pull: 10, perfCut: 3, perfBridge: 2, tearMinH: 35,
} as const;

/** The inner tuck mailer's tuck and the lid's dust flaps for an inside height `hi` (pacxio's `mailer_tuck`). */
export function mailerTuck(hi: number) {
  const tuck = Math.min(MAILER.tuckMax, MAILER.tuckRatio * hi), dust = Math.min(MAILER.dustMax, MAILER.dustRatio * hi);
  return { tuck, r: Math.min(MAILER.radius, tuck / 2), dust, dustR: Math.min(MAILER.radius, dust / 2) };
}

/**
 * The front lock (pacxio's `mailer_front_lock`, `LockDims`) for board `t`, an inside height `hi`, an inside depth `wi`
 * (front to back) and a lid `lidW` wide: the apron outside the front, two tabs off its foot (a neck through the front's
 * slot, a head wider than it behind the front), their centres `spacing` apart, and the slots. Null where pacxio's checks
 * fail (an inside under 30 high, a tab too short for its neck and head, the heads too close or too near the lid's ends),
 * or where the slots would leave less than `web` of board above them (pacxio: 1).
 */
export function frontLock(t: number, hi: number, wi: number, lidW: number, web: number = MAILER.edge) {
  const M = MAILER;
  const apron = Math.min(M.apronMax, M.apronRatio * hi);
  const offset = t + M.frontGap;
  const neck = Math.max(M.neckMin, Math.min(M.neckMax, M.neckRatio * lidW));
  const length = Math.min(M.tabMax, M.tabRatio * wi);
  const neckLen = offset + t + M.lockClear + M.edge;
  const hook = (t + 2 * M.lockClear + M.hookMin) / 2;
  const spacing = M.spacing * lidW;
  const head = neck + 2 * hook;
  const slotH = t + M.lockClear, slotW = neck + slotH + M.lockClear;
  const bevel = Math.min(M.bevel, hook, (length - neckLen) / 2);
  // (the slots: under the front's top, the tab a board below the lid's top and its apron's board in)
  const ok = hi >= M.lockMinH && apron - 1.5 * t - slotH / 2 >= Math.max(M.edge, web) - 1e-9 && neck <= 40 && neckLen + M.headMin <= length && length <= wi - M.edge && head + M.tabGap <= spacing && spacing <= lidW - head - M.tabGap;
  return ok ? { apron, offset, neck, length, neckLen, hook, spacing, head, slotH, slotW, bevel } : null;
}

/**
 * The tear-off seal (pacxio's `mailer_tear_seal`) for an inside height `hi`, a wall `wallH` high of board `t` and a
 * lid `lidW` wide: the connecting flap, the strip between two perforations, the pad with its adhesive strip, the pull
 * tab past the lid's end. Null where pacxio's checks fail (an inside under 35 high, the three past the front's height,
 * the adhesive strip under 20 long, a lid too narrow for three perforation cuts).
 */
export function tearSeal(hi: number, wallH: number, t: number, lidW: number) {
  const M = MAILER;
  const header = Math.min(M.headerMax, M.headerRatio * hi), seal = M.adhesive + 2 * M.adhesiveMargin;
  const ok = hi >= M.tearMinH && header >= M.headerMin && header + M.tear + seal <= wallH - t - M.edge && 2 * M.adhesiveInset + M.adhesiveMinL <= lidW && lidW >= 3 * (M.perfCut + M.perfBridge);
  return ok ? { header, tear: M.tear, seal, pull: M.pull } : null;
}

/** A perforation from x0 to x1 (pacxio's `_perf`): cuts `cut` long, `bridge` of board between them and at both ends. */
export function perfCuts(x0: number, x1: number, cut: number = MAILER.perfCut, bridge: number = MAILER.perfBridge): [number, number][] {
  const out: [number, number][] = [];
  for (let x = x0 + bridge; x + cut <= x1 - bridge + 1e-9; x += cut + bridge) out.push([x, x + cut]);
  return out;
}

/**
 * pacxio's `tray_lid` (`styles/tray_lid.py`, FEFCO 0330: base and lid both 0422 trays, rolled ends with ears and lugs):
 * the lid clears the base's outside by max(1, t) in all, half on each side; it reaches the table (its height the base's
 * and a board, pacxio's default), and its single walls have a half-round thumb notch at the middle of their free edge.
 */
export const TRAY_LID = { clearMin: 1, notchMax: 12, notchRatio: 0.4, notchMin: 5 } as const;

/**
 * The least height of a rolled tray's walls of board `t` (pacxio's `min_wall_height`): the ears' room, the board, their
 * gap of a board, a free end 10 high and an ear 15 deep at 15°. A box lower than this keeps a shallow lid, not rolled.
 */
export const rollMinWall = (t: number) => 2 * t + 10 + 15 * Math.tan((15 * Math.PI) / 180);

/** The fit on each side of a rolled lid over its base, of board `t` (pacxio: max(1, t) across, half each side). */
export const trayLidFit = (t: number) => Math.max(TRAY_LID.clearMin, t) / 2;

/**
 * The thumb notch's radius in a lid's single wall (pacxio's `notch_r`): min(12, 0.4 of the lid's height less its board),
 * for a lid `lidH` high of board `t` whose wall is `wallW` wide. Null where pacxio's check fails (under 5, past half the
 * wall's height, or as wide as the wall).
 */
export function trayLidNotch(lidH: number, t: number, wallW: number): number | null {
  const L = TRAY_LID, h = lidH - t;
  const r = Math.min(L.notchMax, L.notchRatio * h);
  return r >= L.notchMin && r <= 0.5 * h + 1e-9 && 2 * r < wallW ? r : null;
}

/**
 * A crash-lock (auto) bottom (pacxio's `styles/components/lockbottom.py`, its `CrashBottom`: the card values are its
 * `autolock`'s, the corrugated ones its `crashlock_rsc`'s, all marked provisional there). Two major flaps off the long
 * walls reach across the box: `major` deep (0.75 of the box's inside depth on card, 0.8 on corrugated), the half of
 * the free edge away from the glue web a tooth at full depth, then a 45° shoulder down to a step `step` long
 * (min(4, 0.32·(major − half))), then `half` deep (half the side wall) to a 45° crease from the corner, which folds a
 * glue web back onto the side flap. The outer edge slants in `inset` by full depth (card: 0.2·depth − 2; corrugated:
 * the relief + major·tan 5°). The web stands `clear` off the corner (2 card, 3 corrugated), cut along the crease
 * `corner` deep from it (5 card, 0.0447·depth + 1.4 corrugated, at least 1 more than the clearance here so the web
 * stays one piece). The side flaps are `half` deep, their edge beside the web slanting in 1 in 3 (card) or at 20°
 * (corrugated), the other at 45°. `reach`: the box's inside depth across the majors; `wb`, `ws`: the major and side
 * walls' lengths. Null when the box is too small or the majors are on the shorter walls (pacxio's limits: the major
 * from half + 3 to 2·half − clear − 3, the step at most half of major − half, the tooth at least 5; here also the side
 * flap at least 1 across at its tip, clear of the walls' board at both ends).
 */
export function crashDims(kind: string, reach: number, wb: number, ws: number, t: number) {
  const corr = kind === 'corrugated', half = ws / 2, relief = 0.5 * t + 0.5;
  const major = (corr ? 0.8 : 0.75) * reach;
  const step = Math.max(0, Math.min(4, 0.32 * (major - half)));
  const inset = corr ? relief + major * Math.tan((5 * Math.PI) / 180) : 0.2 * reach - 2;
  const clear = corr ? 3 : 2;
  const corner = Math.max(corr ? 0.0447 * reach + 1.4 : 5, clear + 1);
  const taper = corr ? Math.tan((20 * Math.PI) / 180) : 1 / 3;
  const tooth = 0.5 * wb - (major - half - step) - inset;
  const ok = wb >= ws - 1e-6 && clear < half / 2 && corner < half - clear && major >= half + 3 && major <= 2 * half - clear - 3 && step <= 0.5 * (major - half) + 1e-9 && tooth >= 5 && half * (1 - taper) - 2 * t - 1 >= 1;
  return ok ? { relief, major, step, inset, half, clear, corner, taper, tooth } : null;
}

/**
 * A sleeve's thumb notch (pacxio's `styles/sleeve.py`, its `notch_r`): a half-round notch in the middle of a wall's edge
 * at one opening, radius min(12, a quarter of the wall's width, 0.3 of the sleeve's length), to push out what it holds;
 * null where pacxio's limit (less than 0.4 of the width and half the length) is not met, or the radius is under `least`
 * (pacxio's drawer: 5).
 */
export function sleeveNotch(wallW: number, length: number, least = 0): number | null {
  const r = Math.min(12, 0.25 * wallW, 0.3 * length);
  return r > 0 && r >= least && r < Math.min(0.4 * wallW, 0.5 * length) ? r : null;
}

/**
 * A drawer box's sleeve (pacxio's `styles/drawer.py`): its inside larger than the drawer's outside by `clearance`
 * (1.0) across and over it, and across by a board more where its glue flap lies inside (pacxio's `sleeve_clearance`,
 * the glue tab glued inside a side); its thumb notch `sleeveNotch`'s, `notchMin` (5) in radius at least.
 */
export const DRAWER_SLEEVE = { clearance: 1, notchMin: 5 } as const;

/** A sleeve this short along its tube is a belly band (pacxio's `belly_band`, its sleeve): at most half its smaller side. */
export const isBellyBand = (w: number, d: number, h: number) => h <= 0.5 * Math.min(w, d) + 1e-6;

/**
 * An insert platform's locating holes (pacxio's `styles/insert_card.py`): `cols` × `rows` holes `w` × `h` (round: `w`
 * across) centred on a platform `L` × `W`, spaced evenly (L / (cols + 1) and W / (rows + 1)), each at least `margin` (3)
 * from the platform's creases and edges and from the next hole. The largest hole size along each way that fits:
 * `maxW`, `maxH`; the centres, in the platform's coordinates from its corner.
 */
export const INSERT = { margin: 3, legMin: 5, platformMin: 30, holeMin: 5 } as const;
export function insertHoles(L: number, W: number, cols: number, rows: number) {
  const px = L / (cols + 1), py = W / (rows + 1), mg = INSERT.margin;
  const maxW = cols >= 2 ? px - mg : L - 2 * mg, maxH = rows >= 2 ? py - mg : W - 2 * mg;
  const at: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) at.push({ x: L / 2 + (c - (cols - 1) / 2) * px, y: W / 2 + (r - (rows - 1) / 2) * py });
  return { maxW, maxH, at };
}

/**
 * pacxio's counter display (`counter_display.py`): a header card from 20 to three times the box's depth tall above it
 * (the back carried up, folded over at its top and down its inner face to the base).
 */
export const HEADER = { min: 20, perDepth: 3 } as const;

/**
 * pacxio's counter display: the front's scoop, 0.35 of the wall deep, its sides at 45°, 0.6 of the front wide at the
 * bottom but leaving 10 beside each slope; null where that is narrower than 20 or leaves less than 15 of wall under it.
 */
export function frontScoop(w: number, h: number): { depth: number; bottom: number } | null {
  const depth = 0.35 * h, bottom = Math.min(0.6 * w, w - 2 * depth - 20);
  return bottom >= 20 && depth <= h - 15 ? { depth, bottom } : null;
}
