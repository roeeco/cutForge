# Engine work for P4–P7 and the gaps P1–P3 left, safe for today's presets

11 December 2026. **A proposal for the owner to approve. Nothing here is built.** It follows PLYWOOD_PRESETS_PLAN.md and the owner's choices of the same day:
- pin hinges for flat lids;
- these engine changes may only *add* ways to customise, may improve presets structurally, and must not change what any preset does today;
- the **tabbed living hinge** (tabs that fix a bend to the base or top midway along a curved wall) is the kind of structural improvement wanted (§3).

## 1. The rule every change follows

| # | Rule | How it is checked |
|---|---|---|
| R1 | A new engine ability comes in as a word or option whose **default builds exactly what is built today**. | The fingerprint sweep (§2): every fingerprint unchanged. |
| R2 | Making an ability a preset's **default** is a separate step, named in its own commit, only after a test cut and the owner's OK. | The commit names the presets and why their fingerprints moved. |
| R3 | A change that only turns a **refusal into a build** (a size the engine says no to today) may land without R2. Nothing that builds today may build differently. | The sweep shows only "refused → clean", never "clean → different". |
| R4 | Template, style and variant ids never change. A rebuilt preset keeps its old design as a kind. | `records.test.ts`, `plyList.test.ts`, saved-design fixtures. |
| R5 | Shared geometry gets a **new branch** beside the old one, not a rewrite of it. The old branch keeps its code path. | Unit tests on both branches. |

## 2. E0: a fingerprint of every preset (before any engine change)

Today only a few designs have byte-for-byte golden exports (`tests/golden`). That is too few to catch a change to a shared function such as `crossFit`, `slitStrip` or `addFlexStrip`.

**Build:** `tests/fingerprints.test.ts`, which writes and checks `tests/fingerprints/<material>.json`. It runs every template × material pair the app offers (filtered by `makes()`; unoffered pairs give false alarms), at its defaults and at every listed style.

Per design, it records:
- each board's outline and cuts, rounded to 0.01 mm and hashed;
- the joints, counted by kind;
- the `validate()` issue keys;
- the number of sheets;
- the record (`recordOf`).

**Run:** in its own vitest project, split by material, so the main suite does not slow down. It is run before and after every step below. `UPDATE_FINGERPRINTS=1` rewrites it, only together with an R2 or R3 commit.

**Cost:** small. **Blocks:** everything below.

## 3. T: the tabbed living hinge (shared, before P4–P6)

**Today.** A living-hinge bend joins only at its ends:
- In a rounded box, the band is held by the walls before and after it. Nothing holds the curve itself to the base or the top, so the curve can bow, flatten or lift. This is what makes bent walls "just cover space".
- It is the same for the flex-door's and roll-top's corners, and the box's arched lid (milestone 71).

**Change.** A bend may carry **tabs midway along its curve** that fix it to the board under it (base) and, where there is one, the board over it (rim ring or lid plate). Each fixing point is one of:

| Fixing point | How it joins | Needs | Fits |
|---|---|---|---|
| **Through-slot** | The base's edge grows a tab at the curve's middle. It passes through a slot cut in the band just above the band's bottom edge. | Nothing else: the base keeps today's place inside the walls. | every bend today, with no change to the box's size |
| **Seated** | The band's bottom edge grows a tab that goes down into a slot in a base reaching under it. | An overhanging base (`overhang: plate`, extended to rounded outlines, §4) | boxes whose base shows round the outside |

**Rules:**
- The slit pattern stops round each tab or slot: an uncut patch of at least 2t round it. This is the same *keep-out* mechanism as the window in a bent wall (P5, 5b): `slitStrip` and `bandPattern` take a list of areas to leave uncut, empty by default.
- One fixing point sits at the middle of each bend. A bend over 120° gets two, at its thirds. The engine refuses a bend too short to leave the hinge room either side, with a reason; it does not cut a weak one.
- Top fixings use the same two joints, upside down, into a rim ring (4c) or a flat lid plate.
- The assembly step: bend the band, then drop the base tab through, or press the band onto the seat.

**Word.** `bendTabs`: *none*, *base*, *base and top*, on every template with a bend. Default *none* (R1).

**Presets it can improve (each an R2 decision after the test cut):**

| Preset | Bend today | Fixing it can take |
|---|---|---|
| Box, *rounded* and *round* shapes; round-box style | band at each corner, or one round strip | through-slot at the base; top too if a rim ring or lid plate is added |
| Rounded polygon, rounded trapezoid, U, heart boxes | bands at the corners | through-slot at the base |
| Flex-door (both kinds), roll-top, bread box | four corners round two side plates | through-slot into the **side plates** at each corner's middle (the plates are the "base" of a wrapped strip) |
| Box's arched lid (milestone 71) | two bands over end walls cut to the arch | through-slot into the end walls at each band's middle |
| New: Bent-wall card, tissue box, flexible arched lid, arched chest | — | seated or through-slot, from the start |

**Test cut (part of the one sheet, §10):**
- a 100 mm round box with through-slots, and one with a seated band;
- a flex-door corner at R = 15 mm with one through-slot.

Pass if the tab goes in without cracking a slit row and the curve keeps its radius when pressed.

**Cost:** medium. This is the base for 4b, 4c, 5a, 5d and 6a, so it is built once, here.

## 4. P4: the bent-wall box

**Today.**
- A box's walls stand only on the straight edges of its base.
- Each rounded corner is a band (`wings.ts`), carried by the wall before it. The band is joined to the next wall by a fold (one strip), a key or a plain butt. A strip all the way round is keyed shut at one corner.
- The box's *rounded* shape picks the tightest radius that bends (`roundedMin`). At its default size on 3 mm plywood, that radius is refused.

**Presets that share this code:**
- the box structure's *rounded* and *round* shapes, and the round-box style;
- the rounded polygon, rounded trapezoid, heart and U boxes;
- the arched lid, through `bands.ts`.

| Step | Engine change | Default (R1) | Changes for today's presets |
|---|---|---|---|
| **4a** Radius word | `radius` on the box when its shape is *rounded*: *auto* or a number of mm, never below `roundedMin`. *Auto* stays today's choice; where that is refused, it tries the next radius up that builds clean. | *auto* | Only sizes refused today now build (R3). |
| **4b** Bends held to the base | §3's tabbed living hinge on the bent-wall box, plus the overhanging base (`overhang: plate`) extended from rectangles and polygons to rounded outlines, for the *seated* joint. | *none* | None. |
| **4c** Rim ring | A ring board on the walls' top: the outline offset by the board's thickness and a web. It is held by §3's top fixings on the bends and by tabs on the straight walls. Word `topRing`: *none* or *ring*. (The existing word `rim` belongs to the cap, so it is not reused.) | *none* | None. |
| **4d** Wall in strips | (i) A strip too long for the sheet is keyed at the fewest corners that make each piece fit. Today such a box is refused. (ii) Word `seam`: *corner* (today's) or *flat run*. *Flat run* puts the key in the middle of a straight wall, reusing E9's key split (`keySplit.ts`). | *corner* | Only boxes refused today change (R3). |
| **4e** Oval-ended shape | An outline the engine already has, given a word (*oval*) and a kind on the Bent-wall card. | — | None (a new kind). |

**Cost:** medium (most of it is in §3).

## 5. P5: the wrapped box (Flex-door box's card)

**Today.**
- A flex-door box is a closed path (`FlexPath` in `tambour.ts`) of four equal corners round two side plates, split on top into doors.
- Every leg must be longer than zero, so the height must be at least 2R + 10.
- The plates are held by tabs in the wall's straight boards; a latch tab holds each door.

**Presets that share this code:** flex-door (two doors, one door), and the roll-top and bread box, through `addFlexStrip` and `slitStrip`.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **5a** Half-round ends | A leg of zero length: two corners meet in one 180° band. This allows height = 2R, the tissue box. §3's fixings hold the band at its middle, where a 180° band most needs it. | — | None. Paths whose legs are all longer than zero take the old code (R5). |
| **5b** A window in a bent wall | The slit rows skip a keep-out area (the window plus a web). This uses §3's keep-out list. | no window | None. |
| **5c** Opening underneath | The flex-door layout's split goes on the bottom leg instead of the top. Word `opening`: *top* or *bottom*. | *top* | None. |
| **5d** Arched lid | An **open** path: up the back from the base, over two corners, down the front as a flap that ends free. Back, hinge and flap are one strip, tabbed into shaped side plates (§3 through-slots at the corners). A box sits below. The catch is a peg through slots in the flap and the front wall; it is the one new board. | — | None. A new kind. The box's own arched lid is untouched unless the owner takes §3 for it. |

**Cost:** medium.

## 6. P6: Treasure chest and Flip-top box

**Today.**
- The **Chest** is a box on **pin hinges** with a crown built on its flat lid: two half-polygon ends and slats, 19 boards (`boardHinges.ts`).
- The **integrated hinge** (`chestHinge.ts`) turns a *lid tray* of uniform height, rectangular, standing on the walls. Knuckles sit at the side walls' back top corners, with discs.

**Presets that share this code:** the Chest structure, and the chest-hinge style on the box.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **6a** Shaped lid tray | The integrated hinge's lid tray takes side walls of any outline above a level back corner. Arched ends with slats (as the crown's) close it, or a bent top fixed by §3. `chestTurning` checks the new outline against the knuckle. | rectangle | None. |
| **6b** Sloped split | The box's and lid's side walls split along one line from a low front to a high back, keeping a level run at the back corner for the knuckle. A tongue on the lid's front goes into a notch in the box's front. Words `splitFront` and `splitBack`; equal values give today's lid. | equal | None. |
| **6c** Hasp on a chest | The padlock hasps of milestone 82, today on flat lids only, extended to a lid tray's front wall. This replaces the lug hasp (lugs are not adopted). | 0 hasps | None. |
| **6d** Treasure chest | The Chest card gets a new kind, *arched chest*: an arched lid on the chosen hinge, with a lock on or off. Today's crown chest stays as a kind, with the same id and words (R4). | crown chest stays first | None until the owner moves the default (R2). |
| **6e** Flip-top box | A new card from 6b, with a plate insert and a hole of a chosen diameter (as the pen holder's plate). | — | None. |

**Cost:** medium.

## 7. P7: half-slots between an upright and a level board (Fin lantern)

**Today.** Two boards cross in half-laps only when they slot along the **same direction**: `crossFit` in `seams.ts` requires `A.frame.v ∥ B.frame.v`, which means upright strips crossing upright strips. An upright fin through a level ring is reported as a collision.

**Presets that share this code** (every crossing in the app):
- grid insert, bin rack, sieve stack, honeycomb rack;
- crossing dividers;
- the new slotted box, planter crate and wavy planter;
- the waffle sculptures.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **7a** Crossing at any pair of planes | A **second branch** in `crossFit`, taken only when the v axes are not parallel and the planes cross inside both outlines. The slot runs along the planes' line of crossing. Each board is slotted half way, from the edge that line leaves nearest. The slot is t / sin(angle) wide. The parallel branch is untouched (R5). | — | None. Every crossing today takes the old branch, and the fingerprints prove it. |
| **7b** Assembly check | A pair whose two slots cannot slide together (both open the same way, or blocked by a third board) is reported with a reason, not cut. | — | None. |
| **7c** Fin lantern | A new card: *n* fins standing round a ring top and bottom, with a twist (crossings below 90°). For an LED candle only: the card and the cut note say so. | — | None. |

**Cost:** medium. 7a is the riskiest change here, because every crossing uses that code. That is why it sits behind its own branch and the full sweep.

## 8. G: what P1–P3 left out

P1–P3 shipped the new order, *Keepsake*, *Gift box* and *Bottle box* on pins, the slotted box, the planter crate, the wavy planter and the basket. The following were in PLYWOOD_PRESETS_PLAN.md and were not built, because each needs engine work:

| # | Left out | Plan § | Engine change | Default (R1) | Presets it touches |
|---|---|---|---|---|---|
| **G1** | **Two lids**: a lid at each end, meeting in the middle over a divider | 3.1 | Pin hinges on two opposite edges. Today `pinLayout` serves one back edge. Each lid gets its own knuckles and pin; a divider stands under the meeting line. Word `lids`: *1* or *2*. | *1* | The box on pins: unchanged at *1*. |
| **G2** | **Slotted corners** as a corner choice of the box (today only the slotted box has them, as its own structure) | 3.1 | Word `corners`: *fingers* or *slotted*. *Slotted* builds the walls as the slotted box does (extended, crossing in half-laps), keeping the box's lid, window, handles and feet. Choices that cannot sit on a slotted corner (the cap's rim, stacking tongues) are refused with a reason. | *fingers* | Every plywood box: unchanged at *fingers*. *Keepsake* gets it after the test cut (R2), as its source has. |
| **G3** | **Gift box**'s chamfered base and engraved lid | 3.1 | (i) The overhanging base gets a corner word: *square*, *round*, *chamfer*. (ii) The lid plate takes the engraving the frame and desk sign already offer (milestone 182). | *square*; no engraving | Every box with `overhang: plate`: unchanged at *square*. |
| **G4** | **Bottle box**'s raised base on feet, and a cut pattern in the front | 3.1 | (i) Word `feet`: *none* or *corner feet*. This reuses milestone 177's feet without the stacking tongues. (ii) `window` gets a *pattern* option: a field of small cuts, kept 2t from the joints. | *none*; window unchanged | Boxes with a window or feet: unchanged at the defaults. *Bottle box* moves to *pattern* only by R2. |
| **G5** | **Stacking crates**: three fronts (hand slot, slats, scooped) and rounded step feet | 3.4 | On the stacking bin: word `front` (*plain*, *hand slot*, *slats*, *scooped*) and word `footShape` (*trapezoid*, today's, or *steps*). | *plain*, *trapezoid* | Stacking bin and sieve stack: unchanged. |
| **G6** | **Framed** sliding lid: the top a frame, the lid sliding under it on two glued strips | 3.5 | A new kind on the sliding-lid card: a frame board on the walls and two runner strips inside, with the lid between. Today's slot-railed lid stays the card's first kind. | today's lid | None (a new kind). |
| **G7** | The **lug-and-ear hinge** itself | 2 | **Not proposed.** The owner chose pins. Its lid fit and tail stop are covered by the pin hinge; its only other use, the chest's hasp, goes to 6c. | — | — |
| **G8** | **Shared cut lines** between neighbouring boards | 5 | **Not proposed now.** It changes how sheets are packed for every preset. It needs its own plan and a fingerprint of the sheets, not just the boards. | — | — |

**Cost:** G1 medium; G2 medium; G3, G4, G5, G6 small each.

## 9. Order, cost and what each waits for

| Step | Waits for | Cost |
|---|---|---|
| E0 fingerprints | — | small |
| G3, G5, G6 | E0 | small |
| 4a radius, 4d(i) auto strips, 4e oval | E0 | small |
| 7a, 7b, 7c | E0 | medium |
| G1 two lids, G2 slotted corners, G4 | E0 | medium |
| **T** tabbed living hinge | E0 | medium |
| 4b, 4c, 4d(ii) | T | medium |
| 5a, 5b, 5c, 5d | E0 (5a and 5d use T) | medium |
| 6a, 6b, 6c, 6d, 6e | E0 (6a's bent top uses T) | medium |
| R2 defaults: tabs on today's bent presets, arched chest first, slotted keepsake, patterned bottle box | test cut, owner's OK | small each |
| P8 *rustic* grain (already begun) | E0 | small |

## 10. One test-cut sheet

The app itself draws one 3 mm sheet once T, 4c, 4d(ii), 5a, 5b, 5d, 6b, 6c, G1, G2 and 7a build. The owner cuts once. On it:

| Part | From | Passes if |
|---|---|---|
| 100 mm round box: through-slots; a second with a seated band and a rim ring | T, 4b, 4c | the tab goes in without cracking a slit row; the curve keeps its radius when pressed |
| A flex-door corner at R = 15 mm with one through-slot | T | as above |
| A straight wall keyed in its middle | 4d(ii) | the key holds |
| A 180° band at R = 25 mm, and a window with a 2t web | 5a, 5b | no crack at the window's corners |
| The peg catch | 5d | holds the flap shut and comes out by hand |
| A sloped split, and a hasp through a lid tray's front | 6b, 6c | the tongue seats; the hasp turns |
| Two pinned lids meeting over a divider; a slotted corner | G1, G2 | both lids open past 100°; the corner is square |
| A fin through a ring at 90° and at 60° | 7a | both slide home |

## 11. For the owner to decide

| # | Question | Recommended |
|---|---|---|
| 1 | Approve E0 and rules R1–R5 as the gate for all engine work? | Yes |
| 2 | The tabbed living hinge (§3), with both joints (*through-slot*, needing no change to the base; *seated*, on an overhanging base)? | Yes. Build it before P4, because P4–P6 use it. |
| 3 | After the test cut, make the tabbed living hinge the default on today's bent presets (rounded boxes, flex-door, roll-top, arched lid)? | Decide after the cut, preset by preset |
| 4 | The Treasure chest's hinge: **pins** (your flat-lid default; its lid comes off; it has a real stop) or the **integrated hinge** (nothing bought; the original plan)? | Pins, with the integrated hinge offered as a switch, as on the box |
| 5 | May sizes refused today start building (R3: the rounded radius's *auto*, strips keyed to fit the sheet)? | Yes |
| 6 | Keep today's crown chest as a kind when the arched chest arrives? | Yes; the arched chest goes first only after the cut |
| 7 | Drop the lug-and-ear hinge (G7) and leave shared cut lines (G8) for later? | Yes |
| 8 | Order: E0, then the small G steps, 4a/4d(i)/4e and 7, then T, while the test sheet waits for the rest? | Yes |

## 12. Status (12 December 2026)

**Built**, in the approved order, each behind a word whose default builds as before (fingerprints changed by additions only, except 4a's two sizes refused before that now build, R3):

| Step | What it gives |
|---|---|
| E0 | Fingerprints of every preset on every material (`tests/fingerprints`) |
| G3 | Base plate corners *square / round / chamfer*; an engraved field on a box's lid |
| G5 | Stacking bin fronts *slope / hand slot / scoop / slats*; rounded step feet (`feet`) |
| G6 | Sliding-lid box with a framed top (`slideTop`) |
| 4a | Bend radius word (`bendRadius`: *auto* or 10–50 mm) |
| 4d(i) | A round box too long for the sheet is keyed in two strips |
| 4e | Oval box (a style on the round box card) |
| 7a, 7b | Boards crossing at any angle in half-slots (`crossAny`), with the reason when they cannot |
| 7c | **Fin lantern** (new plywood card, LED candle only) |
| G1 | Two lids on pins meeting over a divider (`lids`) |
| G2 | Slotted corners on the box and tray (`wallJoin`) |
| G4 | Corner feet without tongues (`boxFeet`); a window's *pattern* of small holes |
| T (base) | Tabbed living hinge at the base (`bendTabs: base`) on the box's *rounded* and *round* shapes and on the rounded polygon, rounded trapezoid and heart boxes |

**T as built, against §3.** The base's edge is flush with the band's bottom, so the *through-slot* is a notch up from the band's bottom edge, and the base's tab carries a head outside the band (it keeps the curve from bowing out). *Base and top* waits for a board to fix into at the top (4c's rim ring). T is not yet on the flex-door, roll-top, bread box or the arched lid: they are bands of their own (`slitStrip`, `bands.ts`), not a tray's corners.

**Built since (same rules):**

| Step | What it gives |
|---|---|
| 4b | Bends *seated* in a base plate (`bendTabs: seated`, with `overhang: plate`, now offered on rounded outlines) |
| 4c | Rim ring on a rounded box's walls (`topRing`); the bends' tabs then go up into it too |
| 4d(ii) | A rounded box's strip keyed mid-wall (`seamRun`: *corner* / *mid-wall*) |
| 5a | Half-round ends on the flex-door box (`flexEnds`): the tissue-box shape, radius half the height |
| 5b | A circle or rectangle window in a round box's bend, where it faces front (`window` on shape *round*) |
| 5c | Flex-door box doors underneath (`opening`) |
| 5d | **Arched lid box** (new card `archLid`): back, arched top and flap in one strip, a peg catch |
| 6b | Sloped split of box and integrated-hinge lid (`splitDrop`: *level* / falling 10, 20 or 30 mm to the front), a tongue on the lid's front in a notch in the box's |
| 6c | Padlock hasps on an integrated-hinge lid (`chestHasp`: 0, 1 or 2) |
| 6d | **Arched chest**: an arched crown on the pin-hinged chest (`crown`: *polygon* / *arch*), a kind on the Chest card |
| 6e | **Flip-top box** (new card `flipTop`): the integrated hinge on the sloped split, a plate with a hole half way up |

**6b as built.** One word, the drop at the front, in place of §6's `splitFront` and `splitBack`: the line is level behind the knuckles (their clearance and a joint's room) and falls straight to the front. The lid's front grows down only between its side walls, which own the corners there.

**6c as built.** The lid's walls stand flush on the box's, so no tongue can grow up from the box's front through the lid as milestone 82's does on a flat lid. Each hasp is a board standing on the box's base behind the front wall, tabbed into the base, up through a slot in the lid's top, with the padlock's hole above it. The lid's top and front wall move back a little as the lid opens. The board stands that far behind the front wall, and the slot is that much longer forward; both distances come from turning the lid in steps. The boards are refused where a divider stands.

**6d as built.** On the pin-hinged chest (`chest` card), not the integrated hinge: two arched end plates and the strip over them. The arched chest's lock is not built.

**Also fixed:** the boards of a lid with a tray of its own (the integrated hinge's lid) took the box's own names (`base`, `wall-e0`...) in `nameAll`, so ids collided. They are now `lidbase`, `lidwall-eN`, as `nameRoles` already names them.

**Dropped:** P8 (the owner, 11 December 2026).

**Left to build:**

| Step | Presets it gives or changes |
|---|---|
| T on other bends | Flex-door (both kinds), roll-top, bread box (tabs into the side plates); the box's arched lid (tabs into the end walls) |
| 6a | Shaped lid tray on the integrated hinge. Not built: the lid is a tray, and a tray's base is its flat top; arched sides take a top that is not a tray's base (slats or a bent strip), so the lid needs a structure of its own, not an option on the tray |
| 6d's lock | A hasp on the arched chest's front |

**R2, switched by the owner (12 December 2026):**

| Preset | Now |
|---|---|
| *Keepsake* | Slotted corners (`wallJoin: slotted`). Slotted corners now sit on an overhanging base plate: the plate reaches past the walls' ends by its overhang. |
| *Gift box* | On a base plate with chamfered corners (`overhang: plate`, `plateCorner: chamfer`) |
| *Bottle box* | A pattern of holes for its window, on corner feet (`window: pattern`, `boxFeet: corner`); told by its words, its pattern being no window to the record |
| Chest card | The arched chest first; the crown chest a kind |
| Rounded trapezoid, heart box | Tabs at the base by default (`bendTabs: base`); a design saved before has none |

**Not switched (the engine refuses at the preset's own size):** tabs on the round box, the oval box, the rounded box and the rounded polygon. Their bends are too short for a tab, or the oval's long bends take none. They stay offered as a word where they fit.
