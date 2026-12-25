# Class kits: each student's parts in one frame (built 25 December 2026)

The owner, 25 December: *"fills the board with works sent from students in a specific class and each cut as a kit a-la
holding tabs to a space efficient bounding frame"*. In the teacher's view, a batch can be cut as *Loose parts* or as *A kit
for each student*. The choice shows the sheets each way takes. No design is changed: frames and tabs are only in the file.

## Decided by the owner

- A full frame on all four sides. A design too large for one frame gets more, numbered (*Dana 1/2*).
- Kits are a choice beside shared sheets, which stay as they were.
- No test sheet first: usual sizes to start from, and the teacher can change them.
- A strip for L-shaped and other irregular boxes (`OPTIMISE_PLAN.md`) is left for later.

## How it works

1. **Each kit** is nested by true shape in several widths (`layKits`, `src/export/kits.ts`), and the smallest rectangles are
   kept. The board between the parts stays, and is the web that holds them.
2. **The frames** are packed touching (`src/model/rects.ts`), each in the shape that fits best, and one cut parts two of them.
   They reach the sheet's edge, which needs no cut.
3. **The tabs** (`tabbed`, `src/export/bridges.ts`) are gaps in each part's outline: near evenly round it, clear of corners,
   creases, slots and glue flaps. Every part has at least two, but for one too small for that. The beam's width is added to the
   gap, so the board left is as wide as asked. Windows and holes have none, and their waste drops out.
4. **The order:** marks, creases, parts (red), then the frames, on the orange layer the leftovers use.
5. **The name** and the class are engraved on the frame, clear of the parts. A student with two designs has their titles too.

| Usual sizes (mm) | Tab | Every | Frame |
| --- | --- | --- | --- |
| Card | 0.5 | 120 | 6 |
| Corrugated under 2.5 mm | 1 | 120 | 8 |
| Thicker corrugated | 1.5 | 120 | 8 |
| Plywood 3 mm | 0.5 | 150 | 8 |

The teacher's own sizes are kept in the browser, for each board.

A part nearly as long as the sheet has a thinner frame at its ends, never thinner than the sheet's margin. A part larger than
the sheet is left out, and its student named.

## What it costs

A class of mixed boxes made from blank, on 688 × 488 sheets, loose parts and kits:

| Class | Card 0.5 | Corrugated 1.6 | Corrugated 4 |
| --- | --- | --- | --- |
| 14 students | 3 → 5 | 6 → 7 | 9 → 12 |
| 22 students | 5 → 7 | 9 → 10 | 14 → 18 |
| 35 students | 8 → 12 | 14 → 18 | 21 → 27 |

The boxes' own size is what costs: a 90 mm cube is a cross 280 mm wide, and two of them side by side leave no room above. As
strips (*Optimise*) the 35 take 7 sheets of card as kits, fewer than the crosses take loose.

## Not done

- Nothing has been cut yet: the sizes are common ones and not measured on the school's laser.
- Kits take more board, as one student's parts no longer fill another's gaps.
- Kits are not offered in *The whole project* of the editor.
