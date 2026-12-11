# Plywood presets: reorder and revamp (P1–P8)

11 December 2026. Proposal, nothing built. Source: the 18 files in `more presets/` (Laserpreneur, Edis Alic), drawn and measured, and the store's photos. Engine claims marked ✔ were run on `ply-3` in a throwaway test, on `main` at `3c89e3f`.

## 1. In short

| Result | Count | Designs |
|---|---|---|
| **Merge** into a customisable preset | 12 | four hinged boxes, three bent-wall boxes, two wrapped boxes, two crates, one sliding lid |
| **Standalone** preset, sized by its own words | 5 | Treasure Chest, Box 3 mm, Rustic Basket, Rustic Plant Pot, Candle Holder |
| **Dismiss** | 1 | Wine Box (§5) |

Most needed: **one small wooden hinge** (§2). Six of the 18 use it. It is simpler than the three hinges we have, and follows the owner's 6 December note that hinged lids should not need many extra parts or a living hinge. The list itself goes from **62 plywood cards in two headings to 46 in seven groups** (§6), with no engine work.

## 2. The hinge worth adopting: lug and ear

All six hinged designs use one idea. One part ends in two small square **lugs**, cut in one piece with it. They turn in round holes in **ears** on the two boards beside it. There is no dowel, no glue and no extra part. The lid is trapped as the box is put together.

| File | Lug is on | Lug width (mm) | Hole ⌀ | Lug's diagonal at 2.8 mm board | Play |
|---|---|---|---|---|---|
| Tiny Box | lid | 5.1 | 6.0 | 5.8 | 0.2 |
| Custom Presentation Box | lid | 3.1 | 4.7 | 4.2 | 0.5 |
| Two Lid Box | each lid | 3.1 | 4.7 | 4.2 | 0.5 |
| Hinged Lid Wine Box | lid | 3.0 | 4.3 | 4.1 | 0.2 |
| Box 3 mm | lid's back strip | 3.0 | 4.2 | 4.1 | 0.1 |
| Treasure Chest (lid; its hasp too) | the box's back wall; the hasp | 3.0 | 5.0 | 4.1 | 0.9 |

**Our rule:** hole = √(lug² + t²) + 0.3 mm, with at least 2.5 mm of wood round it. It scales to every thickness.

**Against what we have,** for one hinged box:

| Hinge | Boards ✔ | Bought | Note |
|---|---|---|---|
| Living hinge (today's default) | 6 | — | fragile; the bend needs room |
| Pin hinge (milestone 176) | 12 | a pin | the only one with a stop |
| Integrated hinge (6 December, `chestHinge.ts`) | 12 | — | the lid is a shallow box; its pins turn in two loose discs |
| **Lug and ear** (proposed, not run) | **6** | — | a flat lid, no discs |

The integrated hinge is a close cousin: the same line of rotation, with a disc round each pin. Lug and ear drops the discs and the lid's four walls. **Use it for flat lids, and keep the integrated hinge for lids that are boxes** (§4: Treasure chest, Flip-top box). Their geometry can share code.

`DECISIONS.md` (176) turned lugs down for three reasons:

| Reason then | Answer now |
|---|---|
| Weak in 3 mm | Six published designs use it, down to 3 mm lugs. Ours can start at 5 mm, as Tiny Box does. Still to be cut. |
| No stop: the lid swings past 180° | True of these files too. Proposal: let the lid reach about 3 mm behind the line, so that tail meets the back wall at about 105°. Untested. |
| Captured at glue-up | Accepted: it is how all six go together. Say so in the assembly steps. |

**Improve on the originals:** in Custom Presentation Box the hole's centre is 2.7 mm above the walls, but the lid's middle lies at 1.4, so the lid's back sits a little proud. Put the hole at t/2 above the walls.

**Engine work (medium).** Ears and lugs are material added after a board's joints, as the integrated hinge's knuckles and pins already are. New: the flat lug lid, two lids on one box, the tail stop, and the pose. **Keep the pin hinge** as a choice: it has a real stop, and its lid comes off.

## 3. Merge: 12 designs into 5 presets

### 3.1 Hinged box (existing card, rebuilt on §2)

| Variant | From | What differs |
|---|---|---|
| *Keepsake* | Tiny Box | low, rounded overhanging base, slotted corners |
| *Gift box* | Custom Presentation Box | square, chamfered base, engraved lid |
| *Two lids* | Two Lid Box | a lid at each end meeting in the middle, divider under the meeting line |
| *Bottle box* | Hinged Lid Wine Box | tall, base raised on feet, a pattern cut in the front |

Words: width, depth, height · lids 1 or 2 · corners *fingers* or *slotted* · base *flush* or *overhanging* · front *plain* or *pattern*.
Engine: §2. Slotted corners already work for loose boards ✔ (four half-laps and a base on tabs, no warnings); they need to become a corner choice of the box.

### 3.2 Bent-wall box (replaces five cards)

| Shape | From | Today |
|---|---|---|
| *Round* | Living Hinge Box | builds clean ✔ |
| *Oval-ended* | Oval Box | the engine has the outline; not a word yet. At 111 × 266 its one-piece wall is too long for the sheet ✔ |
| *Rounded square* | Plant Stand | builds clean as Rounded polygon box at 80 × 80 × 44, radius 22 ✔ |
| polygon, trapezoid, heart, U | ours | existing cards, moved in |

These files answer your November complaint that bent walls "just cover space". Copy three things:
1. **Wall held by tabs through slots** in an overhanging base (Oval), or in notches round the disc's rim (Living Hinge), or base tabs in wall notches on the flat runs only (Plant Stand).
2. **A rim ring at the top** joined the same way. It holds the bent wall to its shape.
3. **The wall cut in 2 or 4 strips** that meet on a flat run or a keyed seam. This is what fits a large box on a 600 × 400 sheet.

Fix on the way: the box's own *rounded* shape is **refused on 3 mm plywood at its default size** (160 × 110 × 45) ✔, because it picks a corner radius tighter than the board bends. The merged preset gets a radius word.

### 3.3 Wrapped box (replaces Flex-door box)

A bent strip round two end plates. We have the engine (`boardFlex.ts`).

| Variant | From | Needs |
|---|---|---|
| *Two doors*, *one door* | ours | — |
| *Tissue box* | Tissue Box | half-round ends: refused today because height must be 2R + 10 ✔. An oval window in the wrap. Opens underneath to refill. |
| *Arched lid* | Flexible Lid Box | an arch section with square bottom corners, and a peg through a slot as the catch |

The arched lid is the best living-hinge idea of the set: back, hinge and flap are one board, tabbed into the sides. It is also a sturdier model for our own arched lid.

### 3.4 Crate (Open box's *Crate*, Stacking bin and Sieve stack become one card)

| Variant | From | Needs |
|---|---|---|
| *Planter crate* | Rustic Wooden Planter Crate | slotted corners (§3.1), hand slots: we have them |
| *Stacking crates* | Stackable Boxes | three fronts: *hand slot*, *slats*, *scooped* |

Stackable Boxes' rounded steps look better than our trapezoid feet. Offer them as a second foot style.

### 3.5 Sliding-lid box (existing card)

New variant *framed*, from Sliding Lid Box: the top is a frame and the lid slides under it on two glued strips, so no rail shows. Today's slot-railed version stays. Low cost.

## 4. Standalone: 5 designs

| Preset | From | Words | Needs | Cost |
|---|---|---|---|---|
| **Treasure chest** (rebuilds our Chest) | Treasure Chest with Lock | width, depth, height, slats, lock on or off | the integrated hinge, built already, under an arched lid; the hasp swings on §2's lugs. Ours today is a flat lid with a crown on it, 19 boards ✔ | medium |
| **Flip-top box** | Box 3 mm | width, depth, height, hole ⌀ in the insert | the integrated hinge, built already; box and lid split along one sloping line, with a notch and tongue at the front | medium |
| **Handled basket** | Rustic Basket | length, top and bottom width, height, slats a side, handle height | none: sloping ends, slats, base and handle bar build clean ✔ (10 boards) | low |
| **Wavy planter** | Rustic Plant Pot | width, height, wave depth | curved wall tops, which a sketch already draws | low |
| **Fin lantern** | Candle Holder | diameter, height, number of fins, twist | a half-slot between an upright board and a level one: today the engine reports a collision ✔ | medium |

Two cautions. **Fin lantern:** offer it for an LED candle only, not a flame. **Planter:** raw plywood needs a liner.

No store product is named "Box 3 mm"; its reading here is from the file alone.

## 5. Dismissed, and what the engine lacks

**Wine Box:** a box whose four walls turn into living hinges at the top, two curving up into handles and two tapered flaps closing over the bottle.

| What it needs | What we have | Worth building? |
|---|---|---|
| A hinge band that **narrows** along the bend | a band is a rectangle | Later. Petal and tulip lids need it too. |
| An **S-bend** (in, then up) | a strip turns one way only, at one radius (`FlexPath`) | **Yes, first.** It also opens wave handles and curved stands. |
| A handle **threaded through slots** in two flexed flaps | no joint between two bent boards | No. Rare, and hard to show truthfully in 3D. |
| The curve wood settles into by springing | arcs only | No. Needs a bending simulation. |

There is also a safety doubt: thin hinge strips carry a full bottle. I would not give it to a class even if we could draw it. The *Bottle box* (§3.1) takes its place.

**Parts left out of designs we keep:**

| Part | Why | Later |
|---|---|---|
| Wood-grain and tree-ring engraving (Basket, Plant Pot) | the seller's artwork; we have no texture generator | A *rustic* word that draws grain inside any board. Small, and popular. |
| Ragged plank edges (Basket) | joints need straight edges where boards meet | Ragged only on free edges, with the grain word |
| Grape cut-out (Wine Box) | artwork | Students can import their own SVG already |
| Shared cut lines (Planter Crate's second sheet) | our sheets keep parts apart | Worth a look: saves cutting time |

## 6. The new order: 62 cards to 46

Each card today stays reachable: a merged one becomes a kind on its new card. Template ids do not change, so saved designs and class lists keep working.

| Group | Cards | Changes |
|---|---|---|
| **Everyday boxes** (7) | Open, Lift-off lid, Hinged, Sliding-lid, Drawer, Organiser, Shaped | *Organiser* takes scoop tray, scoop organiser, Gridfinity, grid insert. *Shaped* takes chamfered, coffin, tetromino, star. *Open* takes open-front. *Hinged* takes dice box. |
| **Gift and show** (4) | Treasure chest, Flip-top **new**, Showcase, Frame | |
| **Bent wood** (4) | Bent-wall, Wrapped, Roll-top, Book cover | *Bent-wall* takes round, rounded polygon, rounded trapezoid, U, heart |
| **Crates, baskets, garden** (6) | Crate, Basket **new**, Cutlery caddy, Wavy planter **new**, Bird house, Louvred box | *Crate* takes stacking bin, sieve stack |
| **Desk and home** (9) | Pen holder, Magazine file, Stand, Laptop stand, Desk sign, Half box, Fin lantern **new**, Clock face, Dispenser | *Pen holder* takes pen cup. *Dispenser* takes hopper, can dispenser. |
| **Shelves and wall** (9) | Shelf, Bottle rack, Record rack, Wall rack, Tool holder, Hooks, Roll holder, Wall steps, Pegboard | *Shelf* takes bin rack, slanted shelf. *Bottle rack* takes honeycomb. |
| **Games and machines** (7) | Dice tower, Game board, Castle, Gearbox, Motor bracket, Spool, Console | |

The groups show in this order on plywood. Card and corrugated lists are unchanged.

## 7. Milestones

| # | What | Needs | Cost |
|---|---|---|---|
| **P1** | The new order and merges (§6), existing designs only | nothing | small |
| **P2** | Lug-and-ear hinge (§2), *Keepsake*, *Gift box*, *Bottle box*, *Two lids*; slotted corners | **test cut first** | medium |
| **P3** | Basket, Wavy planter, *Planter crate*, *Stacking crates*, *framed* sliding lid | P2's slotted corners | small |
| **P4** | Bent-wall box: tabs and slots, rim ring, wall in strips, radius word | test cut | medium–large |
| **P5** | Wrapped box: tissue box, arched lid | test cut | medium |
| **P6** | Treasure chest, Flip-top box | P2 | medium |
| **P7** | Fin lantern and its half-slot | — | medium |
| **P8** | *Rustic* grain word | — | small |

**Cut before building P2** (one offcut of 3 mm): a 60 × 40 mm lid with two ears a side. Try lugs 3 and 5 mm wide, holes 0.2 and 0.4 mm over the diagonal, and one lid with the 3 mm tail. Pass: turns freely, opens past 100°, stops on its tail, survives 50 openings. Cut one integrated-hinge box on the same sheet to compare.

## 8. Rights

The two product pages read call the file "completely free" for laser projects. Neither gives a licence to redistribute, and the others were not read. So build from the mechanisms and write our own geometry. Copy no paths, text or artwork, and keep `more presets/` out of git (it is not in `.gitignore` yet).

## 9. For the owner to decide

| # | Question | Recommended |
|---|---|---|
| 1 | Lug hinge as the plywood default for flat lids, in place of the living hinge? | Yes, if the test cut passes; the other three stay as choices |
| 2 | The seven groups and merges of §6? | Yes |
| 3 | Where to start? | P1, while you cut the hinge test for P2 |
