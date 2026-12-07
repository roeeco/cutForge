# A library of standard packages, opened in Workshop (milestones L1–L13)

6 December 2026, at `176c1a0` (main). pacxio read at `378fcc1`; the port in `PACXIO_PORT_PLAN.md` read it at `e33ff31`.
`roeeco/dielinegenerator` read at `6c70ed4` (§1.5).

The owner, 6 December 2026: *"I would like to have another mode in which the user just selects a package and modify it
from the FEFCO and ECMA catalogs we just ingested. maybe some are still missing. basically we'd like to replicate the
basic function of pacxio.dev/structures using pacxio database and algorithms and customise within the workshop
environment."* Only pacxio's open-source repository is used (MIT), for the owner's own use.

This plan is separate from `ONE_FRAME_PLAN.md` (the one frame and the shapes route) and continues
`PACXIO_PORT_PLAN.md` (Part A, the styles; Part B, known dielines offered for a hand-built box). Nothing here is built.

## 0. The idea in five lines

1. A fourth way in on the welcome screen: **Pick a standard package**. It opens a library of packages, each under its
   trade code (FEFCO for corrugated, ECMA for folding cartons) where it has one.
2. The student filters by what the package is for and how it goes together, picks one, sets the board and three
   sizes, and opens it. It opens in Workshop as a normal design: every board, flap and joint can be changed there.
3. The library lists only what CutForge builds clean. Today that is 46 packages, 27 of them with a code (48 and 29
   once the crash-lock bottom is released in L1, as the owner decided).
4. pacxio lists 455 codes (325 FEFCO, 130 ECMA). The plan grows the library family by family, cheapest first, so each
   milestone adds codes that work rather than names that do not.
5. An entry is a structure and its words, as a named style is. Nothing new is stored in a design.

## 1. What was found

### 1.1 pacxio's library and its data

`pacxio.dev/structures` shows 463 structures: 325 FEFCO, 130 ECMA, one common combination, and 7 pouches and labels.
A card has the code, a name, the family, the board, a line on how it closes, and a 3D or dieline picture. Filters:
*Use* (e-commerce, shipping, retail shelf, peg hook, display, gift, food, protect the product), *Material*, *How it
goes together* (no tape, opens and closes again, lock bottom, pre-glued, several parts), *Add-ons* (window, handle,
hang hole, holes, tear strip), *Calibrated only*, and 16 families by code. A box opens in pacxio's generator at any
size.

In the repository (`src/pacxio/engine/`):

- `fefco.py` (1717 lines): each code is a **recipe**, not a drawing: a body and two ends. The FEFCO catalogue's own
  text and drawings are not in the repository; the descriptions are pacxio's.
- `ecma.py`: the class A grammar `A{bottom}.{top}.{bottom wall}.{top wall}` over 8 closures (01 open, 10 four
  overlapping flaps, 11 reduced flaps, 20 tuck with dust flaps, 21 tuck with a hanger, 40 side tuck, 55 snap-lock,
  60 crash-lock) and the 130 listed codes.
- `catalog.py`: every entry's features worked out from its recipe (kind, board, closure, closes again, no tape, tags);
  `catalog_en.yaml`: English for series, closures, tags and all 325 descriptions; `combos.py`: one named combination.
- `slotted.py`, `tray.py` and 12 `tray_*.py`, `sheet.py`, `sets.py`, `side_tuck.py`: the generic builders the recipes
  run on. Each code is marked *calibrated* (14 on the site) or *standard* (read from the catalogue's sketch; many
  descriptions say what the sketch shows and pacxio does not draw).

The 325 FEFCO codes by how they are built (counted from the tables, read as text):

| How it is built | pacxio's tables | Codes | Series |
|---|---|---|---|
| A tube with two ends | `STYLES` 66, `SLEEVES` 3, `FOLDERS` 4 | 73 | 02 (36), 07 (20), 08 (9), 05, 04 |
| A tray: corners, rims, an optional lid | `TRAYS` 105, `MAILERS` 1 | 106 | 04 (79), 08 (12), 07 (11), 09 (4) |
| Several parts | `SETS` | 81 | 03 (25), 08 (18), 06 (11), 07 (9), 09 (8), 05 (7), 04 (3) |
| One strip folded on parallel creases | `SHEETS` 11, `INSERTS` 46 | 57 | 01 (11), 09 (42), 08 (3), 07 (1) |
| A polygonal tube | `NATIVE` | 8 | 08 (7), 07 (1) |

By series: 01 sheets 11, 02 slotted cases 36, 03 lid and base 25, 04 folders and trays 86, 05 sleeves 10, 06 body and
end panels 11, 07 ready-glued 42, 08 display 49, 09 fitments 55.

### 1.2 What CutForge builds today

Main holds the port: pacxio's 32 packaging styles as CutForge styles (`src/templates/styles.ts`), the ECMA grammar and
its 130 codes as data (`src/templates/ecma.ts`), pacxio's proportions (`src/model/cartonRules.ts`), measured traits
(`traitsOf`, `src/templates/dielines.ts`), and one internal catalogue of cards (`src/templates/catalogue.ts`).

Tested on 6 December by building each candidate with `chooseStructure` and `generate` on its board and running
`validate`: all 46 keep their words and come out with no issue, in 10 to 190 ms each. (The test was a throwaway and is
removed; L1 writes it properly.)

| Code | Structure and words | Board | Name today |
|---|---|---|---|
| ECMA A20.20.03.01 | carton: tuck, tuck, opposite | card | Reverse tuck end |
| ECMA A20.20.01.01 | carton: tuck, tuck, same | card | Straight tuck end |
| ECMA A20.21.01.01 | carton: tuck, tuck, opposite, hanger | card | Hanging reverse tuck end |
| ECMA A20.21.03.01 | carton: tuck, tuck, same, hanger | card | Hanging straight tuck end |
| ECMA A20.01.03.00 | carton: open top, tuck bottom | card | new name |
| ECMA A55.20.03.01 | carton: tuck, snap | card | Tuck-top snap-lock |
| ECMA A55.21.03.01 | carton: tuck, snap, hanger | card | Hanging snap-lock carton |
| ECMA A55.01.03.00 | carton: open top, snap bottom | card | new name |
| ECMA A01.01.00.00 | sleeve | card | Open sleeve |
| FEFCO 0200, 0201, 0202, 0203 | carton: open/rsc, rsc/rsc, overlap, full | corrugated | HSC, RSC, OSC, FOL |
| FEFCO 0210, 0211 | carton: tuck, tuck, same / opposite | corrugated | new names |
| FEFCO 0212 | carton: tuck top, rsc bottom | corrugated | new name |
| FEFCO 0215, 0216, 0221 | carton: tuck / rsc / open top, snap bottom | corrugated | new names |
| FEFCO 0240 | carton: tuck, snap, hanger | corrugated | new name |
| FEFCO 0330 | box: lift-off lid, rolled sides | corrugated | Rolled two-piece box |
| FEFCO 0422 | box: no lid, rolled sides | corrugated | new name |
| FEFCO 0427 | box: hinged lid, rolled sides, close *roll* | corrugated | Roll-end mailer |
| FEFCO 0501 | sleeve | corrugated | Open sleeve |
| FEFCO 0933 | grid insert | corrugated | Grid insert |
| FEFCO 0951, 0970 | insert: U, L | corrugated | U liner, Angle guard |
| no code (19) | inner-tuck, front-lock and tear-strip mailers; sealed-end carton; window carton; gable box; tray and lid; hinged-lid tray; open tray; locking tray; drawer box; rolled drawer; belly band; counter display; header card; flat card; insert platform; Z profile; accordion pad | as each style | as each style |

**Coverage: 27 of 455 codes (6%): 9 of 130 ECMA, 18 of 325 FEFCO.** Most of pacxio's catalogue is not in CutForge.
The port brought pacxio's 32 hand-written styles; the 455 codes come from its recipe tables, which were not ported.

### 1.3 Found on the way

- **Wrong ECMA numbers on the three hanger cartons.** In pacxio's grammar the wall number of closure 21 is the wall
  the hanger stands on, the lid hanging off the opposite one (`slotted.py`, `ecma.py`). CutForge's hanger is on the
  back, so the wall is 01; `ecma.ts` `endOf` returns 03 (the tuck's wall). `rteHanger` is A20.21.01.01, not
  A20.21.01.03; `steHanger` is A20.21.03.01 (the *Hang tab tuck end box* on pacxio's site), not A20.21.03.03;
  `snapHanger` is A55.21.03.01, not A55.21.03.03. `tests/ecma.test.ts` asserts the wrong one.
- **A gable carton reads as A55.01.03.00.** `ecmaCode` takes a gable top for an open top, as nothing is in `Tray.top`.
- **The crash-lock bottom is built but hidden** (`CRASH_LOCK_OFFERED = false`, `src/model/cartons.ts:355`, the
  owner's patent question). It holds back the 11 ECMA A60 codes and FEFCO 0700, 0710–0717 and others in 07 and 08.
  **The owner released it on 6 December** (question 3): L1 turns the switch on.
- **Names clash.** `src/ui/Library.tsx` is *Your designs*; `src/templates/catalogue.ts` is the cards. The new code
  lives in `src/standards/` and the screen is *Standard packages*.
- **The welcome screen's record says three equal ways and no gallery.** This mode adds a fourth way that is a
  gallery. It is the owner's request, so the plan follows it. The owner confirmed the fourth way on 6 December
  (question 1); the record of the welcome screen is brought up to date when L3 is built.

### 1.4 Not tested

Nothing was cut or folded. The 46 were built at their default sizes on one board each, not across sizes. pacxio's
code was read, not run. Its site's family of each code and its *Use* tags were read from the page, not from the
repository (the repository has the tags of `catalog.py`, which are fewer).

### 1.5 Compared with `roeeco/dielinegenerator` (the owner's)

Read at `6c70ed4` (11 October 2026): its README, `docs/`, its catalogue and generator lists; its geometry code was
not run. `DIELINE_GENERATOR_ANALYSIS.md` (21 November) already describes its construction grammar.

It is a 2D dieline generator for the FEFCO code, 12th edition: the same edition pacxio's table follows. It has no
ECMA, no 3D and no fold check.

| | dielinegenerator | pacxio |
|---|---|---|
| FEFCO codes in its catalogue | 324, and 0982–0999 as one family | 325 |
| FEFCO codes it draws | 226, and the 0982–0999 family | 325 (84 with something in the catalogue left out or drawn simpler, by its own descriptions) |
| ECMA | none | 130 |
| Outside both catalogues | 2 book families drawn (3 drawings), 25 planned, 198 design pages to compare | 1 combination, 7 pouches and labels |

**The two FEFCO lists are the same but for two codes.** dielinegenerator has 0982–0999 and not 0759; pacxio has 0759
and not 0982–0999.

**Packages dielinegenerator draws and pacxio does not have: three.**

1. **Pillow pack**, with a glued seam or with a tuck tongue into a slit (*Structural Package Designs*, Pathak, Pepin
   Press, pp. 305–306). Two panels, a glue joint, curved creases at each end. pacxio has no carton with curved
   creases (its *pillow pouch* is film). CutForge cannot fold a curved crease today; curved walls are parked. The
   owner chose to plan curved creases for it (6 December): L12 and L13.
2. **Hexagonal ring box** (book p. 299): two hexagonal caps on a strip of three walls, and a separate belt of three
   walls. pacxio has a hexagonal drum (0360: a sleeve and two caps) and a hexagonal tube (0730), not this. CutForge
   has a hexagonal box with a hinged or a lift-off lid: the same product, built another way.
3. **FEFCO 0982–0999**, the partition family: the codes give the number of boards, not a new shape. It is an
   interlocking grid, which pacxio draws as 0933 with any number of cells and CutForge as the grid insert. Unique
   as codes, not as a package.

**Codes both have, that dielinegenerator draws closer to the catalogue.** pacxio's own descriptions say where it
leaves something out or draws it simpler: 84 codes, 37 of them in series 08 and 20 in 07. dielinegenerator draws
all 49 of series 08 with their own parts, for example 0861 as a one-piece twisted net (pacxio: a square tube), 0845
as an elliptical sleeve with elliptical shelves (pacxio: an octagonal tube), 0858 with its corner supports and
separate base, 0870 as a one-piece staircase. For series 08, dielinegenerator is the better reference.

**Codes pacxio draws and dielinegenerator does not: 98** (series 03: 12, 04: 65, 07: 21). They include the ones
students want most: 0427 (the mailer), 0421, 0422, 0330, the fruit trays and the hinged-lid trays.

**Named in dielinegenerator, not drawn anywhere.** Its backlog indexes the book's 319 design pages (names and page
numbers only; no geometry, and the book is not in the repository). 25 families are planned, none in pacxio: gift
petal closures, a sealed aseptic pack, a tetrahedron, an octagonal tray with curved sides, a cylinder with a closed
bottom, a wrap with faceted ends, a gusseted grocery bag, a pouch with a hexagonal bottom, eight interlocking cubes,
a four-window carton, a sliding-ring carton, a hexagonal snap-lock carton, a wide-mouth curved box, a curved-crease
envelope, curved-wall cartons, a triple tapered carton, a roller box, a pentagonal carton, a diamond tray, a cuckoo
nest, house and other building cartons, a car, a modular tower, star cartons, baskets with lids. The other 198 are
held for comparison, most of them variants of tuck, seal and lock-bottom cartons, trays, sleeves, carriers,
partitions and pads that the catalogues already cover.

What it means for the library:

- For FEFCO, pacxio stays the source of recipes (it has all 325 and they fold); dielinegenerator is the second
  reference, used where pacxio simplifies, series 08 first.
- The three unique items go in as their own milestones (L11; the pillow pack in L12 and L13). The 25 planned families are not library entries: nothing
  draws them yet. Several are what *Build from shapes* makes (pentagonal, star, house, pyramid, tapered), which is
  `ONE_FRAME_PLAN.md`'s route, not this one.
- The FEFCO thumbnails and reference crops in dielinegenerator are © FEFCO and are not copied into CutForge; the
  library's pictures are CutForge's own illustrations.

## 2. What a student sees

1. Welcome screen, Workshop: a fourth card, **Pick a standard package**, beside *Start blank* and *Build from shapes*.
2. The library. Top: a search field (a code or a word) and three rows of chips:
   **What is it?** the families that have something in them; **It should…** the measured traits (closes again, no
   glue, locking bottom, double walls, hangs on a hook, a window, folds flat, tear strip, several parts);
   **Catalogue** FEFCO · ECMA · no code, and the board (card · corrugated). Chips in one row are *or*, rows are *and*.
   A chip that would leave nothing is hidden. Under them: a count and the cards, the common ones first (pacxio's
   `COMMON` order).
3. A card: the picture (the SVG illustration the sentence uses), the code as a small badge, the name, one line.
   At most twelve cards are drawn at first; *Show more* draws the rest.
4. Picking a card opens its panel beside the grid: a larger picture, name, code, description, its traits as short
   lines, **Board** (only the boards that make it), **Width · Depth · Height** (the structure's own size words, with
   their limits and reasons), and **Open in Workshop**. A size the board cannot make is refused with the range, as
   the sentence does.
5. Workshop opens on the 3D stage with the package. The box's card shows its template settings, and the code beside
   its name, until a hand edit (as any template design). Every Workshop tool works on it.

## 3. Decisions

1. **An entry is a structure and words** (`StdEntry`), as `StyleDef` is. The library does not add a design kind, a
   store field or a file format.
2. **A code is listed only where the engine builds what pacxio's recipe describes.** A deviation is written in the
   entry's comment and in `THIRD_PARTY.md`. A code is never shown on a design the words no longer describe.
3. **FEFCO codes on corrugated, ECMA codes on card**, as the catalogues are. A package with no code is offered on
   every board that makes it. The owner's answer to question 6.
4. **A style's code depends on its board.** The same words are ECMA A20.20.01.01 on card and FEFCO 0210 on
   corrugated; `StyleDef.code` becomes a code per board kind.
5. **Unbuilt codes are not shown to students.** They are counted in a coverage table for the owner (L1) and a dev
   page (L2). The owner's answer to question 4.
6. **pacxio's mapping is the check.** A code pacxio's tables give for a recipe CutForge builds counts as checked
   (`codeChecked`), with pacxio's commit recorded. The owner's answer to question 5.
7. **Traits are measured, not tagged** (`traitsOf`), stored on the entry for speed and compared with the measurement
   in a unit test. pacxio's *Use* tags are not copied; the families are.
8. **Workshop only** (`start.standards`, hidden in Quick build and Guided as `start.shapes` is). The level is
   not switched for the student. The owner's answer to question 2.
9. **Pouches and labels are out.** They are not folded board.
10. **pacxio's Python is not translated line by line** and not run by the app. Recipes are written against CutForge's
    ops, as in `PACXIO_PORT_PLAN.md`.

## 4. Rules for the implementer

- One milestone, one commit, with its unit tests. `npm run typecheck`, the unit tests, and a quick look in the dev
  app; no full e2e sweep (the owner's routine).
- English and Hebrew for every new text (`tests/i18n.test.ts`); the owner checks the Hebrew.
- Every entry is in the *every entry builds clean* test before it is listed.
- Each family names its pacxio source file in `THIRD_PARTY.md`, with the commit read.
- The tour is off; do not add tour steps. Do not touch `SITE_PASSWORD`.
- Mock or generated pictures and QA evidence stay local.

## 5. Milestones

### L1. The entry table, its build, and the codes put right (S)

- `src/standards/entries.ts`: `StdEntry { id, code?, catalogue, family, structure, words, sizes?, kinds, name, desc,
  traits }` and the 46 entries of §1.2. Families: tuck, lockBottom, seal, shipping, mailer, lidBase, hinged, tray,
  drawerSleeve, display, carrier, insert, card.
- `src/standards/build.ts`: `resolveStd(entry, material, sizes?)` (the structure's defaults, the entry's sizes and
  words, through `chooseStructure`; null when a word does not survive), `buildStd` (`generate`), `boardsFor(entry)`,
  `setSize` (through `choose`, so a refusal carries its range).
- `src/templates/ecma.ts`: closure 21's wall is the hanger's (01). `styles.ts`: the three hanger codes. `ecmaCode`
  returns null for a gable top.
- `styles.ts`: `code` per board kind (decision 4); the new coded combinations as styles so that the sentence and the
  box's card name them too: 0210, 0211, 0212, 0215, 0216, 0221, 0240, 0422, A20.01.03.00, A55.01.03.00.
- **The crash-lock bottom is released** (the owner, 6 December): `CRASH_LOCK_OFFERED = true` in
  `src/model/cartons.ts`. The sentence's word, the tray card's option and the two styles that wait on it come back:
  `autoBottom` (ECMA A60.20.00.01) and `crashRsc` (FEFCO 0711). `tests/c3.test.ts` follows the switch, so it needs no
  change. Both join the entry table once the *builds clean* test passes for them; they were not in the 46 measured
  for §1.2, because the switch was off. The comment above the switch and `SENTENCE_STYLES_PLAN.md` §0 record the
  owner's decision and its date.
- Names in English and Hebrew for the ten new ones.
- `src/standards/coverage.ts`: pacxio's 455 codes with series and how each is built (data, from L2's script or by
  hand for the counts of §1.1), and `coverage()`: listed, not listed, by series.
- Tests (`tests/standards.test.ts`): every entry on every board it lists keeps its words and validates clean, at its
  own sizes and at a second size; every ECMA entry's `ecmaCode` is its code; stored traits equal `traitsOf`; ids and
  codes are unique; every code is in pacxio's list. `tests/ecma.test.ts` corrected.
- Done when: the tests pass and the coverage table prints 29 of 455 (27 if either crash-lock style does not build
  clean, with the reason written down).

### L2. pacxio's index as data (S)

- `tools/pacxio-index.py`: reads `fefco.py`, `ecma.py` and `catalog_en.yaml` from a checkout of pacxio **as text**
  (Python's `ast`; pacxio is not imported or run) and writes `src/standards/pacxioIndex.json`: code, series, table
  (how it is built), the recipe where it is a plain literal, pacxio's English description, and the commit. It is
  run once and its JSON is kept in the repo as CutForge's own file (the owner's answer to question 7); the app never
  reads pacxio, and the script is run again only to take in a newer pacxio.
- A dev page (as `SentenceDev` is): all 455 with *listed* or *not yet* and the reason by family. Not
  linked for students.
- `THIRD_PARTY.md`: the index, its commit, the MIT notice.
- Done when: the dev page shows 455 rows and the counts of §1.1.

### L3. The library screen (M)

- `src/ui/Standards.tsx` and its CSS (`.std-*`, the welcome screen's tokens): the screen of §2, inside the start
  screen's frame (its header and *Keep working* stay). Pictures by `designPicture`, drawn one per frame and cached by
  entry, board and sizes.
- `src/ui/StartScreen.tsx`: the fourth way card (`start-standards`); `src/easy/features.ts`: `start.standards`.
- Open: `replaceDesign(buildStd(…), false)`, the 3D view, the Select tool.
- Texts in English and Hebrew (`std.*`): the way card, the rows' names, families, *no trade code*, the count,
  *Show more*, *Open in Workshop*, the empty result.
- Right to left: the panel on the left, chips mirrored.
- Tests: unit tests of the filter (rows *and*, chips *or*, hidden empty chips, search by code with or without dots);
  one e2e spec: open the library, filter to *no glue* and *corrugated*, pick 0427, set 200 × 150 × 60, open, the
  design has a hinged lid and rolled sides and no issues; the same in Hebrew.
- Done when: a student can go from the welcome screen to a 0427 mailer in Workshop in four clicks.

### L4. The code stays with the design in Workshop (S)

- The box's card and the parts list name the standard and its code while the design's words still are that entry
  (`styleOf`, `ecmaCode`); after a hand edit that breaks it, *Based on FEFCO 0427*, from `design.template`.
- The export's annotation line (`src/export/annotate.ts`) carries the code when it still holds.
- *Known packaging styles that fit* (`DielineOffer`) shows the code of each offered style.
- Tests: the name before and after a hand edit; the annotation.

### L5. Every ECMA code the engine's flaps already make (M)

The grammar needs no new flap shape for these, only where a flap may sit:

- a tuck top off the front wall with no hanger (as a flap list, `Tray.ends.top`, or the lid panel hinged on the front);
- a bottom tuck off the back with any top (the word `tuckFrom` is shown only when both ends tuck);
- the snap-lock's tongue on the back wall (55 on 01);
- a carton with its bottom open and its top closed (A01.20, A01.21).
- The carton's words: *top off the front / the back*, *bottom off the front / the back*, *bottom open*.
- Adds 16 codes (bottoms 01, 20, 55 with tops 01, 20, 21 on both walls: 25 with the 9 listed today), and, the
  crash-lock being released, 4 more on bottom 60 (A60.01.00.00, A60.20.00.03, A60.21.00.01, A60.21.00.03): 30 ECMA
  codes with A60.20.00.01 from L1.
- Tests: each new code builds clean on card at two sizes; `ecmaCode` gives it back.

### L6. The three ECMA closures CutForge lacks (L)

- **10, four overlapping flaps** (pacxio's `full_long`: the long flaps the whole depth, the end flaps half): a flap
  list of `full` and `half`; the wall number says which long flap lies outside.
- **11, reduced flaps** (glued): read `slotted.py` `reduced`.
- **40, side tuck** (no dust flaps): read `engine/side_tuck.py`; a new end flap kind and its closing check.
- Each: proportions in `cartonRules.ts`, a carton word, its fold checks, the reason on the card.
- Adds 100 codes: with the crash-lock released (question 3), every one of the 130 listed ECMA codes is then built.
- Tests: all codes of the grammar the engine now names, built clean at two sizes; pacxio's flap sizes at two sizes.

### L7. Strips and sheets as data: FEFCO 01 and most of 09 (M)

pacxio writes these as a length and a list of panel widths and bends (`_ins("W", ["L/2", "H", "L", "H", "L/2"],
[90, 90, 90, 90])`). CutForge's strip builder takes the same (`addStrip`, `addWrap`, `src/model/builders.ts`).

- A structure *folded strip* whose words are a profile from a table: widths as small expressions in L, W, H and v,
  and the bends. The 57 strip codes become rows of the table; the insert's U, Z, L, accordion and platform stay.
- Double folds (180°), rolled tubes and braces (0940–0948, 0971–0976) need the builder to fold flat and to close a
  tube on itself; those that do not build clean are left out and counted.
- Slotted kits (0930–0935) on the grid insert: one slot, a frame, mixed heights, wide slots (sets in pacxio's
  tables, so they count beyond the strips).
- Adds up to 55 codes (57 strips, 0951 and 0970 listed today). Tests: each row builds clean on corrugated 1.6 and 4.
- The owner's routine applies: a strip that does not fold clean is left out, not forced.

### L8. FEFCO 02 complete: the slotted cases (L)

36 codes, 11 listed today. The rest by pacxio's flap rules (`slotted.py`): flaps meeting in the centre (0204–0206), a
rim (0209, 0214, 0229), self-locking bottoms (0232, 0233, 0233.1), wings and thumb notches (0225, 0227), a locking
tab (0218), dividers on the flaps (0207, 0208), a joint in the middle of a wall (0228, 0230, 0231), snap-lock at both
ends (0220), the handle and hanger tops (0217, 0219, 0222, 0241, 0242), gusset flaps (0226). In that order: the flap
rules are lists of the kinds the engine has; the tops with handles and hangers are new parts.
Also the two folders and three sleeves that are tubes on their side (0409–0411, 0502, 0503).

### L9. Trays and hinged-lid boxes: FEFCO 04 and their kin (L)

106 codes on one body: a base, four walls, and a recipe of **corners** (glued flap on the end or the long walls,
inside or outside; locking; pre-glued gusset; open; rolled with ears; wrapped; cut corners), **rims** (a narrow strip,
a roll, stacking tabs), **double walls** (ends, long walls, all four) and a **lid** (none, two half lids, a hinged lid
with a tuck, a lip outside, a lock, dust flaps or none).

- Read pacxio's `tray.py` and `tray_*.py` and CutForge's tray (`Tray.corners`, `rollEnd.ts`, `closures.ts`); write
  the missing corner and rim kinds as words of the box; map each code as a row.
- First the ones on parts CutForge has: rolled walls on the long sides and on all four (0423, 0425), the hinged lids
  over rolled walls (0421, 0428, 0429), glued corners on either walls with and without a hinged lid (0452, 0453,
  0420, 0441). Then rims and stacking tabs (the fruit trays), display trays with a low front (0460, 08), cut corners.
- This is the largest family; it is split into sub-milestones when it starts.

### L10. Sets, ready-glued and display (L)

- **Sets** (81: lid and base 03, crossed sleeves 05, body and end panels 06, stands with shelves 08): a design with
  several parts sized to fit each other (pacxio's `sets.py`, its fits). CutForge has two-part designs (tray and lid,
  drawer and sleeve); a set is a list of entries and the play between them.
- **Ready-glued** (07): crash-lock (released, question 3), tuck-lock and glued-triangle bottoms.
- **Display** (08) and polygonal tubes (8).
- Planned in detail when L9 is done; the coverage table says what is left.

### L11. What only dielinegenerator has (M)

- **The hexagonal ring box** as a variant of the hexagonal box's card: caps on a three-wall strip and a three-wall
  belt, after `src/geometry/nonrectangular.ts` in dielinegenerator (the owner's code; recorded in `THIRD_PARTY.md`).
- **FEFCO 0982–0999** as codes of the grid insert: the code follows the number of boards. **Decided (the owner,
  6 December): not added.** The grid insert keeps FEFCO 0930 (two by two) and 0933; dielinegenerator's 0980 + N
  board-count codes are not taken up.
- **The pillow pack** needs a fold along an arc, which the engine does not have. It has its own two milestones, L12
  (the fold) and L13 (the package).
- **Series 08 after dielinegenerator's drawings** where pacxio simplifies: taken up inside L10, code by code.

**As built (6 December): the ring box.** A template of its own, `ringBox` (`src/templates/structures/ringBox.ts`), on
a card of its own (*Ring box*, beta) rather than a variant of the hexagonal box's: the hexagonal box is a cross body
with a hinged lid, this is one folded piece and a belt, so the catalogue tells them apart by their record (eight
boards, a wrap, three tuck flaps). Library entry `ringBox` (family *hinged*, card and corrugated; packshot 203).
Differences from dielinegenerator's `ring`:

- **The floor is grown, not a second cap.** The base is a hexagon; the back wall and its two neighbours fold up off
  it, and the lid is hinged on the back wall's top. The front wall and its two neighbours (the belt) stand on the
  base's far edges, material side inward, and are glued to the base and, at the two corners, to the row's ends.
- **The belt carries the corners' glue flaps**, not the row: the row's walls end clean. The belt's outer walls are
  shorter by the corner's mitre (`side − 2t/√3`) so their ends meet the row's walls' faces.
- **The lid is not glued.** It is the hexagon less a board and a clearance on its five free sides, drops in between
  the walls, and three tuck flaps on its far edges (away from the hinge) fold square down inside the belt and hold it
  shut. It rests on the walls with no joint: a *resting closure* (`restClosure`, id `rest:<lid>`), a closure
  connection that only lists the walls it covers, so the checks know the lid lies on them.
- **Corrugated has a smallest side** (`sideMin`: 29 mm on 1.6 mm, 33 mm on 4 mm): below it the glue flaps under the
  row's outer walls lie over the base's slanting edges in the flat net. Card goes down to 20 mm.

### L12. A crease along an arc (M)

The owner's choice, 6 December: plan curved creases now, for the pillow pack. This milestone is the fold itself, with
no screen. It does not reopen curved walls or the living hinge (milestones 45–48, parked): no hinge tool, no cut
pattern, plywood and corrugated untouched. `bands.ts`, `tambour.ts` and `bendPatterns.ts` are not changed.

**What the engine has today.** A board is flat and rigid. Material bends only in a *band*: a fold with a radius
between two flat boards (`bands.ts`), a tray's rounded corner (`wings.ts`), a round base (`round.ts`). A flap is a flat
polygon on a straight hinge (`Flap3d`). A crease can be drawn as an arc on a board (`BoardLine` with `bulge`), and it
exports as an arc, but nothing folds along it.

**The model.** Checked with numbers before writing this; nothing here is a guess about how card behaves beyond *card
bends and does not stretch*.

1. A board that bends without stretching is a cylinder: straight lines across it (rulings), all parallel, and any
   curve as its cross-section. In the pillow pack the rulings run along the pack's length.
2. A curved crease on such a board lies in one flat plane, which cuts the cylinder at a slant. The flap beyond the
   crease is the mirror image, in that plane, of the board carried straight on. A mirror image keeps every length, so
   the flat pattern is not changed by folding: the net is the one dielinegenerator draws.
3. One number drives the fold: the slope `a` of that plane against the board's thickness direction. At each point
   across the board, **the bulge is the crease's depth there divided by `a`**. Flat is `a` very large. Closed is
   `a = 1`: the flap stands square to the pack's length.
4. Closed, each flap reaches exactly to the other board's crease, and the two flaps of an end lie on one another.
   Checked at three points across: the flap's tip lands on the other crease to 0.001 mm.
5. So the closed pack is **twice the crease's depth thick** at its middle, and narrower than its blank.

| Blank across | Crease depth | Closed: across | Closed: thick | Halfway on the slider |
|---|---|---|---|---|
| 80 | 16 | 69.1 | 32 | 77.6 across, 16 thick, flaps lean 37° outward |
| 80 | 12 | 74.7 | 24 | |
| 80 | 8 | 77.8 | 16 | |
| 120 | 24 | 103.6 | 48 | |

**The limit.** The board's cross-section is found from its crease, and it exists only while the crease's steepest
slope against the board's side is no more than `a`. To close (`a = 1`) the crease may be no steeper than 45° where it
meets the side:

- a circular arc: depth no more than **0.207 × the board's width** (80 wide: 16.5);
- dielinegenerator's quadratic curve: depth no more than a quarter of the width (80 wide: 20).

dielinegenerator allows a depth up to a third of the width. Between a quarter and a third its pack does not close in
this model (real card closes it by buckling the flaps a little). CutForge refuses above the limit, with the largest
depth that works, as `choose` does for every other size.

**Decisions.**

- **A circular arc**, not the quadratic curve (the owner's answer, 6 December): it is what `BoardLine.bulge` holds and what DXF writes as an arc. The
  module takes the crease as a depth at each point across, so another curve is a change of one function.
- **Card only.** The model is the board's mid-surface; 0.5 mm of thickness is drawn on it, not solved. A curved crease
  cracks corrugated's liner and plywood does not take one. On other boards the package is not offered (hidden, as the
  sentence hides what a board cannot make).
- **The bow is a pose, not a solved state.** The solver, the net, the sheets and the checks keep working on flat
  boards. A board with curved creases is solved flat, as a pillow pack is glued and shipped; the bow is worked out for
  the 3D view, the way the fold slider and a shut lid are. This keeps the change out of `ops.ts` and `solve`.
- **Two creases on one board must agree**: mirror images, at the two ends of the same rulings. Anything else is
  refused with a plain reason. One board, one cross-section.

**Files.**

- `src/model/arcFold.ts` (new, pure, no three.js): `sagLimit(width)`, `crossSection(width, sag, a, n)` (the points of
  the bowed section and its width across), `bowPoint(board, p, a)` (a point of the flat board, or of its flap, in the
  bowed pose: on the cylinder before the crease, mirrored after it), `closedSize(width, sag)` and its inverse
  `blankFor(across, thick)` for the sizes a student types.
- `src/model/types.ts`: `FlapShape` gains `'lens'`; `EdgeFlap` gains `sag` (how far its crease goes into the board).
  A lens flap is the piece outside an arc crease: its outer edge bulges out by `sag`, its crease bulges in by `sag`.
  `FLAP_DEFAULTS` gets its entry. Nothing else is stored.
- `src/model/edgeFeatures.ts` (where flaps get their outline): the lens flap's outline and its arc crease line.
- `tests/arcFold.test.ts`: lengths kept (the distance between sampled points along the bowed board equals the flat
  distance to 1e-6); the flap's tip on the other crease when closed; the table above; refusal above the limit; the
  bulge grows steadily along the slider; `blankFor(closedSize(w, s))` returns `w, s`.

**Done when** the tests pass and typecheck is clean. Nothing shows in the app yet.

**Risk.** Small: the mathematics is closed and checked. One open point: `flapOutline` (`edgeFeatures.ts`) returns a
flap's score as one straight segment, and a lens flap's score is an arc. The implementer reads its callers first and
either widens that type or draws the arc as a crease line of the board.

### L13. The pillow pack (M)

One package, no trade code (*Structural Package Designs*, pp. 305–306, after `pillow(p)` in dielinegenerator's
`src/geometry/nonrectangular.ts`, the owner's code; recorded in `THIRD_PARTY.md`).

**The structure** (`src/templates/structures/pillow.ts`, registered in `registry.ts`; a style `pillowPack` in
`styles.ts`, group cartons, no code).

- Two boards, front and back, one fold along one long side, and the other long side closed by a joint the engine
  already has: a `glue` strip (dielinegenerator's variant 0) or a `lock` (its variant 1: a tongue through a slit, no
  glue).
- A lens flap (L12) on both ends of both boards; the back's two carry a thumb notch.
- Words: `close` ∈ `glue | tongue`; `thumb` yes or no.
- Sizes are **the closed pack's**: across, long, thick. `blankFor` turns across and thick into the blank's width and
  the crease's depth; long is the length between the creases' ends, so the room at the middle is long less twice the
  depth, and the sentence says so. Limits, from L12 and dielinegenerator: thick no more than 0.49 × across; the
  crease's depth no more than a third of the length; the tongue narrower than half the length. `choose` refuses or
  corrects with the reason, as cartons do.
- Solved flat: front and back face to face. **First step, a spike:** that a two-board sleeve folded shut solves and
  validates clean (a fold closing past square was put right on 6 December, `crease.ts`). If it does not, the fallback
  is one board with the creases as drawn lines and the whole pose from `arcFold.ts`; the net and the export are the
  same either way, and Workshop then edits one board instead of two.

**3D** (`src/views/bowMesh.ts`, used by `View3D.tsx` and the thumbnails).

- The flat slab's geometry as today (so windows, cut-outs and engraving stay), cut into 48 strips across, every vertex
  moved through `bowPoint`. Outlines and crease lines go through the same map.
- The fold slider: its first half folds the blank shut on its side crease, its second half bows it and closes the
  ends (`a` from large to 1). Assembly steps: fold, glue or tuck the side, press the sides, close one end, fill, close
  the other.

**The net and export.** Unchanged code: two rectangles, the side crease, the glue strip or the tongue and its slit,
four arc creases, four bulged ends. A test reads the DXF and finds the four creases as arcs, not as short lines.

**Checks.** `validate` clean on card at the default sizes and at the limits. The fold checks run on the flat state;
the bowed pose is not checked for collisions, and the record says so.

**In the library.** One entry, with the sleeves; traits measured: `flatPacks`, `reclosable`, and `noGlue` with the
tongue. A picture drawn closed, by the same bow mesh.

**Tests.** `tests/pillow.test.ts`: builds clean at five sizes and both closures; the blank's width and depth match
`blankFor`; refusals name the limit. The light routine after that: typecheck, unit tests, one look in the dev app at
the slider and the net. No e2e sweep.

**As built (6 December).** Done, with these differences from the plan above:

- The two boards are two boards (the spike passed): the back grows off the front's long edge folded shut (a grown
  fold at 0, as a folder's pocket), the glue strip a `glue` flap on the front's free edge folded in, and the tongue a
  `tuck` flap there, as wide as `min(0.4 × length, 50)`, with a cut slit in the back as far in as the tongue is long
  (dielinegenerator's). Not a `lock` joint: the two edges are not joined in the model, as they are not in the flat.
- The thumb notch is a word (`thumb`: none or notch, an add-on), not always on.
- Two styles: `pillowPack`, the structure as it starts (glued; an alias), and `pillowTongue`. Two library entries,
  with the sleeves, card only; traits measured: glued `flatPacks`; tongue `reclosable`, `noGlue`, `flatPacks`.
  `traitsOf` learnt that a glue flap on a free edge is glue, a folded piece lying shut ships flat, and a tuck flap
  closes again; no other entry's traits changed. Packshots 201 and 202.
- The bow mesh is its own grid over the board and its lens flaps (`src/views/bowMesh.ts`, `bow3d.tsx`), not the flat
  slab bent: a pillow pack has no windows or engraving yet, so nothing is lost; the day it has, the slab is bent
  instead. It is used on the stage, in the sentence's preview, in the thumbnails and in the library's pictures (`illustrate.ts`, on a coarser grid, its creases and the tongue's slit marked on it); on the stage it rests where the shut pack lay.
  On the stage the bowed boards are picked as their boards; their flaps and the glue strip are not drawn bowed.
- A board's line with a bulge is now written to the cut file as an arc when its board does not clip it
  (`lines.ts`), so the four creases are four ARCs in the DXF (a test reads them).
- The sentence does not yet say that the room at the middle is the length less twice the depth.

**Not in L13.** A curved crease a student draws on any board in Workshop and folds; curved creases on a carton's
walls (dielinegenerator's planned curved-wall cartons, wide-mouth curved box and curved-crease envelope would be the
next users). They need a board with more than one cross-section along its length, which this model does not cover.

## 6. Order and size

| Order | Milestone | Size | Codes listed after it |
|---|---|---|---|
| 1 | L1 entries, build, codes put right, crash-lock released | S | 29 (48 packages) |
| 2 | L3 the library screen | M | 29 |
| 3 | L4 the code stays with the design | S | 29 |
| 4 | L2 pacxio's index, the dev page | S | 29 |
| 5 | L5 ECMA on the flaps the engine has | M | 49 |
| 6 | L7 strips and sheets as data | M | up to 104 |
| 7 | L6 ECMA's three other closures | L | up to 204 |
| 8 | L8 FEFCO 02 complete | L | up to 235 |
| 9 | L9 trays and hinged-lid boxes | L | up to 339 |
| 10 | L10 sets, ready-glued, display | L | the rest |
| any time after L3 | L11 the hexagonal ring box, 0982–0999 | M | 18 codes and one package more |
| any time | L12 a crease along an arc | M | none: the fold only |
| after L12 and L3 | L13 the pillow pack | M | one package more |

L1, L3 and L4 are the mode the owner asked for, on what is built today. Everything after grows the library and can
stop anywhere. The owner's aim (question 8) is the student packages first: rows 1 to 7 and the first part of
row 9; rows 8 and 10 and the rest of row 9 wait for a later decision. S is about a day of this kind of work, M two or three, L a week or more; the *up to* counts assume
every code of the family builds clean, which the families' own tests decide.

### Where it stands (6 December 2026, end of session)

**Done:** L1–L7, L11 (the ring box), L12 (the arc crease) and L13 (the pillow pack). The library holds 196 packages;
the coverage table lists 179 of the 417 codes in scope (all 130 ECMA, 49 FEFCO) and 38 out of scope.

**The owner's priority list (6 December), 25 FEFCO codes, ahead of the order above.** Listed: 0240, the display trays
0803, 0817 and 0826, and 0425 as 0425.1 (rolled on all four walls, no inner ears). Left, in the order to take them:

1. **Trays (L9):** 0425 with its inner ears, 0403, 0416, 0435, 0436, 0444. They build on the tray's parts (corners,
   rolled walls, ears); new corner and rim kinds as words of the box.
2. **A tube on its side (L8):** 0411.
3. **Slotted cases (L8):** the handle and hanger tops 0217, 0241 and 0242 (new parts), the gusset flaps of 0226, and
   0228's joint in the middle of a wall with dividers (the owner: *an interesting way to learn how to mix in
   dividers*).
4. **Lid and base sets (L10):** 0307, 0314. A set (parts sized to fit each other) is not in the engine yet.
5. **Displays (L10):** 0840, 0841, 0842, 0847, 0854, 0861, 0873; stands with shelves, also sets.

**Then the rest of L8–L10** as the coverage table counts it. **Packshots:** a numbered prompt for every package (1–203) in
`STANDARD_PACKSHOTS.md`; the pictures are not made.

**Since (7 December, continuing the list):**

- **0416, 0403** (packshots 204, 205): two new words of the open box, *top flaps* (two half-width lid flaps on the long
  walls, their dust ears folded inside the end walls; `src/model/topFlaps.ts`) and *open corners* (butt joints: the
  walls only meet). 0416 is the end walls carrying the glued corner flaps plus the top flaps; 0403 the end walls rolled
  and locked into the base, open corners and the top flaps. As built, 0403's inner end walls lock into the base with
  tabs where pacxio presses their foot flat (`end_foot`).
- **0435, 0436** (packshots 206, 207): the fruit trays. A new word, *stacking* (`stackTab`): a tab up from the middle of
  each end wall's top and a notch in the base's edge under it for the tray below (`src/model/stackTab.ts`,
  `src/model/fruitTray.ts`), a rolled wall's rim and liner notched round it; and a third kind of top flap, *narrow
  rims* (a fifth of the inside across, at most 40 mm). 0435 is 0422 with the tabs; 0436 the end walls carrying the glued
  corner flaps, the narrow rims and the tabs. As built: 0435's inner walls keep their two lock tabs where pacxio has
  one (`lug_count: 1`); the hole in the base is a notch from its edge; 0436's rims end in the top flaps' dust ears, not
  pacxio's chamfered drop tongues. The top flaps are not offered with a finger cut in the front (it would cut the
  hinge).
- **0443, 0444** (packshots 208, 209): a new structure, the *folder box* (`folderBox`, beta, card and corrugated): base,
  back wall and lid in one strip, the end walls hinged on the back wall's ends, wings on the front's ends and the
  base's folded inside them, the lid's dust ears and tuck; a word for the lid's hinge, the back (0443) or the front
  (0444). No glue. As built: pacxio sandwiches the front's wing between layers; here every wing folds in one plane
  inside the end walls and they share it (the base's the lower half, the front's a strip at the front, the lid's
  ears the upper half), so the base, front and lid are a board and a clearance narrower each side than the back, and
  the lid closes between the end walls, not over them. Card's sheet takes it only up to about 160 by 50 by 100; a
  bigger net is cut into glued pieces as any other.
- **0425** (packshot 210): 0425.1 with *inner ears*, a new word of a tray rolled on all four walls (`innerEars`): the
  front's and back's liners run on into the side walls' pockets and carry an ear at each end, as deep as the corner
  flaps, folded square there (`FoldOver.ears`; `src/model/foldover.ts`, `setInnerEars`). A side's pocket is two boards
  deep (the corner flap and the ear), four layers in all, as pacxio's. The library's code for a design is now the entry
  that names the most of its words (0425 over 0425.1).
- **0411** (packshot 211): a slotted case on its side as the open box with the top flaps: the two half lids on the side
  walls (the long walls), each end the base's end flap standing as the end wall, the sides' flaps (the corner flaps,
  on the long walls) glued inside it and the lids' dust ears. As built: pacxio's tube has no glue anywhere and its
  end flaps are a slotted case's; here the sides' flaps are glued to the end, as the open box's corners are.
- **0217** (packshot 212): the carton's gable top, until now on card only, now also on corrugated: two roofs off the
  front and back walls meeting over the peaked end walls, a handle slot in each, and the snap-lock bottom. On corrugated it needs a deeper box (the roof's slope and the boards' thickness): at least 64 mm plus four
  boards deep (`gableMinDepth`), found by building. As built: the gable's parts are the card carton's; pacxio's end
  flaps with slotted triangles are the carton's peaked end walls.
- **0242** (packshot 213): the carton's hang tab folded double, a new word of the hanger (`hangFold`): a second plate
  off the header's top, folded flat down behind it, a little short of its root, the hang hole through both
  (`Tray.hanger.folded`, `reconcileHangers`). On corrugated with the tuck lid off the front and a snap-lock bottom. As
  built: pacxio's plates stand on the back flaps meeting in the middle, with a plate over the front half and the lid
  passing through a slot; here the header stands on the back wall and the lid tucks in before it.
- **Left out, not forced** (the dev page says why, `LEFT_OUT` in `src/standards/coverage.ts`):
  - **0241:** its two hang plates stand on the end flaps, back to back up through a slit in the middle of a full lid
    off the front. The engine has no lid slit with boards passing through it, and the header on the back wall would
    be 0242 again.
  - **0226:** its end flaps join the long flaps through triangles folded flat between them, a loop of creases. The
    carton's flaps are cut apart by slots, and the engine's gusset is a wall corner standing at 90°, not one folded
    flat in a closed top. It needs flaps as boards joined by a new flat gusset.
  - **0228:** its seam is in the middle of a long wall (two halves lapped), and a partition folds in off one half and
    glues inside the opposite wall. The tube's seam is always at a corner, and nothing grows off a seam across the box;
    dividers stand on a base, which a slotted case has not. It needs a seam at a point along a wall, and a board grown
    off it: the owner's *mixing in dividers* is a milestone of its own.
- **0873** (packshot 215): a new word of the tray's corner flaps, *glued outside* (`flapSide`; `Connection.flapOut`,
  the glue corner in `src/model/seams.ts`): the carrying wall runs on to the other's outer face, the other is cut back
  to the carrier's inner face, and the flap wraps round the corner onto its outside. 0873 is 0802 with it (pacxio's
  magazine rack). As built: the catalogue's U cut in the front is not drawn (pacxio's neither).
- **0307** (packshot 216): the box's lift-off lid with the corner words on both trays: the long walls' flaps glued
  outside the end walls, base and lid alike, the lid a board further out to clear the base's flaps (`lidGap`). As
  built: pacxio's 0457 trays hook their flaps in place; here they are glued.
- **0854** (packshot 214): the display tray's low front with the box's grid, three spaces by two: one long divider and
  two cross dividers slotted together. As built: a tray's base where pacxio's 0801 box has an auto-lock bottom, and the
  dividers rectangular at the box's height, not following the end walls' slope.
- **Left out, not forced** (`LEFT_OUT`):
  - **0314:** a sleeve with a cap at each end, three parts of two structures sized to each other; the engine's sets
    are a box and its own lid.
  - **0840, 0842, 0847:** floor stands, a shell with shelves or racks (0842 a slope-mouthed case under two shelves),
    parts sized to the shell that the engine has no structure for.
  - **0841:** a tube with a sloped mouth, closed at its foot with half flaps: the carton has no sloped mouth, and the
    box's sloped display tray would be 0817 again.
  - **0861:** the catalogue's tube of twisted triangles; pacxio reads it as a square tube, open at the top, its
    bottom flaps glued, which is the open-top case (0200) again.

## 7. Not in this plan

Pouches and labels. The 25 book families dielinegenerator plans and does not draw (§1.5). Curved walls and the
living hinge (parked), and curved creases beyond the pillow pack (L13, *Not in L13*). pacxio's renderer, its 2D kernel, CF2 and DXF R12 export. Its cloud pipeline (artwork, print
PDFs, preflight). Its *calibrated* marks: CutForge calibrates on the cutter. A search by product description (pacxio's
`suggest`); the sentence does that. Guided and Quick build (question 2). Merging the library into the sentence's
lists.

**Out of scope (the owner, 6 December, after L6):** the library holds containers, sleeves, divider sets and displays
only. FEFCO 01 (sheets, angles, U channels, the roll and the fanfold), pads, inserts with end tubes, the U liner
(0951), corner guards (0970–0976) and display headers (0880–0882) are not listed and not planned: 38 codes, named in
`src/standards/scope.ts` and shown on the dev page as out of scope. The five plain inserts and cards (header card,
flat card, platform, Z profile, accordion pad) left the library too. The Workshop structures that make them stay.

## 8. Questions for the owner, and the answers

Answered by the owner on 6 December 2026 unless marked open.

1. **Where does it sit?** **A fourth way on the welcome screen.** This changes the record of *three equal ways, no
   gallery*: four ways, and the fourth opens a library.
2. **Which levels see it?** **Workshop only.**
3. **The crash-lock bottom.** **Released.** It adds A60 (11 ECMA codes), FEFCO 0711 and opens most of series 07. L1
   turns it on.
4. **Codes CutForge does not build.** **Hidden from students**, counted for the owner on the dev page.
5. **Is pacxio's mapping enough to show a code?** **Yes**: a code pacxio's tables give counts as checked, with
   pacxio's commit recorded.
6. **FEFCO on card, ECMA on corrugated?** **No**: a code on the board its catalogue is for; the package without the
   code on the other board.
7. **Getting pacxio's index.** **The script reads pacxio once and writes CutForge's own JSON**, kept in the repo.
8. **How far?** **The student packages first** (the owner, 6 December): cartons (all of ECMA A), mailers, trays,
   sleeves and inserts, which is L1, L3, L4, L2, L5, L7, L6 and the first part of L9. The rest of FEFCO 02 (L8), the
   rest of L9, sets, ready-glued cases, displays and polygonal tubes (L10) are decided after that.
9. **The pillow pack.** Plan curved creases (L12, L13).
   - **Which curve?** A circular arc (it exports as an arc; it closes up to a depth of 0.207 × the width).
     dielinegenerator's quadratic curve is not used.
   - **Which sizes does the student type?** **Open.** The closed pack's across, long and thick (recommended), or the
     blank's fields as in dielinegenerator (length, panel width, curve depth).
