# Divider joints that do not clash (the owner, 9 December 2026)

> "dividers joint creation algorithm is too simplistic - using glue flaps they clash into each other instead of being
> properly slotted and split the glue flaps... check more joint type failures in this realm and offer a solution"

The owner approved all six steps, with step 5 as the default ("that can of course be changed").

## What was wrong (found by folding every flap in 3D and testing it against every other board and flap)
1. **Closed slots.** On a half-lap, the divider slotted from below kept its foot flap running under its slot, so the
   cut piece had a closed hole instead of a slot and the two dividers could not be put together.
2. **Crossings.** Both dividers' foot flaps ran through the crossing: each lay on the other and through the other's board.
3. **T-ends.** The stem's foot flap ran under the other divider's board and its flap.
4. **Own corners.** A divider's foot flap and its end flaps overlapped at its bottom corners; on corrugated 4 mm the foot
   flap also ran into the walls.
5. **Near a wall.** A divider a few millimetres from a wall stood through the box's corner glue flaps, and its end flaps
   lay on them.
6. **Tabs at crossings (plywood).** Tabs sat under crossings: two dividers' base slots ran into one cross-shaped hole.
7. **Slit locks** (glue flaps with tongues through slits) were laid out as one flap along the whole foot, through a
   crossing divider; their tongues reach past the flap, into a neighbour's tongues or a box's corner flap.
8. **Walls glued to the base:** each wall's foot flap lies on the base along the wall, where a divider's end stands in it.
9. **Silent switches.** Close dividers quietly turned some of their joints into tabs (the glue flap check fell back),
   so one box mixed glue and tabs with no word why.

Clean already: slide fits, and plywood's glue (not offered there).

## The fix (`src/model/dividerJoints.ts`, laid out in `seams.ts`' `connectionGeomOne`)
1. **Plan each divider edge first.** Before a divider's foot or end joint is laid out, the stretches another board, a
   flap or a slot blocks are found, base-local:
   - the boards standing on the base (walls, other dividers, a corner's band), kept a clearance clear of; the boards
     its own ends are glued to, a thickness more (its end flaps lie on their faces);
   - the flaps that are not a divider's lying on the base or standing on it (a tray's corner flaps);
   - the base's outline;
   - the flaps of the dividers made before it, except one it meets square.
2. **Every joint kind uses only the clear stretches.**
   - **Glue:** one flap per clear stretch, each with 45° ends (its depth at most half the stretch), so two flaps that
     meet at a square crossing or T meet on the diagonal. A bottom-slotted divider's flap is split at its slot, which
     stays open.
   - **Tabs:** laid out on the stretches a web clear of every board that crosses the divider or ends on it, so two
     dividers' slots never meet. A divider that crosses nothing keeps its tabs as they were.
   - **Slide fit:** unchanged.
   - **Slit lock:** planned as the glue flap it is made from, with its tongues' reach (8 mm on card, the board's
     thickness and 4 mm on corrugated) kept clear too; its flap on card is a locking corner's depth, as before.
3. **Corner relief.** A divider's foot flap stops a thickness and a clearance short of the board its end is glued to;
   an end flap starts a thickness and a clearance up from the foot (clear of the flaps on the base there). Where a
   flap lies flat on the base under the divider (a glued wall's foot flap), the divider's bottom edge is cut up over
   it by the flap's thickness and a clearance, and no tab goes there.
4. **Near a wall or a neighbour.**
   - **The flap folds toward the bigger space:** each side is tried, toward the board's middle first; the side whose
     clear stretches are longer wins, at a smaller depth (0.6 ×, then 4 mm) when neither has room for half the edge.
     An end flap folds to the side with room on the face it is glued to; in a gap too narrow for a whole flap, half of
     one (a neighbour's may fold in too).
   - **A divider ending on a box's corner flap stands on it:** it is cut back by the flap's thickness and a clearance
     more, and its end flap lies on the corner flap. Tabs cannot go through the flap: that end stands on it, with
     no tabs, and its card says so.
   - **No room is said, not switched:** a glued divider joint never falls back to tabs on its own; its card says there
     is no room and offers *Use tabs and slots instead*.
5. **Crossed dividers are glued at their ends only** (card and corrugated, the default): the half-lap slots hold them
   upright, so their feet get no flap. *Glue crossed dividers' feet too* (the design's joints list, and the foot
   joint's card) adds the split foot flaps (`DesignJoints.dividerFeet: 'glue'`). The joint stays a glue joint, so
   *Dividers → …* in the joints list still changes it.
6. **Tests and a design check.**
   - `tests/dividerClash.test.ts` folds every flap in 3D and tests sampled points against every other board and flap,
     on card 0.5, corrugated 1.6 and 4, plywood 3 × seven layouts (one divider, a grid, a T, 5 mm from a wall, two
     7 mm apart, a crossing 5 mm from a wall, an angled crossing) × the default, glue, tabs, slide and slit lock (and
     glued feet), the same on boxes whose walls are glued to the base, and the 3 × 2 box template; and checks that no divider's cut piece has a closed hole. It also checks the flaps
     are really there (split, standing on corner flaps, folding apart, plywood slots apart).
   - **`val.flapThroughBoard`**: a glue flap folded into a board standing square on the board it lies on (or lying
     along it, in its slab) is named on that board, where a divider is one of the two (a divider's flap, or a flap a
     divider stands in). Other constructions lay their own flaps where they belong and keep their own checks. The overlap must reach further than a few thicknesses (a slat's
     tapered flap end under a wall's edge is not named, as before).

## Order and memo
Dividers are planned in the order they were made: a later one keeps clear of the earlier ones' flaps. The plans are
worked out once per solve (`resetDividerPlans` at the start of `solve`'s joint loop).

## Limitations
- A divider closer to a wall than the wall's corner flap is thick, running along it, still stands in the flap: the
  design check names it (move it, or use tabs).
- An end flap's side is chosen from the boards standing on the base; a flap hung on a board above the base is not seen.
- Grown (pre-milestone-44) dividers are not planned; they become dividers when their file is opened.
