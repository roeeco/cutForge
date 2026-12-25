# Nesting: parts laid out closer on the sheet (steps N0–N7)

Status: plan of 2026-12-23, decided by the owner on 24 December (§6). **N1, N3, N6 and N4 are built** (24 December, §7 to §10);
the rest is not. §1 and §2 describe the app before them.

The owner, 23 December: *"by nesting I mean efficient layout arrangement of parts to cut."* This plan is about where the
parts lie on the sheet. The parts themselves do not change: folds, flaps and joints belong to `OPTIMISE_PLAN.md`,
built since and merged with this one on 24 December.

It gathers what earlier plans left unbuilt:

| Left over from | What | Here |
| --- | --- | --- |
| `PACKAGING_PLAN.md` §9.2 | Nesting in a background worker, on export too; two copies interlocked as a pair | N2, N3 |
| `DIELINE_DNA_PLAN.md` D9, milestone 117 | *Fill the sheet* | N4 |
| `SHAPES_STUDIO_PLAN.md`, `LAMINA_EVALUATION.md` | No-fit-polygon nesting, "measure first" | Measured (§2): not needed for accuracy |
| `OPTIMISE_PLAN.md` O6 | Many on a sheet, for a class set | Uses N2's engine when both exist |

## 1. What happens today

- The cut plan places parts as **rectangles** (`pack.ts`). Fitting by true shape (`nest.ts`) runs only when the student
  presses *Use less board* or *Nest*.
- **A class batch never nests.** `batchExport` calls `pack`, so the teacher's sheets, where most of the board goes, are
  always laid out as rectangles. *The whole project* download uses the same code.
- ***Nest* leaves wider gaps than asked.** With 3 mm set, two squares end up 5 mm apart on a card sheet and 7.5 mm apart on
  a 600 × 400 sheet. The rectangle packer keeps exactly 3.
- **It freezes the page.** It runs on the main thread. The class sets in §2 took about 1 to 12 seconds each, with four
  tests running at once.
- **It tries six layouts and stops**, however much time there is.

**A bug found on the way.** A part with kiss-scored bends is mirrored in the file, but after it was placed. If its outline
is not symmetrical and it was nested, the mirrored part **overlaps its neighbours in the cut file**. Eight copies of an
L-shaped corrugated part overlapped by 58 cm² in all. The cut plan's own overlap check uses the unmirrored outline, so it
does not see this. The rectangle packer is not affected.

## 2. What better nesting would save

Measured on 23 December with a throwaway nester. Each set is twelve designs picked at random from the app's own templates
at their default sizes, on the default sheet, 3 mm apart. In brackets: sheets counting only the used part of the last one.

| Class set | Parts | Batch today (rectangles) | Today's *Nest* | Prototype | The parts' area alone |
| --- | --- | --- | --- | --- | --- |
| Card 0.5, set 1 | 20 | 5 (4.62) | 4 (3.82) | 4 (3.81) | 2.94 |
| Card 0.5, set 2 | 32 | 7 (6.61) | 6 (5.73) | 6 (5.62) | 4.28 |
| Corrugated 1.6, set 1 | 19 | 6 (5.65) | 5 (4.52) | 5 (4.52) | 2.80 |
| Corrugated 1.6, set 2 | 31 | 4 (3.52) | 4 (3.52) | 4 (3.58) | 2.31 |
| Corrugated 4, set 1 | 50 | 4 (3.52) | 4 (3.45) | 4 (3.31) | 2.53 |
| Corrugated 4, set 2 | 68 | 5 (4.95) | 5 (4.95) | 5 (4.76) | 3.88 |
| Plywood 3, set 1 | 71 | 6 (5.09) | 6 (5.12) | **5** (4.75) | 3.82 |
| **All seven** | | **37** | **34** | **33** | |

The first set of each board had 38 seconds of searching; the second sets had almost none. One layout per board was checked
separately: every part placed, none overlapping, none closer than 3 mm.

**What this says**

1. **The biggest saving needs no new engine.** Letting the class batch use today's *Nest* saves 3 sheets of 37.
2. **A better engine adds a little more**: 1 sheet here, and up to 0.4 of a sheet on the last one. Its larger gain is
   speed, so it can run without being asked.
3. **Finer accuracy is not the limit.** Cells of 0.5 mm instead of 1 mm changed a layout by 0.13 of a sheet at most, and
   usually by nothing. So no-fit polygons are not worth building for accuracy.
4. **More time helps on some sets.** Corrugated 1.6 set 1 went from 4.97 to 4.52, plywood from 4.97 to 4.75, card hardly
   moved.
5. **Two ideas did not earn a place yet.** Placing parts inside windows changed nothing in these sets. Turning card parts to
   any 15° or 30° step helped only the envelopes (2.96 to 2.69), with no sheet saved.
6. What remains is mostly the parts' own shapes: a cross-shaped net cannot fill a sheet. Only `OPTIMISE_PLAN.md` changes
   that.

Seven sets are few, and real students resize things. N0 widens the test.

## 3. The steps

| Step | What | Done when | Size |
| --- | --- | --- | --- |
| **N0** | **A fixed benchmark**: the sets above, more of them, and class sets with mixed sizes; sheets, used part and time for each | One command prints the table; later steps are judged by it | S |
| **N1** | **Fixes first**: the mirrored part; the true gap; nesting for the class batch and the whole project | No overlap in the file for kiss-scored parts; gaps under 1 mm over what was asked on square parts; the batch never takes more sheets than today | S–M |
| **N2** | **A longer search, in the background** (N1 already made the engine fast, §7) | The page never freezes; never worse than N1's layout; sheets saved on the benchmark | S–M |
| **N3** | **Nested without asking**, in the cut plan and before a download | The student sees the close layout with no button; parts moved by hand stay put | M |
| **N4** | **Fill the sheet, and sets** | A 60 mm card tray fills one sheet; one more copy would need a second | S |
| **N5** | **Better hand control** | A part dragged against another stops at the right gap by true shape; a locked part is nested around | M |
| **N6** | **Leftovers cut to rectangles that store easily**, and used first next time | What is left of a sheet comes off the laser as marked rectangles; a stored one can be chosen as a sheet | M |
| **N7** | **Only if N0 shows a gain**: parts inside windows, free angles on card | Sheets saved on the benchmark | M |

If time is short: **N1, N2, N3**.

## 4. How each works

### N1. Fixes
- **Mirroring happens before placing.** One place says which way up a part is cut (`pieceCopies` or beside it). The nester,
  the overlap check, the cut plan and both exporters read the same outline. The test is the L-shaped part above.
- **The gap.** Today both parts are grown by half the gap, each rounded up to whole cells. Instead, only the part already on
  the sheet is grown, by the full gap, as a circle. A last slide by exact outlines closes what the cells leave.
- **The batch.** `batchExport` calls `nest`, keeping the rectangle layout where that takes fewer sheets. Two students' equal
  parts share one shape, so they are worked out once.
- **A nested part whose outline changed.** Today a nested place is kept while the part's width and height stay the same,
  even if its shape changed inside them. It should be kept only while the outline is the same.
- Downloads of nested designs and class batches change on purpose. Designs that were never nested stay byte-identical until
  N3.

### N2. The engine
- Still cells, not polygons (§2, point 3): coarse cells first to search, then fine cells and the exact slide to settle.
- It starts from several orders, then keeps changing the best one a little (two parts swapped, one moved earlier) until the
  time is up or the sheets cannot be fewer. Two copies turned against each other are tried as one part.
- It aims at **fewest sheets, then the smallest used part of the last sheet, then a straight free edge** (for N6).
- It runs in a worker, as *Fold it* does (`src/make/run.ts`), sends each better layout as it finds it, and stops when the
  design changes. Without a worker it does one quick pass.
- **Same design, same layout:** a fixed number of tries, not only a clock, so a teacher and a student get the same file.
- Unchanged rules: grain and flutes turn only half round unless allowed; parts are never mirrored to fit; each material has
  its own sheets.

### N3. Nested without asking
- The rectangle layout shows at once and the nested one replaces it when ready. A download waits for it, with *Use this
  layout now* if it takes long.
- An automatic layout is worked out from the design, not saved as an edit, so it adds no undo steps. It is stored only when
  the student moves a part or presses *Keep this layout*.
- *Use less board* then means only the choice that changes the design (cutting folds), and *Nest* goes. One button less.
- Save material compares layouts with this engine, not rectangles.

### N4. Fill the sheet
As milestone 117 wrote it, on the new engine: the most copies that fit on one sheet, in one undo step. One addition: a
design of several parts (a box and its lid) is filled by **whole sets**, where the old plan refused it. The nicks and the
cost of milestone 117 stay there.

### N5. By hand
- Dragging stops at the set gap by true shape, and a part dropped on another slides to the nearest free place.
- *Lock* on a part: *Arrange the rest* nests around it.
- Two parts closer than the gap are pointed out. Today only an overlap is.

### N6. Leftovers, cut to rectangles

The owner, 24 December: *"maybe we should also cut left overs to easy storable rectangles."*

- **Making them.** Between two layouts that take the same sheets, the one that leaves the larger rectangle wins. Then the
  largest free rectangle on each sheet is marked, then the next, while they are big enough to keep. Each keeps the part
  spacing from the parts.
- **Cutting them.** Only the sides that are not already the sheet's edge are cut, and **last**, on a layer of their own, so
  a freed leftover cannot shift while parts are still being cut, and the layer can be switched off in LightBurn.
- **Marking them.** Each is marked with its size and board (*310 × 390 · Corrugated 1.6*) and an arrow for the grain or
  flutes. Without the arrow a stored piece could be used the wrong way round.
- **Using them.** *Leftovers* beside the sheet size: a list kept for each board. The nester fills a chosen one first, then
  whole sheets. A leftover made is added when the file is downloaded; it can be corrected or removed, as the app cannot
  know what was really cut.
- In the cut plan the rectangles show in a light outline with their size. The switch is *Cut leftovers to rectangles*.
- The same in the class batch, where the list belongs to the teacher.

## 5. Not in this plan

- **Two parts sharing one cut line.** It would save board, but the beam's width is taken off each part's own outline, and a
  freed part can move before its neighbour is cut.
- Changing the parts to fit better: `OPTIMISE_PLAN.md`.
- A nesting service on the server, or copying another nester's code (`THIRD_PARTY.md`).

## 6. Decided by the owner (24 December)

1. **Nesting is automatic** (N3).
2. **In a class batch one student's parts may lie on several sheets.** *Keep each student together* can come later as a
   choice.
3. **Leftovers are kept**, and cut to rectangles that store easily (N6).

Still to decide, for N6: **the smallest leftover worth keeping** (suggested: 200 × 150 mm), and whether its size is
**engraved** on it (suggested) or only shown in the plan.

**The sheet.** The laser's limit is 688 × 488 mm (the owner, 24 December), not 787 × 488. The app still offers 787 × 488
for plywood and starts at 600 × 400 or 500 × 300. The change belongs with `OPTIMISE_PLAN.md`, which recorded it, or can be
made here.

## 7. Built: N1 (24 December 2026)

- **The class batch and the whole project nest** (`src/export/batch.ts`), or stay as boxes where that takes less board.
- **The spacing is what was asked**, within 0.05 mm on square parts.
- **Parts cut mirrored** take the room of both ways up, so they are clear in the plan and in the file. The overlap check
  looks at both. This is a little wasteful for lopsided kiss-scored parts. Showing them in the plan as they are cut would
  win it back.
- **A nested place is given up when the part's outline changes**, not only its size.
- **Names stay on their own part.** The middle of an L's box is not on the L, and once nested may be on a neighbour.
- **The engine is much faster than asked**, so a class set needs no worker yet: 19 to 92 parts took 0.2 to 0.7 seconds here.

Twelve designs a set, as in §2; two sets a board. In brackets, counting only the used part of the last sheet.

| Set | Parts | Boxes, default sheet | N1 | Boxes, 688 × 488 | N1 |
| --- | --- | --- | --- | --- | --- |
| Card 0.5, set 1 | 20 | 5 (4.62) | 4 (3.81) | 2 (1.94) | 2 (1.74) |
| Card 0.5, set 2 | 32 | 7 (6.61) | 6 (5.73) | 3 (2.91) | 3 (2.48) |
| Corrugated 1.6, set 1 | 19 | 6 (5.65) | 5 (4.52) | 4 (3.89) | 3 (2.80) |
| Corrugated 1.6, set 2 | 31 | 4 (3.52) | 4 (3.52) | 3 (2.39) | 3 (2.24) |
| Corrugated 4, set 1 | 50 | 4 (3.52) | 4 (3.33) | 3 (2.42) | 3 (2.38) |
| Corrugated 4, set 2 | 68 | 5 (4.95) | 5 (4.70) | 4 (3.61) | 4 (3.38) |
| Plywood 3, set 1 | 71 | 6 (5.09) | 5 (4.74) | 4 (3.43) | 4 (3.43) |
| Plywood 3, set 2 | 92 | 6 (5.54) | 6 (5.39) | 4 (3.97) | 4 (3.74) |
| **All eight** | | **43** | **39** | **27** | **26** |

On the larger sheet fewer whole sheets are saved, but the last one is left with more free board, which N6 turns into
rectangles. That makes N6 worth more than it looked in §2.

## 8. Built: N3 (24 December 2026)

- **Nested without asking.** The cut plan, the sheet counts, the checks that depend on how a part lies, the printed plan
  and every file read one layout (`layoutOf` in `src/model/layout.ts`). It is worked out from the design and not saved, so
  it adds no undo step.
- **Tidy rows stay where nesting gains nothing:** it must save a sheet, or 5 mm of the last one, or put fewer
  parts on it (six trays lie five and one, not three and three). A part alone on its board
  lies as it is drawn.
- **Speed.** One design of each template in each material, 133 in all, took 6 ms in the middle and 66 ms at most here. Up
  to eight parts are laid at once. More go to a worker, and until it answers the parts that did not change stay where they
  were. The download window waits for the answer and says so.
- **By hand.** A part put down stays there. The others are then kept where they lie, but for those it was put on or too
  near to, which are laid again in the room that is left. A later change lays only the changed parts again. *Repack
  sheets* gives everything back to the app.
- ***Nest* and *Step by step* are gone.** *Use less board* only offers folds to cut, compared by their nested layouts; up to
  four of the search's answers are laid out for real.
- **Files that changed:** four golden designs (the organiser with a lid in three materials, and the plywood box with a
  drop-in lid) have the same cuts in other places. The rest are byte for byte as they were.
- **Differs from §4:** no *Use this layout now* (the wait is under a second) and no *Keep this layout* (the same design
  always gets the same layout).
- **Not moved to the worker:** the teacher's class batch and *Cut the whole project*. They belong to N2.

## 9. Built: N6 (24 December 2026)

- **Making them.** Of the layouts that take the same sheets, the one that leaves the largest rectangle worth keeping wins
  (`largestFree` in `src/model/leftovers.ts`). Of 133 designs, one of each template in each material, seven now leave more,
  by a tenth to four fifths, none less, and none takes another sheet. Laying one out takes 13 ms in the middle (it was 7).
- **Worth keeping:** 200 × 150 mm or more, either way round, reaching the sheet's own edges and the part spacing from the
  parts. Up to six a sheet.
- **Cutting them.** *Cut leftovers to rectangles*, in the cut plan's *Leftovers*, the download and the class batch. It is
  off until chosen and then remembered in that browser. The lines are on a new last layer, `LEFTOVER`, orange (LightBurn's
  C05); a file without them is byte for byte as it was. A side two leftovers share is cut once.
- **Marking them.** Size, thickness and, on a board with grain or flutes, a two-headed arrow, engraved in the bottom-right
  corner, which the nester covers last. The thickness stands for the board's name, so that the mark reads the same in
  Hebrew and English.
- **Using them.** The list is kept in the browser by kind and thickness of board. The ones chosen are saved in the design
  (`Design.leftovers`) and filled in order before whole sheets, each its own size. One with room for no part is left out
  of the file.
- **The download keeps the list:** it adds what it leaves and marks what it is cut from as used. The same design downloaded
  again takes the place of its last download. Sizes can be corrected, entries added, removed or put back.
- **The class batch** has the same switch and the teacher's list; what students chose in their own designs is not used
  there, nor when the teacher downloads one submission. A size's own file (*Sizes*) uses whole sheets.
- **Files that changed:** two golden designs in 0.5 mm card (the organiser and the drawer) have the same cuts in other
  places, as they now leave a larger rectangle.
- **To check on the laser:** the orange layer's place in LightBurn's list (last), and whether a line that ends at the
  sheet's edge frees the leftover cleanly.

## 10. Built: N4 (24 December 2026)

- ***Fill the sheet*** is in the cut plan's line, beside *Use less board*, in the Workshop. It says how many more there is
  room for (*Room for 4 more: 5 copies, not 1. Still 1 sheet, 57% used.*) and does it when told, in one undo step.
- **It fills the sheets the design takes already.** One copy fills one sheet, as planned; a design that takes two sheets
  has both filled, so it never cuts fewer than the student asked for. Leftovers chosen to cut from are filled too.
- **By whole sets.** A set is what makes one: the copies now, divided by what they have in common (2 boxes and 6 slips are
  2 sets of a box and 3 slips). With several materials, whichever is full first ends it.
- **The search** (`src/model/fill.ts`) lays the pieces with the nester itself: once with as many as the area allows, to see
  how many stay on the sheets, then on from there until neither one nor two more fit. What it finds is the layout that is
  cut. It has a worker of its own and can be stopped. Of the 133 template designs it takes 0.12 s in the middle and 4 s at most
  (the gearbox: 5 sets of 12 pieces). It stops at 500 copies of a piece, the most its card allows.
- **Pieces placed by hand stay**, and those kept where they lay beside them.
- **Printed sheets** keep their registration marks' corners free. The nester does not know of the marks, so there the
  places are saved with the design; *Repack sheets* lays them again without the marks in mind.
- **The bounding-box packer is faster** with the same answers (4 000 random cases alike): 400 small pieces took it 2.8 s, on
  the page, and take 8 ms.
- Nicks and the cost of a sheet stay in milestone 117.
