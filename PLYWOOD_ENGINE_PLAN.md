# Engine work for P4–P7, safe for today's presets

11 December 2026. **A proposal for the owner to approve. Nothing here is built.** It follows PLYWOOD_PRESETS_PLAN.md (P4–P7) and the owner's choices of the same day: pin hinges for flat lids, and these engine changes must only *add* ways to customise, may improve presets structurally, and must not change what any preset does today.

## 1. The rule every change follows

| # | Rule | How it is checked |
|---|---|---|
| R1 | A new engine ability comes in as a word or option whose **default builds exactly what is built today**. | The fingerprint sweep (§2): every fingerprint unchanged. |
| R2 | Making an ability a preset's **default** is a separate step, named in its own commit, only after a test cut and the owner's OK. | The commit names the presets and why their fingerprints moved. |
| R3 | A change that only turns a **refusal into a build** (a size the engine says no to today) may land without R2. Nothing that builds today may build differently. | The sweep shows only "refused → clean", never "clean → different". |
| R4 | Template, style and variant ids never change. A rebuilt preset keeps its old design as a kind. | `records.test.ts`, `plyList.test.ts`, saved-design fixtures. |
| R5 | Shared geometry gets a **new branch** beside the old one, not a rewrite of it. The old branch keeps its code path. | Unit tests on both branches. |

## 2. E0: a fingerprint of every preset (before any engine change)

Today only a few designs have byte-for-byte golden exports (`tests/golden`). That is too few to catch a change to a shared function such as `crossFit` or `addFlexStrip`.

**Build:** `tests/fingerprints.test.ts`, which writes and checks `tests/fingerprints/<material>.json`. It runs every template × material pair the app offers (filtered by `makes()`; unoffered pairs give false alarms), at its defaults and at every listed style.

Per design, it records:
- each board's outline, rounded to 0.01 mm and hashed;
- the joints, counted by kind;
- the `validate()` issue keys;
- the number of sheets;
- the record (`recordOf`).

**Run:** in its own vitest project, split by material, so the main suite does not slow down (the full suite already takes over 15 minutes). It is run before and after every step below. `UPDATE_FINGERPRINTS=1` rewrites it, only together with an R2 or R3 commit.

**Cost:** small. **Blocks:** everything below.

## 3. P4: the bent-wall box

**Today.** A box's walls stand only on the straight edges of its base. Each rounded corner is a band (`wings.ts`) carried by the wall before it and joined to the next wall by a fold (one strip), a key or a plain butt. A strip all the way round is keyed shut at one corner. Nothing holds a band to the base, which is the owner's complaint that bent walls "just cover space". The box's *rounded* shape picks the tightest radius that bends (`roundedMin`), and at its default size on 3 mm plywood that radius is refused.

**Presets that share this code:**
- the box structure's *rounded* and *round* shapes, and the round-box style;
- the rounded polygon, rounded trapezoid, heart and U boxes;
- the arched lid, through `bands.ts`.

| Step | Engine change | Default (R1) | Changes for today's presets |
|---|---|---|---|
| **4a** Radius word | `radius` on the box when its shape is *rounded*: *auto* or a number of mm, never below `roundedMin`. *Auto* stays today's choice, and where that is refused it tries the next radius up that builds clean. | *auto* | Only sizes refused today now build (R3). |
| **4b** Bends held to the base | A new seat for a band's bottom edge: short tabs in the band's uncut columns between slit rows, through slots in the base. The base must reach under the band: the box's *overhanging base* (`overhang: plate`), extended from rectangles and polygons to rounded outlines. Word `bendSeat`: *none* or *tabs*. | *none* | None. |
| **4c** Rim ring | A ring board on the walls' top, the outline offset by the board and a web, held the same way by tabs up from the bands and the straight walls. Word `topRing`: *none* or *ring*. (The existing word `rim` is the cap's, so it is not reused.) | *none* | None. |
| **4d** Wall in strips | (i) A strip too long for the sheet is keyed at the fewest corners that make each piece fit; today such a box is refused. (ii) Word `seam`: *corner* (today's) or *flat run*. *Flat run* puts the key in the middle of a straight wall, reusing E9's key split (`keySplit.ts`) for a strip's straight board. | *corner* | Only boxes refused today change (R3). |
| **4e** Oval-ended shape | An outline the engine already has, given a word (*oval*) and a kind on the Bent-wall card. | — | None (new kind). |

**Structural improvement, offered not imposed (R2):** after the test cut, the owner may make `bendSeat: tabs` the default on the Bent-wall card's kinds.

**Test cut (one 3 mm sheet):**
- a 100 mm round box with tabs through an overhanging base;
- the same box with a rim ring;
- a straight wall keyed in its middle.

Pass if the tabs go in without cracking a slit row, the ring presses on, and the key holds.

**Cost:** medium to large. Most of it is in 4b: placing tabs between slit rows (`bendPatterns.ts`) and the slots along an arc.

## 4. P5: the wrapped box (Flex-door box's card)

**Today.**
- A flex-door box is a closed path (`FlexPath` in `tambour.ts`) of four equal corners round two side plates, split on top into doors.
- Every leg must be longer than zero, so the height must be at least 2R + 10.
- The plates are held by tabs in the wall's straight boards, and a latch tab holds each door.

**Presets that share this code:** flex-door (two doors, one door), and the roll-top and bread box, through `addFlexStrip` and `slitStrip`.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **5a** Half-round ends | A leg of zero length: two corners meet in one 180° band. This allows height = 2R, the tissue box. | — | None. Paths whose legs are all longer than zero take the old code (R5). |
| **5b** A window in a bent wall | Slit rows skip a keep-out area (the window plus a web). `slitStrip` takes a list of areas to keep out, empty by default. | no window | None. |
| **5c** Opening underneath | The flex-door layout's split goes on the bottom leg instead of the top. Word `opening`: *top* or *bottom*. | *top* | None. |
| **5d** Arched lid | An **open** path: up the back from the base, over two corners, down the front as a flap that ends free. Back, hinge and flap are one strip, tabbed into shaped side plates; a box sits below. The catch is a peg through slots in the flap and the front wall, the one new board. It is built from the flex-door's own parts. | — | None. A new kind; the box's own arched lid (milestone 71) is not touched. |

**Test cut:**
- the latch-free peg catch;
- a window through a bent wall with a web of 2t to the slits;
- a 180° band at R = 25 mm in 3 mm plywood.

**Cost:** medium.

## 5. P6: Treasure chest and Flip-top box

**Today.**
- The **Chest** is a box on **pin hinges** with a crown built on its flat lid: two half-polygon ends and slats, 19 boards (`boardHinges.ts`).
- The **integrated hinge** (`chestHinge.ts`) turns a *lid tray* of uniform height, rectangular, standing on the walls. Knuckles sit at the side walls' back top corners, with discs.

**Presets that share this code:** the Chest structure, and the chest-hinge style on the box.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **6a** Shaped lid tray | The integrated hinge's lid tray takes side walls of any outline above a level back corner. Arched ends with slats (as the crown's) or a bent top (P4's bands) close it. `chestTurning` checks the new outline against the knuckle. | rectangle | None. |
| **6b** Sloped split | The box and lid side walls split along one line from a low front to a high back, keeping a level run at the back corner for the knuckle. A tongue on the lid's front goes into a notch in the box's front. Words `splitFront` and `splitBack`; equal values give today's lid. | equal | None. |
| **6c** Hasp on a chest | The padlock hasps of milestone 82, today on flat lids only, extended to a lid tray's front wall. This replaces the lug hasp, which is not adopted. | 0 hasps | None. |
| **6d** Treasure chest | The Chest card gets a new kind, *arched chest*: an arched lid on the chosen hinge, with a lock on or off. Today's crown chest stays as a kind, with the same id and words (R4). | crown chest stays the card's first kind | None until the owner moves the default (R2). |
| **6e** Flip-top box | A new card from 6b, with a plate insert and a hole of a chosen diameter (as the pen holder's plate). | — | None. |

**Test cut:** a 6b sloped split at 3 mm, the integrated hinge's disc fit after a lid tray with arched ends, and a hasp through a lid tray's front.

**Cost:** medium.

## 6. P7: half-slots between an upright and a level board (Fin lantern)

**Today.** Two boards cross in half-laps only when they slot along the **same direction** (`crossFit` in `seams.ts` requires `A.frame.v ∥ B.frame.v`): upright strips crossing upright strips. An upright fin through a level ring is reported as a collision.

**Presets that share this code** (every crossing in the app):
- the grid insert, bin rack, sieve stack and honeycomb rack;
- crossing dividers;
- the new slotted box, planter crate and wavy planter;
- the waffle sculptures.

| Step | Engine change | Default | Changes for today's presets |
|---|---|---|---|
| **7a** Crossing at any pair of planes | A **second branch** in `crossFit`, taken only when the v axes are not parallel and the planes cross inside both outlines. The slot runs along the planes' line of crossing. Each board is slotted half way from the edge that line leaves nearest. Slot width is t / sin(angle), as today's angled crossings use. The parallel branch is untouched (R5). | — | None. Every crossing today takes the old branch, and the fingerprints prove it. |
| **7b** Assembly check | A pair whose two slots cannot slide together (both open the same way, or blocked by a third board) is reported with a reason, not cut. | — | None. Today's crossings already assemble. |
| **7c** Fin lantern | A new card: *n* fins standing round a ring top and bottom, with a twist (fins turned off radial, so crossings below 90°). For an LED candle only: the card and the cut note say so. | — | None. |

**Test cut:** a fin through a ring at 90° and at 60° in 3 mm plywood.

**Cost:** medium. 7a is the riskiest change in this plan, because it is the only one in code every crossing uses. That is why it sits behind its own branch and the full fingerprint sweep.

## 7. Order, cost and what each waits for

| Step | Waits for | Cost |
|---|---|---|
| E0 fingerprints | — | small |
| 4a radius, 4d(i) auto strips, 4e oval | E0 | small |
| 7a, 7b, 7c | E0 | medium |
| 5a, 5b, 5c, 5d | E0 | medium |
| 6a, 6b, 6c, 6d, 6e | E0 (6a's bent top: 4b) | medium |
| 4b, 4c, 4d(ii) | E0, then **test cut** before any default changes | medium–large |
| R2 defaults (bent seats, arched chest first) | test cuts, owner's OK | small each |

**One test-cut sheet** for 4b/4c/4d, 5a/5b/5d, 6b/6c and 7a, drawn by the app itself once each step builds, so the owner cuts once.

## 8. For the owner to decide

| # | Question | Recommended |
|---|---|---|
| 1 | Approve E0 and rules R1–R5 as the gate for all engine work? | Yes |
| 2 | The Treasure chest's hinge: **pins** (your flat-lid default; its lid comes off; it has a real stop) or the **integrated hinge** (nothing bought; the original plan)? | Pins, with the arched lid built as a lid on the pin hinge's line. The integrated hinge is offered as a switch, as on the box. |
| 3 | May sizes refused today start building (R3: the rounded radius's *auto*, strips keyed to fit the sheet)? | Yes |
| 4 | After the test cut, make *bends held to the base* the default on the Bent-wall card? | Decide after the cut |
| 5 | Keep today's crown chest as a kind when the arched chest arrives? | Yes, and the arched chest first only after the cut |
| 6 | Order: start with E0, then 4a/4d(i)/4e and 7, while the test sheet is cut? | Yes |
