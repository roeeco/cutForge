# Nesting: parts laid out closer on the sheet (steps N0–N7)

Status: plan, 2026-12-23. No app code is changed. The questions for the owner are in §6.

The owner, 23 December: *"by nesting I mean efficient layout arrangement of parts to cut."* This plan is about where the
parts lie on the sheet. The parts themselves do not change: folds, flaps and joints belong to `OPTIMISE_PLAN.md` (branch
`claude/confident-bell-yvvp0i`, not built).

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
| **N2** | **A faster engine, in the background** | The page never freezes; the first layout of a 70-part class set in under 1 second here; never worse than today's | M |
| **N3** | **Nested without asking**, in the cut plan and before a download | The student sees the close layout with no button; parts moved by hand stay put | M |
| **N4** | **Fill the sheet, and sets** | A 60 mm card tray fills one sheet; one more copy would need a second | S |
| **N5** | **Better hand control** | A part dragged against another stops at the right gap by true shape; a locked part is nested around | M |
| **N6** | **Leftover board** | A part-used sheet can be used first, and the free part of the last sheet is one clean piece | M |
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

### N6. Leftover board
- *Start with a part-used sheet*: its width and height, or a corner already cut away. It is filled first.
- After the layout: *Left over: 310 × 390 mm*, with the free part kept in one piece.
- For the teacher, the same in the batch.

## 5. Not in this plan

- **Two parts sharing one cut line.** It would save board, but the beam's width is taken off each part's own outline, and a
  freed part can move before its neighbour is cut.
- Changing the parts to fit better: `OPTIMISE_PLAN.md`.
- A nesting service on the server, or copying another nester's code (`THIRD_PARTY.md`).

## 6. For the owner to decide

1. **Should nesting be automatic (N3), or stay a button?** Recommended: automatic.
2. **In a class batch, may one student's parts be spread over several sheets?** Closest packing mixes everyone. Each part
   carries its owner's name today, and that stays. Recommended: mix, with *Keep each student together* as a choice.
3. **Is leftover board (N6) useful in your workshop?** If part-used sheets are thrown away, it can be dropped.
