# The owner's review of 5 December 2026: joints, one editor, presets, nets

The owner asked for four things, and added three notes while the work was going on:

1. Can the platform be easier to use **without switching between its three modes** (Guided, Quick build, Workshop)?
2. A much better **integration of presets**, for plywood (study boxes.py) and for cardboard packaging (study pacxio).
3. Why, **when the joint type is changed in a custom or altered preset, some joints do not change**.
4. *Added:* "When I create an open box and make several divisions in it, I'd like **all divisions attached with a glue
   flap** (for example). Currently I need to redefine each division's joint."
5. *Added:* "People are unaware that you need to **select the base** to change the general settings of the box made of it."
6. *Added, and major:* "Even when building a base from scratch, the **2D cut plan is very inefficient**, both in space and
   in joint count. Maybe an algorithm should adapt a dieline preset to our design."

Items 3, 4 and 5 are fixed on this branch (§1, §2). Items 1, 2 and 6 are proposals, in the order of work in §6.

## 1. Joint changes that did not reach every joint (fixed)

The settings card's *Joints* lists (*Wall to base*, *Corners*) change every joint of their group (`setAllJoints`,
`src/model/ops.ts`); which group a joint is in is `groupOf` (`src/model/jointDefaults.ts`). Probing every catalogue
box in every material, hand-built boxes, custom presets and presets altered by hand found three causes:

- **A. Joints in no list.** Milestone 135 put every joint on a board grown off a grown board in no list, so that
  *Wall to base → Glue* would stop turning a tuck top's fold into a glue flap. It also left out every *cut* joint
  there: a lid, top, roof or wall joined to a wall with fingers, tabs or glue, whether a template made it (the
  closed box's top at its back wall, the bird house's roofs) or the student grew it (a lid grown off a box's back
  wall: the "altered preset"). No list changed them, the note did not count them, and the QA promise checks used the
  same `groupOf`, so they did not see it either. **Fix:** those cut joints are *Wall to base*, the kind the grow
  card gave them (`growKind` already defaulted to the *Wall to base* choice). Folds there (a tuck top, a hinged lid, a
  mailer's lid, a gable roof, a plywood living hinge) and the parts a box makes for its ends (`<tray>/…`) stay out of
  every list: they are hinges, or set on the box's card.
- **B. Dividers shared *Wall to base* with the walls** (milestone 23). On card, changing the dividers to glue meant
  *Wall to base → Glue*, which also turned the walls' folds into glue flaps and cut the net apart; so students set
  each divider's joints one by one: the owner's item 4. **Fix:** a third list, *Dividers* (§2).
- **C. The preset editor's *Corners* slot kept corners set by hand.** It stored the choice and re-applied it as a
  change of material does (`setCorner` → `applyJointChoices`, keeping hand-picked joints), so in an altered preset
  some corners did not change. **Fix:** the slot changes every corner, as the settings card's list does.

Still open, found on the way (not changed here):

- **D. Plywood *Wall to base → Fingers* turns a living hinge into fingers** where the hinge is a fold straight off a
  base (the flex-door and roll-top boxes): the fold is in *Wall to base*, and fingers are allowed at its angle. A
  plywood fold is never offered in the list (milestone 63), but other kinds reach it. A suggested task.
- **E. The box card's *Wall joint* and *Corner joint* change one box and are not a design choice**, so a template
  regenerated from its settings (Quick build; Workshop detaches on the first hand edit) makes them again from the
  design's lists. Either the box card should write the design's choice when the design has one box, or say that it
  is for this box only.

Tests: `tests/dividerjoints.test.ts` (a hand-grown lid, an altered preset, a carton's tuck top kept, and a sweep of
every catalogue box in plywood and card for a cut joint in no list), the QA repros in `tests/qa/joints.test.ts` and
`tests/jointdefaults.test.ts` updated to the new rule.

## 2. Every divider in one choice, and a box's settings from any of its boards (fixed)

- ***Dividers*** is a list of its own: a divider's foot on the base, its ends on the walls and on other dividers.
  Crossing half-laps stay in no list. It is on the settings card once the design has a divider, on the divider's
  own card as *Joints of every divider*, and in Guided's *More about this box*. The owner's case: an open card box,
  three dividers, *Dividers → Glue*: nine joints glued, the walls keep their folds, the corners their joints, and a
  divider added later is glued too. A change of material and back, and a template's regeneration (more spaces),
  keep it.
- **A new divider** takes the *Dividers* choice; without one, the *Wall to base* choice where a divider can take it
  (so older designs make the same dividers as before), then tabs and slots, a glue flap, a slide fit.
- ***Wall to base* leaves the dividers alone** and says how many of their joints it left. The first time, in a
  design without a *Dividers* choice, the dividers' one kind is kept as that choice, so the next divider matches
  them instead of following the walls.
- **The box's settings were only on its base's card** (`TraySection` renders for the base alone), and a wall's card
  said only *Part of a tray: changing the height changes every wall*. Every other board of a box (a wall, a lid or
  top part, a divider, a board grown off them) now shows ***Box settings: height, joints, lid…*** under its
  kicker, which selects the base (`boxBaseOf`, `src/model/trays.ts`). §3.3 proposes the fuller fix.

## 3. One editor, without switching modes (proposal)

### 3.1 What the three modes cost today

- One table decides what each mode shows (`src/easy/features.ts`): of 71 features, Quick build hides 28 and chooses
  12 itself; Guided hides 53 and chooses 11. Guided also has its own sheets (`src/guided/`: Build, Decorate, Send).
- A part made with Workshop tools is **read-only in Quick build** (`workshopOnly`: a board at an angle other than
  90°, a fold-over, a shaped flap, a through cut, a board of another material, a construction board) and Guided
  sends the student away (*This was made with more tools: open Quick build / Workshop*). So one Workshop edit on a
  shared design, or a teacher's starter, pushes a student up a level.
- A student meets the same box three times in three vocabularies (*Sides to bottom* in Guided, *Wall joint* on the
  box card, *Wall to base* on the settings card).
- The seed of a mode-less editor is already there: in Quick build each card has **More…**, which shows that card's
  Workshop version in place (`ModeOverride`, `src/ui/Inspector.tsx`), and closes again when the selection changes.

### 3.2 Proposal: one editor that opens up where the student is

1. **One editor**, with today's Quick build as what everyone sees first. A card shows its essentials; **More…**
   opens the rest in place. What a student opened stays open for that kind of card (a preference, like the
   settings card's sections), instead of closing on every selection.
2. **The tool rail**: Quick build's five actions first, and a *More tools* drawer with the Workshop rail's tools.
3. **Nothing is read-only.** A part made with more tools opens with *More…* already open on the controls it needs
   (`workshopOnly`'s reason says which).
4. **Guided becomes a guide, not a mode**: its three steps as a step bar over the same editor, each step pointing at
   the same cards (as the tour does, `src/tour/`), and its simpler words as a *Simple words* preference. A design
   made in Guided never has to leave it.
5. **A class sets a ceiling, not a mode**: the teacher's lock (`modeLocked`) limits what *More…* can open. The
   FEATURES and GUIDED columns become levels of disclosure (*guide*, *basic*, *all*), so the table stays the one
   place the split is made, and `useFeature(f)` reads the card's level instead of the mode.
6. **One vocabulary**: the lists keep one name everywhere (*Walls to base*, *Corners*, *Dividers*), with the Guided
   words as their simple form.

Migration: the FEATURES/GUIDED tables, `SECTIONS` and `tests/quickTable.test.ts` keep working with levels; the app
specs that switch modes and the tour's anchors move to *More…* and the step bar; old preferences map `guided` →
*guide*, `quick` → *basic*, `workshop` → *all*. The risk is the size of the e2e change, not the model: nothing in
`src/model` reads the mode.

### 3.3 A box is one thing

The link in §2 is the cheap fix. The fuller one makes a box selectable as a whole, as groups are in drawing
programs:

- **First click on any board of a box selects the box** (all its boards highlighted, the box card: height, corners,
  joints, ends, lid, dividers' joints); a second click, or a double click, selects the board; Esc goes back up.
- **A breadcrumb** at the top of the card: *Box 1 › Front wall*, each part clickable.
- The settings card, with nothing selected, lists the design's boxes as rows that select them.
- Guided already works this way (its Build sheet is the box's), so this also brings the levels closer together.

## 4. Presets for plywood and cardboard (proposal)

### 4.1 What cutForge has

- **74 cards** in `src/templates/catalogue.ts` (55 marked beta, 20 stable or planned), over structures in
  `src/templates/structures/` (25 files) and named styles (`styles.ts`, each with `uses` tags and a trade code
  shown only once checked: none is checked yet).
- **The sentence** (*I'd like to make a box that is…*) picks a card and its words; the **recogniser** reads any design
  back into a record (`recordOf`, `fits`, `specificity`, `records.ts`), so a hand-built box can be named.
- **Custom presets** (milestone 158): a record's slots (body, footprint, lid, corners, window) edited and saved.
- **Templates detach on the first hand edit** in Workshop (`detach.ts`): the settings go, the design is the
  student's own. Regenerating from settings fought the hand edits, so this was the safe choice; it is also why an
  altered preset stops being a preset.

### 4.2 Plywood, from boxes.py (GPL-3.0: behaviour only, our own code, as `THIRD_PARTY.md` says)

boxes.py at 9ae1b7a has 187 generators (183 in its web UI), the same as the survey in `BOXES_PLYWOOD_PLAN.md`. Every
one is named in cutForge's docs: **121 built** (a card or variant, a box word, a challenge, or a Shapes part), **35
named but not built**, **31 dropped** with a reason. So the next gains are not more coverage but these:

**Generators worth building next**, ranked by appeal, fit on 600 × 400, what they teach, and engine work:

| # | Generator | What it is | What is missing |
|---|---|---|---|
| 1 | CoinBankSafe | a 100 mm safe-shaped money box: coin slot, pivoting door, three engraved dials | an upright pivot and a turning dial |
| 2 | NightLightBox | a lamp with layered art plates in slots, a diffuser, an opening back | grooves that hold loose plates; a back that opens |
| 3 | FlexBook | a box disguised as a book, its spine a living hinge, with a latch | a strip whose middle is the hinge |
| 4 | Platonic | the five solids, finger-jointed | only the solids (Shapes' *Build from boards* joins them) |
| 5 | BayonetBox | a round twist-lid box of glued rings with lugs | the lug outline, a turning pose, a clearance check |
| 6 | Arcade | a desktop arcade cabinet | a card of its own; the 787 × 488 sheet or a smaller bartop |
| 7 | DrillBox | stacked plates with stepped holes and engraved sizes | nothing: the pen holder's plates, laminate, stacking feet. The cheapest |

Cheap extras: FlexBox2/4 as flex-door variants (the outline exists in the rounded trapezoid box), WallStackableBin
(the stacking bin with *hang*), GridfinityTrayLayout as a challenge.

**Joints and fit.** boxes.py sets each edge kind in multiples of the thickness: fingers 2t with 2t spaces, **plain
ends** at both corners, the leftover split between the ends; a 100 mm edge in 3 mm gets 7 fingers of 6 mm and 11 mm
plain at each end. cutForge splits the whole edge into equal segments (9 of 11.1 mm, no plain ends). Worth adding,
in order:

1. **A fit-test piece in the download** (finger pairs at several clearances, and a 100 mm square). The plans say the
   kerf test is in the download; only the bend test is (`src/export/bendTest.ts`).
2. **A fit per joint** (tight, normal, loose) on top of the material's clearance.
3. **Finger proportions**: plain ends at the corners and a *fine / coarse* word.
4. **Spring or barb fingers** for a press fit without glue.
5. **Extra length**, so fingers can be sanded flush.
6. **A click lid**: planned as *lid: snap* for milestone 178 (`BOXES_PLYWOOD_PLAN.md`), not in `box.ts`'s lids and not
   listed as not built.
7. Holding tabs in the export; a grip edge; a rack edge for rack and pinion with the existing gears.

**Presentation**, from boxes.py's web UI: finer groups (boxes, bending boxes, trays and inserts, shelves, on the wall,
stands, mechanisms and parts, games) with a picture each; a **browse-all grid** with larger pictures; **search** on
names, descriptions and the `uses` tags (nothing reads them today); a **beta badge** (*beta until cut*: no UI reads
`status: 'beta'` today); sharing a design as a link with only its changed settings, and a QR code, for the teacher's
flow; the bought parts a design needs (pins, screws, nuts) on its card.

### 4.3 Cardboard, from pacxio (MIT: code and data portable with attribution)

pacxio (at e33ff31) has about 40 styles and a recipe engine that names 325 FEFCO and 130 ECMA codes. A recipe is a
**body, a seam, and a top and a bottom end**, and its ECMA codes follow one grammar (A{bottom}.{top}…). Worth taking:

1. **Check the trade codes** against its index before showing any: `rte` (*ECMA A55*), `tuckSnap` (*A60*),
   `autoBottom` (*A65 / B40*) and `uLiner` (*FEFCO 0904*, 0951?) look wrong. Then mark them `codeChecked`.
2. **Its proportions as the automatic sizes**, with their reasons on the card: a reverse tuck end's tuck
   min(0.2·W + 6, 25, 0.5·H) and dust flaps min(0.4·L, W); FEFCO 0201's flaps 0.5·W + 0.5t − 1, slots max(3, 2t),
   joint 35; the 0427 mailer's roll gap 3t + 0.5, ears 0.4·W (15 at least), height 6t at least.
3. **The recipe grammar under the carton's words**, so a carton built from words can say its code, and the
   recogniser can name a hand-built carton.
4. **Its checks**, with their fix sentences, in the export check: an end that does not close (rays from inside),
   a slot nothing goes into, a flap that sticks out past the box, a flap that pierces another, a hole a flap covers.
5. **Missing structures**, ranked: the glue-free 0427/0422 mailer (from existing parts; `DIELINE_DNA_PLAN.md` D6),
   a hanger or header top, a tear strip, a counter display, more end flaps (A40, A11, FEFCO 0204–0206, 0232/0233),
   a card grid or platform insert, a full-depth telescope on card, trays with inward ears or cut corners.
6. A *make a 1:1 sample first* nudge before the first cut of a new carton.

Clashes to settle first: pacxio is 2D-first and cutForge 3D-first (port the rules, not the geometry); wall numbering;
words (*snap lock* and *auto-lock* against cutForge's *snap* and *crash*; "lock" means three things); its line types
(cut, crease, perforation, partial cut, reverse crease) against cutForge's crease choices; the crash-lock bottom's
patent question (`CRASH_LOCK_OFFERED`); where its fitted ratios come from.

### 4.4 Presets that stay presets

Most of what makes a preset better is lost the moment the student changes it by hand (the template detaches). So:

- **Keep the settings after a hand edit where the design still reads as the preset** (the recogniser's record still
  fits the card): regenerate makes the template's boards and keeps the student's own boards, shapes and joints
  (`regenerate` already keeps added boards and their joints, shapes, and divider places). Detach only when the
  record no longer fits, and say so.
- **Joint choices are the design's**, not the template's (§1, §2; E above), so a preset's joints follow the lists
  after any regeneration.
- **A hand-built design that reads as a preset is offered its settings** (*This is a lidded box: use its settings?*):
  the same recogniser, run on hand-built designs, is also the first step of §5.

## 5. Nets of hand-built designs (proposal)

### 5.1 What was measured

Every route to the same box was built and its cut plan read back: the Box preset, *Extrude walls*, four walls grown
one by one, a lid grown by hand, Quick build's lid, the carton preset, and Make's *Fold it* (the unfolder). Sheets are
500 × 300 (card) and 600 × 400 (corrugated); *×6* is the sheets six copies nest on (a class's set).

- **For an ordinary box, a hand-built design makes exactly the dieline the preset makes.** An open 120 × 80 × 50 box
  is one piece with its base in the middle and four walls folded off it (a *cross*), on card four folds and four glue
  flaps, filling 79% of its box; walls grown one by one give the same net. On plywood every route is five boards and
  eight finger joints.
- **The waste is the shape of the net, not the route.** The same box as a *tube* (the walls in one strip, the ends
  closed by flaps, as a carton is made) is the efficient one, and no hand-built route offers it:

  | Box (×6: sheets for six) | As a cross (preset = by hand) | The same box as a tube | Make's *Fold it* |
  |---|---|---|---|
  | card 80 × 60 × 150, open | 2 pieces (split to fit), 5 glue, fill 55%, 6 sheets | 1 piece, 1 glue, 92%, 3 sheets | 1 piece, 4 glue, 78%, 3 |
  | corrugated 80 × 60 × 150, open | 1 piece 372 × 352, fill 33%, 6 sheets | 1 piece, 98%, 2 sheets | 1 piece, 78%, 3 |
  | card 120 × 80 × 50, open | 4 glue, 3 sheets | 1 glue, 86%, 3 sheets | as the cross |

- **The app's own fixes cut more folds.** Splitting a net to fit its sheet and *Use less board* can only cut folds, so
  they save sheets by adding pieces and glue joints (card 120 × 80 × 50: 3 pieces and 6 glue flaps to save a sheet).
- **Odd footprints:** an L-shaped card tray is 2–3 pieces where the unfolder makes 1; a card octagon 120 mm tall is 3
  pieces and 10 glue flaps against 1 piece and 8. A low octagon (40 mm) is the other way round: the tray's net wins.
- **Hand-built lids:** a lid grown by hand is glued shut (7 glue joints and no closure: a lid's closure needs a box
  record); Quick build's lid at full depth leaves its lip as a separate 118 × 22 sliver.

### 5.2 Why

- **R1. The net is the order the boards were built in.** A fold keeps two boards in one piece only if one was grown off
  the other (or it is a band or a tray's corner fold); nothing chooses the best set of folds (`netFolds`,
  `src/model/pieces.ts`). A wall can fold off its neighbour only through a tray's fix plan or an open-base tray.
- **R2. A box's corners are always seams** (`trayKinds`).
- **R3. Repairs are local and only cut.** `fixFlatNets` acts on overlaps and, last, cuts a wall off as a piece of its own
  (the extra pieces of the L and the octagon); `fitSplit` and `planSaveMaterial` only cut grown folds, and the latter's
  score has no cost for joints.
- **R4. A long strip cannot be split** (`canCut` refuses a strip's folds), so a tube longer than its sheet is just too
  big.
- **R5–R7.** A closure needs a box record (`reachFor`), and so does the recogniser (`mainOf`, `recordOf`): walls grown one
  by one are not a box to either (they are read as a *mailer*).
- **R8. The one global net search, the unfolder, serves only Make** (`unfold`, `src/model/unfold.ts`): it stops at the
  first one-piece net, and its score knows nothing of sheets.
- **R9. Nesting cannot change a net's shape**, and materials with a grain or flute turn only 0° or 180°, so a 372 × 352
  corrugated cross is one to a sheet.

### 5.3 Proposal: adapt the dieline to the design

The owner's idea, an algorithm that adapts a dieline preset to the design, is the first step; a general optimiser is
the second.

- **N1. *Better net*: recognise the box, offer the preset nets.** For a box the recogniser can read (a tray, and walls
  grown one by one once they are adopted as one), build on copies of the design the nets the same 3D box could have:
  the current cross; a tube with each end style the box can take (bottom snap, tuck or flaps; a tuck top for a hinged
  lid); the unfolder's net. Each candidate shows its pieces, joints by kind, sheets for the class (nested), board area
  and cut length; ranked by sheets, then joints, then cut length; the student picks one, one undo step. The pieces
  exist: `setTrayEnds(d, tray, { base: 'open', … })` already turns a hand tray into a tube (the measurements above), and
  `reassemble(…, { as: 'fold' })` gives the unfolder's net. New: `adoptTray` (walls of one height standing on a base's
  edges become a box record: fixes R5 and R7 too), and splitting a strip at a corner when it is too long (R4). Offered on
  the box's card and in *Use less board*, never applied by itself: it changes how the box is built (the base becomes end
  flaps), so the 3D shape, the inside sizes and the student's holes and drawings must stay (checked by the test).
  Card and corrugated only.
- **N2. A net planner for any design.** Every edge where two boards meet is a possible fold; the student's own choices
  (cut here, keep this fold), closures, bands and plywood's joints are fixed. Run the unfolder on the polyhedron the
  boards make (as `reassemble` maps boards to faces), keep searching past the first one-piece net within a time cap,
  and score pieces, then sheets for the class, then seams, then cut length. Its result is a net plan the solve applies
  (which joints fold, which are seams of which kind, which side carries the flap), in place of the tray-only fix plan;
  it also replaces `fixFlatNets`' last resort (cut the wall off) with folding that wall elsewhere.
- **N3. An honest *Use less board*:** show what a saving costs (*−1 sheet, +12 glue flaps*), count joints in its score,
  and let it re-attach walls and fold strips, not only cut.
- **Quick fixes, each on its own:** the lid's lip drawn from the trimmed edge (no sliver); a closure for a lid on walls
  grown one by one; walls grown one by one read as a box; why a corrugated full-depth lid is glued shut.

Tests for N1: for card and corrugated 4 mm at 120 × 80 × 50 and 80 × 60 × 150, a hand-built tray's candidates include
a one-piece tube with at most one glue or tab joint, no overlaps, a clean check, the boards in the same places
(±0.1 mm), and six copies on at most 3 sheets (card) or 2 (corrugated). For N2: the card L (80 and 120 mm tall) and
octagon (120 mm) come out in one piece.

## 6. Order of work

1. **Done on this branch:** §1 (A–C), §2.
2. **Quick fixes** of §5.3 and **D, E** of §1: small, each with its test.
3. **N1, *Better net*** (§5.3): the largest gain for the least risk; its candidates are built from code that exists.
4. **Presets:** the trade codes checked against pacxio's index, its proportions as automatic sizes, the fit-test piece in
   the download, finger plain ends (§4.2–4.3); then the glue-free mailer and the next plywood generators.
5. **A box is one thing** (§3.3), then **one editor** (§3.2) in two steps: *More…* remembered per card and nothing
   read-only first (small, no mode change), then levels in place of modes with Guided as a step bar.
6. **N2, the net planner** (§5.3), after N1 has shown which candidates students pick.
7. **Presets that stay presets** (§4.4).
