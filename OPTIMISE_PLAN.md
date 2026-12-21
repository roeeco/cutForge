# Optimise: rework a card or corrugated design as packaging (concept, steps O0–O6)

Status: concept, 2026-12-21, at `ac3006c`. Nothing here is built. The questions for the owner are in §8.

The owner, 21 December 2026: *"a new optimise button for cardboard and cardstock. this won't just find a matching
preset or split dielines - this will rework the design completely to accommodate packaging design standards by keeping
in place all added features. the main goal is to have very few glue flaps, preferably one dieline and extremely
efficient in material waste."*

## 0. The idea

1. The design says **what** the package must do: its spaces, sizes, openings, dividers, windows, text. How it is cut and
   joined today is thrown away.
2. The app works out a new construction for that same package: which boards stay folded together, what holds each edge
   that is cut, and where the dividers come from.
3. It changes the student's own boards, not a fresh copy of a preset. Every window, text and picture stays on its board.
4. It shows one result beside the current design, with what got better and what it costs. One press applies it, one undo
   takes it back.
5. A result that would lose a feature is never shown.

## 1. What the app does today, and where it stops

Measured with the app's own engine on a box 120 × 80 × 50 mm inside. "Best offer" is the first style *known packaging
styles fit* calls better.

| Design (card 0.5 mm) | Now: pieces / glue flaps / board | Best offer today |
| --- | --- | --- |
| Open box, folded | 1 / 4 / 315 cm² | 1 / 0 / 340 cm² (locking tray) |
| Same, as five boards | 5 / 8 / 351 cm² | 1 / 0 / 340 cm² |
| Lift-off lid | 2 / 8 / 467 cm² | 1 / 1 / 551 cm² (tuck carton) |
| One divider | 2 / 7 / 360 cm² | 2 / **3** / 385 cm² |
| Two dividers | 3 / 10 / 405 cm² | 3 / **6** / 430 cm² |
| Extra board grown on a wall | 1 / 4 / 363 cm² | **none in place**: the board would be lost |
| Two boxes | 2 / 8 / 624 cm² | **none in place**: only one of them can be swapped |
| L-shaped box | 1 / 5 / 347 cm² | **none**: not read as a box |

- **Plain boxes are already served** by `src/templates/dielines.ts`. Optimise must win on the rest of the table.
- The offer builds a preset afresh and carries shapes over (`swapForDieline`), so whatever the preset has no place for
  blocks it (`scopeBox`, `leftBehind`).
- *Use less board* (`planSaveMaterial`) works against this goal: it saves board by **cutting folds**, which adds pieces
  and glue.
- The offer compares the board in the pieces, not the sheet they use up. A tuck carton of this size fills only 56% of
  the rectangle round it, and nothing says so.

## 2. The finding that shapes the design

**Unfolding a box another way never removes a glue flap.** One piece of *F* boards has *F − 1* folds, so *E − F + 1* of
its *E* edges are always left to hold: 4 on an open box, 6 on the L-shaped one, 3 more for every divider glued in. The
table above follows this (the L-shaped box glues five of its six and leaves one unheld).

So there are two separate jobs, and a good result needs both:

| Job | Decides | Example, 120 × 80 × 50 |
| --- | --- | --- |
| **Which edges stay folded** | pieces, and the rectangle the blank takes | a lidded box has 384 nets; their blanks run from 572 to 1160 cm² for the same box |
| **What holds the other edges** | glue flaps | the same open tray: 4 glued corners, or 4 slit locks and no glue (315 → 340 cm² on card, 327 → 329 on 1.6 mm corrugated) |

The only other way to have fewer edges to hold is to have fewer boards: join boards that lie in one plane, drop a board
doubled for no reason, share one wall between two boxes that touch.

## 3. A worked example no preset can give

A tray with one divider a third of the way along. The divider is cut out of the front wall's lining and swings into place
as the front rolls over; its tongue goes through a slit in the back wall.

![A tray with one divider, now and reworked](docs/optimise/one-divider-tray.svg)

| Card 0.5 mm | Now | Two pieces | One piece |
| --- | --- | --- | --- |
| Pieces | 2 | 2 | **1** |
| Glue flaps | 7 | **0** | **0** |
| Board | 360 cm² (measured) | about 375 cm² | about 400 cm² |
| Boxes on a 500 × 300 sheet | 2 (measured) | 2 | 2, by its outline |

*Two pieces* is the locking tray with the divider's tongues through slits. The last two columns are worked out by hand;
they need a cardboard mock-up before anything is built.

It also shows that **one piece is not always the least waste**. On corrugated 1.6 mm (600 × 400 sheet) the longer blank
drops the count from 4 boxes a sheet to about 2, and there the two-piece answer is better. And it has limits: the divider
must have as much wall beside it as the box is deep, so a divider in the middle of this box cannot be made this way.

## 4. How it works

| Stage | What happens | Built on |
| --- | --- | --- |
| **1. Read** | Boards and where they meet become a graph, whatever they were built from, dividers included | new; `recogniseFreehandBox`, `trayRing` and `polyhedron.ts` as guides |
| **2. Brief** | What must stay is listed (§5) | new |
| **3. Simplify** | Boards in one plane joined, touching walls shared, needless doubles dropped | new |
| **4. Nets** | Every way of keeping it in one piece, or the best few above about 9 boards; overlaps and blanks too big for the sheet dropped | `unfold.ts` ideas; all 384 nets of a lidded box took 17 ms here |
| **5. Holds** | Each cut edge gets the first that fits: nothing needed · tuck · slit lock · gusset · rolled wall · interlocking bottom · glue | `closures.ts`, `cartonRules.ts`, `foldover.ts`, `seams.ts` |
| **6. Inside** | Dividers: folded out of a lining, else one folded strip for all of them, else tongues in slits | the strip exists as a preset; the lining cut is new |
| **7. Check** | The best few are really built, solved and checked; any that fails is dropped | `solve`, `validate`, `foldIssues`, `prepareExport`, `previewLayout`'s checks |
| **8. Rank** | §6 | `nest.ts` |

- Stages 1–6 are plain geometry and fast. Stage 7 is the slow one (building a known style took about 0.17 s on
  average here), so only about 10 finalists reach it, off the main thread.
- The named styles are not thrown away: a tuck carton or a mailer is one combination of net and holds, so they are
  starting points for the search and a floor for it. Optimise never gives a worse answer than today's offer.
- The same design always gives the same answer (no randomness that is not seeded).

### Packaging rules it must follow

- A glue seam, where one is needed, is at a back corner, inside, at least the material's least flap wide.
- At most one glue seam on a carton; a box that opens keeps opening the same way, hinged at the back.
- Creases fold towards the inside; layers that fold over each other step by the board's thickness.
- Corrugated flutes run up the walls. Printed or engraved sides stay on the outside.
- No flap, lining or slit crosses a window, text or hole. A bottom with a cut-out in it stays one whole board, so no
  interlocking flaps there.
- It can be put together: there is an order of folding in which no board has to pass through another. The app has no such
  check yet (`foldIssues` looks only at the folded box).

## 5. What stays exactly as it was

| Feature | Rule |
| --- | --- |
| Inside size | Kept to 0.1 mm; the outside may change by a few thicknesses |
| Windows, holes, engraving, text, pictures | Same board, same place, same size |
| Openings and lids | The same side opens; a lift-off lid may become hinged only if the owner agrees (§8) |
| Dividers | Same place, height and shapes on them; only how they are held changes |
| Handles, hang holes, headers, extra boards | Kept, folded into the piece where they can be |
| Mechanisms and moving parts | Their boards are left alone and the rest is worked round them |
| Named sizes, quantity, contents | Kept; every named size is checked too |

Every feature is listed before and compared after. If one is missing or has moved, that result is dropped. Joints are not
on the list: changing them is the point. A **Keep as it is** switch on a board or joint protects it.

## 6. What "best" means

In this order, which is how I read the owner's sentence:

1. Everything in §5 is kept.
2. **Fewest glue flaps**, aiming for none, or one on a carton.
3. **One piece**, unless fewer boxes then fit on a sheet, or the box needs another sheet, than with two pieces.
4. **Least sheet used**: how many fit on a sheet, then the rectangle the blank takes. Not just the board in the pieces.
5. Shorter cutting, then fewer steps to put together.

Two other results are offered beside the best when they differ: **One piece, whatever it costs** and **Least board**.

## 7. In the app

- **Where:** one button, *Optimise* (*ייעול*), on the box's card and in the Cut step, for card and corrugated. Not on
  plywood.
- **It replaces, not adds:** *Use less board* becomes its *Least board* result. The *known packaging styles fit* list
  stays for choosing a named style by hand.
- **The result:** both flat layouts at one scale and both folded boxes, then one line: *7 glue flaps → 0 · 2 pieces → 1 ·
  11% more board · still 2 on a sheet*. Under it, *Kept: 1 window, 1 text, 1 divider*, and what changed in words.
- **Buttons:** *Use this* · *Make a copy* · *Leave it*.
- **When it cannot help**, it says so and why: *Already one piece with no glue*, or *The wheel holds these two boards
  apart*.

## 8. For the owner to decide

1. **One piece or least waste, when they disagree?** Recommended: §6's rule 3. The other choice is one piece always,
   which on the corrugated example halves the boxes per sheet.
2. **May a lift-off lid become a hinged one?** Recommended: only as a second result, never the best one. It is the only
   way a two-part box becomes one piece, but the student may want the lid to come off.
3. **May it replace *Use less board*?** Recommended: yes, so there is one button for this and not three.

## 9. Order of building

Each step ends usable, with tests, both languages and a row in `src/easy/features.ts`.

| Step | What | Done when |
| --- | --- | --- |
| **O0** | Mock-ups in cardboard: §3's tray, a strip for two dividers. The feature list and compare (§5); the sheet measure (§6) | both hold together by hand; the compare catches each feature when it is taken away on purpose |
| **O1** | The button and result card. **Holds only**: the design's own net, glue swapped for locks, gussets or rolled walls | the open box and the L-shaped one reach 0 glue flaps, or say which edge stops it |
| **O2** | **Nets**: loose boards folded in; tray, tube and hinged forms searched | no result is worse than today's best offer across the presets the app can make |
| **O3** | Grown boards, and boxes that touch | the wall with an extra board and two touching boxes both get a result in place |
| **O4** | **Dividers** as one strip, or tongues in slits | two dividers: from 3 pieces and 10 glue flaps to 2 pieces and none |
| **O5** | Dividers cut from a lining | §3's tray in one piece |
| **O6** | The best answer for a class set: many on a sheet | the count per sheet is never lower than before without saying so |

O1 comes first because it alone removes all the glue from the commonest design, with joints the engine already has.

**Hardest parts:** O5 (a lining is part of its wall today, not a board that can carry a fold of its own) and the check
that a box can be put together. If O5 proves too fragile in card, O4 still gives no glue in two pieces.

**Not in this plan:** strength figures, curved boxes, and plywood.
