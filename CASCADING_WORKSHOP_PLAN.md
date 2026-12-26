# Cascading Workshop: one editor, simple first, everything one step deeper

The owner, 25 December 2026: *"im afraid preserving three modes is too cumbersome, but maybe cascading the complexity
of the same mode is the right way?"* and *"I'd like you to plan with me the cascading workshop exposure"*.

Status: **steps 1 to 3 are built** (26 December 2026). The owner: *"tutorials later - first build other step alongside the
relevant sections from step 1"*. The tutorial's timing was left as it is on `main`; step 4 is for people. It takes the place of the proposal in `OWNER_REVIEW_PLAN.md` §3.2, and
carries out its §3.3 (*A box is one thing*).

## 1. What was chosen (the owner, 25 December 2026)

| Question | Choice |
|---|---|
| What a click on a box selects | **The box first, then the wall** (or base, lid or divider) that is clicked again |
| The tool rail | **Words under all seven tools**; nothing hidden. Its *Details* tooltip becomes *Shapes* |
| The *Walls grow out of edges* tutorial | **When it is needed**: after *Start blank*, or the first time a board's edge is picked. Once for foldable board and once for plywood, as now |
| Missions | *"in platform's main welcome screen, as it was before"*: the ***Follow a mission*** card beside *Start blank*, opening the missions in the composer, as before 21 December 2026 |

## 2. The rules

1. **Two layers, never three.** A card shows its essentials; everything else is in closed sections below them. A closed
   section holds no other closed section.
2. **Closed, but named.** Nothing is missing, locked or greyed out for being advanced. A closed section says what is in
   it now (*Walls & joints: Fingers*), and shows its warning while closed.
3. **Fixed places.** Sections never reorder or unlock by themselves. One that was opened stays open for that kind of
   card (`viewPrefs.sections`, as now).
4. **One place per choice** (`WORKSHOP_CONTROLS_PLAN.md`): a control that moves up leaves its old place.
5. **No level switch, no beginner switch.**

## 3. What each screen shows

| Where | Seen at once | Closed, one click away |
|---|---|---|
| **Welcome** | The composer, *Start blank*, *Follow a mission*, the other ways in | The missions, in the composer |
| **Rail** | Select, Shapes, Divider, Text, Picture, Sketch, Ruler, each with its word | A tool's options, beside the rail, as now |
| **Box** (first click) | Name; inside or outside size; *Lid*; *Spaces*; *What goes inside* with *Make it fit* | Walls & joints; Make it move (where it applies now); Connect & align |
| **Base** (second click) | *Box ›* Base; its size; *Add from an edge* | As a wall |
| **Wall** (second click) | *Box › Front wall*; its size; *Add from an edge*; *Edit sketch* | Joints; Angle and endings; Connect & align; Pictures; Surface; Part settings |
| **Lid** | *Box › Lid*; the kind of lid; its size | As a wall |
| **Divider** | *Box › Divider*; its place and height; remove | Its joints; as a wall |
| **A board of no box** | Size; *Add walls all around*; *Add from an edge*; *Edit sketch* | As a wall |
| **A shape** | Its type and sizes, as the owner settled on 22 December | Unchanged |
| **Nothing selected** | The design's facts; its boxes as rows that select them; the template's sizes | Joints, Material and fit, Snapping, Sizes, as now |
| **Cut** | Unchanged | Unchanged |

*Lid*, *Spaces* and *What goes inside* are one row each, saying what they are now (*Lid: none*). A row opens in place.

## 4. Box first: how it behaves

- **First click** on any board of a box selects the box: all its boards light up and the box's card opens.
- **Second click** selects the wall under the pointer. While one of a box's boards is selected, a click on another board
  of that box selects it directly. **Esc** goes from the wall to the box, then to nothing.
- **The card's first line** is the way back: *Pencil box › Front wall*. It replaces *Box settings: height, joints, lid…*
- **Direct as today:** an edge, a shape on a wall, a row in the parts list, a piece in the 2D layout, and Shift-click.
- **Dragging** the box moves the box. **Delete** removes the whole box, and **Duplicate** copies the whole box.
- **A mission** opens with its box selected, so its essentials are the first card a student sees.

### As built: where it differs from the plan above

- **Pictures, Surface and Part settings are on the base's own card**, not the box's: they only ever changed the base.
- **Dragging a wall of the selected box moves the box only while *Move* is on.** With *Turn* or *Size* on it turns the
  view, as before; otherwise a student could not look around a box without moving it. The base moves the box always.
- **The second click counts when it is let go**, so turning the view from a wall does not select that wall.
- **A box described in the composer opens on its own settings, as before**, with nothing selected. They are what it was
  just described by, and changing it by hand on the box's card gives them up.
- **2D, the face-on view, *Joints* and *Outlines* select the board itself**, as before, so Delete in the 2D layout never
  takes a whole box.
- **A box selected as a whole is its base's plain panel selection; the base by itself has `alone: true`.** The other way
  round from the plan below: everything that selected a base already meant its box.
- **Which boards are a box's** (`src/easy/wholeBox.ts`): its base, its lid, what grows from or stands on those, and a
  loose board built into it (joined to two of its boards, or lying inside it). A board that only touches a box is not.

### What was measured

- **Many presets are not a box.** With default sizes on 3 mm plywood, 37 of 72 have one box, 1 has two, 34 have none.
  On card it is 6, 1 and 13 of 20. A board of no box is therefore selected by the first click, as today.
- **Some boards of a box are not known to be its own.** In 23 of those 37 presets, `boxBaseOf` finds no box for at least
  one board (the box's lift-off lid too). The parts list already pairs some lids with their box (`groupOf`,
  `src/ui/PartsNav.tsx`). Step 2 needs one shared rule: a board made as the box's lid, or joined to one of its boards,
  belongs to it; any other board is selected by itself.
- **Deleting the base today takes away only the base** (a box with a lift-off lid goes from 6 boards to 5) and leaves the
  walls standing. Selecting a box must not mean this, so Delete has to know that a box is selected.

### How to build it

A box selected as a whole is the panel selection of its base with one more field (`whole: true`), not a new kind. The
119 places that write `kind: 'panel'` keep working, and code or tests that select a board without the field get the board.
What has to read it: the stage's click, the highlight, the card, Move/Turn/Size, Delete, Duplicate, and Esc.
An open base (a carton, a sleeve) is shown by its first wall (`boxCardOf`), which must still count as the box.

The browser tests that click a box's wall on the stage will need a second click. There are 52 lines with `mouse.click`
in `tests/e2e`; not all of them click a box.

## 5. Steps

Each step can be used, tested and released by itself.

**Step 1. Getting started.** No change to how anything is selected.
- *Follow a mission* back on the welcome screen. The gate is one line in `src/ui/StartScreen.tsx`; a class's own list of
  missions keeps working.
- *What goes inside* gets its own section on the box's card, with *Make it fit* (`src/guided/fit.ts`). That code takes the
  design's first box; it must take the box the things are in.
- The tutorial's new start (`growTourDue`, `src/tour/`).
- Words under the rail's tools, in English and Hebrew.
- *Done when:* a student can open the pencil box, make it fit and download it without opening *Connect & align*, and no
  tutorial covers a finished box.

**Step 2. Box first.** §4, with the box's card from §3. A picture of the card in both languages comes first, for the
owner to approve.
- *Done when:* every preset passes a sweep where each board's first click gives its box or itself, and Delete, Duplicate,
  drag, Esc and undo work on a whole box in plywood, corrugated and card.

**Step 3. The other cards.** Wall, lid, divider and single board to §3's two layers. *Connect & align* splits: angle and
endings leave it, alignment stays.
- *Done when:* no section is inside another closed section, and every control of today is still on one card.

**Step 4. Watch students, then decide.** About five new students each make a pencil box for 12 pencils and download it
with no help. Write down where each one stops. The app records no usage, so this is the only evidence there will be.

## 6. Left out on purpose

- Quick build's bottom bar, read-only parts, locked levels and tools that unlock.
- **Stopping cuts that cannot be made.** Quick build refuses or shrinks a hole too near an edge; Workshop reports it. A
  gentle version may help, but it changes what experts can do: decide after step 4.
- **Build from shapes** keeps its own cards for now, and takes the same rules once step 3 has settled.
- **Deleting Guided and Quick build.** The phone uses `src/guided`, so that code stays.
