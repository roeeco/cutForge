# Optimise: rebuild card and corrugated designs as proper packaging forms (concept, steps O0–O6)

Status: concept, third version, 2026-12-24. Nothing in the app is changed; the numbers come from throwaway tests with the
app's own engine and sheet packer. The questions for the owner are in §8.

## 0. What the owner decided

- *Optimise* is an **optional button**. It rebuilds the 3D design and its dieline and keeps every added feature.
- Few glue flaps, one piece, little waste. **When one piece and waste disagree, one piece wins.**
- **Glue flaps are the default for walls.** A lock is used on a wall only where the student chose it.
- **Dividers:** the glue flap at the foot becomes tabs and slots in the bottom. Their ends stay glued to the walls.
- A lift-off lid becomes a hinged one only as an option the student picks.
- *Optimise* replaces *Use less board*.
- Waste is judged **over the whole sheet**, which often holds several designs.
- The default sheet is **688 × 488 mm**, the limit of the laser cutter.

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
| All as crosses, as now | 3 | 48 |
| All as strips (one is too long, and stays a cross) | 3 | 15 |
| **Each box's form chosen with the others in view** | **2** | 22 |

![Twelve boxes on three sheets now, and on two](docs/optimise/sheet-of-twelve.svg)

On card, strips alone bring the same twelve from 3 sheets to 2, with 12 flaps. The price on corrugated is about a third
more cutting (11 m to 15 m).

**The app's own packing loses sheets.** *Cut the whole project* and the class download pack each piece as a rectangle; only
a single design can be laid out by true shape. Twelve boxes of 70 × 70 × 100 as crosses take 6 sheets that way and 3 by
true shape.

**The strip's bottom is not free.** FEFCO 0200 has one glue flap, but its bottom flaps must be taped or glued shut. The app
counts it as 1 glue joint and says nothing about the bottom. A snap-lock bottom (FEFCO 0221) needs neither, but is a little
taller: twelve of the example box take 4 sheets instead of 3.

## 3. How it works

1. **Read** the design: spaces, sizes, openings, dividers, windows, text, joints the student picked.
2. **Try each form** that can hold it: strip, cross, T, and the lidded forms the app already has. Every one is built in 3D
   and flat at the design's exact size.
3. **Carry the features over** to the same place on the box (§5).
4. **Check** with the app's own checks. A form that fails, or loses a feature, is dropped.
5. **Lay it on the sheet**, with the other designs of the project when there are any.
6. **Show** the best one beside the design as it is now, and a second one if it wins on something else.

The free net search stays only for shapes no packaging form fits.

## 4. What "best" means

1. Every feature is kept.
2. The box itself is one piece. Dividers are separate pieces, held by tabs in the bottom.
3. Fewest glue flaps.
4. Fewest sheets for everything being cut, then the least of the last sheet.
5. Less cutting.

**One exception:** among several designs, a box may take a form with more flaps when that saves a whole sheet, as in the
picture above. The result then says so: *2 sheets instead of 3 · 7 more flaps*. *Fewest flaps* stays one click away.

## 5. Dividers and features

**Dividers.** Tabs at the foot, a glue flap at each end:

| | Now | Cross, tabs at the foot | Strip, tabs at the foot |
| --- | --- | --- | --- |
| One divider | 7 flaps | 6 | **3** |
| Two dividers | 10 flaps | 8 | **5** |

The cross column works in the app today with no warnings, by changing the joint by hand. The strip column is the target:
the app stands a divider in a strip box and glues its ends, but **does not join its foot at all**, because the bottom there
is flaps and not one board.

**The bottom.** A slot, window or text cannot lie across the gap between two bottom flaps. When there is something on the
bottom, one flap covers all of it, and the slots are cut there. That makes the strip taller, so the cross may then win.

| Feature | Rule |
| --- | --- |
| Inside size, and each compartment's | Kept to 0.1 mm |
| Windows, holes, engraving, text, pictures | Same place and size; one that wraps a corner stays on the same corner, over a fold and not the glued one |
| Openings and lids | The same side opens |
| Handles, hang holes, headers, extra boards | Kept; a form that cannot hold them is dropped |
| Locks the student chose | Kept where that edge still exists; the result lists any that became a fold |

## 6. In the app

*Optimise* (*ייעול*) is on the box's card and in the Cut step, for card and corrugated. In a project it can also do every
design at once. The result shows both boxes, both flat layouts at one scale, and the sheet. Buttons: *Use this* · *Make a
copy* · *Leave it*. One undo brings everything back.

## 7. Order of building

| Step | What | Done when |
| --- | --- | --- |
| **O0** | 688 × 488 as the default sheet; the project and class downloads laid out by true shape | the 70 × 70 × 100 set takes 3 sheets, not 6; no set takes more than now |
| **O1** | *Optimise* for an open box: strip, cross and T, with windows and text kept | the example box goes from 4 flaps to 1 |
| **O2** | Dividers: tabs at the foot, the one-flap bottom, slots in it | one divider 7 → 3 flaps, two 10 → 5, no warnings |
| **O3** | A whole project at once | the twelve boxes go from 3 sheets to 2 |
| **O4** | Lids: the same choice with tops; a hinged lid as an option | no lid changes the side it opens on unless asked |
| **O5** | Other outlines: L-shaped and many-sided boxes as a strip of walls with one glue flap | each passes every check |
| **O6** | *Use less board* removed; boxes too long for the sheet split at a corner, or given another form | nothing it could do is lost |

A cardboard test of the strip with a divider belongs before O2 is called done.

**Hardest parts:** a divider's tabs in a bottom made of flaps, and time. Choosing forms for twelve boxes took 30 seconds
in the test, trying one change at a time; it needs a faster way and must run in the background.

**Later:** boxes that share one cut line where straight edges meet, which strips allow and crosses do not.

**Not in this plan:** strength figures, curved boxes, plywood.

## 8. For the owner to decide

1. **The laser's width.** The app has 787 × 488 as the largest sheet (21 November). Is 688 right, and does it replace 787?
   It matters: as a strip, the 200 × 120 × 30 box is 681 mm long. That fits on 787 and misses 688 by 3 mm, with the margins.
2. **How does the strip's bottom close?** Recommended: slotted flaps, taped or glued, as in the example, with snap-lock when
   the student picks it. The result says that the bottom needs closing.
3. **May a box in a set take more flaps to save a whole sheet?** Recommended: yes, as in §4.
