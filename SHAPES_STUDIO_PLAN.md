# The shapes studio: a sounder engine, an easier and better-looking shape stage, a customised waffle — plan

Status: plan, 2026-12-17, ordered by the owner the same day (§1): picking and Solid/Hole first (P1–P4), then the
engine (E1–E9), then the waffle with its slice gizmo. P1–P7 and E1–E9 are done on `claude/great-hamilton-vplcr8` (2026-12-17). Milestone numbers are given in `ROADMAP.md` when the owner approves
(the last built is 191); until then the steps are named by letter: **E** engine, **W** waffle, **S** shape stage.

**The owner's decision (2026-12-17), after `LAMINA_EVALUATION.md`:** no Lamina code and no Lamina service. CutForge's
own engine is upgraded, the start-from-shapes mode is made easier and better-looking, and production features come
next, the customised waffle first. Lamina (`marcelfarres/lamina` at `5df8d5c`, AGPL-3.0) is read for its approach
only, as `THIRD_PARTY.md` requires: each idea is re-designed in CutForge's terms and named in that file when it is
built. (That CutForge is not sold changes nothing here: AGPL binds copied code whatever the use, so the rule is simply
that nothing is copied.)

## 0. What a student sees today (checked in the app, 2026-12-17)

Plywood 3 mm, *Build from shapes*, a 120 × 80 × 70 box with a Ø50 × 110 cylinder standing in it (a solid, rising
40 mm above the box's top):

| What | Seen |
| --- | --- |
| Shape stage | Clean. The *Two ways to make it* tiles on the card repeat the bar's *Fold it* and *Build from boards*, the kind of duplicate path D removed elsewhere. *Fold it*'s second line, "· in Card 0.5 mm (thick paper)", begins with a stray dot |
| *Build from boards* | **The cylinder's six walls are left out.** The box's top gets a hexagonal hole, the cylinder's top is a loose hexagon joined to nothing, and the cut step says **Ready to cut ✓, nothing stops the cut**. The only sign is a note under *To look at*: "A hole's 6 walls are left out" |
| Camera after Make | Not framed on the made model: the top of it is cut off by the window's edge |
| *Fold it* (card) | Handles the same shape (2 pieces) |

The cause, from the code and `MAKE_ENGINE_REVIEW.md` §3: a face's inner ring is read as a hole. But a boss (a shape
standing on a face) also starts from an inner ring of that face. The rim seam (`rimGlue`) handles both for *Fold it*;
boards skip every inner-ring wall ("hole walls still left out on boards").

## 1. Order (owner, 2026-12-17)

*"Engine upgrades first. Before that … an easier and clearer way to select two shapes, turn a shape into a hole or
solid, and waffle mode should have a gizmo for customised rotation and placement of the resulting boards, while being
updated automatically to represent the shape they recreate."*

| Phase | Steps | Rough size |
| --- | --- | --- |
| 0 | P1–P4: picking two shapes, Solid and Hole (§1.1); P5–P7: snapping and the magnet (§1.2) | ~3–4 days, ~3 days |
| 1 | E1–E3, then E4–E9 | ~1 week, then 2–3 weeks in pieces |
| 2 | W0–W5, with the slice gizmo in W2 | 4–5 weeks |
| 3 | S0–S6 | 2–3 weeks |
| Later | W6 (stacked slices), 3D-file import | — |

Sizes are rough, by comparable modules here (`unfold.ts` 816 lines, `reassemble.ts` 863, `src/waffle/` about 1,600).

### 1.1 Phase 0: picking two shapes, Solid and Hole

Seen on 2026-12-17: every selected shape turns the same flat teal, so two selected shapes cannot be told apart; a
second shape is added only with Shift, Ctrl or Cmd (a tablet has none); cutting one shape out of another takes five
steps (select the cutter, set it to Hole, Shift-click the other, Combine), and the card says so in a tip.

- **P1. A selection you can see.** A selected shape keeps its own colour, tinted, with a teal outline; the shape under
  the pointer is outlined lightly, so the student sees what a click will pick.
- **P2. A second shape without a key.** One shape selected: the card's *Combine with another shape* starts a pick; the
  hint says *Click the shape to combine with Box 1*; the next click on a shape selects both. Esc or a click on the
  floor cancels. A hole that cuts nothing gets *Choose what it cuts*: the next click on a solid combines the two at once.
- **P3. Two shapes, three plain choices.** *Join them*, *Cut Cylinder 1 out of Box 1*, *Cut Box 1 out of Cylinder 1*,
  each naming the shapes with their colours. Hovering a cut shows the cutter as a striped hole on the stage before
  anything changes. With two or more shapes the card lists them, each with its own Solid/Hole switch and a button to
  leave it out of the selection.
- **P3b. The overlap, marked** (owner, 2026-12-17: *"when the user moves one object into another, the overlapped area is
  marked in a striped pattern of dark and light red"*; the same day the red was changed to amber, as red read as an
  error). Where a selected shape, or a new one being drawn, overlaps
  another, the common volume is drawn in translucent dark brown and amber stripes, seen through the solids round it with
  their colours showing between the stripes, and it follows a drag live. Every shape shows its edges, drawn over the
  stripes (owner, the same day). It is what a Combine works on; the two-shape card says so, or that they do not overlap yet. Shapes
  already combined into one group are one shape, so nothing inside a group is marked.
- **P4. Solid or Hole on one shape** is two large tiles near the top of its card, not a small switch among the fields.

### 1.2 Phase 0, added: snapping and the magnet

The owner, 2026-12-17, before the engine: *"snapping suggestions when dragging a shape from the shape library, and
snapping edges, faces and vertices when moving and scaling an object, and also parallel face snapping; and a magnet
tool that enables creating an object on a face"*, pointing at layerling (henmedia/layerling, AGPL-3.0). Its README was
read for what it offers (snap to other parts; put the workplane on any face; set shapes down on sloped faces); its
guide site was not reachable and no code was read. Everything below is written fresh (`src/sculpt/snap.ts`).

Before: a move snapped only by boxes (a box's sides and middle to other boxes' on the floor, its bottom to tops on a
lift); a size handle and a turn only to the grid and the turn step; a shape from the library could land only on the
floor or on a top.

- **What a shape offers.** Its corners (where its edges turn; not the points round a cylinder's rim), its straight
  edges and their middles, and its big flat faces with their middles, in the world, read from the kernel's mesh
  (manifold gives each flat facet a face id) and kept per shape and placement.
- **P5. Moving, turning and sizing snap.** A move (the floor square, an arrow, the lift) puts, in this order of strength:
  a corner, edge middle or face middle exactly on another's; a face flush against a parallel face (touching it, or level
  with it), or the floor; a corner on an edge; and after a flush face or an edge, the free direction left still lines up.
  With nothing near, each free direction lines up with some point of the shapes round it. Only where the move can put
  it exactly: a point at another height does not pull a move across the floor. A turn stops, within 4°, where a face of
  the shape is parallel to another shape's face or to the floor (facing it or the same way), beside the turn step. A
  size handle stops where the side it moves lines up with a corner or a middle of the shapes round it; the other side
  keeps the grid. Within 10 px on screen. Alt, or smart snapping off in the settings, turns it all off for a drag.
- **The marks.** What it snapped to is drawn in blue, apart from the selection's teal and the overlap's amber: a dot where
  it landed, a dashed line where it only lines up (or from a face to the face it is flush or parallel with), the face
  it lies on glowing and outlined, and one word (Corner, Edge, Middle of edge, Middle of face, Flush, Parallel, Lined
  up, Floor).
- **P6. Suggestions from the library.** A shape dragged from its tile, over the floor, lines up with the shapes round it
  and comes flush against their sides; over a top, the top glows and its middle, its edges' middles and its corners are
  shown as rings, and the shape snaps to them (or onto an edge).
- **P7. The magnet** (a rail button, key M): with it on, a shape dragged from the library lands on any face (a side, a
  slope, underneath), standing on it, turned to it, with the same suggestions; with the Shapes tool, a footprint can be
  drawn on any face and the shape stands out of it. Off, a new shape stands on the floor or on a top, as before; the
  workplane (W) still sets one plane for every new shape.

## 2. Engine: correctness first (phase 1)

### E1. Bosses on boards
- Tell the two inner rings apart by which way the wall from the ring leaves the face: into the solid's side of the
  face is a hole, out of it is a boss. Both are available in the face graph (the wall face's normal and the ring's
  face normal).
- A boss's walls become boards like any others. Their foot stands on the host board's outer face and is glued there
  edge to face (the `'face'` butt seam of milestone 187), or held by tabs through slots in the host where the
  material allows. The host board keeps its ring cut only where the boss is hollow.
- Tests: box + cylinder, box + box, cylinder + cone (a stepped tower), a boss on a sloped face; each on plywood 3 mm
  and corrugated 4 mm: no face of the shape missing, every board joined.
- **Built (2026-12-17).** `rimRings` in `src/model/reassemble.ts` sorts each inner ring by its edges' dihedral (over
  180°: the wall stands out of the face, a boss). A host ring whose edges are all boss edges is a foot: the host board
  keeps no cut-out there. The boss's walls are boards, each glued edge to face on the host's outer face
  (`joint.why.boss`), with no relief between the two (`boardReliefs`' `skip`). Glue only for now; tabs through slots
  in the host followed the same day (below). `tests/bosses.test.ts` covers the four cases on both materials, plus a real hole,
  which still gets its cut-out and its *hole wall* problem. Found on the way: a wedge alone on corrugated 4 mm already
  has two `val.flapPast` problems, so the test compares against the host alone.
- **Tabs, built (2026-12-17).** A boss's foot is held by tabs through slots in the board it stands on, on plywood, and on
  corrugated where the foot is as long as a closing seam's tabs need (`bossJoint` in `src/model/jointChoice.ts`). The
  slots follow the wall's lean, so a cone on a cylinder gets angled ones. A tab that cannot be cut there goes back to
  glued edge to face, and so does card, too thin to hold a tab in a slot. A student's pick of tabs or glued for the
  edge wins.

### E2. The made model must cover the shape
- **Coverage** (Lamina's idea, written fresh): sample points on the shape's surface and count those that lie on a
  board or a fold panel of the made model. Under 99% is a **problem** in the cut step, not a note: *"The model leaves
  out 6 faces of the shape (the cylinder's walls)"*, with the faces lit in 3D.
- *Ready to cut* is shown only when coverage passes and the export check passes.
- The same measure goes into `src/dev/makeProbe.ts`'s table, so every probe run reports it for the 40 shapes.
- **Built (2026-12-17).** `src/make/coverage.ts`: about 30 points a face, each kept back from every edge by the
  reach a joint there may leave bare, t·cot(θ/2) + 1 mm for a dihedral θ (E6's dᵢ: a wedge's 26.6° tip leaves 12.7 mm
  of a 3 mm board's face bare, as boards must). A point is covered when it lies on a board or fold panel as the model
  stands put together, within its thickness and outline (`foldDisplay`). Make keeps what is below 99% in
  `MakeSpec.uncovered` (the share and each face mostly left out, by its outline); `validate` says it as `val.uncovered`
  naming the shapes, a blocker, so *Ready to cut* waits; *Show* goes to 3D, where the faces are lit red. A hole
  shape's walls are not asked for (they are its cut-out, and a hole's face cannot be left open). Open faces neither.
  The probe's table has a *cover* column: of the 40 shapes, as fold on card and corrugated 1.6 every one is 100%; as
  boards on plywood 3 and corrugated 4 every one is 100% but the **torus (74%)**, whose own inner ring is left out as if
  it were a hole's: now a problem, lit. Making those walls as boards (like E1's bosses, glued inside) is a follow-up.

### E3. Frame the made model
- After *Fold it*, *Build from boards* and *Make again*, the camera frames the made model (it frames the shapes
  today).
- **Built (2026-12-17).** Make asks the 3D stage to frame everything (`frameAll`); the stage, opened afresh for the
  made model, used to put back the camera it had when it was last closed (`CameraKeeper`, two frames after it opened),
  undoing any framing: it now leaves a stage alone that opens to be framed, and the frame waits for the orbit controls
  so their target is the framed one. After Make the view is the one *Fit view* gives (`tests/e2e/make-cover.spec.ts`).

## 3. The customised waffle (phase 2)

PR #6 (`claude/waffle-mode`) has the waffle: two crossing families at 90°, spacing by count or distance, slices
dragged, added or deleted, consistent slot directions, one split height per crossing, labels with the partner's
number, a base plate, a steps view, and checks with fixes. It forked at milestone 43.

### W0. Bring it over, by path
- `src/waffle/**`, its tests and the `waffle` field, as `ROADMAP.md` §5.2 rule 14 says: no merge, the branch named in
  the commit. The hooks it needs are still on main (`OutcomeKind 'waffle'`, `OUTCOMES`, `outcomeHooks` in
  `pieces.ts`).
- It becomes the third outcome on the shape stage: *Fold it · Build from boards · Slice it*, on the bottom bar of
  ONE_FRAME and path D (Build · Details · Cut). Its card goes in Details, its steps view on the bar, its checks in the
  cut step.
- Its kernel work moves to the Make Worker (the unfolder already runs there).
- Done when PR #6's own tests and e2e spec pass on main, and a sphere, a torus and a house slice clean on plywood 3 mm,
  corrugated 4 mm and card.
- **Built (2026-12-17).** `src/waffle/**` and its four test files came over by path from `claude/waffle-mode` (no shared
  history with main any more, so no merge was possible either). What changed on the way: the `WaffleSpec` types and
  `Design.waffle`; a `slice` selection and issue target; `partOf` in main's `{ group, id, label }` form; its strings
  in English and Hebrew (*Waffle*, not the old *2 Waffle*; the tiny-bits line with its singular). On main a sculpture
  with no outcome is not made yet, so the tests' designs say `outcome: 'waffle'`. *Slice it* is the third Make button
  and the third choice on the workbench card (its picture the waffle's three-quarter thumbnail, *8 parts · plywood*,
  through a new `preview` hook on `OutcomeUi`, so `src/sculpt` still imports nothing from `src/waffle`). It clears
  boards an earlier Make left and stores only the outcome: the slices are cut from the shapes whenever drawn. Its
  stage 2 is the shape view with the waffle's own layer and card (`shapeViewHosts`), not the boards' Workshop view.
  The download and class submission count pieces, not boards, so a waffle can be sent. PR #6's e2e spec runs on main's
  path (Shapes, *Slice it*, steps, SVG with its parts counted, reload). A sphere, a torus and a house slice clean in
  plywood 3, corrugated 4 and card (`tests/waffleShapes.test.ts`). The kernel work stays on the main thread for now:
  each of those derives in under 45 ms here, so the Worker waits for a form that is slow.

### W1. Slots that hold in production
- **Fit:** a slot width per material from the profile's clearance, with a **fit-test strip** in the cut file: the
  slot at the design's width and ±0.1 mm, each labelled, so a class finds its fit before cutting a sheet (the same
  strip serves E7).
- **Through-slots:** where the crossing line leaves the material and comes back, one slot per stretch of material,
  and a through-cut where the stretch is a grazing chord.
- **Give way:** two crossing slices whose sheets still touch near the surface with no slot between them: the
  smaller one gives way, as boards do at a point (`boardRelief.ts`).
- **Slot ratio** per family, and per crossing on the selected slice (0.35–0.65), chosen automatically so no part
  splits (PR #6 already searches this).
- **Built (2026-12-17).** *Fit:* a waffle's fit test (the material drawer's *Download a fit test*) is its crossing
  slots, a row of half-laps: for each clearance tried, a strip slotted from the top and one from the bottom to half its
  height, each slot t + clearance as the waffle cuts it. *Give way:* the material two crossing slices share is measured
  across the other sheet's whole width (`acrossSheet`), not on their middle line alone, so two sheets that overlap at an
  inside corner where the line misses the solid now get their slots (before, none: they collided). *Through-slots:* the
  one split height per crossing already cuts every stretch along the line, and must (a part that spans two stretches
  would otherwise meet the other's material as it slides); a grazing stretch is the *thin* problem with its *Move the
  slice* fix. *Slot ratio:* searched automatically as PR #6 did; a per-crossing choice on the selected slice is left
  for W2's slice card.

### W2. The waffle a student can shape
| Setting | What | Notes |
| --- | --- | --- |
| Angle between families | 90° default, down to 60° | Angled slot width t_B/sinθ + t_A·\|cot θ\| + clearance (`MODEL_MODES_RESEARCH.md` §2); a warning under 75° on card |
| **The slice gizmo** (owner, 2026-12-17) | Select a slice on the stage: a move arrow along its normal and two rings, tilt and roll, about its own middle; type a number while dragging for an exact value | The slice is recut from the shape while it moves, so its outline always follows the form it recreates; its slots and every crossing slice's slots follow live. Crossings flatter than 60° are a warning. A moved slice is kept by offset and angles, so it stays put when the shape changes and is recut there |
| Spacing | By count, by distance, or **by hand** (dragging keeps the others where they are) | Exists in part |
| Ring slices | Each slice keeps only a wall of a chosen width | Saves material and looks lighter; a slot needs material on both sides, so the wall grows round each slot |
| Windows in slices | A pattern cut through each slice's middle, from the Workshop's cell grid (`src/model/cellGrid.ts`, last commit) | Kept clear of slots by the minimum ligament |
| Engraving | Each slice's partner lines engraved where the crossing slice goes, and the labels on the hidden face | Labels move off the outer edge so the finished piece is clean |
| Base | None, a plate following the footprint, or a plate with a rim; the plate's outline offset by a margin | Exists in part |
| Skip a slice | Delete one slice; crossing slices get no slot for it | Exists |

- **Built, the gizmo and the angle (2026-12-17).** Each slice has its own frame (`SliceFrame`: a point, its axes along
  and up the sheet, its normal), and a slice turned by hand is cut from the solid in that frame. The crossings work
  from the line where two planes meet (`crossLine`), in each plane's own coordinates, at any angle: the slot runs along
  that line (slanted in an upright slice that a tilted one crosses), as wide as t(1 + |cos θ|)/sin θ plus the clearance,
  the split height still searched so nothing splits. Upright and square, this is the old arithmetic exactly (the
  existing tests pass unchanged). Selecting a slice shows the move arrow and two rings about its middle, tilt (red,
  ±60°) and roll (blue, ±45°), each recutting the slice and its partners' slots live; the slice card has the same as
  fields with *Stand it straight*. The angle between the families is a field (60°–90°), with a note under 75° on card
  and corrugated. New warnings: two slices crossing at under 60° (*long and weak slots*), and two slices of one family
  turned into each other. Plate tabs stay on upright slices. The badge and checks styles came over from the branch
  (they had been left behind in W0, so a badge wrapped into a narrow column).
- **Built, the rest (2026-12-17).** *Windows* on the card: none, a ring, or hexagons, circles or squares, with the
  wall (at least 2t and the minimum ligament; 3t or 8 mm to start) and the window size. The room for windows is each
  part shrunk by the wall, less every slot grown by the wall, so a slot always has material on both sides; a ring
  takes all of it, a pattern only the cells that fit in it whole (`windowsIn`, written fresh, not the board cell
  grid: that one works on panels). *Partner lines*, a check box: on each part, the partner sheet's two faces engraved
  where it passes the part's uncut stretch, so the slices line up by eye. *Slot ratio:* the slice card lists its
  crossings, each with where the two slots meet (35–65% of the height they share), chosen automatically until typed;
  *Choose for me* gives it back; a typed one that splits a part is the usual warning. *Rim:* a frame glued on the
  plate's edge, cut from the same sheet as its own piece (`w:rim`), at most the margin less 1 mm wide so it keeps
  clear of the tabs' holes, drawn on the stage. *Labels on the hidden face:* in a waffle both faces of every slice
  show, so there is no hidden face; the labels already sit inside each part (its deepest point) and beside the slot
  mouths, and the export's labels switch leaves them off for a clean piece. *Spacing by hand* and *Skip a slice*
  were already there.

### W3. Checks a class can trust (approach from Lamina's `checks.py` and `slidein.py`)
- **Insertion:** slide every part along its slot direction and report the first thing in its way, by name (*"B3
  cannot slide down: A2's top is in its way"*).
- **Held by nothing:** union-find over parts joined by slots, plate tabs or glue; a part outside the main group gets
  *Add a slice through it* (exists on PR #6).
- **Thin spots:** shrink each part by half the minimum ligament and grow it back; what disappears is too thin, lit on
  the part.
- **Coverage** as E2, for the waffle's own outline against the shape's sections.
- **Built (2026-12-17).** *Insertion:* B parts slide down along their slots onto A. A part whose slots run different
  ways in its plane cannot slide (possible now that slices turn): a tilted A makes B's slots lean, but the A parts can
  still go up into B from below, so *"B1 cannot slide on: its slots for A1 and A2 run different ways"* is said only when
  neither order works. A B part with A material above it in its path, where no slot lets it pass, is *blocked*, naming
  the part in its way (the one split height per crossing cuts every stretch, so this is a safety net for turned and
  left-out bits). *Held by nothing:* union-find over parts joined by slots and plate tabs; a group of two or more cut
  off from the rest (from the plate's group when there is a plate) gets *Add a slice through it*; a part alone was
  already *isn't held by anything*. *Thin spots:* an opening by half the minimum ligament; only what parts a part in
  two counts (the points and horns beside a slot on a curved edge are not necks), lit amber on both faces, with *Move
  the slice*. *Coverage:* each triangle of the solid knows its shape; a shape is in the waffle when some slice crosses
  its surface where a part was kept (the crossing point is on that part's outline unless the bit was left out). A
  shape no slice goes through is named (*"No slice goes through Cylinder 2, so the waffle leaves it out"*) with a fix
  that adds an A slice through its middle; a shape hidden inside another is not asked for. Also found and fixed on the
  way: the two planes' distances along a crossing line now start at one world point, so a tilted slice's shared stretch
  is measured right.

### W4. Parts larger than the sheet
- A slice larger than the sheet is split across a line clear of its slots, joined by a puzzle tab (or a half-lap for
  plywood), both pieces labelled `A3-1`, `A3-2`. The same splitter serves boards (E5).
- **Built (2026-12-17).** A part too big for the sheet keeps its *larger than the sheet* warning, now with *Split it
  with keys*: from then on (a check box on the card turns it off) every part that does not fit is cut across with the
  boards' splitter (`planKeySplit`, E5), straight across its longer way into as few pieces as fit, dovetail keys every
  100 mm or so, glued. Its cuts keep a web clear of every corner of the outline, and a waffle part's slots and windows
  are corners of its outline, so no cut runs through a slot. The pieces are `A1-1`, `A1-2`, each remembering the part
  it was cut from, so the partners' labels and lines still find them, and they stand on the stage where the part did.
  A half-lap across the cut is left out: a flat sheet cut through cannot be halved in thickness on a laser, and the
  key does the same job glued.

### W5. Assembly
- The steps view gives the order the slide-in check found, family by family, each step with the part lit and its
  partner numbers.
- The assembly sheet (the spec sheet) lists the order and the fit the class chose.
- **Built (2026-12-17).** The steps follow the slide check (`Finished.order`): B slides down over A as before, or,
  where a turned A lets only that and there is no plate, B stands first and each A is pushed up into it from below
  (the steps view lifts it from under the sculpture with the arrow pointing up). The rim is glued on after the plate,
  and a slice cut in keyed pieces is glued whole (*Glue A1-1, A1-2 together at their keys*) just before it goes in.
  Each A step names the slices its slots take (*Stand A1 in place: its slots take B1–B4*), each B step the slices it
  goes over. The printed plan gets the same through a new `spec` hook on the outcome (so `src/ui` imports nothing from
  `src/waffle`): each piece's page says its step (*Step 3 of 8: Slide B1 down over A1–A4*), and every page the fit
  (*Slots 3.1 mm: a 3 mm sheet and 0.1 mm clearance*) and the order (*A1–A4 → B1–B3*).

### W6 (later). Stacked slices
- The fourth outcome, reusing W0's slicing: plane sections, the `laminate` joint (milestone 173) between layers, dowel
  holes in the area every layer shares, the next layer's outline engraved, ring slices to save material.

## 4. An easier, better-looking shape stage (phase 3)

### S0. Measure first
- A student run, as `MAKE_ENGINE_REVIEW.md` §1 did: ten tasks (a house, a rocket, a mug, a lamp, a chess piece, a
  name plate, an animal from shapes…), each timed, with what was unclear written down, in English and Hebrew, on a
  laptop and a tablet. Screenshots into `docs/shapes-review-<date>/`.
- What follows is the candidate list; S0 orders it and drops what the run does not support.
- **Done as an agent walkthrough (2026-12-17), not a class run**: `docs/shapes-review-2026-12-17/` (its README, the
  screenshots and the script). The ten forms were built in English on a laptop and in Hebrew on a tablet, with
  8–32 actions each. The order it gives is **S1** (with the stale *Two ways* copy, the stray dot, a hint that names a
  missing button, *Select all*, balls that keep their proportions and angle fields), then **S6**, **S3**, **S4** and
  **S5** (last and small). **S2 is dropped** as its own step: the card already pictures each way, and S1 lights that
  picture from the bar. A text shape needs its own plan.

### Candidates
| # | What | Why |
| --- | --- | --- |
| S1 | **One place to choose the outcome.** The bar keeps *Fold it · Build from boards · Slice it*; the card's tiles become a live preview of the pressed one (pieces, sheets, material) instead of a second set of buttons. The stray dot goes | Path D's rule: one tool, one place |
| S2 | **See it before you make it.** Hovering an outcome draws a ghost of it over the shapes: the fold's panels, the boards' edges, the slices' planes | A student sees what each choice does without undoing |
| S3 | **Starters.** A row of ready forms on the empty stage (house, rocket, mug, lamp, animal, letter), each a group of ordinary shapes the student can take apart | The empty stage is the hardest moment |
| S4 | **Materials on the shapes.** The shape stage shows the working material's look (card, corrugated, plywood) in place of plain colours, and holes as striped glass, as Tinkercad does | Prettier, and it says what the model will be made of |
| S5 | **The made model as a moment.** After Make, the model assembles itself once (the fold slider or the steps view, played), then stops | Shows what was made and how it goes together |
| S6 | **Problems in plain words with the place lit**: every *To look at* note and every problem names the part and lights it in 3D, with its fix button | Today's notes name the fault but do not show where |

**S1, built (2026-12-17).** The bar is the one place to press *Fold it · Build from boards · Slice it*. The card's
three tiles are pictures now (`figure`, `make-preview-{id}`), headed *What each way makes*. The bar's button under the
pointer (or with the keyboard's focus) lights its picture (`setHotOutcome` in `src/sculpt/outcomes.ts`). The board a
button switches to sits on its own line without the joining dot. The card's help text and the start screen name all
three ways. From S0's small findings:
- the move hint leaves out *Combine with another shape* when the card has no such button;
- the select hint names Ctrl+A, and the card has *Select all* when nothing is selected;
- a ball typed to a size stays a ball;
- Turn has three quarter turns (*Tip forward · Spin · Tip sideways*), dotted in their rings' colours, that keep the
  shape's lowest point where it was (`turnQuarter` in `src/sculpt/arrange.ts`).
Tests: `tests/shapesS1.test.ts` and `tests/e2e/shapes-port.spec.ts`.

**S6, built (2026-12-17).** A problem says where it is, and the place is lit. `src/make/where.ts` maps a Make
problem's faces and edges to the made boards cut from them (`Panel.src.face`) and to the shapes those came from.
- The Make card's *To look at* rows add *On Box 3 and Box 4: Base 1 and Back wall 5*.
- The pointer on a row lights its boards on the stage, with the rest faded (`litParts`, over any selection). A tap on
  *Show* keeps them lit (`litPinned`) until *Hide*, another Make, or the card goes; a tablet has no pointer.
- A refused edit's note names the boards in the design it would have made, not the current one. The S0 rocket's
  *Panels 3 and 19* (names from nowhere) now read *Side 4 of 13 and Side 4 of 12 run into each other*, with
  *On Cylinder 1 and Cone 1*. *Panels* went from the message, and its link wraps inside the note.
- With several problem badges on a waffle, each is its slice's label (*! A2*), with its words under the pointer or
  when the slice is selected. The S0 snowman's three badges no longer pile up.
- The rocket's refusal itself, found later the same day, was not the unfolder's. A shape's size was measured on its
  faceted body, and a circle of a segment count that is no multiple of 4 is narrower than itself on one side: the
  cylinder typed 60 wide was made 60.03 and moved 0.005 mm, the cone typed onto it did not quite meet it, and the
  slivers between them were faces too small to fold. `circleSegments` is a multiple of 4 now, so a typed size is
  exact, and Make lays each shape on a 0.05 mm grid first (`facetedCopy`), so designs saved with the hair make too.
  The S0 rocket, fin and all, is one piece on card, ready to cut (`tests/rocketFold.test.ts`).
Tests: `tests/shapesS6.test.ts`.

**S3, built (2026-12-17).** Under *Add your first shape*, *or start from a ready form*: House, Rocket, Cup, Lamp,
Dog and Tree (`src/sculpt/starters.ts`), each with a small line drawing. A tap puts the form on the stage as one named
group of ordinary shapes, selected and framed. The student can resize it, work inside it or ungroup it. The S0
run's dog took 32 actions; this is one. Each starter makes the way its test makes it, with no problem to look at:
the house and lamp from boards, the rocket, cup and tree folded, the dog sliced (`tests/shapesS3.test.ts`). The
tree was sliced at first, but its cone tips were too thin to slice. *Letter* waits for a text shape. Tests:
`tests/shapesS3.test.ts` and the S1/S3 case in `tests/e2e/shapes-port.spec.ts`.

**S4, built (2026-12-17).** The shape stage draws a solid in the working material's colour: paper white for card,
kraft for corrugated, birch for plywood (`materialTint` in `src/sculpt/ui/colors.ts`), with the material's roughness.
A quarter of the shape's own colour stays in it, so two shapes are still told apart (P1). The card's swatches follow
the stage. The stage's *Colours* button, beside *Follow*, puts the plain colours back (`viewPrefs.shapeColours`).
Holes keep their striped look, and the overlap stripes read on all three materials. There are no textures: the
kernel's meshes have no UVs to lay a grain on.

**S5, built (2026-12-17).** Two of the three ways already played once after Make. *Fold it* folds up over 1.5 s
(`playFold`). *Build from boards* brings the boards in one after another (`playAssembly`, milestone 40); the S0
screenshots caught that part-way. *Slice it* now plays too: the A slices, then the B slices, each slides down into its
place over the same `assemble` time (`WaffleLayer`), in the steps view's order (W5, *B down*). Then it stops.

## 5. Engine upgrades (phase 4, each on its own)

| # | Upgrade | Helps | Size |
| --- | --- | --- | --- |
| E4 | The unfolder's restarts also try the *strip* weighting (edges across the model's main axis first) and the *area* weighting, keeping the best | Fewer pieces on cylinders, cones, lofts, rockets | Small |
| E5 | Splitting a board or fold piece too big for the sheet, with puzzle tabs or a half-lap (shares W4's splitter) | The open item *splitting card boards across sheets* | Medium |
| E6 | A thick-sheet check: a face keeps some area only while Σ dᵢ·Lᵢ ≤ 2·area, dᵢ = t·tan(θ/2) | Corrugated and thick card on small curved forms | Small |
| E7 | A fit-test sheet from the design's own joints (fingers, tab and slot, waffle slots) at the chosen kerf and clearance | Fewer failed cuts | Medium |
| E8 | Holding bridges on the cut layer, an export option for plywood | Parts dropping through the bed | Small–medium |
| E9 | An overlap test by union area at vertices where faces fan past 360° | Saddle shapes (dents, T-pipes) | Small |
| — | No-fit-polygon nesting | Only if a measurement on the preset sheets shows it saves board | Measure first |

**E4, built (2026-12-17).** `weightFamilies` in `src/model/unfold.ts`: after the plain order, one pass each with
bands (edges along a main axis first) and gores (across it) for each of the three main axes (`mainAxes`, the spread of
the edges), and big faces first; then the jittered restarts exactly as before (the same seeded jitter, so no net found
before is lost but to the time cap). The probe, fold on card 0.5 and corrugated 1.6: the corrugated cylinder and cone
2 → 1 piece (found on the second pass, not after 40), two crossed cylinders 5 → 4, the card cross of holes on 1 sheet
not 2, and the rest the same, in about the same time. The twin spheres, which run into the 2 s cap, end on another
one-piece net with a few more *flap past* problems (card 15 → 16, corrugated 11 → 14): the score counts pieces and
dropped flaps, not those.

**E5, built (2026-12-17).** Milestone 184 already cut a plywood board too big for its sheet into pieces joined by
glued dovetail keys (`keySplit.ts`, *Split with keys* beside *Fix*). The splitter never depended on the material; only
the offer and the plan were held to plywood. Both are open to card and corrugated boards now (a made model's boards
too), so a long card or corrugated board is cut across where it crosses nothing, keyed and glued
(`tests/plywood184.test.ts`, card 0.5, corrugated 1.6 and 4). A fold piece too big is still split by the unfolder,
along its cuts, into pieces that fit; one face bigger than the sheet still says so and offers a smaller shape. A
half-lap join waits for W4's splitter.

**E6, built (2026-12-17).** `thickFaces` in `src/model/polyhedron.ts`, on *Fold it* only: a face whose folds would
take Σ t·tan(θᵢ/2)·Lᵢ > 2·area is one problem on the Make card (*N faces are too small to fold in a 4 mm sheet*,
with *Fewer faces*). What it found: the face counts Make picks by itself (`autoFacets`) already keep faces wide enough
for the sheet, and a tiny or narrow face is said by its own check first, so it is a net under those. Across cones,
pyramids, gems, wedges, roofs and prisms of 10–80 mm, flat to tall, on corrugated 1.6 and 4, it alone caught a squat
cone (Ø20 × 10) in corrugated 4. Faces another check names are not said twice.

**E7, built (2026-12-17).** `src/export/fitTest.ts`, *Download a fit test* in the material drawer's calibration,
beside the bend test: a row for each joint the design uses (fingers, tabs and slots; else its material's), and in it a
pair of small boards meeting at a corner for each clearance tried (the material's, a step tighter and a step looser:
0.1 mm on boards, 0.05 on card), each pair labelled. The boards are made by the engine itself (`growPanel` and
`pieceCopies`), so the fingers and slots are the design's own at that clearance. Waffle slots join when the waffle
does (W0).

**E8, built (2026-12-17).** `src/export/bridges.ts`, *Holding bridges* in the download dialog's more options, on
plywood only: each piece's outline is cut as open runs with gaps left between them, so the piece stays in its sheet
until the whole sheet is cut. A gap is max(0.4, 0.15·t) wide (0.5 mm in 3 mm plywood), about one every 150 mm of
outline (2 to 8), on straight runs and at least 3 mm (or 3 gaps' width) from their ends, the board's longer plain
edges where it has some rather than its fingers' sides. Holes, scores and the guide layer are cut as before; a round
piece with no straight run long enough keeps its whole outline. It applies after kerf compensation, changes only the
file, not the design, and is not offered with printed pictures (their registration marks keep clear of whole
outlines).

**E9, measured, no change needed (2026-12-17).** Lamina tests a net by union area because shapely's predicates miss a
fan past 360° at a saddle vertex. The unfolder here never relied on such predicates: it measures each pair of placed
faces' shared area exactly (separating axes for convex pairs, polygon clipping otherwise), and a pair overlapping
anywhere, a saddle's wedge included, refuses the join. Measured on an L, a plus, a T-pipe and two crossed pipes
(2 to 28 saddle vertices each) in card 0.5, corrugated 1.6 and 4: every piece's union area equals the sum of its faces'
areas, and the export check (`netOverlaps`) finds nothing on the made model. With a thickness, what faces share beyond
their creases is the corner slivers a crease's shift leaves, no larger at a saddle than on a shape with none.
`tests/saddles.test.ts` keeps it so (and fails, every case, with the face check switched off).

## 6. Questions for the owner

1. Phase 1 before the waffle, as above? It fixes a model that cuts wrong while saying it is ready.
2. Is the waffle's third button called *Slice it*?
3. Which waffle settings matter most in class: angled families, tilted slices, ring slices, windows? The table in W2
   is ordered by guess.
   *Answered (owner, 2026-12-17): the waffle is not important in class for now.* W6 (stacked slices) and the waffle's
   remaining items wait; the fold and the boards come first.
4. Should S0 (the student run) happen before any shape-stage change, or go straight to S1 and S4?
