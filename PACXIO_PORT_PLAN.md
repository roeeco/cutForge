# pacxio's templates in CutForge, and a known dieline offered for a hand-built box

The owner, 5 December 2026: *"currently the way packaging is made is only by simply connecting joints, though in our
overhauled engine I'd like to have a feature that auto-detects adaptability of certain structure to a known dieline
design that can be automatically adapted to current design parameters but also offer its own advantages such as
strength, added features or compactness. this would be possible once you'll adapt the pacxio templates fully into our
platform."*

Two parts, in this order: **(A)** pacxio's packaging styles ported in full, and **(B)** the recogniser offering any of
them, built at the design's own sizes, as a swap for a box made by joining boards. `OWNER_REVIEW_PLAN.md` §4.3 (pacxio)
and §5.3 N1 (*Better net*) are the first sketch of both; this plan replaces them where they differ.

## 1. Source, licence, and what is ported

- **pacxio** (pacxio-dev/pacxio), MIT, read at `e33ff31`. Python and 2D-first: a style draws a flat dieline from a
  recipe. CutForge is 3D-first: a carton is an open base with walls in one glued strip and its ends closed
  (`addTray(…, { base: 'open', top, bottom })`), and the flat net is unfolded from it.
- **Ported:** the recipes (body, seam, top and bottom ends), the proportions and limits as automatic sizes, the trade
  codes and their grammar, the fold checks, and the feature tags. Written against CutForge's own ops; no Python is
  translated line by line. Each part names its pacxio source file and is recorded in `THIRD_PARTY.md` with the commit
  and the MIT notice.
- **Not ported:** labels and pouches (7 styles), the SVG renderer, pacxio's own 2D geometry kernel.

## 2. What CutForge has against pacxio's 32 packaging styles

| pacxio | CutForge today | Gap |
|---|---|---|
| `rte`, `ste` (tuck ends) | styles `rte`, `ste` on the carton | proportions differ (tuck min(0.2W+6, 25, 0.5H); dust min(0.4L, W)); codes wrong (A55/A50 → A20.20.03.01 / A20.20.01.01) |
| `snaplock` bottom | `tuckSnap` | proportions (major 0.75W, notch 0.45L × 0.3·major); code A60 → A55.20.03.01 |
| `autolock` bottom | `autoBottom` (planned, `CRASH_LOCK_OFFERED`) | *done:* step and tooth, glue web; code A60.20.00.01 |
| hanger tops (4) | `rteHanger`, `steHanger`, `snapHanger` | *done* (the crash-lock one waits with `CRASH_LOCK_OFFERED`) |
| `seal_end` | `sealed` | *done:* the front and back flaps overlapping by 10, glued there; relief 1 |
| `gable` | `gable` (other mechanism) | pacxio's flat-roof carry handle as a second gable |
| `carton` extras | carton words | *done*: hanger top, tear strip; thumb notch was already a carton word |
| `fefco_0201` | `rsc` | flap 0.5W + 0.5t − 1, slot max(3, 2t), joint 35 |
| `fefco_0200`, `0202` | `hsc`, `osc` | *done:* an open top (half-slotted), overlapping flaps (carton end words) |
| `fefco_0203` | `fol` | — |
| `crashlock_rsc` (0711) | `crashRsc` (planned, `CRASH_LOCK_OFFERED`) | *done:* on corrugated; 0711 not checked |
| `fefco_0427` mailer | `mailer` (glued wrap), `rollEndMailer` | *done:* rolled double side walls, lugs, held ears, tuck with locking ears |
| `mailer_tuck`, `mailer_front_lock`, `mailer_tear_seal` | none | *done:* `tuckMailer`, `lockMailer`, `tearMailer` (the box word *closure*) |
| `tray_lid` (0422 parts) | `trayLid`, `twoPiece` (glued corners), `rolledTwoPiece` | *done:* both trays rolled, no glue (FEFCO 0330) |
| `drawer` | `drawerBox`, `rolledDrawer` | *done:* the tray's front and back rolled; the sleeve's play (1.0) and notch rule |
| `tray_glued`, `tray_lock`, `hinged_lid` | `openTray`, `lockTray`, `hingedTray` | *done*: the locking tray (card) |
| `sleeve`, `belly_band` | `openSleeve`, `bellyBand` | *done:* the belly band, the sleeve's thumb notch |
| `insert_card`, `divider` (0930s), `counter_display`, `card`, `header_card` | `insertPlatform`, `gridInsert`, `counterDisplay`, `flatCard`, `headerCard`; `organiser` (plywood) | *done:* the insert platform, the card divider kit (the grid insert on card and corrugated), the counter display, the flat card and the header card |

Wrong codes elsewhere: `uLiner` is FEFCO 0951, not 0904. No code is shown until checked (`codeChecked`).

## 3. Part A: the port, in phases (each its own commit with its tests)

1. **Codes.** pacxio's ECMA grammar `A{bottom}.{top}.{bottom wall}.{top wall}` as `ecmaCode(record)`, so any carton
   built from words or read from a design can say its code; the FEFCO table for the shipping styles. Wrong codes
   fixed; the ones that agree with pacxio's index marked `codeChecked`.
2. **Proportions.** pacxio's rules as the automatic sizes of the ends CutForge has (tuck and dust flaps, RSC flaps,
   slots and joint, snap-lock, seal, sleeve glue), each with its reason on the card, and its limits as the words'
   limits with a fix sentence. The golden designs change on purpose; their new values are checked by hand once.
   *Done so far (`src/model/cartonRules.ts`):* the tuck (0.2·depth + 6, 10–25, at most half the height; corners
   min(5, half)), dust flaps (0.4·width, no deeper than the box, clear of the other side's) and slotted flaps (half the
   smaller side + t/2 − 1, slots max(3, 2t)), on carton ends and on a lid's tuck closure, checked by hand at
   80 × 55 × 100 and 150 × 60 × 80; the snap-lock (1-2-3) bottom in pacxio's shapes (big flaps 0.75 of the depth,
   a notch 0.45 × 0.3 and a tongue 0.42 × 0.32 with round corners, side flaps half the depth slanted and barbed at the
   notched flap's end). *Done (the glue):* a tube's glued side seam, its manufacturer's joint (`tubeSeam`,
   `cartonRules.ts` `tubeJoint`), on any carton or sleeve built or drawn: on card 15 (at most its wall less 2), a
   carton's cut back 5 along the crease at each end (pacxio's `GLUE_BEVEL_MM`), a sleeve's (open both ends, the drawer
   box's too) set in 2 and bevelled 15°; on corrugated 35 (40 on board 6 thick or more, pacxio's double wall), at most
   half its wall, set in a board's thickness and bevelled 15° (FEFCO 0201's joint). Every other glued corner keeps the
   material's flap (10 on card, 15 or 4t on corrugated), so trays with a base are unchanged; a width given on the joint
   or for the design wins, the ends still the rule's. The corrugated carton still closes its side seam with tabs and
   slots by default; the joint is 35 when it is glued. The sealed end (`SEAL`, pacxio's `seal_end`): the front's and
   back's flaps (depth + 10) / 2, overlapping by 10 and glued there (the glue band marked on the back's), the sides'
   min(half the depth, half the inside width less 1), every flap relieved 1; flaps given wall by wall as *half* keep
   their old shape. The reasons: the joint card says why its flap is as wide as it is (`flapWhy`), when the rule set
   it; the box card's ends say how the chosen end's flaps are sized (the tuck and its dust flaps, four flaps sealed,
   shipping, overlapping and full-overlap flaps, the snap-lock bottom), under the end's list. The golden designs of the card cartons, the drawer and the corrugated sealed carton changed on purpose and were
   looked at once. Deviations: the crash-lock end of a card carton's glue flap is cut back 5 like the tuck end (pacxio
   rounds it, 20 high); no stitched or taped joint; no word for the overlap or the glue band.
3. **Missing structures**, most useful first for a class:
   1. open top (0200) and overlapping flaps (0202) as carton end words; *done:* the carton's top can be *an open top*,
      and either end *overlapping flaps* (all the same depth, (the smaller side + 20) / 2 + t/2, the overlap at most half
      the side), as the styles `hsc` (FEFCO 0200) and `osc` (0202), on corrugated;
   2. hanger top (on tuck, snap-lock and crash bottoms) and the tear strip, as carton words; *hanger done:* the tray's
      `hanger` (a tab 35 mm tall, 20–100, standing straight up off the back wall, in from its ends by the side walls'
      thickness + 0.5, its corners rounded 4, with a euro slot 32 × 6 with a rise of 3, a 6 mm round hole or none, 10 mm
      below its top; a round hole when the tab is too narrow for a slot), the tuck top then folding off the front; the
      carton word *a hang tab …*, the tray card's *Hang tab* and *Tab height*, the styles `rteHanger` (ECMA A20.21.01.03),
      `steHanger` (A20.21.03.03) and `snapHanger` (A55.21.03.03), the record's `hanger`. The crash-lock hanger waits
      with `CRASH_LOCK_OFFERED`; *tear strip done:* the tray's `tear` (two perforation lines 8 mm apart, 4–20, around
      the body, centred half way up unless placed, kept 5 mm clear of the glue flap's tapered ends; 3 mm cuts and 2 mm
      bridges, a bridge either side of every crease; across the glue flap too, as its joint's cut lines; a half-round
      pull tab cut 12 mm in from the front's left edge, where the front's perforations start), the walls' lines named
      `tear:` kept by `solve`; the carton word *a tear strip*, the tray card's *Tear strip*, *Strip width* and *Strip
      centre*, a note when the walls are too short. On corrugated the carton's seam is tabs in slots (no glue flap), so
      only the walls are perforated;
   3. the four-corner locking tray (no glue); *done:* the box and tray word *corners that lock with tongues, no glue*
      (card, straight walls) sets every tray's corners to the slit lock, now on pacxio's `tray_lock` proportions on
      card: each corner flap 20 deep or 0.3 of the wall it lies on (never under the card's glue flap, 10), 1 in from
      each end and chamfered 2; an arrow tongue 8 long, its neck min(10, 0.35 of the flap's base less 2), shoulders
      1.5 at 0.6 of it; a slot (not a slit) the neck + 0.6 long and max(1, 2t + 0.5) wide where the flap's far edge
      lies (one tongue, two on a flap 60 or longer, as before). The style `lockTray` (*a locking tray*, no trade code:
      pacxio names none), recognised by the record's `corner: 'lock'`. A style is now listed only where every word it
      names shows on that material;
   4. the glue-free roll-end mailer (0427) and its tuck, front-lock and tear-seal closures; *done (the mailer and its
      tuck):* the box word *rolled double side walls that lock into the base, no glue* (card and corrugated, straight
      walls) folds each side wall over at its top, its inner layer down to the base and locked with lugs through
      pacxio's lug slot (max(5, t + 2, 1.75t) across on corrugated, max(1, 2t + 0.5, 1.75t) on card), the front's and
      the back's ears (0.4 of the inside width, 15 to half of it less 2) held between the layers: no glue, the plan
      says so on the corner and the cut plan writes *glue* on none of them. A hinged lid over rolled walls gets the
      closure *tuck with locking ears* (offered first, and only there): the lid sits between the rolls, its tuck
      (the front's height less t + 1) goes behind the front with two ears (0.89 of the tuck less 3.5) into the rolls'
      pockets, and its two dust flaps (min(front − t, 0.8 of the inside width), tapered 20°) go down inside the rolls.
      The style `rollEndMailer` (*a roll-end mailer*, FEFCO 0427, checked against pacxio), recognised by the record's
      `rolled`. The old advice that a fold-over's clearance is under 0.75t is retired (the slots are now wide
      enough). Different from pacxio: the tuck goes inside the front (pacxio wraps it outside), the dust flaps'
      corners are cut square (pacxio rounds them, r = min(15, H/4)), the lug slots are in the base set back for a
      web (pacxio cuts them on the crease). *Done (its other closures):* a new box word, *closure* (shown with a hinged
      lid over rolled side walls), picks pacxio's other mailers on the same tray, each a style and a catalogue variant
      of the mailer card, recognised by the record's `close`: the *inner-tuck mailer* (`mailer_tuck`: a tuck
      min(25, 0.55 of the inside height) deep, 2 in from the lid's ends, corners min(4, half of it), the lid's dust
      flaps min(25, half the inside height) with corners min(4, half of that)); the *front-lock mailer*
      (`mailer_front_lock`: the lid past the front by its board and 0.5, an apron min(20, 0.32 of the inside height)
      outside the front, two tabs off its foot 0.44 of the lid apart, a neck max(10, min(24, 0.1 of the lid)) wide and
      2t + 2.3 long, a head wider by t + 2.6, through rounded slots in the front t + 0.8 high and the neck + t + 1.6
      wide); the *tear-strip mailer* (`mailer_tear_seal`: the lid past the front by its board, a connecting flap
      min(12, 0.18 of the inside height), a 6 mm tear strip between two perforations of 3 mm cuts and 2 mm bridges, its
      half-round pull tab 10 past the lid's end, a 12 mm pad with an 8 mm adhesive strip on its back). The lid that
      closes past the front rests on it: the front a board lower (pacxio's `hf = hr − t`). pacxio's checks decide
      where these two fit (an inside 30 high for the lock, 35 for the seal, and the slots the front's least web under
      its top); where they no longer fit the lid tucks in, and the word does not offer them. Only the box's own hinged
      lid closes these ways (a lid grown in Workshop is offered the others). The roll-end cover's dust flaps now have
      pacxio's rounded corners (min(15, a quarter of the inside height)). Different from pacxio: all four also on card
      (pacxio makes them on corrugated only); the tear strip's perforations are not drawn in 3D; the adhesive strip
      is named *glue* on the cut plan;
   5. the ear-corner tray and lid (0422 parts), and the drawer's sleeve on it. *Done (the tray and lid):* a box with
      rolled side walls and a lid that lifts off has its cap rolled too (pacxio's `tray_lid`, FEFCO 0330, checked
      against pacxio's FEFCO table): as deep as the box (it reaches the table, pacxio's default; the lid's depth word
      stays plywood's and is not in the sentence there), its outline grown by its board and pacxio's fit, max(1, t)
      across, half on each side, and across its rolled walls by their liners and the pocket their ears lie in, so the
      liners clear the box by the fit; a half-round thumb notch at the middle of its front's and back's free edges,
      min(12, 0.4 of the lid's height less its board), at least 5. A box lower than pacxio's least wall height for the
      cap's ears (2t + 10 + 15·tan 15°) keeps a shallow cap, not rolled. The style `rolledTwoPiece` (*a two-piece box
      with rolled ends*), a variant of the lidded box's card, recognised by the record's `rolled` (now the box's and
      its cap's). The cut plan no longer counts the ears the rolls hold as glue joints (the roll-end mailer's too).
      Different from pacxio: the lid's lug slots are cut in its top set back for a web, as the base's (pacxio cuts them
      on the crease); no half-depth rolled lid (pacxio takes any lid height). *Done (the drawer):* a new drawer word,
      *front and back*, rolls the drawer's front and back (pacxio's `drawer`: its tray a 0422 tray rolled in the
      direction it pulls, the sides' ears held in the rolls, no glue in the drawer), on card and corrugated where the
      flutes allow it (not 4 mm), not with a finger notch in the front (it would cut through the roll; pacxio's notch
      is in the sleeve, as CutForge's is). The rolls are inside, so the sleeve is sized as before. The style
      `rolledDrawer` (*a drawer box with a rolled front and back*; pacxio's FEFCO 0509 is not checked, no code), a
      variant of the drawer box's card. A card's row now offers the structure's own entry beside a named style of it,
      the style's words taken off (it made the same design and dropped out: the rolled drawer's, the compartment box's,
      the sticky-note stand's, the scoop tray's and the uneven magazine file's rows offered nothing to go back to).
      *Done (the sleeve):* pacxio's play, `DRAWER_SLEEVE` (its `sleeve_clearance`, 1.0): a folded sleeve's inside is
      the drawer's outside and 1 across and over it, and across a board more where its glue flap lies inside a side
      (pacxio's glue tab; on card; on corrugated the sleeve closes with tabs and nothing lies inside). Before, the
      sleeve took the board's clearance (0.1 on card) twice across and the flap was not counted: on card the clear
      way across was 0.3 narrower than the drawer. A plywood sleeve keeps the board's clearance (pacxio makes no
      plywood drawer). Its thumb notch is pacxio's rule (`sleeveNotch`: min(12, a quarter of the face, 0.3 of the
      length), under 0.4 of the face and half the length, 5 at least; none where it would be smaller). Deviations: a
      notch at both open ends of the top face, as before (pacxio: the front's top, or top and bottom), so the drawer is
      pushed out from either end; no word for the play (pacxio's 0.5–3), nor for the notch;
   6. the crash-lock slotted container on corrugated (with `CRASH_LOCK_OFFERED`); *done:* the crash-lock bottom drawn
      as pacxio's `CrashBottom` (`crashDims`): each major flap 0.75 of the box's depth on card (pacxio's `autolock`), 0.8
      on corrugated (its `crashlock_rsc`), a tooth at full depth on the half away from the web, a 45° shoulder down to a
      step min(4, 0.32·(major − half)), then half the side deep to a 45° crease from the corner that folds a glue web
      back onto the side flap; the outer edge slanting in 0.2·depth − 2 (card) or at 5° (corrugated); the web 2 or 3 off
      the corner, cut along the crease 5 or 0.0447·depth + 1.4 deep; the side flaps half the side deep, slanting in 1
      in 3 or at 20° beside the web and at 45° at the other end. In 3D the majors fold across without their webs. The
      bottom is offered on corrugated too (pacxio's crash-lock slotted container), and the style `crashRsc` (*a
      shipping box with a bottom that locks itself*, a variant of the flapped boxes' card; FEFCO 0711 as pacxio's
      reference labels it, not checked) waits with the card one. Different from pacxio: deeper than wide, the majors
      move to the longer walls (pacxio asks L ≥ W); the cut by the corner is at least 1 deeper than the web's clearance
      (pacxio's formula leaves it shallower on corrugated boxes under about 36 deep, which splits the web); the side
      flaps stand clear of the walls' board at both ends; a box too small for pacxio's limits keeps milestone C3's
      half-depth flaps with a glue triangle;
   7. belly band, insert platform, card divider kit, counter display, flat cards. *Done (the belly band):* pacxio's
      `belly_band` is its sleeve, short along the tube; here the style `bellyBand` (*a belly band*, a variant of the
      sleeve's card, starting 25 long) is told apart by its sizes, not a word: a sleeve at most half as long along its
      tube as its smaller side (a style's `fits`, the record's `band`). The sleeve's new word *thumb notch* (pacxio's
      `pull`): a half-round in the middle of the front's top edge, or the front's and the back's, min(12, a quarter of
      the wall, 0.3 of the length). *Done (the insert platform):* pacxio's `insert_card` is the insert's new profile
      *as a platform on two legs* (the style `insertPlatform`, a variant of the inserts' card): the U liner the other
      way up, its legs folded down to stand on (the record's folds `-90,-90`), with *locating holes*, round or
      rectangular, in 1 to 8 columns and rows, evenly spaced and kept 3 from the creases and from one another
      (`INSERT`, `insertHoles`). pacxio's limits are the words' limits: at least 30 each way, legs no taller than half
      the smaller side, as many columns and rows as leave room for a 5 mm hole, holes no larger than fit (a round one
      both ways); a word that no longer fits is brought down when an earlier one changes. A word's clause can now
      depend on its value (`clause`): *with 3 × 2 rectangular holes, 27 × 17 mm* or *with 2 × 1 round holes, 30 mm
      across*. Different from pacxio: offered on corrugated too, as the other inserts are (pacxio's is for carton
      board only); legs from 10, the insert's own least (pacxio's from 5); no rounded corners on rectangular holes and
      no pitch of one's own (the holes spread evenly). *Done (the card divider kit):* pacxio's `divider` (two sets of
      strips crossing in half-height slots, one set slotted from the top, the other from the bottom) is the grid
      insert, now offered on card and on corrugated of any thickness as well as on plywood and 4 mm board. Its spaces
      were found uneven on the way (the strips across stood a board too far forward, the front row of spaces a board
      short) and are equal now. Different from pacxio: a slot is the board and the material's clearance wide (the
      clearance is calibrated on the cutter; pacxio's 0.3 is a die-cutting start value); the strips stand so the spaces
      between them are equal (pacxio centres its slots at equal divisions of the length, its end spaces half a board
      wider); up to the sentence's most spaces each way, each at least 5 (pacxio's 2 to 8 rows and columns, a bridge of
      at least 3 by each slot); no quantities of one strip to cut, as every strip is laid out. *Done (the counter
      display):* pacxio's `counter_display` is the box with no lid and rolled side walls, two new words and a new
      finger cut: *a header card*, the back carried up past the box (*with a header card 60 mm tall above the back*),
      folded over at its top and down its inner face to the base, locked there with tabs as the rolled sides are
      (`setHeaderCard`; the record's `header`), and *a scoop cut out of the front*, a trapezoid 0.35 of the front deep
      with 45° sides, 0.6 of the front wide at the bottom but 10 clear beside each slope, at least 20 wide and leaving
      15 of wall under it (`frontScoop`). The style `counterDisplay` (its own card) starts 120 × 80 × 50 with a 60 mm
      header. The side walls' rims stop where their liners do at the back, clear of the header and its liner
      (`linerRect`'s `r0`, `r1`: an end where the neighbouring wall stands up past the rim); a plain rolled tray keeps
      them the whole length. On the way: a fold-over's foot-flap notch is now taken from the piece, not left a hole,
      so a wall cut as its own piece (the header's back on card) keeps it inside its outline. Different from pacxio:
      no 60 mm least length, depth and height (the box's own limits); the header from 20 to three times the inside
      depth (pacxio's 20 to three times the depth, by default the depth) or what fits on one sheet, folded over down to
      the base; the side rims the rolled tray's (pacxio's 3t + 0.5, an ear held in each); not on 4 mm corrugated (the
      header's fold-over runs across the flutes), and on thin corrugated a header that would split the net is refused,
      so its limit there is lower; on card, where the back is cut as its own piece, it is glued to its sides with a
      flap. *Done (the flat cards):* pacxio's `card` and `header_card` are a new structure, *a flat card* (its own
      card, *Flat card or tag*), of card only: one board with *rounded corners* (true arcs, at most half its smaller
      side) and *a hang hole*, a 6 mm round hole or a euro slot 10 below its top, kept with 3 mm round it inside the
      card (`flatCardHole`, the hanger carton's `HANGER` and `hangHole`). Its word *fold*, *folded over at its top, two
      layers*, is the header card (the style `headerCard`, a variant of the card, starting 100 × 50 with a euro slot):
      the back half grown off the front's top edge and folded flat onto it, its outer two corners rounded, the hole
      through both halves by the fold, the back's turned over so they meet. A lone board of card records as a tag
      (the record's `tag`), so a card made by hand is recognised as the flat card, not as an envelope with no flaps;
      the header card is a strip of two folded flat (`+180`). On the way: a fold at a small angle lays its boards
      far apart in the net (their mid-planes meet t / tan(angle) out: 7 mm a half at 4°), so the header card folds
      exactly flat; the presentation folder's pockets, grown at 3°, come out about 9.5 mm taller than asked, left for
      a fix of their own. Different from pacxio: the height is the card's as it stands (a header card's, one half;
      pacxio's is the flat sheet's); the hole's sizes and place are the hanger carton's (pacxio's are parameters), a
      euro slot narrowed to fit a narrow card and not offered where its straight part would go; no outline from an
      SVG (the Shapes tool draws one);
4. **Fold checks** in the export check, with fix sentences: an end that does not close, a flap past the box, a slot
   nothing goes into, a hole a flap covers, a flap through another. *Done (`src/model/foldChecks.ts`):* every glue
   flap folded flat onto the board it is glued to is checked against that board: a cut shape it lies over
   (`val.flapCovers`, on the shape: *Once folded, the glue flap from the back wall lies over a hole in the left
   wall*), a reach past the board's outline (`val.flapPast`, with how far), and another glue flap on the same board
   in the same layer (`val.flapsCollide`). A reach is named past 1 mm and the board's thickness (its edge hides as
   much); two flaps when they share a fifth of the smaller one, more than 2 mm and two boards' thickness wide (flaps
   meeting at a corner, as a mailer's or a folded shape's, overlap there by up to 2.6 mm and a sixth of a flap, and
   stack); a touch of under 1 mm² is none. *Fix* narrows the flaps a millimetre at a time until the problem is gone (a flap
   past its board straight to what fits), never below the narrowest glue flap (`JOINT.least`, 3 mm), and is undone
   when it cannot. No style at two sizes in four materials, nor any template, makes one; the check found one in the
   card stand: neighbouring supports, 5.5 mm apart, had 10 mm flaps lying on each other, now no wider than the room
   between them (the card's thickness and 3); at 30° the front supports' flaps, folded down into the sharp corner at
   each side wall's foot, poked 1.8 mm out under it and the next support's lay on them: a flap glued along a board's
   face now folds the other way when only that way keeps it on the board (`src/model/seams.ts`), and the stand's
   side walls stand tall enough for a flap folded up at 15°; and in a low corrugated mailer (60×40×20 in 1.6 mm): the three flaps
   glued to each side (the front's, the back's, the lid's) laid half of each on the next, now each at most a third
   of the edge it is glued along, so they meet in mitres. Different from the plan: no check of an end that does not close, nor
   of a slot nothing goes into: ends and slots are built by their joints, closed and with their tabs, and nothing a
   student changes opens one (a joint that no longer meets is `val.broken`).
   *Then the flaps that come in as the box closes* (`closingFlaps`, `src/model/foldChecks.ts`; `src/model/flapRoom.ts`):
   dust flaps under a lid, a mailer's ears inside its side walls, a lid's tuck inside the front wall, a carton's end
   flaps. Each is checked as a glue flap is: over a hole in the board it lies on (`val.dustCovers`), past that board
   (`val.dustPast`; not a tuck, whose pull tab may reach past on purpose) and running into another in the same plane
   (`val.dustCollide`); these name what to do and have no *Fix* (the flap's size is the style's). And against the
   dividers: a divider's outline, sampled every half millimetre on both faces and its middle, in a flap's slab or
   through it (taller than the box) where the flap's outline is, is named on the divider with the board the flap
   comes from (`val.flapHitsDivider`); *Fix* makes the divider just lower (half a millimetre under the flap). A flap
   along its way down (a tuck inside the wall it ends at) is cleared by ending the divider under the flap's lowest
   point, as a lower divider keeps its foot where it is; where that would leave under 5 mm (a carton's bottom tuck
   comes up inside the front wall from the floor; a roll-end mailer's front tuck lines the whole wall) it is
   `val.flapHitsDividerEnd`, with no *Fix*: move it, or end it short. The flaps closing the floor it stands on are
   under it by design and not counted. Preemptive, so the check rarely has to speak: the Divider tool, and + Divider
   between two walls, start a divider under those flaps along its line (`flapCeiling`; what the ghost shows is what is
   made), and a pasted divider, or one carried to another packaging style, settles under them
   (`src/model/settleDivider.ts`). No style at two sizes in four materials, nor any template, makes one; a divider
   drawn across any style's box makes none except where it cannot clear (the tuck-end cartons and the roll-end mailer,
   front to back). A divider drawn through a hexagonal box's corners lays its glue flap on the corner's (named, as
   before, with *Fix*).
   Two corrections after the first run of the whole suite: a closing flap behind a window (`val.dustCovers`) is a note,
   not something that stops the cut (it shows through the window, but nothing holds it there and the box still cuts
   and closes; pacxio does not check it either), and the window carton's window is centred in what its front shows
   below the lid's tuck. A carton's top and bottom end flaps are no longer compared with each other: both are in the
   base's coordinates, each flap a layer of its own, so on a 20 mm carton of 4 mm board the two stacks met on paper,
   and the size search, which takes its smallest size as good, gave every slotted carton on corr-4 20 mm tall.
5. **What each style is good for**, as data on the style: reclosable, no glue or tape, pieces, locking bottom, double
   walls, hang hole, window, stacks, flat-packs. Strength is said in words of the structure (double walls, a locking
   bottom, corner locks); no load figure is claimed (pacxio computes none either). *Done, measured rather than
   listed:* `traitsOf` (`src/templates/dielines.ts`) reads them off any design, a style's or one made by hand, from
   its record and its joints: closes again (a tuck, a hinged or lift-off lid not torn open, a drawer), no glue (no
   glue joint and no glued end), a locking bottom (snap or crash), double walls (rolled, or any double fold),
   corners that lock, hangs, a window, folds flat (folded board, a tube or nothing glued), a tear strip. Pieces are
   counted, not tagged. Different from the plan: no data on the style (it would drift from what the style builds), and
   no *stacks* (nothing in the record says so).

## 4. Part B: *Known dielines that fit* (the owner's feature)

1. **Read the box.** `recordOf(d)` and the box's envelope: inside width, depth and height, footprint (rectangle
   first), the opening (open top, a lid that lifts off, hinged, closed), the material. Walls grown one by one are read as
   one box first (`adoptTray`, `OWNER_REVIEW_PLAN.md` N1), so a box joined board by board is recognised.
2. **Candidates.** Every style whose record keeps that envelope and opening, in the design's material
   (`styleListed`): an open box can become a glued tray, a locking tray or an open-top slotted box; a closed box a
   tuck carton, a slotted container, a roll-end mailer, a tray and lid. Each is built on a copy at the design's inside
   sizes, so the 3D box keeps its size (±0.1 mm), and checked clean.
3. **Advantages, measured.** Against the current design: pieces, joints by kind (glue, tabs, none), board area and
   sheets for the class, cut length, folded-flat size, plus the style's tags (reclosable, no glue, locking bottom,
   double walls, hang hole). One line each: *No glue · 18% less board · closes again*.
4. **Offer, never apply by itself.** A badge on the box's card (*Fits 3 known dielines*) opens the list, ranked by what
   the student asked for or else by board, then joints; each has a small preview, **Preview** (a ghost on the stage) and
   **Use this dieline** (one undo step). The student's holes, text and drawings move with their wall (front, back,
   sides, base, lid) at the same place from its centre; anything that cannot move is named before the swap.
5. **Plywood** has its own candidates from the board presets (finger box, sliding lid, two-piece); the same list.

*Done (the offer):* `src/templates/dielines.ts` and the box's card (`src/ui/DielineOffer.tsx`). A design is read as a
box (`readBox`: its main tray with four walls on a rectangle, a tube only with a bottom, its inside sizes and whether
it closes); every shown box, tray, carton and drawer style that makes its material is built at those inside sizes
(its own words on its structure's defaults, each word it sets shown and allowed there: `chooseStyle` resolves every
word with a build each, eight seconds a material), and kept where it keeps the sizes (±0.1 mm), the opening, a
rectangle, and checks clean; builds are cached by style, material and sizes. Each is measured one of each piece:
pieces, sheets, board (outer areas), cut length, glued joints and tab joints, and its traits. It is offered where it
keeps every trait the design has (a box that closes again is offered nothing that does not), names at least one
advantage (fewer pieces, no glue or less, fewer joints, 5% less board, fewer sheets, 10% less cutting, a trait the
design lacks), and its advantages at least make up for its drawbacks, the same measures the other way round, each
counting one and the cut a half: a box made by hand is lean on board, so a carton round it costs more board and more
cutting, and is offered for what it does. One per kind of box (one record) and one per line (a reverse and a straight
tuck read the same); best first by advantages less drawbacks, then board, then joints. On the base's card, once the
design has been still for 0.6 s, the styles are built 40 ms at a time in the background; a badge says *3 known packaging
styles fit*, and opens the list: a picture, the advantages (*No glue · Corners that lock · Folds flat*), the
drawbacks (*But: 8% more board · 35% more cutting*), what would not come along, and *Use this style*: the design is
built afresh at the style's words, keeps its name, sheet settings, mission and quantities, stands where the old base
stood (its middle and turn), and the student's shapes move to the same wall (base, the wall on each base edge, lid) at
the same place from its middle; one undo step brings the box back. At 120 × 80 × 50 a card tray made by hand is
offered the four-corner locking tray (no glue); a card box with a lid that lifts off, the hinged tray (a piece fewer)
and the cartons with a locking bottom; corrugated, styles with fewer joints; plywood with a lid that lifts off, the
hinged tray (a piece fewer, 8% less board); a plywood tray, nothing. Different from the plan: ranked by advantages
less drawbacks, not by what the student asked for (nothing asks yet); no folded-flat size (the trait instead);
plywood's candidates are the box styles that make plywood (the hinged tray, tray and lid, closed box, pin hinge,
brim lid, drawer, two-piece), not the board presets. Not yet: **Preview** (a ghost on the stage); walls joined board
by board are not read as one box until they are a tray (`adoptTray`, N1). *Done since (dividers):* a box's dividers
come along: each is drawn again on the new base, the same line from the base's middle, as tall (no taller than the
inside), the same side and material, the student's shapes on it at the same place from its middle, and the joint
chosen for dividers with them. Candidates are built and measured with the dividers in them, so a style with no room
for them is not offered, and pieces, board and cut compare like with like. A box with no base of its own (a tube
carton) names the dividers it cannot take as left behind, as *Divider 1*, not by a bare number.

### The stage's look, after pacxio's 3D preview (`src/views/stageLook.tsx`)

pacxio's preview reads as light and see-through without being transparent: pastel colours by part, a soft daylight
that wraps round the faces, a board a little darker near the floor, a soft shadow on the floor and no hard light. Its
legacy viewer (`viewer3d-legacy.js`), which most structures use, was read for the numbers; the 3D view and the start
screen's picture now have:

- **Light:** a hemisphere of pacxio's sky (0.64, 0.66, 0.70) over its warm ground bounce (0.36, 0.33, 0.29), a warm key
  light from the front left (−360, 650, 380), part of its wrap as light from everywhere, and a faint cool fill from the
  back right. Neutral tone mapping (exposure 1.04) instead of ACES, which turned white card grey; Rich quality's
  background is worked back through it as before.
- **Near the floor:** each board's material is 78 % as bright at the floor, full again over a fifth of the height (at
  most 30 mm), with 10 % over the whole height (`groundShaded`), as pacxio's shader.
- **Floor shadow:** the solid parts drawn from below into a small picture, darker the nearer the floor, blurred a little
  for the line where they touch (3 % of the size) and a lot, a quarter the size, for a wide shade (10 %) that falls 4 %
  away from the key light; strength 0.42 and 0.26, at most 0.6, as pacxio's. Drawn again only when something moved.
  The floor grid keeps no depth, so the shadow just over it does not flicker through its lines. It replaces drei's
  contact shadow that was drawn away from the boxes (BUGFIX_PLAN U2); `stageLook.spec.ts` checks it lies on every side.
- **Colours:** card by its part (`partRoles`, `stageColors`): the base a soft green, a lid blue, a divider mint, the rest
  the card's warm white; its flaps: a glue flap lavender, a dust flap pale yellow, a tuck or lip peach (pacxio's
  `ROLE_RGB`). Corrugated and plywood keep their own colours. The cut plan keeps the material tints.
- **Stage:** a warm paper-white floor (#f5f5f3) with a lighter grid, and softer outlines (40 %).

Not taken: pacxio's narrower lens (30°) and three-quarter default view, which would move every e2e spec's clicks.

## 5. Tests

- Part A: per style, unit tests of the sizes against pacxio's formulas at 2 sizes and 2 materials, a clean check,
  and the code; the golden SVGs updated once, reviewed. e2e: each new style from the start screen in English and
  Hebrew.
- Part B: a hand-built tray and a box joined board by board (card 0.5 mm, corrugated 3 mm, plywood 3 mm) at
  120 × 80 × 50 and 80 × 60 × 150: the candidates include at least one with fewer joints or less board; using one keeps
  the inside sizes (±0.1 mm), the details on their walls, and one undo step brings the design back exactly.
