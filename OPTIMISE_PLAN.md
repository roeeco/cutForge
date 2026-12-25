# Optimise: a second, better dieline for card and corrugated designs (concept, steps O0–O6)

Status: fifth version, 2026-12-24. O0 to O6 are in the app; §8 says what was left out. Numbers in §2 and §6 come from the
throwaway tests made before building. The owner has answered every question (§0).

## 0. What the owner decided

- *Optimise* is an **optional button**. It works out a second dieline and keeps every added feature.
- **The 3D design is never changed by it.** The optimised dieline is cut loose from how the design was built. Back in the 3D
  workspace the design is exactly as it was, and when it is edited there the optimised dieline updates by itself.
- **The original dieline always stays** as the reference, and the student can go back to it at any time.
- **The main goal is a design started from blank**, whatever the student made: with lids, dividers, windows, extra boards,
  other outlines. Presets are only a second check. The open box in this plan is an example, because its numbers are easy to
  compare; it is not the target.
- **Fewer flaps and fewer parts are the general rule**, for the box and for what goes in it. When one piece and waste
  disagree, one piece wins.
- In a set, a box may take more flaps when that saves a whole sheet.
- **Glue flaps are the default for walls.** A lock is used on a wall only where the student chose it.
- **Dividers:** the glue flap at the foot becomes tabs and slots in the bottom. Their ends stay glued to the walls.
- A lift-off lid becomes a hinged one only as an option the student picks.
- *Optimise* replaces *Use less board*.
- Waste is judged **over the whole sheet**, which often holds several designs.
- The default sheet is **688 × 488 mm**, the limit of the laser cutter. It replaces 787 × 488 (21 November).
- The strip's bottom is **slotted flaps** by default, taped or glued shut; snap-lock when the student picks it.

## 1. What changed in the approach

The owner's example is one open box, 160 × 110 × 45 inside, in corrugated 1.6: our cross, and FEFCO 0200, a strip of four
walls with the bottom flaps under it.

| | Our cross | FEFCO strip |
| --- | --- | --- |
| Glue flaps | 4 | **1** |
| Flat size | 253 × 203 | 582 × 101 |
| How much of that rectangle is box | 87% | **95%** |
| Board | **450 cm²** | 559 cm² |
| Length of cut | **96 cm** | 168 cm |

**The second version of this plan aimed at the wrong thing.** It searched freely for the net with the fewest flaps and
found a T: 2 flaps, but it fills only 55–63% of its rectangle, so it wastes the most sheet. The strip has fewer flaps and
straight edges that lie against each other. Packaging already has the good forms; the work is to choose among them, fit
them to the design, and carry its features over.

**The third version still rebuilt the design itself**, as *Use this known dieline* does today: the new box took the place of
the student's, with undo as the only way back. Now there is one design and two dielines made from it (§3).

## 2. What the tests showed

**No form is best for every box.** Twelve of the same box, corrugated 1.6, on 688 × 488, laid out by true shape:

| Inside size | Cross (4 flaps) | T (2) | Strip (1) |
| --- | --- | --- | --- |
| 160 × 110 × 45 | 3 sheets | 3 | 3 |
| 120 × 80 × 50 | 2 | 3 | 3 |
| 70 × 70 × 100 | 3 | 3 | **2** |
| 200 × 120 × 30 | 3 | 6 | too long for the sheet |

- The strip uses 7–35% more board than the cross, because its bottom is made of overlapping flaps.
- **Rule of thumb:** the strip takes the smaller rectangle once the box is taller than about half its shorter side.

**Choosing for the whole sheet saves the most.** Twelve different boxes, corrugated 1.6:

| | Sheets | Glue flaps |
| --- | --- | --- |
| All as crosses, as the app draws an open box now | 3 | 48 |
| All as strips (one is too long, and stays a cross) | 3 | 15 |
| **Each box's form chosen with the others in view** | **2** | 22 |

![Twelve boxes on three sheets now, and on two](docs/optimise/sheet-of-twelve.svg)

On card, strips alone bring the same twelve from 3 sheets to 2, with 12 flaps. The price on corrugated is about a third
more cutting (11 m to 15 m).

**The app's own packing lost sheets** (fixed in O0). *Cut the whole project* and the class download packed each piece as a
rectangle; only a single design could be laid out by true shape. Twelve boxes of 70 × 70 × 100 as crosses took 6 sheets
that way and take 3 by true shape.

**The strip's bottom is not free.** FEFCO 0200 has one glue flap, but its bottom flaps must be taped or glued shut. The app
counts it as 1 glue joint and says nothing about the bottom; the result card will say *tape or glue the bottom*. A snap-lock bottom (FEFCO 0221) needs neither, but is a little
taller: twelve of the example box take 4 sheets instead of 3.

## 3. How it works

**One design, two dielines.** The design is what the student builds in 3D. The *original* dieline unfolds it as it was
built, as now. The *optimised* one is worked out from the same design and is only ever a result:

- The design's boards, joints, dividers and sizes are read, never written. All that is saved with it is the choice: which of
  the two dielines is in use, which form, and whether *Stronger* is on. That choice is one undo step.
- The optimised box is a second, hidden design made fresh from the first. The sheet, the checks, the download and the class
  hand-in use whichever dieline is chosen. The 3D workspace always shows the student's own.
- The optimised dieline has its own folded preview, because it may fold differently: a bottom of four flaps, for example.

**Working it out:**

1. **Read** the design: spaces, sizes, openings, dividers, windows, text, joints the student picked.
2. **Try each form** that can hold it: strip, cross, T, and every package form the app already knows, with its tops, lids,
   bottoms and displays. Every one is built flat and folded at the design's exact size.
   **When no form fits**, the box keeps its own shape and only its net is reworked: other folds, fewer flaps and parts.
3. **Carry the features over** to the same place on the box (§5).
4. **Check** with the app's own checks. A form that fails, or loses a feature, is dropped.
5. **Lay it on the sheet**, with the other designs of the project when there are any.
6. **Show** the best one beside the original, and a second one if it wins on something else.

So every design gets an answer, if only *this is already as good as I can make it*.

**After an edit in 3D** the optimised dieline is worked out again, in the background, and **keeps its form**, so a small edit
does not turn a strip into a cross. Three cases:

| After the edit | What happens |
| --- | --- |
| The form still holds the design | It updates. If another form is now better, a line offers it |
| The form no longer holds it, another does | It changes to that one and says so |
| None does | The original dieline is used, and says why. The optimised one comes back when the design allows it |

A download never uses an old one: it waits for the dieline of the design as it is now.

**Edits on the optimised dieline.** It can be looked at and measured, and clicking a board or window on it selects the same
one in 3D. Changes are made in 3D, or on the original dieline. Joints the two do not share, such as a strip's bottom, have
their choices on the result card.

## 4. What "best" means

1. Every feature is kept.
2. Fewest parts: the box in one piece, and as few divider pieces as possible.
3. Fewest glue flaps.
4. Fewest sheets for everything being cut, then the least of the last sheet.
5. Less cutting.

**One exception:** among several designs, a box may take a form with more flaps when that saves a whole sheet, as in the
picture above. A little less waste on a sheet is not enough, and of two layouts with the same number of sheets the one with
fewer flaps wins. The result then says so: *2 sheets instead of 3 · 7 more flaps*. *Fewest flaps* stays one click away.

## 5. Dividers and features

**Dividers.** Tabs at the foot, a glue flap at each end:

| | Now | Cross, tabs at the foot | Strip, tabs at the foot |
| --- | --- | --- | --- |
| One divider | 7 flaps | 6 | **3** |
| Two dividers | 10 flaps | 8 | **5** |

The cross column works in the app today with no warnings, by changing the joint by hand. The strip column is the target:
the app stands a divider in a strip box and glues its ends, but **does not join its foot at all**, because the bottom there
is flaps and not one board.

**Fewer divider pieces.** Two dividers side by side could be one folded piece: divider, a strip along the wall, divider. The
strip is glued to the wall once, in place of a flap at that end of each divider. That is one part fewer and one glued place
fewer. **Not built, and not tried:** the strip along the wall is a new board, and *Optimise* adds none to a design.

**The bottom.** A slot, window or text cannot lie across the gap between two bottom flaps. When there is something on the
bottom, it stays one board that folds off one wall of the strip and is taped to the others; the slots are cut there.

| Feature | Rule |
| --- | --- |
| Inside size, and each compartment's | Kept to 0.1 mm |
| Windows, holes, engraving, text, pictures | Same place and size; one that wraps a corner stays on the same corner, over a fold and not the glued one |
| Openings and lids | The same side opens |
| Handles, hang holes, headers, extra boards | Kept; a form that cannot hold them is dropped |
| Locks the student chose | Kept where that edge still exists; the result lists any that became a fold |

## 6. Stronger, for little board

The owner, 24 December: *"another optimisation feature that offers a stronger design without too much sacrifice of
material usage"*, such as longer, square flaps where nothing is in the way.

**Most of the board for it is already paid for.** The corners of a cross are cut away and thrown out. Longer flaps fill
them, and the piece takes the same rectangle on the sheet.

![A cross with longer flaps, and a strip with an overlapping bottom](docs/optimise/stronger.svg)

Tested in the app's engine, corrugated 1.6. Sheets are for twelve of the box, at the three sizes 160 × 110 × 45,
120 × 80 × 50 and 70 × 70 × 100:

| Way | What it helps | Board | Sheets, before → after |
| --- | --- | --- | --- |
| **Longer flaps**, 40 mm | Corners: 2.1 to 2.7 times the glued area | +7 to 14% | 3 → 3, 2 → 2, 3 → **6** |
| **Overlapping bottom** on a strip (FEFCO 0202): the outer flaps lie 20 mm over each other | The bottom, under load | +7 to 12% | 3 → 3, 3 → 3, 2 → 2 |
| Folded rim, 15 mm, on two walls of a cross | Open walls bowing out | +7 to 14% | 3 → 4, 2 → 2, 3 → 6 |
| Double walls, two of four | Walls, and the rim | +37 to 42% | 3 → 6, 2 → 4, 3 → 5 |
| Full bottom flaps (FEFCO 0203) | The bottom, much more | +23 to 71% | 3 → 6, 3 → 6, 2 → 3 |

The first two are the ones to build first. The tall box shows the trap: its crosses fit into each other's corners, and
even 25 mm flaps cost a fourth sheet. So **flaps are grown last, after the sheet is laid out**, each into the free board
beside it. Grown that way they can never cost a sheet.

**Ways that cost no board:**

- **The right form.** In a strip the flutes run up all four walls. In a cross they run up two and lie along the other two,
  which crush more easily under a stack.
- **Square flaps.** The app cuts each flap back at 45°, by up to a third of its edge at each end. Square ones, with a small
  slope so they slide in, would bring the example from 48 cm² to about 70. *Fold it* can already draw them; the ordinary
  glue flap cannot.
- **Rounded inside corners** on windows and slots, where card starts to tear.
- **Gluing the overlap** of the bottom flaps, said in the instructions.
- **Dividers**, which hold the walls they are glued to. Their end flaps can grow too.

**Left out:** loose corner pieces and glued patches. They add parts.

**When a flap may grow:** it stays on the board it is glued to, off windows, holes, printed text seen from inside, folds,
other flaps and dividers, and inside its free space on the sheet. If one flap has to stop short, the others still grow. The
app already checks for most of these clashes (`foldIssues`).

**How it is offered.** Two levels:

1. **Free**, always on in *Optimise*: whatever fits in the offcut and adds no flap, part or sheet.
2. ***Stronger*** (*חזק יותר*), a button of its own. With the original form it makes an optimised dieline that differs only in its
   flaps; the original stays as it was. It may use up to 15% more
   board, and no extra sheet. Its card lists each change with its price, and each can be switched off: *Longer flaps:
   +30 cm²*, *Overlapping bottom: +60 cm²*. Anything dearer (folded rim, double walls, full bottom) is listed below, off,
   with its price in sheets.

It never adds a flap or a part. It says what it did, *2.7 times the glued area*, and not *2.7 times stronger*: glued area is
only a stand-in until boxes are loaded and broken in class.

## 7. In the app

*Optimise* (*ייעול*) is on the box's card and in the Cut step, for card and corrugated. In a project it can also do every
design at once. The result shows both flat layouts at one scale, the folded optimised box, and the sheet. Buttons: *Use this
dieline* · *Keep the original*.

Once there is an optimised dieline, a switch stands above the flat view: *Original* (*מקורית*) · *Optimised* (*מיועלת*), with
the flaps, parts and sheets of each. What is chosen there is what gets cut, and the Cut step names it. Switching is instant
and loses nothing. In 3D nothing looks different, apart from a small mark that the optimised dieline is in use.

A lift-off lid made into a hinged one **changes the box**, so it cannot be part of the dieline. It is offered as an ordinary
edit of the design, with its undo.

## 8. Order of building

**O0 to O6 are built** (24 December 2026). There are two forms, both made from the design's own boards. The owner turned
down loose walls, glued feet and tabs, so every edge the design joins is joined in both:

- **FEFCO strip:** the walls in a row, one glue flap, and four bottom flaps: slotted (FEFCO 0200) or a snap-lock. Dividers
  stand in slots cut through the flaps, their ends glued. Walls of different heights, and sloped ones, stay as they are. A hinged
  lid or a header stays on its wall; a lift-off lid keeps its whole top. A strip a few millimetres too long for the sheet gets
  a narrower glue flap, never under 12 mm.
- **Glue flaps:** the bottom stays one board, and every edge that is no fold keeps its glue flap. For what a strip cannot hold,
  such as a word on the bottom, and for boxes too long for the sheet as a strip.

Of the 144 packages, 105 become strips, whose **583 glue flaps become 224**. Over all of them it is 793 to 423 glue
flaps and 217 to 208 parts, for 7% more board. 19 keep the original dieline, and the app says why: mostly 4 mm boxes of 200 × 140 × 60, too long for the sheet as a strip, and shallow hexagons and trapezoids.

- ***Stronger*:** a button beside *Optimise*. Longer flaps and the overlapping bottom, each with its price. Beside others on one
  sheet, it is left out where it would cost a sheet, and the download says so.
- **A whole project:** in the download, under *The whole project*, and in *Optimise*'s result. *Put back* undoes it for all.
- **A better form after an edit** is offered in a line over the flat view, but not one the student passed over.
- **A hinged lid for a loose one** is offered under the result with what it would save, as an edit with undo.
- **Pieces lie close without asking** (`NESTING_PLAN.md` N3), so *Fit closer* is gone. *Use less board*, which cuts folds and adds
  glue flaps, is only in Workshop.

**Left out:**

- A strip for a hexagon, a trapezoid or an L: its bottom flaps would not close. Those keep their glue flaps. The owner, 25 December: left for later.
- Two dividers folded as one piece (§5), the folded rim, double walls and the full bottom (§6's dearer three).
- A box with a wall missing, or with all four folds at the bottom rounded, keeps its original dieline.
- The tests in class: a cardboard strip with a divider, and boxes loaded until they break. Until then the app says *times the
  glued area* and never *times stronger*.

| Step | What | Done when |
| --- | --- | --- |
| **O0** | 688 × 488 as the default sheet, and as the largest in place of 787 × 488; the project and class downloads laid out by true shape | the 70 × 70 × 100 set takes 3 sheets, not 6; no set takes more than now |
| **O1a** | The second dieline itself: the choice saved with the design, worked out again after each edit, used by the sheet, checks, download, project and class hand-in; the switch. First with one form, the strip, for a plain box | the checks under *One design, two dielines* below all hold |
| **O1b** | Every design from blank: the reader, the list of what must stay, every form the app knows (with its lids, tops and bottoms), and the reworked net where no form fits | on the 128 packages below: none loses a feature or gains a flap, part or warning, each gets an answer, and the 745 glue joints in total are at least halved |
| **O2** | *Stronger* (§6): flaps grown into the offcut, square flaps, overlapping bottom | on the same set: more glued area with no more sheets, flaps or parts; no flap hits a flap, hole or divider |
| **O3** | Dividers in a strip: tabs at the foot, the one-flap bottom, slots in it, dividers folded as one piece | one divider 7 → 3 flaps, two 10 → 5 or fewer, no warnings |
| **O4** | A whole project at once | the twelve boxes go from 3 sheets to 2 |
| **O5** | L-shaped and many-sided boxes as one strip of walls with one glue flap; a hinged lid offered as an edit of the design | each passes every check |
| **O6** | *Use less board* removed; boxes too long for the sheet split at a corner, or given another form | nothing it could do is lost |

### One design, two dielines: what is checked

On all 128 packages:

1. **The 3D stays.** The design's boards, joints and sizes are the same to the last digit before *Optimise*, with it in use,
   and after switching back.
2. **The original comes back.** Its cut file is byte for byte the one from before.
3. **It follows edits.** After each of a series of edits (a size, a wall's height, a divider moved, added and removed, a
   window moved, a lid added, another board), the optimised dieline equals the one worked out from scratch for that design in
   that form.
4. **It is safe when it cannot follow.** An edit no form can hold gives the original dieline and a reason. Undoing that edit
   brings the optimised one back.
5. Saving and opening, undo and redo, and a copy of the design all keep the choice. A design from before *Optimise* opens as
   it did, with the original.

### The packages it is measured on

`tests/customPackages.ts` builds 144 designs from blank with the operations a student's clicks make: 18 kinds (128 designs
and 16 kinds until the evening of 24 December, when walls of different heights and sloped walls were added), each shallow,
cube-like and tall, on card 0.5 and corrugated 1.6, and in two sizes on corrugated 4.

| Kinds | Glue joints today | Parts today |
| --- | --- | --- |
| Open box; walls raised one by one; window and word; window in the bottom; trapezoid | 4 | 1 |
| A corner the student chose to lock | 3, and the lock | 1 |
| Hinged lid | 4 or 5 | 1 or 2 |
| Header with a hang hole | 4 | 1 |
| L-shaped; hexagon | 5 or 6 | 1 or 2 |
| One divider; divider, window, word and hinged lid together | 7 or 8 | 2 or 3 |
| Lift-off lid; two boxes in one design | 8 | 2 |
| Two dividers; crossed dividers | 10 | 3 |

The first 128 took **745 glue joints and 201 parts** (755 until O1b: the header had been folded flat against its wall by
mistake, which gave it flaps of its own; it now stands up). `tests/customPackages.json` holds each one's numbers, which every
later step has to beat. Each design also says what must still be there afterwards. The one with everything has a warning in
most sizes today, a lid flap that meets the divider. The optimised dieline still has it, because the design is not changed. On corrugated the
header had one too, for touching the side walls' tops by the board's thickness; that was the app's mistake, and is fixed.

A cardboard test of the strip with a divider is still to be made.

**Hardest parts:** a divider's tabs in a bottom made of flaps, and time. Choosing forms for twelve boxes took 30 seconds
in the test, trying one change at a time; it needs a faster way and must run in the background. One design has to be quick
enough to follow an edit; the target is under a second.

**Later:** boxes that share one cut line where straight edges meet, which strips allow and crosses do not.

**Before O2 is called done:** the same box glued with short and with long flaps, loaded until each gives way.

**Not in this plan:** strength in kilograms, curved boxes, plywood.

## 9. What the new sheet limit touches

- **Default sheets before O0:** card 500 × 300; corrugated and plywood 600 × 400. O0 changed card and corrugated.
- **Plywood** is not part of *Optimise*, and the school's plywood comes in 600 × 400 sheets, so that stays its default. Only
  its largest sheet changes, from 787 × 488 to 688 × 488.
- **The large challenge**, the 19-inch rack box, still lies on one 688 × 488 sheet, and all its tests pass at that size. Its
  words, and the material drawer's, name 787 and change with it.
- **Saved designs** keep the sheet they were made with.
