# Workshop controls: options beside the tools, one job's handles at a time

The owner, 21 December 2026: *"it is a bit unintuitive to choose the type of operation a shape does when it is in the
context card and other definitions are near tool bar … tool options should be near the tool bar, maybe nested and
cascaded at its side to make things less busy. The movement mechanism also needs a UX rework … gizmos need focus and
context dependency: when a new wall is grown the arrow that the user can grab is great but then the other sizing arrows
for the sides of the parent board are not relevant … the unified gizmo in the build from shapes is a bit too busy."*

## What was wrong

- **One decision in two places.** The footprint was chosen in a menu inside the rail, what the shape does in the card
  at the other side of the screen; a selected shape's operation was on the card again, as a second control.
- **Every handle at once.** A board showed size arrows, move arrows and up to three rings together. Nothing said which
  was which, or that a board also moves by dragging its body.
- **Handles that belong to something else.** A grown wall showed a width arrow, but its width is the length of the edge
  it stands on: pulling it changed the parent.
- **Build from shapes** drew move, lift, scale and three rings over the shape in one gizmo.

## The rules

1. **The rail side is for doing, the card side is for numbers.** What a tool makes, and what is done to the selection,
   opens out of the rail. The card keeps names, sizes and settings, and stays the selected thing's while a tool is on.
2. **Options cascade.** Tool → footprint → what it becomes → that choice's own options (Flat / Standing under *Board*,
   *Cut through* under *Cut out*). Only the chosen branch is open.
3. **One place for one choice.** A drawn shape waiting for its ✓ is changed by the tool's choice beside it, which says
   so (*This shape and new ones are*). After ✓ the tool's choice no longer reaches it.
4. **One job at a time.** Move, Turn, Size (keys 1, 2, 3) on boards, shapes on boards and 3D shapes alike. The stage
   shows that job's handles and one line that says how to use them.
5. **Only what belongs to the selection.** The jobs come from what is selected (`src/ui/jobs.ts`):

| Selected | Jobs | Opens on |
|---|---|---|
| A board on the floor, or put on another | Move, Turn, Size | Size (its body drags to move it) |
| A grown wall or lid | Move all, Angle, Size (its height only), and its hinge hoop with every job | Size |
| A divider | Move, Turn, Size | Move |
| A shape on a board | Move, Turn, Size | Move |
| A circle | Move, Size | Move |
| Text, several shapes | Move, Turn | Move |
| 3D shapes | Move, Turn, Size | Move |

   *Move all*: a grown board is joined where it stands, so it picks up the board everything stands on.

**Changed on 22 December 2026** (the owner: "once a shape is drawn its type … should be in the context card as all of its
features are"; the menu for a new shape "is great and shouldnt be touched"): what a *drawn* shape does to its board is on
its card, with *Cut through*, and the strip beside the rail holds only Move, Turn and Size. Until the ✓ the menu and the
card both show it, and either changes it. On the cut plan and face-on there is therefore no strip, only the tool's menu.
The same rule for 3D shapes (23 December 2026): *Solid* or *Hole* of the next shape is in the Shapes tool's menu, of a made
one on its card.

**Changed on 25 December 2026** (the owner: bending a grown wall "is possible but a bit unintuitive … adopt a rotation
gizmo from build from shapes and adapt it to our grow wall mechanism. it should always show when the grown wall is
selected unless joints or outline edit modes are toggled"): the **hinge hoop** (`src/views/HingeHoop.tsx`). It is the one
handle that does not wait for its job: it stands round the hinge whichever of Move all, Angle and Size is on, and goes
only with the joints view or an outline being edited. DECISIONS.md has how it turns.

## One piece, not islands

The owner, on the first version: *"it really needs to be a bit more nested, connected to each other in subtle beautiful
way, so it won't feel like we have floating islands party."*

- The levels stand flush: rail → footprints → options, or rail → the selection's strip. No gaps, one shadow around the
  whole outline, and the inner corners filled in (`--join`), so a level looks grown out of the one before.
- The chosen thing's colour runs into what it opened: the chosen tool reaches the rail's edge, the footprints are the
  rail tinted with it (`--rail-2`), the chosen footprint is a tab of the white options, and the chosen operation is one
  box with its own options inside it.
- It opens out from the rail in 0.17 s (not at all with reduced motion). Right-to-left mirrors all of it.

## Where it is

- `src/ui/Toolbar.tsx` (`.rail-fly`, the tool's flyout), `src/ui/DrawToolCard.tsx` (its options, also Quick's *More…*
  card), `src/ui/RailStrip.tsx` (the selection's strip), `src/ui/jobs.ts` and `src/ui/stageJobs.ts` (the jobs),
  `src/views/View3D.tsx` (which handles show), `src/sculpt/ui/SculptRail.tsx` and `SculptView3D.tsx` (3D shapes).
- The cut plan and the face-on view have a bar of their own and a sheet that starts beside the rail: there the
  flyout is one narrow column (`.flat`).
- Quick build and Guided hide `stage.jobs` (`src/easy/features.ts`): they keep the handles and the card they had.
