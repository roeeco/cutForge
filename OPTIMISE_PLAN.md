# Optimise: rebuild a card or corrugated design with far fewer glue flaps (concept, steps O0–O6)

Status: concept, second version, 2026-12-22. Nothing in the app is changed; the numbers come from throwaway tests with the
app's own engine. The questions for the owner are in §7.

The owner:

- 21 December: *"this won't just find a matching preset or split dielines - this will rework the design completely to
  accommodate packaging design standards by keeping in place all added features. the main goal is to have very few glue
  flaps, preferably one dieline and extremely efficient in material waste."*
- 22 December: *"i do not want to convert glue to locks, just reduce the use of flaps considerably by offering much more
  agile dieline engine that recreates the 3d sketch and the dieline within an optimised optional button process."*
- 22 December: *"lock are fine when user defines them as the connection type, otherwise the default is glue flaps."*

The first version of this plan cut glue by swapping it for locks. That is dropped.

## 0. The idea

1. The student designs as today. *Optimise* is an optional button; nothing changes until it is pressed.
2. It reads what the package must be (spaces, sizes, openings, dividers, windows, text) and forgets how it was built.
3. It **builds the 3D model again** from new boards, and with it a new dieline: other folds, walls cut in other places,
   dividers folded out of the walls.
4. It puts a glue flap **only on the edges that need one**.
5. The student sees both side by side and takes it or leaves it. One undo brings the old design back.

## 1. Why there are so many flaps today

**The app joins every pair of boards that touch.** `autoConnect` puts a flap on each edge that is not a fold, needed or
not. On the open box that is 4; each divider adds 3 more.

Most of those edges would stay shut without one. When both ends of an edge are already held by a neighbouring board, the
edge cannot open. So the question is not only which edges to fold, but which of the rest need glue at all.

An edge goes without a flap only when both of these hold:

- **Rigid:** with the folds and flaps that are left, no board can move.
- **Shut:** at each end of the edge, a third board is joined to both of its boards, so the corner there cannot open.

## 2. What that gives

Every joint below is a fold or an ordinary glue flap. No locks.

| Box (120 × 80 × 50 unless said) | Flaps now | Flaps after | Pieces | How sure |
| --- | --- | --- | --- | --- |
| Open box | 4 | **2** | 1 → 1 | Built in the app's engine, card and corrugated: passes every check |
| One divider | 7 | **4** | 2 → 1 | Built in the engine: folds in one piece, two warnings left (§4) |
| Two dividers | 10 | **6** | 3 → 1 | A flat net found by a search; not built |
| Two boxes side by side, sharing a wall | 8 | **4** | 2 → 1 | A flat net found by a search; not built |
| L-shaped box | 5, and one edge loose | **3** | 1 | Counted only; no net looked for |

![The open box and the box with a divider, now and reworked](docs/optimise/flaps-before-after.svg)

Board and waste, for the two that were built:

| | Board now | Board after | Boxes on a sheet, now → after |
| --- | --- | --- | --- |
| Open box, card 0.5 | 315 cm² | 309 cm² | 2 → 2 |
| Open box, corrugated 1.6 | 327 cm² | 323 cm² | 4 → 4 |
| One divider, card 0.5 | 360 cm² | 352 cm² | 2 → 2 |
| One divider, corrugated 1.6 | 376 cm² | 371 cm² | 4 → **2** |

Both came out with slightly less board. But a single long piece can waste more of the sheet, as the last row
shows, so the sheet is always checked too (§5).

**Not proved yet:** that these hold in the hand. An edge with no flap may bow open on a long wall, or let a heavy load
push the base down. The longest edge that may go without one has to come from cardboard tests, for each board (O0).

## 3. How it works

| Stage | What happens | Built on |
| --- | --- | --- |
| **1. Read** | Boards and where they meet, however they were made | new; `freehandBox.ts` as a guide |
| **2. List** | Everything that must stay (§6) | new |
| **3. Simplify** | Boards in one plane joined into one, touching walls shared, doubles dropped | new |
| **4. Cut walls** | Where a divider meets a wall, the wall may be cut there, so the divider folds out of it | new |
| **5. Search** | Which edges fold, which are glued, which are left: fewest flaps first, then one piece, then least sheet. The flat piece must not overlap itself, with room for each flap | new; `unfold.ts` has the flat layout |
| **6. Rebuild** | New boards and joints, in 3D and flat together | `seamNet.ts`, the engine under *Fold it* |
| **7. Put back** | Windows, text and pictures return to the same place in 3D | `reassemble.ts` does this for shapes |
| **8. Check** | The app's own checks on the best few; any that fails is dropped | `validate`, `foldIssues`, `prepareExport` |

- ***Fold it* is the right engine to build on.** It takes any set of faces, any folds, and edges with no joint. Built
  the ordinary way, by growing boards off each other, the same open box failed on card: the engine took a side wall for a
  lid.
- **The search has to be clever.** Trying everything took seconds for a plain box but over a minute for two dividers in the
  test script. It needs to start from good forms, drop bad ones early and run off the main thread.
- **Known packages are starting points**, not answers, so the result is never worse than the styles offered today.

### Joints

- **Glue flap by default**, on every edge that needs holding.
- **A lock only where the student chose it.** The app already marks a joint picked by hand (`Connection.picked`) and a
  design's own joint setting. If the edge still needs holding, it keeps that joint. If it becomes a fold or needs nothing,
  no joint is made, and the result says so.
- An opening lid closes the way it does now.

### Packaging rules

- Flaps go inside, at a back corner where there is a choice, never less wide than the board's minimum.
- No flap, fold or wall cut crosses a window, text or hole. A wall with a window there is cut somewhere else, or not at
  all.
- Corrugated flutes run up the walls. Printed sides stay outside.
- The box can be folded up in some order with a hand able to reach each flap. The app has no such check yet.

## 4. What the engine cannot do yet

Found by building the divider box:

1. **A flap that meets a divider.** The flap closing the back wall lands where the divider stands. It has to turn and be
   glued to the divider's other face; the engine can only put it on the inner one.
2. **An edge left without a flap on purpose.** The divider's foot is reported as *not joined*. The check has to accept an
   edge that is held at both ends.
3. **Boards that meet in a T.** *Fold it* takes closed shapes; a divider standing on a wall is not one. I added it by hand
   in the test.

## 5. What "best" means

1. Everything in §6 is kept.
2. **Fewest glue flaps.**
3. **One piece**, unless fewer boxes then fit on a sheet.
4. **Least sheet used**, counted as boxes on a sheet and then the rectangle the piece takes.
5. Less cutting.

A second result is shown when it wins on something the first does not, such as *Less waste, one flap more*.

## 6. What stays

| Feature | Rule |
| --- | --- |
| Inside size, and each compartment's | Kept to 0.1 mm |
| Windows, holes, engraving, text, pictures | Same place and size on the box, on whichever new board is there |
| Openings and lids | The same side opens |
| Dividers | Same place and height |
| Handles, hang holes, headers, extra boards | Kept, and folded in where they can be |
| Mechanisms | Their boards are left alone |
| Locks the student chose | Kept where the edge still needs holding |

The list is made before and compared after. A result that loses anything is never shown.

**In the app:** *Optimise* (*ייעול*) on the box's card and in the Cut step, for card and corrugated only. The result shows
both boxes, both flat layouts at one scale, and one line: *7 flaps → 4 · 2 pieces → 1 · still 2 on a sheet*. Buttons: *Use
this* · *Make a copy* · *Leave it*. The result can be edited like any other design, and any edge can be given a flap again.

## 7. For the owner to decide

1. **One piece or least waste, when they disagree?** Recommended: §5's rule 3. The corrugated box with a divider would then
   stay in two pieces, with fewer flaps than now.
2. **May a lift-off lid become a hinged one?** Recommended: only as a second result.
3. **May it replace *Use less board*?** That button saves board by cutting folds, which adds flaps. Recommended: yes.

## 8. Order of building

| Step | What | Done when |
| --- | --- | --- |
| **O0** | Cardboard tests of the open box and the divider box; the longest edge without a flap, for card and corrugated | both hold; the limits are written down |
| **O1** | The button and result card, for open boxes and trays, windows and text kept | the open box goes from 4 flaps to 2 in the app, on card and corrugated |
| **O2** | One divider: wall cuts, the turned flap, the *not joined* check (§4) | from 7 flaps to 4 in one piece, with no warnings |
| **O3** | Several dividers, crossed ones, and a faster search | two dividers: 10 flaps to 6 or fewer |
| **O4** | Lids, and boxes that open | no lid gains a flap or changes the side it opens on |
| **O5** | L-shaped and many-sided boxes, extra boards, boxes that touch | each row of §2 is built and passes every check |
| **O6** | Many on a sheet, for a class set | the count per sheet never drops without saying so |

**Hardest parts:** the search for designs with many boards, and knowing which edges may really go without a flap.

**Not in this plan:** strength figures, curved boxes, plywood.
