# CutForge: dieline DNA: plan (milestones D0–D10)

Status: plan, written 2026-11-19 from `1c4cb96` (milestone 73); **rebased 2026-11-19 onto `origin/main` at `3709043` (milestone 91), then onto `1917440` (the fold overhaul) and merged with `SENTENCE_BUILDER_PLAN.md` and `GUIDED_MODE.md` (`ROADMAP.md` §5)**. Nothing here is built.

**Read first.**
- **Base: `origin/main` at `1917440` (milestone 91 and the fold overhaul; see §0's last rows).** Milestones 74–91 (`ROADMAP.md`) landed between the first draft and this one: lines and crease styles, the grow card that closes a box, the lid generator, the library, projects, sizes, the dieline legend and the spec sheet. §0 lists what that changes in this plan; the milestone sections are corrected in place and marked **(rebased)** where they changed. Do not build on `claude/waffle-mode` or `claude/guided-mode`. Line numbers drift: grep for the name before editing.
- **Numbers.** `main` ends at 91. **`ROADMAP.md` §5 holds the real numbers** (92–118), ordering these milestones with `SENTENCE_BUILDER_PLAN.md`'s S1–S7 and `GUIDED_MODE.md`'s G1–G7; this file names them D0–D10. D4, D6 and D7 get numbers when the owner says go. Commit messages carry both (`Milestone 111 (Dieline D3a): the edge-feature registry`).
- **How deeply each part was checked.** First draft: `Plan2D.tsx`, `geometry.ts`, `pieces.ts`, `foldView.ts`, `export/*`, `store.ts`, `Inspector.tsx`, `EdgeBar.tsx`, `features.ts`, `fix.ts`, the golden harness. Rebase: the diff `1c4cb96..3709043` (96 files), `PROGRESS.md` and `DECISIONS.md` for 73–91, and the names this plan calls re-grepped on `3709043` (`View`, `ONLY_3D`, `Inspector.tsx` edge card, `TopBar` tabs, `App.tsx` view switch, `Plan2D` layout and props, `pieceCopies`, `adapt.ts`, `pieces.ts`, `extrasByPanel`, `flapOn`, `three-geom.ts` flat adds, `reachFor`, `MATERIALS`, `sizes.ts`, `annotate.ts`, `spec.ts`, `offset.ts`, `download.ts`, `split.ts`, `nest.ts`, `goldenDesigns.ts`, `EdgeBar`'s grow and flap blocks, `easy/lid.ts`).

## 0. What changed on `main` since the first draft (rebase notes)

| Built on `main` | Milestone | What it changes here |
| --- | --- | --- |
| `Panel.lines: BoardLine[]` with types *cut · crease · perf · cutcrease · guide*, dashed per material (`src/model/lines.ts`: `lineContours`, `lineDashes`, `clippedLine`); the *Line* footprint in the Shapes menu; a board's card lists its lines (`LinesUI.tsx`) | 83, 84 | **D7's prerequisite is met.** D7 starts with its spike. A line cannot be selected on the stage yet, so *Make it a fold* goes on the line's row in `LinesUI.tsx`. D8's `perf` layer reads `Panel.lines`. |
| `Connection.crease?: 'perf' \| 'cutcrease'` (absent = score) on a fold's joint card | 85 | D8: a perforated or cut-crease fold already exports as dashes on CUT; the artwork template puts those dashes on `perf`, not `cut`. Only per joint, not design-wide. |
| `annotations(d, copy, name)` (`src/export/annotate.ts`): board names, the blank size, *glue* on each glue flap; the cut plan's legend and *Dimensions* button (`ViewPrefs.planDims`); guide-layer text in the download | 89 | D8 takes its `labels` layer from `annotations()` and its legend wording from the cut plan. *Where glue lands* (the area on the other board) is **not** built: D8 hatches the glue flaps themselves and leaves the landing area for later. |
| The spec sheet: `specPages`, `specPage`, `fitScale`, `SpecText` (`src/export/spec.ts`), *Print a plan* in the download dialog | 90 | D8 reuses its per-piece loop (copy 0 of each kind of piece) and title block text. Still missing: bleed, safe zone, spot colours, PDF. |
| **`src/model/sizes.ts` and `tests/sizes.test.ts` now exist** with another meaning: `Design.sizes: BoxSize[]`, `applySize(master, size)` (rows *Name · W · D · H*) | 88 | **Name clash with D5.** D5's size intent goes in `src/model/boxSize.ts` and `tests/sizeIntent.test.ts`. A size row's numbers are read in the design's size intent (see D5). |
| The grow card that closes the box: `closeChoices`, `closeChoice`, `closeAsGo` (`src/easy/lid.ts`, `src/views/ghost.ts`), `GrowOptions.closeAs`, the snapping height arrow | 77, 78 | D2's ✓ calls `closeAsGo` when `closeChoices` is not null, else `doGrow`; its height handle reuses the 3D arrow's snap marks. D2's dev look now says *Closes the box* with picture choices. |
| The lid generator: *Cap · Flat · Drop-in*, `boxLid` / `setBoxLid` (`src/easy/lid.ts`); lids of their own beside the box (`lidPose.ts`) | 73, 76, 79, 80 | D6's lid recipes call `setBoxLid` instead of `addLid`. The Net view must show a lid of its own as its own piece (it already is one). |
| `tests/netIn3d.test.ts`: whatever a joint adds to the net is drawn in 3D | 74 | D3 adds the edge-feature registry and shaped flaps to this harness: every `hinged` part is drawn in 3D. |
| The rail is five buttons; *the rail shrinks, it never grows* (`ROADMAP.md` rule 1.3); the owner asked for a **less busy** interface (18 November) | 75, 78 | D1 is a view, not a rail button, so the rule holds; but a third top tab is more chrome. **Decision 2 changed**: *Net* is a switch inside the cut plan view, not a third tab (see §3). |
| The library and *Your designs* on the start screen (`Library.tsx`, `StartScreen.tsx`) | 86, 87 | D6's *Packaging styles* row goes under *Your designs*. |
| `ROADMAP.md` §4 defers **boxes built from boards (no tray) closing with a grown lid** ("needs one answer to *what is a box* shared with the lid generator") and **a library of packaging styles / start from the product** | 91 | D4 item 1 and D6 are exactly those two items. Both now need the owner's go-ahead first (§7, questions 8 and 9). |
| `EdgeBar.tsx`: the flap block is now `edge-add-flap` / `edge-flap` / `edge-flap-len` / `edge-flap-remove`; the feature is `'edgeFlap'` (`SECTIONS` maps `edge-flap` to it) | 73 | D3's shape row joins that block; `'flap.shape'` is a new feature row beside `'edgeFlap'` and the new section ids go in `SECTIONS` (`tests/quickTable.test.ts` fails otherwise). |
| **The fold overhaul** (`923e0c5`, `1917440`): a crease lies where the two mid-planes meet (`src/model/crease.ts`: `foldLay`, `creaseDepths`), `foldAllowance` defaults to 0 (a calibration only), glue and lock flaps and `flapOn(e, len, scoreIn)` crease half a thickness inside their edge, tab-and-slot corners stay flush, a lid's rims are perforated by default (`Connection.crease` absent = automatic) | 91+ | **D2:** `ghostInNet` places the ghost with `foldLay`, not `foldXform`'s old allowance. **D3:** `flapOutline` keeps `flapOn`'s `scoreIn` (t/2 when the flap folds against a board, 0 for a hang tab at 0°); the plain flap must stay byte-identical with the new `flapOn`. **D5a:** *crease to crease* is *outside − t* for a folded box by construction; check the table against `creaseDepths`, not against the old allowance. **D8:** the `perf` layer includes the rims' automatic perforations. |
| **`SENTENCE_BUILDER_PLAN.md`** (S1–S7, the owner's) | — | **D5a** is built first for it (milestone 93); **D6 is dropped** (the sentence replaces it); the sentence's structures registry is the one list of things to start from. |
| `SCHEMA_VERSION = 11` (fold overhaul) | — | Unchanged by this plan (rule 4). |
| This container has no `node_modules` | — | `npm ci` before the first milestone. |

**The idea in one paragraph.** Panel building in 3D stays the default and the model does not change shape: boards, joints, trays, closures. What changes is that the flat net becomes a second place to do the same work, the things that hang off an edge become one engine concept, sizes can be stated the way a packaging designer states them, and the output becomes a dieline a printer or die maker can use. Every action added here is an existing operation or a new one in `src/model/ops.ts`; no second document type, no second geometry path.

## 0b. What we take from `claude/guided-mode` (sketch and transform work, milestones 55–60)

That branch forked from `main` at `c47c273` (milestone 43) and built, besides the waffle (disregarded here), a **sketch and shape overhaul** (`SKETCH_OVERHAUL.md` there, milestones 55–60 and the hands-on fixes of `e450c6b`). Read on `origin/claude/guided-mode`: `SKETCH_OVERHAUL.md`, its `PROGRESS.md` and `DECISIONS.md` sections 55–60, `src/sketch/*`, `src/views/canvas2d.tsx`, `src/sculpt/ui/sketch2d/*`, `src/ui/NumField.tsx`. **Rule (owner, 19 November): where this plan's idea is better, keep ours; take only what the branch does better.**

| From the branch | Verdict | Why, and where it lands |
| --- | --- | --- |
| **`src/sketch/`**: a pure 2D sketch model (points and segments as a graph; lines, arcs by bulge, cubic Beziers; construction lines; locked points), `flatten`, `regions` (planar subdivision, holes and islands), `ops` (move, split, remove, weld, `setCorner` fillet / chamfer, `transform` / `scaleSel` / `rotateSel`, `mirror`, `align`, `setLength`, `setAngle`, `duplicate`), `snap` (close → points → middles, centres, crossings → Shift 15° → grid), `hit`, `select`, `dims` (`parsePolar` for `50<30`), `tools` (each tool a pure reducer, tested without a DOM). It imports only `P2`, its own types and `newId` (all on `main`); ~2,400 lines with ~980 lines of tests, written "so box designs can use it later" (its §11 left *using the sketcher for box designs' outlines* for later: that is D0b here). | **Take** | Far richer than the ad-hoc `outlineEdit.ts` this plan proposed: typed lengths and angles, round / cut corners, curves, a selection frame on points, snapping with labels. **D0b-1** ports it unchanged with its tests; **D0b-2** puts it behind the 2D editing. |
| **`canvas2d.tsx`**: `useViewBox`, `Handles` with optional side handles, `RotRing`, `Marquee`, lifted out of `Plan2D.tsx` as a pure refactor | **Take** | `Plan2D.tsx` changed only ~50 lines on `main` since the fork, so the refactor ports cleanly (D0b-1). D0b-2, D0c and D1's *Nets* build on it. |
| **The scale frame**: corner handles two directions, side handles one, Shift or *Keep proportions* (`viewPrefs.keepRatio`) alike, Alt about the middle, every move previewed from the drag's start and committed once, W / H pills that take a size, a sum or **a percent** (`evalNumber(text, base)`) | **Take** | `main`'s 2D shape handles are corners only and `evalNumber` has no percent. New milestone **D0c**. |
| **Lessons from its hands-on pass and decisions** | **Take** | (1) Too many handles at once hid a small shape: show one kind of handle at a time (its *Move · Turn · Size*). (2) A pill's input opens on the click, not the press. (3) A tool follows the history after undo (`syncTool`). (4) On a closed outline a typed length moves only the end being changed (its fix to the plan's flood fill). (5) While editing, the left button belongs to the tool; pan with middle or right only. (6) Crossings refined to lie exactly on both curves. (7) A gesture previews from its start, then commits once. |
| A separate **`view: 'sketch'`** with its own session (draft outside the design, its own undo history, *Finish* / *Cancel*, the top bar taken over, the stage unmounted) | **Disregard** | This plan edits in place: in the solo view (and later *Nets*), with the board, its joints and its other shapes visible, every gesture one undo step of the design, Esc / Enter / click away to leave. That keeps the owner's *double-click into it* flow and a quieter interface. |
| Its **sketch rail** (Select, Line, Bezier, Smooth, Points, Arc, Erase, Construction, Tape) | **Disregard** | `ROADMAP.md` rule 1.3: the rail shrinks. Editing controls go on the card being edited (the branch itself moved its floating bar into a card in `e450c6b`); drawing new outlines stays with the Shapes tool and its *Line* footprint. |
| Its **3D preview inset** (a second canvas beside the sketch) | **Disregard** | D1's *Nets* already plans a folded preview beside the flat; the solo view needs none. |
| Free multi-outline sketches with holes for **boards** | **Disregard for boards, take for shapes** | A board's outline is one closed ring whose edges carry ids that joints and grown boards refer to (`Sketch.edgeIds`). Shapes have no such ids, so a shape may hold several outlines and holes. |
| Its **outcomes registry, face provenance, `facets`**, sculpt stretch, tiles | **Disregard** | Waffle and sculpture work. |
| `regions.ts`'s face tracing to split an outline by lines | **Take as a helper (D7)** | It can split a board's outline along one or more creases at once; D7's refusal rules and `polyToWall` stay. |

## 1. What is already there, so it is not rebuilt

| Dieline need | State on `main` | Where |
| --- | --- | --- |
| Tuck flaps, slit locks, tab lock, dust flaps, thumb notch | Built (67), for a lid over a tray's walls | `src/model/closures.ts`, `src/ui/ClosureUI.tsx` |
| Tube cartons, tuck ends, seal ends, snap-lock bottom, glue seam | Built (68), four walls only | `src/model/cartons.ts`, `Tray.base / top / bottom` |
| Slit-lock (no glue) joints | Built (68) | `slitLock` in `src/model/seams.ts` |
| Plain edge flaps | Built (67): `{ id, edge, len }`, fixed 30° taper, drawn flat in 3D | `Panel.edgeFlaps`, `flapOn` in `src/model/geometry.ts` |
| Folds with a radius, perforated / kiss-scored / slit bend patterns | Built (63, 66), inside bend bands only | `src/model/bands.ts`, `bendPatterns.ts` |
| Splitting a net, true-shape nesting, yield report | Built (69) | `split.ts`, `nest.ts`, `src/ui/SplitUI.tsx` |
| Lids (cap, matched walls, arched; generated *Cap · Flat · Drop-in*; one lid per box) | Built (71, 73, 79, 80) | `src/model/lid.ts`, `src/easy/lid.ts` (`boxLid`, `setBoxLid`) |
| A grown board that closes a box, its closure chosen on the grow card | Built (77) | `closeChoices`, `closeAsGo` |
| Open lines with types (cut, crease, perforation, cut-crease, guide) | **Built (83–84)** | `Panel.lines`, `src/model/lines.ts`, `LinesUI.tsx` |
| Crease style per fold (score, perforated, cut-crease) | **Built (85), per joint** | `Connection.crease` |
| Board names, blank sizes, *glue* words, legend on the cut plan and guide layer | **Built (89)** | `src/export/annotate.ts` |
| Spec sheet: a page per kind of piece at a stated scale, title block, legend | **Built (90)**, SVG print view | `src/export/spec.ts` |
| Sizes: rows of W × D × H applied to the master on demand | **Built (88)** | `src/model/sizes.ts` (`applySize`) |
| Projects, a library of designs | Built (86, 87) | `src/store/persist.ts`, `Library.tsx` |
| Dimension chains, grain arrow, tiled 1 : 1 print, creases on the back | **Not built** (deferred in 89–91) | `ROADMAP.md` §3 |

## 2. What is still missing (the evidence for each part)

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | **The flat view shows structure but cannot edit it.** Only boards and shapes can be selected there. No edge can be picked, so nothing can be grown or given a flap in the flat; a fold line is drawn but not clickable. *Still true at 91.* | `Plan2D.tsx` calls `select` with `kind: 'panel'` and `detailSel` only. Its `Drag` union has pan, marquee, shape move / resize / rotate / draw, and piece. `Inspector.tsx:105`: `if (sel?.kind === 'edge') return view === '3d' ? <EdgeBar … /> : null`. |
| F2 | **A net is only ever seen packed on a sheet** (or one board alone in solo view). There is no view of one whole net, upright, beside its folded form. | `Plan2D`'s `layout` memo has two branches: `solo` and sheets. `View = '3d' \| '2d' \| 'solo'`. |
| F3 | **Things on an edge are wired by hand, kind by kind.** Fold-overs, plain flaps and joint geometry each have their own loop, their own 3D drawing and their own card code. | `extrasByPanel` in `geometry.ts`: one loop for `allFoldOvers`, one for `edgeFlaps`, one for connections. `three-geom.ts:53` draws edge flaps flat. `foldOver3d.tsx` is a renderer for one kind. `PACKAGING_PLAN.md` §14 names this as the engine change that would pay for itself. |
| F4 | **A hand-made flap has one number.** No tuck, dust, glue or hang shape, no fold angle, no radius. | `Panel.edgeFlaps?: { id; edge; len }[]`; `flapOn(e, len)`. |
| F5 | **A closure needs a tray.** A lid over hand-built walls, a door hinged on a side, a tube lying down get no closure. The lip is always on the far edge. | `reachFor` in `closures.ts` returns null unless the hinge wall belongs to a tray. Milestone 67's limitations say the same. |
| F6 | **Sizes mean the outside of the boards.** There is no inside or crease-to-crease size, and a thicker board does not keep the inside. Milestone 88's size rows are outside sizes too. | `growFrame` (`src/model/frame.ts`): "the outer faces stay flush (outer dimensions)". `applySize` calls `setPanelSize` / `setTrayHeight` with the row's numbers. |
| F7 | **Four materials.** No board grades. | `MATERIALS` in `src/model/materials.ts`: card 0.5, corrugated 1.6 and 4, plywood 3. |
| F8 | **No artwork output.** No print side, bleed, safe zone or spot-colour PDF. The lids plan leaves trade PDFs out by decision. *At 91 there is a printable spec sheet (SVG, scaled to fit A4 / A3) and guide-layer names and sizes, but nothing a designer puts artwork on at 1 : 1.* | `src/export`: SVG and DXF of packed sheets, `spec.ts`, `annotate.ts`. No `downloadBytes`. `LIDS_LINES_PROJECTS_PLAN.md` decision 10. |
| F9 | **No holding nicks, no run sheet, no cost.** | Nothing in `src/export` or `split.ts`. |
| F10 | **Carton families are reached through three lists on a tray's card**, with no catalogue, trade names or a way to start from the product. | `CornersUI.tsx` / `TrayUI.tsx`: *Base*, *Top*, *Bottom*. |
| F11 | **A drawn crease is a mark, not a fold.** With lines built (83–84), a dieline drawn as an outline with crease lines stays one flat board. | `LIDS_LINES_PROJECTS_PLAN.md` §15 and `ROADMAP.md` §4, *Fold along a drawn line*: left for later. |

## 3. Decisions (defaults; change them here before work starts)

| # | Topic | Decision |
| --- | --- | --- |
| 1 | Default way to work | **Unchanged.** The app opens in 3D and panel building is the first thing shown. Nothing in this plan removes or renames a 3D tool. |
| 2 | The flat workspace | **(rebased)** **A *Sheets · Nets* switch at the top of the cut plan view**, not a third tab (the owner's *less busy* direction of 18 November). *Nets* shows every net unpacked at true size, with a folded 3D preview beside it. It is `Plan2D` in a new mode, not a new editor. Stored as `View = '2d'` plus `viewPrefs.planMode: 'sheets' \| 'nets'`. If the owner prefers a tab, only the switch's place changes. |
| 3 | What Nets can do | **Exactly what 3D can do to structure:** pick an edge, grow, add a flap, pick a fold, resize a board. Same cards, same ghost and ✓, same undo. **(rebased)** Outline editing comes to the flat through D0b-2. |
| 4 | Edge features | **One registry** (`src/model/edgeFeatures.ts`). Fold-overs and flaps move onto it with no change in output; closures and tray ends stay joints (`ConnGeom`) and are not moved. |
| 5 | Flap shapes | *Plain* (today's), *Tuck*, *Dust*, *Glue*, *Hang tab*. Stored on the existing `Panel.edgeFlaps` items as optional fields, so old files are plain flaps. |
| 6 | Size intent | **A display and entry setting per design** (`Design.sizeAs`): *Outside* (today), *Inside*, *Crease to crease*. Stored geometry stays outside sizes. A material change keeps the stated size. Boxes (trays) only. **(rebased)** Milestone 88's size rows are read in the same intent. |
| 7 | Board grades | **A library beside the four classroom materials,** opened from the material drawer. Values are starting points and say so. |
| 8 | Artwork template | **Per net, not per sheet:** print side up, cut and crease on named spot colours, bleed, safe zone, glue areas, face names and an *up* arrow. PDF written by a small writer in the repo (paths only, no library) and SVG with the same layers. |
| 9 | Nicks | Off by default; card and corrugated only; added at export, never stored as geometry. |
| 10 | Styles | **Recipes over what exists,** shown on the start screen. A trade code (ECMA, FEFCO) is shown only after the owner has checked it against the code book. |
| 11 | Fold from a line | Last. Its prerequisites (lines, 83–84) are built; the spike decides. |

## 4. Rules for whoever builds this

1. `git fetch origin`, then work on the session's branch, started from `origin/main` (`3709043` or later). One commit per milestone: `Milestone 101 (Dieline D0): outline mode`. Do not deploy. Never touch `SITE_PASSWORD`.
2. After each milestone: `npm run typecheck`, `npm test`, `tests/netIn3d.test.ts` and `tests/quickTable.test.ts` green, and a short look in the dev server (`npm run dev`, port 5199). Run the milestone's own browser spec only; not the full e2e suite or the `SHOTS` specs.
3. **Golden exports stay byte-identical** unless the milestone lists a new or changed case. Regenerate only with `UPDATE_GOLDEN=1 npx vitest run tests/golden.test.ts`. New cases are functions in `tests/goldenDesigns.ts`.
4. Every stored field added is optional, accepted in `src/model/check.ts`, and absent means today's behaviour. Bump `SCHEMA_VERSION` only if a stored value changes meaning (none here should).
5. Every string in `src/i18n/en.ts` and `he.ts` (`tests/i18n.test.ts` fails on a missing key or hard-coded text).
6. Every new control gets a row in `FEATURES` (`src/easy/features.ts`) and is read with `useFeature`. Default for everything here: `'hide'` in Quick build, unless the milestone says otherwise.
7. A new check goes in `src/model/validate.ts`; if it has a one-click fix, add its case to `fixIssue` in `src/easy/fix.ts`.
8. Derived geometry is never stored except through the existing `Connection.geom`. Per-design caches use `memo(d, key, fn)` from `src/model/derived.ts`.
9. After each milestone add its section to `PROGRESS.md` (Implemented / Verified / Limitations) and its decisions to `DECISIONS.md`.

## 5. Milestones

**Order (rebased).** D0 and D0b are new: on 19 November the owner asked for outline editing as a mode, like joint mode, and for shapes' outlines to be editable in the 2D view, double-clicked into. It is small, needs nothing and makes D2's outline handles and D7's fold-from-a-line easier to reach, so it goes first. D3 moves ahead of D1: its step 1 changes no output and every later milestone draws through the registry. D1 → D2 then build the flat workspace on it. D8 is independent and the most useful output, so it follows the core. **D4 and D6 wait for the owner** (`ROADMAP.md` §4 deferred both; §7 questions 8 and 9). D7's prerequisites are built, but it is the riskiest milestone, so it comes last. If time is short: **D0, D0b-1, D0b-2, D3, D1, D8**. The sentence (S1–S7) and Guided (G1–G7) sit between D5a and D3 (`ROADMAP.md` §5).

| # | Number (`ROADMAP.md` §5) | Milestone | Size | Needs | Value / risk |
| --- | --- | --- | --- | --- | --- |
| D0 | 101 | **Outline mode** (new) | S–M | — | High value for little work; touches `View3D`, the store and `Inspector` only |
| D0b-1 | 102 | **The sketch engine and the 2D canvas**, ported from `claude/guided-mode` (§0b) | M | — | No change a student sees; goldens byte-identical |
| D0c | 103 | **The transform frame** in 2D (side handles, keep proportions, percent) | S | D0b-1 | From the branch's scale frame |
| D0b-2 | 104 | **Edit outlines in the 2D view**: double-click into a board, then into a shape | M–L | D0b-1 (and D0 for the mode) | No point editing exists in 2D today, for shapes, boards or lines |
| D5a | 93 | **Size intent** (*Outside · Inside · Crease to crease*) | S–M | milestone 92 | The sentence's `sizeAs` word (S2) and Guided's G4 need it; must work with milestone 88's sizes |
| D3 | 111 (a), 112 (b) | The edge-feature registry (a); shaped flaps (b) | L | — (D1 adds its flat handles later) | Tuck, dust and hang flaps on any edge; (a) proven by byte-identical goldens |
| D1 | 113 | The Net view: see and pick | M | D0b-1 (`useViewBox`) | The flat workspace; risk: a second canvas on Chromebooks |
| D2 | 114 | Building in the flat | M | D1 (and D0b-2 for outline handles in the flat) | |
| D8 | 115 | The artwork template (PDF and SVG) | L | — (uses 83–85 and 89–90, all built) | The output a printer accepts; the most self-contained milestone |
| D5b | 116 | Board grades | S | — | Data and a drawer list |
| D9 | 117 | Production: nicks, fill the sheet, cost | S | — | Nicks are small and practical on card |
| D4 | — | Closures anywhere | M | D3; **the owner's go-ahead** | Was deferred in `ROADMAP.md` §4 |
| ~~D6~~ | — | ~~The style catalogue, and starting from the product~~ | — | — | **Dropped: replaced by `SENTENCE_BUILDER_PLAN.md`** (its cartons are S3's words; its mailer and *start from the product* are the sentence's §8) |
| D7 | — | Fold along a line | L | D2; the spike | Highest risk |
| D10 | 118 | Final verification (with Guided's) | S | all built | |

---

### D0. Outline mode (new, 2026-11-19)

**Goal.** A stage switch, *Outlines*, beside *Joints*. While it is on, every board whose outline can be edited shows its handles on hover and can be edited directly. There is no need to select the board, find *Edit outline* on its card, finish, and repeat for the next board.

**What is there** (`3709043`)
- Per-board editing: `State.editOutline: string | null` (`store.ts`), set by the `edit-outline` button on a board's card (`Inspector.tsx`, about line 238), shown only when `view === '3d'` and the board is a root polygon that is not round, or a grown board with a `wall` sketch. `OutlineHandles` (`src/views/polyTool.tsx`) draws vertex handles, `+` on edges, Delete removes a vertex, and Esc or Enter leaves. `select()` clears `editOutline` when another board is selected. `PointCurve` (gated by `curves`) sits on the card while editing.
- Joint mode as the pattern: `viewPrefs.joints` (stored), the `toggle-joints` stage toggle in the view cluster (`View3D.tsx`, about line 2880), and `!jointsOn` gates on the grow ghost, gizmos, hinge widget and divider button. Hint `joint.pickPanel` while nothing is picked.

**Store**
- `viewPrefs.outlines` is taken (it means *draw outlines*). Use **`viewPrefs.outlineMode: boolean`** (default false).
- Joints and outline mode exclude each other: turning one on turns the other off (in `setPrefs`, or in each toggle's handler).
- Turning it on sets `tool: 'select'`. Turning it off clears `editOutline` and `selVertex`.
- In `select()`: when `outlineMode` is on and the new selection is a board that `outlineWhy(d, id) === null`, keep `editOutline = id` instead of clearing it. Otherwise clear it as today.

**Model** (new pure helper, beside `sketchRing` or in `src/model/outline.ts`)
- `outlineWhy(d, id): MsgKey | null`: the `Inspector.tsx` condition moved out, plus the reasons it hides today: *a round board* (`outline.why.round`), *a curved wall* (band), *a generated lid or carton part* (whatever `setBoxLid` rebuilds; read `lidOf` and the carton markers first), *a template board* (if templates regenerate outlines), and *locked*. The card's button uses it too, so there is one rule.

**Stage** (`View3D.tsx`)
- With `outlineMode` on, gate everything `!jointsOn` gates on `!outlineMode` as well: grow ghost, edge `+`, gizmos, hinge widget, divider button, `ThroughEdit`.
- Render `OutlineHandles` for the edited board (`editOutline`) and, faint, for the **hovered** editable board (`hoverPart`). A pointer-down on a faint handle selects that board and starts the vertex drag in the same gesture, so a corner of another board can be grabbed directly. `OutlineHandles` needs a `faint` prop and an `onGrab` that calls `select` before its own drag starts.
- Boards that cannot be edited are drawn dimmed while the mode is on; hovering one shows its reason (the `outlineWhy` key) in the bottom hint.
- Esc: first clears `selVertex`, then the selection; it no longer leaves the mode (the toggle does). Enter does nothing in the mode. Without the mode, Esc and Enter behave as today.
- Hint: `outline.modeHint` (*Drag a corner to move it, + on an edge adds one. Delete removes the selected corner.*).

**Shell**
- The toggle sits in the view cluster beside `toggle-joints`, with the same style (`stage-toggle`). Test id `toggle-outline`, icon `polygon`, label key `view.outlineMode` (*Outlines* / *קווי מתאר*). A keyboard key only if one is free (check `src/store/hooks.ts` and `polyTool` first; `O` is ortho).
- The card's `edit-outline` button stays for one board at a time. While the mode is on, it reads *Editing (outline mode)* and is disabled, and `PointCurve` shows for the edited board as today.
- Features (every one in this plan is also `'hide'` in Guided, which takes Quick build's state unless it lists its own): `'outline.mode'`, `'hide'` in Quick build (Quick build has no *Edit outline* today; check `SECTIONS` and keep it consistent).
- The tour and missions: no change. Check that `startTour` turns the mode off as it turns joints off (`store.ts`, about line 413).

**In 2D:** the mode carries to the solo view and *Nets* through D0b-2 (a single click enters what is clicked).

**Tests**
- `tests/outlineMode.test.ts` (store level): mode on, then select an editable board, sets `editOutline`; select a round board and it is null; select another editable board and it moves; joints on turns the mode off and back; turning the mode off clears `editOutline`; `outlineWhy` gives each reason on a design that has it (round, band wall, generated lid, locked).
- `tests/e2e/outline-mode.spec.ts`: two boards, toggle on, drag a corner of board A, then grab a corner of board B without clicking B first; two undo steps restore both; Esc clears, the toggle leaves; in Hebrew too.
- Goldens byte-identical (no model change).

**Done when** a student can turn on *Outlines* and reshape three boards one after another without opening a card.

---

### D0b-1. The sketch engine and the 2D canvas (ported, no visible change)

**Goal.** Bring the branch's pure sketch model and the shared 2D canvas pieces to `main` (§0b), so D0b-2, D0c, D1 and D2 build on them. Nothing a student sees changes.

1. **`src/views/canvas2d.tsx`** from `origin/claude/guided-mode`: `useViewBox`, `Handles` (with `side`, off by default), `RotRing`, `Marquee`. Re-lift it from `main`'s `Plan2D.tsx` rather than copying the file blind: `main` added `planDims`, the legend and the dashed-line detection since the fork. `Plan2D.tsx` imports them. Run the full unit suite (goldens included) on this step alone, as the branch did.
2. **`src/sketch/*.ts`** copied unchanged (`model`, `flatten`, `regions`, `ops`, `select`, `snap`, `hit`, `dims`, `tools`), and the types into `src/model/types.ts`: `SkPt`, `SkSeg`, `SketchGraph` (named so because `main` already has `Sketch` for a board's outline, as the branch decided). It depends on `polygon-clipping` (already on `main`) and `newId` (`src/model/ops.ts`).
3. **Its tests** copied: `sketchmodel`, `sketchregions`, `sketchops` (less the cases that load `src/sculpt/kernel` and the milestone-50 fixture), `sketchdraw`, `sketchedit` (it imports `evalNumber`; take the percent change of D0c now or skip those two cases until D0c).
4. **`evalNumber(text, base?)`** in `src/ui/NumField.tsx`: `150%` is 1.5 × `base`; `NumField` passes its value. Every existing field keeps working (sums).
5. **Adapters** (new `src/sketch/cutforge.ts`, pure, tested here, used from D0b-2):
   - `shapeGraph(dt: Detail): SketchGraph | null` and `graphShape(d, detailId, g)`: a `polygon` or `path` shape as closed chains in the board's coordinates (unturned, about `cx, cy`), and back.
   - `boardGraph(p: Panel): SketchGraph | null` and `graphBoard(d, panelId, g): boolean`: a root board's `poly` sketch (`pts` with `curve` and `r`, `edgeIds`) as **one closed chain whose segment ids are its edge ids**; a point's `r` stays `SkPt.r`; a `curve: 'auto'` edge becomes a `bez` with the exact handles `main`'s edge flattening draws (read `src/model/edges.ts` around `curve === 'auto'` first; the branch did the same for its outlines in `outlineToGraph` / `autoEdges`, `src/sculpt/round.ts`). Back: refused (false, nothing changed) unless the graph is still one closed chain of lines and auto curves with no construction or locked segment; a segment split in two keeps its id on the first piece and gives the second `nextEdgeId(edgeIds)`, as `insertVertex` does, so every joint stays on its edge.
   - Grown boards (`wall` sketches) get no graph: they keep the 3D handles' rules (D0b-2 uses `OutlineHandles`' ops for them).
   - Tests (`tests/sketchAdapters.test.ts`): each golden design's root boards round-trip `boardGraph` → `graphBoard` with the same `pts`, `edgeIds` and piece contours (to 1e-9); a split edge keeps its id on the first half; a polygon, an imported path with a hole and a turned shape round-trip.
6. **Bundle**: the sketch code loads lazily with D0b-2's editor; check `npm run build` (the branch measured +56 kB on a box design; the goal here is ~0 until a shape is edited).

**Done when** the suite passes with the ported tests, goldens byte-identical, and nothing on screen changed.

---

### D0c. The transform frame in 2D

**Goal.** A shape (or several) selected in the 2D view scales the way the branch's frame does (§0b). `main` has four corner handles, a turn ring, and no proportions control.

- Feature `'transform.sides'` (`'show'` in Quick build and Workshop, `'hide'` in Guided, whose Decorate keeps corners and the turn knob only).
- `Plan2D` uses `Handles` with `side` for shapes: corners scale two directions, sides one. Shift or **Keep proportions** (`viewPrefs.keepRatio`, saved per browser, a switch on the shape's card beside its W / H fields) scales alike; Alt about the middle. Every move previews from the drag's start (`preview` from the transaction base, never accumulating) and commits once; Esc cancels.
- **W and H pills** on the frame, typed as a size, a sum or a percent (`evalNumber` with `base`); the card's W / H fields take the same.
- **One kind of handle at a time** (the branch's lesson): the frame shows scale handles, and the turn ring appears only beyond the corners (as `RotRing` does now) or on a *Turn* choice if both crowd a small shape. Below about 24 px on screen, only the move hit area and the pills show.
- The 3D `ShapeGizmo` gets the same proportions switch and percent fields (the switch is shared); its handles are not changed here.
- Text shapes scale their size; circles scale alike only; rounded rectangles keep their radius unless scaled alike (as the branch's corner-radius rule).
- Tests: `tests/transformFrame.test.ts` (the drag maths, pure): a corner with proportions kept scales both ways alike and keeps the far corner; a side changes one; Alt about the middle; a typed `150%` with and without proportions; a turned shape's side handle scales along its own axis. Browser: `transform-2d.spec.ts`.

---

### D0b-2. Edit outlines in the 2D view (owner, 19 November)

**Goal.** The owner's words: edit a shape's outline *in the 2D view* when double-clicked into. A double-click on a board (in 3D or on the cut plan) already opens it alone, face-on (`openSolo`). There, a double-click on a shape (a cut-out, an engraving, a score, an added piece), on the board's own outline, or on one of the board's lines enters it, with the sketch engine of D0b-1 behind the handles. Esc, Enter or a click away leaves. Editing is **in place** (§0b): no separate sketch view, no *Finish*; each gesture is one undo step of the design.

**What is there** (`3709043`): `Detail` (`rect · roundrect · circle · polygon · path · text`; a polygon or path is `path.polys` in a unit box scaled to `w × h`, turned by `rot`; `regular` "kept until a vertex is edited", but nothing edits a shape's points); the solo view (`Plan2D` with `soloPanel`, the board at its own coordinates), whose `Drag` union has no point editing; board outlines edited in 3D only (`edit-outline`, `State.editOutline`, `OutlineHandles` in `polyTool.tsx`); `Panel.lines` with `bulge` that cannot be edited on the stage (milestone 84's limitation).

**Model**
- **Shapes keep their curves:** new optional `Detail.sketch?: SketchGraph` (board coordinates about `cx, cy`, unturned). When set, the shape's contours come from `sketchRegion` (holes and islands included) and `path` is dropped; `w, h` stay its box (so the frame, sizes of milestone 88 and `updateDetail` keep working; scaling a shape with a sketch scales the sketch with `scaleSketch`). Accepted in `check.ts` with the branch's validation (finite numbers, ends that exist, bulge within ±50, `order` complete). Absent: exactly today. This is better than flattening into `path.polys`: a fillet or a curve made in 2D can be edited again.
- **Entering a shape:** a `polygon` or `path` becomes a sketch through `shapeGraph`; a `rect` becomes 4 lines; a `roundrect` becomes 4 lines with `SkPt.r` on each corner (so **its radius is kept**, as an editable corner, improving on the earlier draft of this plan); a `circle` becomes two half arcs (bulge ±1), so it can be edited too; `regular` is dropped. A `text` is not converted: a double-click puts the cursor in its card's text field (`setText`).
- **Boards:** `boardGraph` / `graphBoard` (D0b-1). An edit `graphBoard` refuses is not applied, and the hint says why (*A board keeps one closed outline*). Grown boards (`wall` sketches): the same handles, but each gesture calls the ops `OutlineHandles` already uses (`setWallCorner`, the wall inserts, `deleteWallInsert`), and corners only; no typed angles.
- **Lines:** a board's `BoardLine` (`pts` with `bulge`) as one open chain; back through `updateLine` (exists). Its type and group are kept.

**Store**
- `State.edit2d: { kind: 'shape' | 'board' | 'line'; id: string; panelId: string; sel: SkSel } | null`. It excludes `editOutline` in 3D (one replaces the other). The branch's tool reducers run with a fixed tool, *Select*, plus the keyboard: `+` on a segment's middle splits it, Delete removes points, arrow keys nudge by a grid step (Shift: ten).
- `syncTool` after every undo (branch lesson 3).

**The 2D view** (`Plan2D.tsx`, solo first)
- A double-click on a shape, the board's outline (its edge, or the board away from shapes), or a line: select it and set `edit2d`. While editing, the left button belongs to the edit and pan is middle or right (lesson 5); `useViewBox` from D0b-1.
- **Drawn with the branch's layers** (adapted from `sketch2d/SelectionLayer.tsx` and `SketchView2D.tsx`): points (squares for corners, circles for smooth points, amber for rounded or cut corners), the selected curve's handles, the snap marker with its label (*End · Middle · Centre · Close · Join*), the selection frame on two or more points (D0c's frame on points: `scaleSel`, `rotateSel`), and **pills**: a selected line's length, a selected corner's angle, typed with `setLength` / `setAngle` (lesson 4; opened on the click, lesson 2).
- **Snapping** with `snapPoint`, plus the board's own edges and corners as `body` targets when editing a shape (so a cut-out can be dragged to a board edge exactly).
- **The card** of what is edited (not a rail, §0b): *Corner: Sharp · Round · Cut* with one size (`setCorner`, the note says how many were skipped); *Line: Straight · Curved* (for boards: curved = `curve: 'auto'`, no Bezier handles, since a board's outline stores only that); *Mirror*, *Align* for several outlines of a shape; *Delete point*. Test ids under `edit2d-*`.
- **Each gesture is one undo step** (`preview` / `commit`); typed values one step each. A board's joints re-solve on commit, not on every preview frame, if solving is slow on a large design (measure on the organiser template first).
- **On the sheets:** a double-click on a shape or line opens solo with `edit2d` already set; on a board, solo as today. In *Nets* (D1), the same through the piece's `NetPanel.xf`.
- With **outline mode** (D0) on, in solo a single click enters a shape, a line or the board, and hover shows faint points.
- Hint keys: `edit2d.hint`, `edit2d.boardOne`, `edit2d.wallCorners`.

**Features:** `'edit2d'`, `'hide'` in Quick build (its shapes stay move, resize, turn); rows and sections in `SECTIONS`.

**Tests**
- `tests/edit2d.test.ts` (pure, through the reducers and adapters): a rect cut-out entered and one corner dragged becomes a 4-point sketch whose other corners stay to 1e-9, turned 30° and not; a roundrect entered keeps its radius as corner `r` and cuts the same contour before any edit; a circle entered cuts the same contour (within 0.02 mm); a typed length on a board's edge moves only its far end and every joint keeps its edge id; a board edit that opens the ring is refused with nothing changed; a wall's corner drag calls `setWallCorner`; a line's point dragged keeps its type and group; a shape with a fillet saved and opened unchanged; one undo per gesture.
- `tests/e2e/outline-2d.spec.ts`: from 3D, double-click a box wall (solo opens), double-click its window, drag a corner, type a side's length in its pill, round one corner, Esc; double-click the board's own outline, drag a corner; double-click a perforation line, move its middle point; from the sheets, a double-click on the window lands in solo already editing it; Hebrew (the stage stays `dir="ltr"`).
- Goldens byte-identical (nothing changes until edited).

**Done when** a student double-clicks a box wall, double-clicks its rectangular window, pulls a corner out, types 40 mm on one side, rounds a corner, then drags a corner of the wall itself, all in the 2D view and without opening a card, and the cut plan shows it.

---

### D1. The Net view: see and pick

**Goal.** A *Nets* setting of the cut plan view where each net lies flat, whole and unpacked, with the folded box beside it. Clicking an edge selects it; clicking a fold opens its joint. No new operations yet.

**Store** (`src/store/store.ts`) **(rebased: a switch, not a tab; decision 2)**
- `View` stays `'3d' | '2d' | 'solo'`. New `viewPrefs.planMode: 'sheets' | 'nets'` (absent: sheets) and `viewPrefs.netPreview: boolean` (default true), stored with `viewPrefs.planDims`.
- `setView` is unchanged; `ONLY_3D` already resets 3D-only tools when leaving 3D.

**Shell**
- The switch: a two-way segmented control *Sheets · Nets* at the top of the cut plan, where the legend and *Dimensions* button are (`Plan2D.tsx`, near `planDims`). Test ids `plan-mode-sheets`, `plan-mode-nets`; keys `plan.sheets`, `plan.nets` (*Nets* / *פריסות*). Hidden in solo view.
- `src/App.tsx` (about line 58, the `view === '3d' ? <View3D /> : …` switch): when `view === '2d'` and `planMode === 'nets'`, render `<NetView />` instead of `<Plan2D />`.
- New `src/views/NetView.tsx`: a flex row. Left: `<Plan2D mode="net" />`. Right, when `netPreview`: `<View3D />` at 40% width, min 320 px. Under 900 px wide the preview is hidden and a button (`net-preview-toggle`) shows it instead of the net. A toggle in the plan dock turns the preview on and off.
- `View3D` inside `NetView` (a `preview` prop): keep orbit, selection and the fold slider; hide the tool docks and grow handles (they live in the net here). Find what it hides for `folded` and reuse that switch.

**Plan2D** (`src/views/Plan2D.tsx`)
- Props: `{ soloPanel?: string; mode?: 'sheets' | 'net' }`. `modeKey = solo ? 'solo:…' : mode ?? 'sheets'` (it keys the saved view box).
- In the `layout` memo add a third branch before the sheets one:
  ```ts
  if (mode === 'net') {
    const copies = pieceCopies(d).filter((c) => c.copy === 0);
    let x = 0;
    const placed = copies.map((copy) => {
      const p: Placed = { copy, sheet: 0, xf: IDENTITY, ox: x, H: copy.h };
      x += copy.w + GAP;
      return p;
    });
    return { placed, slots: [], placements: {}, mixed: false };
  }
  ```
  Check how `ox` and `H` are used by the solo branch and follow it exactly; if pieces of different heights do not share a baseline, set every `H` to the tallest and shift with `xf.ty`.
- In net mode do not render: sheets, margins, the `YieldBar`, *Repack* / *Nest*, and do not start a `piece` drag.
- **Picking.** New pure module `src/views/netPick.ts`:
  ```ts
  export type NetEdge = { panelId: string; key: string; a: Vec2; b: Vec2; free: boolean; foldId?: string };
  /** Every straight keyed edge of every board of a placed piece, in the piece's flat coordinates. */
  export function netEdges(d: Design, copy: PieceCopy): NetEdge[]
  ```
  For each `{ panelId, xf }` in `copy.panels`: `panelEdges(d.panels[panelId])`, skip curve pieces (`isCurveKey`), map both ends with `applyX(xf, ·)`, then subtract `copy.origin` if `copy.panels` is not already in bbox coordinates (check `pieceCopies` in `src/model/pack.ts`). `free = edgeHasRoom(d, panelId, key)` (`src/model/adapt.ts`). `foldId` = the id of the fold whose parent edge or child edge this is (`netFolds(d)` in `pieces.ts`).
- Draw, above the pieces and below the shapes, one transparent hit line per `NetEdge` (`stroke-width` = `SNAP_PX` in view units, class `edge-hit`, `data-testid="net-edge-<panelId>-<key>"`). On hover of a free edge show the `+` pill the 3D edge shows. On pointer down:
  - a free edge: `select({ kind: 'edge', panelId, edge: key })`;
  - an edge with `foldId`: `select({ kind: 'panel', id: <the fold's child> })` and `set({ openJoint: foldId })`;
  - any other joined edge: select its board and `set({ openJoint: <that connection's id> })`.
- The existing fold lines (`c.ref?.foldId`, class `fold-line`) get the same handler. At each fold's middle draw a chip with its angle and a valley or mountain mark (`Connection.angle`, `foldDir`); class `fold-chip`, pointer events off.
- A selected edge is drawn as a thick line in the selection colour (`#1fb8ac`, as shapes use).

**Inspector** (`src/ui/Inspector.tsx`, about line 105): show `EdgeBar` when `view === '3d'` or the cut plan is in *Nets*. In net mode also keep the existing `planDims` annotations and the legend, which already draw per piece.

**Tests**
- `tests/netpick.test.ts`: on `cardTray()` (from `goldenDesigns.ts`): one piece; each wall's top edge is free, its bottom edge carries its fold's id, each side edge is not free; every edge's two ends lie on the piece's outer contour or on a fold line (within 1e-6). On `cartonDesign(card, 'tuck', 'snap')`: one piece, the glue seam's edges are joined, not free.
- `tests/store.test.ts`: `planMode` is stored and restored; switching to *Nets* with a 3D-only tool active leaves `select`.
- Dev look: a card tray, Cut plan → *Nets*, click a wall's top edge (the grow card appears), click a fold (its joint card opens), fold slider moves the preview.

**Done when** a student can switch the cut plan to *Nets*, see the tray's cross with the folded tray beside it, and reach the grow card and a fold's joint card by clicking in the flat. Goldens byte-identical.

---

### D2. Building in the flat

**Goal.** Grow, add a flap and resize from the Net view, with the result appearing unfolded where it will be cut and folded in the preview.

**The grow ghost in the flat**
- Where: `Plan2D`, net mode, when `sel.kind === 'edge'` and `edgeHasRoom`.
- The ghost board: `effectiveGrow(d, panelId, edge, grow)` (`src/views/ghost.ts`) gives height, span, kind and sketch; `ghostPanel(d, panelId, edge, spec)` (`src/model/adapt.ts`) gives the board. Its outline: `sketchRing(ghost).map((e) => e.a)`.
- Where it lies: the ghost's local points through the unfold of a fold on that edge, then through the parent's net transform. Use the function `netFolds` uses for a grown fold (`foldXform(parent, edge, allowance, s0)` in `pieces.ts`; on `main` read `netFolds` first, a fold with a radius adds its band length). New helper in `netPick.ts`:
  ```ts
  export function ghostInNet(d: Design, copy: PieceCopy, panelId: string, edge: string, ghost: Panel, s0: number): Vec2[] | null
  ```
- Draw it dashed in the selection colour, with its size in a label, and the closure note the grow card shows (`grow-closes`) unchanged.
- **Height handle:** a round handle at the middle of the ghost's far edge. New `Drag` kind `{ kind: 'growH'; panelId; edge; axis: Vec2; base: Vec2 }`. On move: project the pointer onto `axis`, snap with `heightTargets(d, ghost, exclude)` and `snapTo` (both in `adapt.ts`; tolerance `SNAP_PX` in mm at the current zoom), else the grid; `setGrow({ height })`.
- **✓** uses what 3D uses **(rebased)**: when `closeChoices(d, panelId, edge, ghost)` (`src/easy/lid.ts`) is not null, the *Closes the box* pictures from `EdgeBar` and `closeAsGo(panelId, edge, tray, closeChoice(…))` (`ghost.ts`); otherwise `doGrow(panelId, edge)`. Shown with `PendingBarHtml` (already imported by `Plan2D`). Esc cancels the selection.
- **Height snaps** use the same marks as the 3D arrow of milestone 78 (read how `EdgeBar` / the 3D arrow names the far wall and neighbour heights, and reuse that list rather than calling `heightTargets` a second way).
- A joint that is not a fold (plywood fingers) cannot lie in the net: draw the ghost beside the edge in a lighter style with the note *Cut as its own piece* (`net.ownPiece`), and after ✓ it appears as a second piece. Do not block it.

**Flap handle.** For each `edgeFlaps` item of a board in the net: a handle at the middle of the flap's far edge. Drag kind `{ kind: 'flapLen'; panelId; edge }`: `preview((x) => setEdgeFlap(x, panelId, edge, len))` while dragging, `commit()` on release, `cancel()` on Esc (the store's transaction calls; a drag is one undo step).

**Outline editing in the flat (with D0b-2).** In *Nets* a double-click (or a click in outline mode) enters a board, shape or line as in solo, drawn through its `NetPanel.xf`. This replaces decision 3's "outline editing stays in 3D and solo".

**Resize a board.** For a selected board that is a plain rectangle (`isRectSketch`), handles at the middle of each free straight edge. Drag kind `{ kind: 'boardSize'; panelId; edge }`, calling `setPanelSize(d, id, w, h)` in a `preview`. A grown board resizes by its far edge only (its width comes from its parent). A tray wall: call what the tray card calls (`setTrayHeight`, or `setCustomHeight` first), so the tray's rule holds. Boards with a moved corner or inserted points get no handles; the card's *Edit outline* stays the way.

**The joint card in the flat** (`src/ui/Connections.tsx`, the fold section near `conn.foldDir`): if the angle is not already editable there, add a `NumField` for `angle` (`setConnection(x, c.id, { angle })`, already in `ConnPatch`). Bounds from `checkHinge` (`src/model/hinge.ts`).

**Features:** `'net.build': 'hide'` (ghost, handles) so Quick build's *Nets*, if it is ever shown, is read-only. Decide with the owner whether Quick build gets the *Sheets · Nets* switch at all; default: no (`'plan.nets': 'hide'`).

**Tests**
- `tests/netbuild.test.ts`: `ghostInNet` for a card tray wall's top edge at 90° fold: its four points are the rectangle the fold makes after ✓ (compare with the new board's corners through the piece's `NetPanel.xf`, within 1e-6); for an edge on a board turned in the net (a wall of a hexagon tray) the same.
- Store-level: a `flapLen` sequence of three previews and a commit is one undo step.
- Dev look: card tray → Cut plan → *Nets* → top edge of the back wall → drag the height to the snap at the front wall → the card shows *Closes the box* with the tuck picked → ✓ → the lid and its lip appear in the net and fold in the preview.

**Done when** a reverse-tuck box can be built without leaving *Nets* except to draw the first base. Goldens byte-identical.

---

### D3. The edge-feature registry and shaped flaps

**Goal.** One engine concept for material and lines added to a free edge; flaps that are tuck, dust, glue and hang shapes and fold in 3D.

**Step 1: the registry, with no change in output.** New `src/model/edgeFeatures.ts`:
```ts
/** A part that turns about a line on its board (flat in the net, folded in 3D). */
export type HingedPart = { owner: string; poly: P2[]; hinge: [P2, P2]; angle: number; side: 1 | -1 };
export type EdgeFeatureOut = {
  adds: P2[][];
  scores: { a: P2; b: P2 }[];
  /** Slots in other boards. */
  holes: { panelId: string; poly: P2[] }[];
  linerHoles?: P2[][];
  hinged: HingedPart[];
};
export type EdgeFeatureKind = {
  id: 'foldover' | 'flap';
  /** The features of this kind a board carries: its stored item and edge. */
  on(p: Panel): { key: string; edge: string; item: unknown }[];
  /** Why it cannot be on this edge (a message key), or null. */
  blocked(d: Design, p: Panel, edge: string): MsgKey | null;
  geom(d: Design, p: Panel, item: unknown): EdgeFeatureOut | null;
  checks?(d: Design, p: Panel, item: unknown): Issue[];
};
export const EDGE_FEATURES: EdgeFeatureKind[] = [foldOverKind, flapKind];
export function edgeFeatures(d: Design): { panelId: string; kind: EdgeFeatureKind; key: string; out: EdgeFeatureOut }[]  // memo(d, 'edgeFeatures', …) when frozen
```
- `foldOverKind` wraps `foldOverGeom` (`src/model/foldover.ts`): same adds, scores, holes and `linerHoles`, `hinged: []` (its 3D stays in `foldOver3d.tsx` for now).
- `flapKind` wraps `edgeFlapGeom`.
- In `extrasByPanel` (`geometry.ts`) replace the fold-over loop and the edge-flap loop with one loop over `edgeFeatures(d)`, pushing in the same order as today (fold-overs first, then flaps, by `d.order`). The connections loop stays.
- Run the goldens: **byte-identical** is the proof. Then move the fold-over checks in `validate.ts` (near `val.foldShort`) behind `checks`, again with no change in the issues a design gets (`tests/foldover.test.ts`).

**Step 2: the flap model** (`src/model/types.ts`)
```ts
export type FlapShape = 'plain' | 'tuck' | 'dust' | 'glue' | 'hang';
export type EdgeFlap = {
  id: string; edge: string; len: number;
  /** Absent: 'plain', exactly today's flap. */
  shape?: FlapShape;
  /** Degrees each end leans in from square: [at the edge's start, at its end]. */
  taper?: [number, number];
  /** How far each end starts in from the edge's end (mm). */
  inset?: [number, number];
  /** Radius of the two far corners (mm). */
  r?: number;
  /** How far it folds from flat (degrees, 0–180), and to which face. */
  angle?: number;
  dir?: 'in' | 'out';
  /** Hang tab: the hole. */
  hole?: 'round' | 'euro';
};
// Panel.edgeFlaps?: EdgeFlap[]
```
Defaults, in one table `FLAP_DEFAULTS` beside the geometry (t = the board's thickness, L = the edge's length):

| Shape | len | taper | inset | r | angle | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| plain | as stored | 30, 30 | 0, 0 | 0 | 0 | `flapOn` unchanged; must stay byte-identical |
| tuck | `lipLength` rule: 30% of the board's depth, 12–22 | 0, 0 | t + 0.5 each | min(4, len / 2) | 90 in | the same numbers the closure's lip uses (`closures.ts`) |
| dust | min(0.45 · L, 40) | 15, 8 | 0, 0 | 3 | 90 in | the closure's dust flap numbers |
| glue | `autoFlap(m)` (`seams.ts`) | 30, 30 | 0, 0 | 0 | 90 in | counts as a glue area in D8 |
| hang | max(25, len) | 0, 0 | 0, 0 | 4 | 0 | hole: round 6 mm, or a 32 × 6 mm slot with round ends, centred 10 mm from the far edge; no score while angle is 0 |

**Step 3: the geometry.** In `geometry.ts`, `flapOutline(e: EdgeSeg, f: EdgeFlap, t: number)`:
1. Work in the edge's frame: `at(s, o)` as `flapOn` has it (s along the edge, o outward).
2. Corner points: `at(i0, -0.01)`, `at(L − i1, -0.01)`, `at(L − i1 − len·tan(τ1), len)`, `at(i0 + len·tan(τ0), len)`. Clamp each taper so the far edge keeps at least 4 mm.
3. Round the two far corners with the fillet helper round outlines use (`src/model/round.ts`), flattened at 0.05 mm; clamp r to half the far edge and half of len.
4. Score from `at(i0, 0)` to `at(L − i1, 0)` unless `angle === 0` and shape is `hang`.
5. A hang tab's hole is returned as a hole on the board itself (`holes` with its own `panelId`).
6. `hinged`: one part: the outline, the hinge `[at(i0, 0), at(L − i1, 0)]`, `angle`, `side` from `dir` and the board's `frame.side`.
`shape` absent must return `flapOn(e, f.len)` untouched.

**Step 4: 3D.** New `src/views/hinged3d.tsx`, modelled on `FoldOverObject`:
- geometry: `flapGeometry(p, part.poly, 0, t)` (`three-geom.ts`), the board's own slab;
- matrix: `display.xf.get(owner) × frameMatrix(owner.frame) × turn about the hinge by angle × foldT` (the swing in `foldOver3d.tsx` is the pattern; the pivot sits half a thickness in, as milestone 22 worked out for glue flaps);
- colour from `boardColors`, as flaps take their owner's.
In `View3D` render `<HingedParts />` once for all `edgeFeatures(d)`; in `three-geom.ts` (the `flatAdds` line, about line 67, which draws `edgeFlapGeom` in the board's plane) keep only the flaps whose `angle` is 0. **(rebased)** Add the registry's `hinged` parts to `tests/netIn3d.test.ts` so a shaped flap that is cut but not drawn fails there.

**Step 5: operations and the card.**
- `ops.ts`: `addEdgeFlap(d, panelId, edge, shape?: FlapShape)` fills the defaults; `setEdgeFlap` takes a patch (`Partial<Omit<EdgeFlap, 'id' | 'edge'>> | null`). Keep the old call shape (`len: number | null`) working, the Net handle uses it.
- `EdgeBar.tsx` (the `FlapSection` block, `edge-add-flap` / `edge-flap`, gated by `'edgeFlap'`): a row of five pictures (`src/ui/Pictures.tsx` is how lids and kinds show choices), then length, fold angle, the two tapers, radius, and for a hang tab the hole. Test ids `flap-shape-<shape>`, `flap-angle`, `flap-taper-a`, `flap-taper-b`, `flap-r`.
- `check.ts`: accept the new optional fields with their ranges.
- Features: `'flap.shape': 'hide'`, and its section id in `SECTIONS` (`src/easy/features.ts`).
- Checks: `val.flapNarrow` (the edge is shorter than its insets, tapers and 4 mm), with the fix *Make it a plain flap*.

**Tests**
- `tests/edgefeatures.test.ts`: the registry returns for `v6CorrFoldover()` exactly what `allFoldOvers` gave; goldens unchanged (all of them, including the lid and lines goldens of 79–83).
- **Split (rebased):** step 1 is its own commit and milestone number (111); steps 2–5 are 112.
- `tests/flapshapes.test.ts`: each shape's outline area, far-edge width and score ends for a 60 mm edge on card; a tuck flap's inset is t + 0.5; a hang tab has a hole and no score; a plain flap equals `flapOn`; `hinged` at foldT 0 lies in the board's plane (its points equal the net's added outline) and at 1 is turned by its angle about the score.
- New goldens: `flap-card-tuck-dust` (a hand-built lid with a tuck flap and two dust flaps), `flap-card-hang`.

**Done when** a hang tab and a hand-made tuck flap can be added from either view, fold in the preview, and export clean; every earlier golden is byte-identical.

---

### D4. Closures anywhere

**Goal.** A closure for any board that folds shut over walls, not only a lid over a tray.

**(rebased) Wait for the owner.** `ROADMAP.md` §4 deferred *boxes built from boards (no tray) closing with a grown lid* because it "needs one answer to *what is a box* shared with the lid generator". Milestone 77 already recognises a grown lid by what it does (`closeChoices`), but only over a tray. Before building item 1, write that answer down in `DECISIONS.md`: one function, `boxOf(d, wallId)`, returning the tray, or a ring of standing boards on one base. `reachFor`, `closeChoices` and `setBoxLid` all ask it. Items 2 (*Closing edge*) and 4 (`val.lidLoose`) do not need that answer and can go first.

**Read first:** all of `src/model/closures.ts` (`reachFor`, `sealOf`, `reconcileClosures`, `closureGeom`) and `tests/closures.test.ts`.

1. **Walls without a tray.** In `reachFor`, when the hinge wall belongs to no tray, the candidate walls become: every board that is not the lid, the hinge wall or a construction guide, and whose plane is square to the lid's (the test already there: `along(v) > 0.99` for the front, the same with `u` for sides), within 1 mm of the lid's underside. The rest of the function is unchanged. Keep the tray path first so tray results do not change.
2. **The closing edge.** `Closure.lipOn?: 'e1' | 'e2' | 'e3'` (absent: `e2`, the far edge). `Seal.front` becomes `{ panelId, under: 'e1' | 'e2' | 'e3' }`; dust flaps go on the walls under the two edges next to the lip that are not the hinge. `ClosureUI.tsx`: *Closing edge*, a three-way choice drawn on a small picture of the lid. Message keys `closure.lipOn.*`.
3. **A tube lying down** (a sleeve, a drawer's shell): `Tray` gets no change; a sleeve is built by hand from a standing board (`addPlacedPanel` with `pose: 'standing'`) and three grown folds. Check that item 1 lets its end panels close with a tuck. If `planOpenTrays` is the only thing that makes the last corner a glue seam, add an op `closeLoop(d, panelIds)` that does what it does for four hand-built walls.
4. **Check** `val.lidLoose`: a board folded over an opening on a fold, sealing it, with closure style *Rests* and no flap on any free edge: *Nothing holds this lid shut*. Advice, not blocking. Fix: *Give it a tuck flap*. (This is the one check `LIDS_LINES_PROJECTS_PLAN.md` §16 says Workshop could still use.) **Done 7 December 2026** (`lidLooseIssues` in `src/model/validate.ts`): for a lid on a level hinge only; a folder box's end walls (FEFCO 0443) rest too but are held by what closes over them.

**Tests** (`tests/closures.test.ts`, added cases): four hand-grown card walls on a base with no tray, a lid grown to the front wall: a tuck closure with two dust flaps, one piece, clean; `lipOn: 'e1'` moves the lip and the dust flaps; every existing case unchanged. Goldens: new `closure-card-side-lip`; the rest byte-identical.

**Done when** the box from D2's dev look closes with a tuck when its walls were grown one by one.

---

### D5. Size intent (D5a) and board grades (D5b)

**(rebased)** Split in two: **D5a** is *Size intent* below, and comes early (milestone 93) because the sentence builder's `sizeAs` word (S2) and Guided's G4 size every box by its inside through `boxSize` / `setBoxSize`; the sentence's `generate` writes its `sizeAs` word into `Design.sizeAs`, and offers *crease to crease* only on card and corrugated; **D5b** is *Board grades*, independent, later. Guided also needs `setBoxSize` to leave each divider at its distance from the side that does not move (G4 checks it); put that rule in `setBoxSize`, not in Guided's wrapper, so Workshop's card gets it too.

**Size intent (D5a)**
- `Design.sizeAs?: 'outside' | 'inside' | 'crease'` (absent: outside).
- New **`src/model/boxSize.ts`** **(rebased: `sizes.ts` is milestone 88's)**:
  ```ts
  export function boxSize(d: Design, trayId: string, as = d.sizeAs ?? 'outside'): { w: number; d: number; h: number }
  export function setBoxSize(d: Design, trayId: string, size: Partial<{ w: number; d: number; h: number }>, as = d.sizeAs ?? 'outside'): void
  ```
  Rules, for a four-sided box with walls of thickness t (use each wall's own `tOf`):
  | | width and depth | height |
  | --- | --- | --- |
  | outside | the base's `w`, `h` | `tray.height` |
  | inside | outside − 2t | cut base: outside − t; open base: outside |
  | crease | outside − t | cut base: outside − t / 2; open base: outside |
  Check each against the existing clear-size helper (`clearSpans`, used by dividers and the title block plan) and against a measured export before trusting the table; fix the table, not the helper.
- The box's card (`TrayUI.tsx`, the size fields; milestone 73 renamed them *Width / Depth / Height*): show and take sizes through these two functions, with a small three-way switch above them (`size-as-outside|inside|crease`). Other boards keep outside sizes.
- **A material change keeps the stated size:** in `setMaterial` and `editMaterial` (`ops.ts`), for each tray read `boxSize(d, id)` before the change and `setBoxSize` after it when `sizeAs` is not `outside`.
- Features: `'size.as': 'hide'`. The spec sheet's title block (`specPage` in `src/export/spec.ts`, milestone 90) prints the intent with the sizes.
- **(rebased) Milestone 88's sizes.** A size row (`BoxSize.w / d / h`) is read in the design's intent: `applySize` sets the box through `setBoxSize(…, d.sizeAs)` instead of `setPanelSize` / `setTrayHeight`, so *S · M · L* typed as inside sizes stay inside sizes. The *Sizes* section's column headers say the intent (*Inside width* …). Changing `sizeAs` does not rewrite the rows: it changes what they mean, so the switch asks (*Keep the numbers* / *Keep the boxes*) when the design has rows. Add cases to `tests/sizes.test.ts` (88) for this, and keep its existing four unchanged.

**Board grades (D5b)**
- New `src/model/boards.ts`: `BOARD_GRADES: MaterialProfile[]`, each with a `kind` so every rule keyed on kind still applies. Start with: folding boxboard 0.3, 0.4, 0.6 mm; greyboard 1, 1.5, 2 mm; corrugated E flute 1.6, B flute 3, C flute 4, double wall 7 mm; plywood 4 and 6 mm. Kerf, clearance and fold allowance: scale from the nearest built-in profile of the same kind by thickness; `bend` left absent so `bendDefaults` applies.
- `MaterialDrawer.tsx`: *More boards…* opens the list grouped by kind; choosing one calls the same path as a built-in material. Each row carries the note the drawer already has about trying values on scrap.
- Names under `mat.grade.*` in both languages.

**Tests** (`tests/sizeIntent.test.ts`): a card and a corrugated box, each intent round-trips (`setBoxSize` then `boxSize`); switching from card 0.5 to greyboard 2 with *Inside* keeps the inside to 1e-6 while the outside grows by 3 mm; with *Outside* nothing but the thickness changes; a carton (open base) follows its own column. `tests/boardmaterials.test.ts`: every grade solves the organiser template and a tray with no issue.

**Done when** a 60 × 40 × 30 inside size typed on a box's card survives a change of board.

---

### D6. The style catalogue, and starting from the product: **dropped**

**(merged)** Replaced by `SENTENCE_BUILDER_PLAN.md`: its S3 moves the four carton builders out of `tests/goldenDesigns.ts` into `src/templates/structures/carton.ts` (the step below), its structures registry is the list, and the mailer and *starting from the product* are in its §8. What follows is kept for reference only.

**Read first:** `PACKAGING_AND_LEARNING.md` milestones 48 and 49 (now on `main`). This milestone replaces both; take its wording for the start screen if the owner prefers it.

**(rebased) Wait for the owner.** `ROADMAP.md` §4 leaves *a library of packaging styles, start from the product* for later: Quick build's *Kind* (*Open box · With a lid · Carton*) covers the first styles. If it goes ahead, the recipes call what Quick build calls (`setBoxLid`, the carton path of `src/easy/recipes.ts`) so both modes make the same box. Do not add a second way to make a carton.

- **(rebased) One registry with Guided.** Guided's G3 makes `src/guided/things.ts` (`{ id, title, blurb, materials, start(material) }`) for its gallery. If D6 goes ahead, move that registry to `src/easy/things.ts` and make a style a thing with a size and an optional trade code, rather than a second list; Workshop's *Packaging styles* row and Guided's gallery then read one list.
- New `src/model/styles.ts`:
  ```ts
  export type CartonStyle = {
    id: string; name: MsgKey; help: MsgKey;
    materials: MaterialKind[];
    /** Shown only when `checked` is true (decision 10). */
    code?: { std: 'ECMA' | 'FEFCO'; code: string; checked: boolean };
    build(d: Design, size: { w: number; d: number; h: number }): void;
  };
  export const STYLES: CartonStyle[];
  ```
- Each `build` is a few calls to existing operations, with the size applied through `setBoxSize` so it honours `Design.sizeAs`:
  | Style | Recipe |
  | --- | --- |
  | Straight tuck end | base, `addTray`, `setTrayEnds` → open base, top *tuck*, bottom *tuck*; both closing lids off the back wall |
  | Reverse tuck end | as above, the bottom lid off the front wall (what `cartonDesign(m, 'tuck', 'tuck')` in `goldenDesigns.ts` builds) |
  | Tuck top, snap-lock bottom | `cartonDesign(m, 'tuck', 'snap')` |
  | Seal end | `cartonDesign(m, 'seal', 'seal')` |
  | Sleeve | open base, no ends |
  | Tray, glued corners / lock corners | `addTray` with the corner kind `glue` or `lock` |
  | Tray with a cap lid | a tray and `setBoxLid(d, tray, 'liftoff', …)` with kind *Cap* (milestone 79); also *Flat* and *Drop-in* for plywood |
  | Mailer | a tray with a cut base; fold-overs with lock tabs on the two side walls (`addFoldOver`); a lid off the back wall closing with a tab lock; a *dust* flap (D3) on each side edge of the lid |
  The first four are already golden designs: move their builders out of the test file into `styles.ts` and have `goldenDesigns.ts` call them, so the goldens prove nothing changed.
- Start screen (`src/ui/StartScreen.tsx`, below *Your designs* from milestone 86): a row *Packaging styles* of picture cards; choosing one asks for width, depth, height (in the design's size intent, default *Inside* for styles) and the board, then builds. Workshop only unless the owner says otherwise.
- **Starting from the product.** `Design.contents` already holds what goes inside a box (milestone 40). **(rebased)** Guided's G4 builds `fitContent(d, contentId)` (grow one space by what is missing); `fitToContents` is its whole-box cousin and goes beside it, both calling `setBoxSize`. New `fitToContents(d, trayId, room)` in `boxSize.ts`: the contents' box plus `room` all round becomes the inside size. A button on the box's card when it has contents: *Fit the box to what's inside* (`fit-to-contents`), with a room field (default 2 mm).
- Trade codes: put the candidate codes in the table with `checked: false`. Do not show one until the owner has confirmed it against the current ECMA or FEFCO code book.

**Tests** (`tests/styles.test.ts`): every style, in every material it lists, at three sizes: solves, one piece where the table says so, export check clean, lies flat (`netOverlaps` empty). `fitToContents` leaves the stated room on every side. Goldens: byte-identical for the four moved builders; new `style-corr-mailer`.

**Done when** *Start → Packaging styles → Mailer → 200 × 150 × 60* gives a mailer that closes in the preview.

---

### D7. Fold along a line

**Goal.** A straight crease drawn from edge to edge becomes a real fold: the dieline-first way of working, landing on the same panel model.

**Spike before anything else** (one test file, thrown away or kept). **(§0b)** Try `regions.ts` (D0b-1) for step 2: the board's outline graph plus the crease segments, traced into faces, gives the parts for one or several creases at once.
1. Does a grown board at `angle: 180` solve, unfold and export? (`checkHinge` zones; `growFrame` with θ = 180°.) If not, find the smallest change that lets a fold start flat.
2. Can the cut-off part be a `WallSketch`? `polyToWall` below must round-trip through `sketchRing` (`edges.ts`: `wallCorners` and the inserts) for a rectangle, a trapezoid and an L. Write down what it cannot represent.

**The operation** (`ops.ts`):
```ts
export function foldAlongLine(d: Design, panelId: string, lineId: string): { panelId: string; connectionId: string } | { why: MsgKey }
```
1. Refuse unless the line is a *Crease*, has two points and no bulge, and both ends are within 0.05 mm of the board's outline (`fold.why.notAcross`), and the board is card or corrugated (`fold.why.material`).
2. Split the board's outline ring at the two ends into two polygons. The part that keeps the board's identity is the one with more joined edges, then the larger. If both carry joints: refuse (`fold.why.bothJoined`).
3. `polyToWall(part, hinge)`: put the part in the hinge's frame (origin at the hinge's start, x along it, y away from the kept part). `w` = the hinge's length, `h` = the largest y. Walk the other vertices from the hinge's end back to its start; they must fall into three runs: rising in y (side `e1`), falling in x (top `e2`), falling in y (side `e3`). The run ends become the `tr` and `tl` corner offsets, every other vertex an insert on its run's edge. Not three such runs: refuse (`fold.why.shape`).
4. Replace the kept board's outline with its polygon (a root board: its `pts` and fresh `edgeIds` for the new edge, as `insertVertex` names them; a wall: corners and inserts through `polyToWall` in its own frame). Grow the new board from the new edge: `growPanel(…, { height: h, angle: 180, dir: 'up', kind: 'fold', sketch })`.
5. Move to the new board every shape and line whose centre lies in the cut-off part, re-expressed in its frame. Delete the crease line.
6. One `apply`, so one undo step.

**Interface (rebased).** A line cannot be selected on the stage yet (milestone 84's limitation), so *Make it a fold* (`line-make-fold`) goes on the crease's row in the board's *Lines* list (`src/ui/LinesUI.tsx`), greyed with its reason. With outline mode (D0) on, the result can be reshaped at once. In the Net view the new fold's chip reads 180° and its joint card opens, so the next thing the student does is set the angle. Features: `'line.fold': 'hide'`.

**Tests** (`tests/foldline.test.ts`): a 100 × 60 card rectangle creased at x = 40: two boards, one fold at 180°, the net's outline equal to the original rectangle (area and bounding box to 1e-6), a hole that was at x = 70 is on the new board at the same place in the net; set to 90° it stands; undo restores one board and the line. Each refusal is produced. A crease across an L-shaped board on its long arm folds; across a shape `polyToWall` cannot hold, it refuses with `fold.why.shape`.

**Done when** an outline drawn with the polygon tool and three creases drawn with the Line tool becomes a folding tray without the grow tool.

---

### D8. The artwork template (PDF and SVG)

**Goal.** The file a designer puts artwork on and a printer accepts: one net, print side up, line types on named spot colours, bleed, safe zones, glue areas, face names.

**Which face is up.** Before writing anything, cut-plan a card tray and confirm which face the net shows. Expected from `GROUND_FRAME` (`frame.ts`: the material rises from the base's plane): the inside. The template mirrors the net when the print side is the outside. The mirror is the one kiss scores already use in `prepare.ts` (`xformContour({ tx: c.w, ty: 0, rot: 0, mirror: true }, …)`).

**The data** (new `src/export/artwork.ts`, pure):
```ts
export type ArtLayer = 'cut' | 'crease' | 'perf' | 'bleed' | 'safe' | 'glue' | 'labels';
export type ArtPath = { layer: ArtLayer; contour: Contour; dash?: [number, number]; fill?: boolean };
export type ArtSheet = { key: string; w: number; h: number; paths: ArtPath[]; texts: { at: Vec2; text: string; size: number; rot: number }[] };
export type ArtOptions = { side: 'outside' | 'inside'; bleed: number; safe: number; margin: number };
export function artworkSheets(d: Design, o: ArtOptions, t: T): ArtSheet[]   // one per kind of piece (copy 0 of each)
```
For each piece (`pieceCopies(d)`, `copy === 0`):
| Layer | From |
| --- | --- |
| cut | contours with `op: 'cut'` |
| crease | `op: 'score'`, and `Panel.lines` of type `crease`. **(rebased)** A fold with `Connection.crease` *perf* or *cutcrease* (milestone 85) goes to `perf` as one line with its dash pair (`lineDashes(m)`), not as the cut dashes the laser file has. |
| perf | `Panel.lines` of type `perf` and `cutcrease` (milestone 83, undashed: the die maker sets the rule), bend patterns of the perforated kind |
| bleed | the outer contour grown by `o.bleed` (default 3 mm): `offsetContour` in `src/export/offset.ts`, the function kerf compensation uses. If it returns null for a contour, flatten and offset the polygon with `offsetConvex`'s general cousin there; report the piece if both fail. |
| safe | per board: its outline in the net (`sketchRing` through `NetPanel.xf`) moved in by `o.safe` (default 3 mm), dashed |
| glue | every glue flap's outline (`ConnGeom.adds` of joints of kind `glue`, D3 flaps of shape `glue`), hatched at 45°, 2 mm apart, with the word *glue* at the point `annotations()` gives. **(rebased)** Where the flap lands on the other board is not in `annotate.ts`; leave it for later. |
| labels | **(rebased)** `annotations(d, copy, name)` (milestone 89: names, blank size), an arrow for *up when folded*, and the title line from `specPage`'s title block text (`SpecText`) |
- The *up* arrow: the world's up (0, 1, 0) projected on the board's plane (`frame.u`, `frame.v`), carried through the board's net transform (and the mirror). For a board that lies flat when folded (a base, a lid): the direction away from its hinge; none for a base.
- The sheet is the piece's box plus bleed plus `o.margin` (default 10 mm) all round.

**The PDF writer** (new `src/export/pdf.ts`, no dependency):
- `artworkPdf(sheets: ArtSheet[], names: Record<ArtLayer, string>): Uint8Array`. PDF 1.4, one page per sheet, `MediaBox` in points (1 mm = 72 / 25.4 pt), a content stream that scales by that factor so the rest is in mm with y up.
- One **spot colour per layer**: a `/Separation` colour space named by `names[layer]` over `/DeviceCMYK` with a type 2 function (`/C0 [0 0 0 0] /C1 [c m y k]`). Defaults: cut `CutContour` (0 1 0 0), crease `Crease` (1 0 0 0), perf `Perforation` (0 0.5 1 0), bleed `Bleed` (0.6 0 1 0), safe `Safe` (0.4 0 0 0), glue `Glue` (0 0 0 0.3), labels `Info` (0 0 0 0.6). Names are fields in the dialog, since printers differ.
- One **optional content group (layer)** per `ArtLayer`: `/OCProperties` in the catalog, each layer's paths between `/OC /L_x BDC` and `EMC`.
- Strokes 0.25 pt, overprint on (`/ExtGState` with `/OP true /op true /OPM 1`) so the lines do not knock out the artwork under them.
- Paths: `m`, `l`, and arcs as cubic Béziers split at 90° at most (`c`); dashes with `d`. Text: outlines from `outlineText` (`src/text`), filled in the labels colour, so no font is embedded and Hebrew is right.
- Cross-reference table with byte offsets; streams uncompressed (the files are small and a test can read them).

**The SVG twin:** `artworkSvg(sheet)` in the same file as the data: one `<g id="…">` per layer named as the spot colour, real text. For designers who work in an SVG editor.

**Interface** (`src/ui/ExportDialog.tsx`) **(rebased)**: the dialog has grown since the first draft (sizes, project scope, annotations, *Print a plan*). Put *Artwork template…* on the *Print a plan* row (`export-spec-row`), opening its own small panel (`export-art`), rather than a tab: print side (*Outside* default), bleed, safe zone, the layer names, *PDF* / *SVG*, a small preview drawn from `artworkSvg`. The first tab is today's dialog, untouched. Download with a new `downloadBytes` beside `downloadText` (`src/ui/download.ts`). File name: `<design>-<piece>-artwork.pdf`. Features: `'export.artwork': 'hide'`.

**Tests** (`tests/artwork.test.ts`)
- `artworkSheets` on `cartonDesign(card, 'tuck', 'snap')`: one sheet; the bleed contour contains the cut outline and is 3 mm from it at ten sampled points; one safe outline per board, inside its board; the glue seam's flap is on the glue layer; mirrored for *Outside* (the sheet's cut outline is the inside one flipped in x).
- `artworkPdf`: starts with `%PDF-1.4`, ends with `%%EOF`; every `xref` offset points at its `n 0 obj`; one `/Separation` per layer with the given name; the page's `MediaBox` equals the sheet in points to 0.01; the number of `m` operators in the cut layer equals the number of cut contours.
- Golden: `artwork-card-carton.pdf` and `.svg` beside the others (`tests/golden.test.ts` writes `.svg` and `.dxf` today; add the `.pdf` case to it).
- With sizes (88): each checked size can have its own template; the file name carries the size's name, as the laser files do.
- By hand: open the PDF in the browser pane and in whatever viewer is on the machine; the owner checks it in Illustrator or Affinity (layers named, swatches present, sizes true).

**Done when** the PDF of a tuck carton opens at true size with seven named layers and seven spot swatches.

---

### D9. Production: nicks, fill the sheet, cost

**Nicks** (holding tabs so parts stay in the sheet)
- `Design.nicks?: { width: number; every: number }` (absent: none). Defaults when turned on: card 0.4 mm, corrugated 0.8 mm; every 80 mm; at least two per outer contour. Not offered on plywood.
- `src/export/nicks.ts`: `nickContour(c: Contour, width: number, every: number, keepOff: Vec2[]): Contour[]`: walk the contour by length (arcs included; `shortenOpen` in `prepare.ts` shows how a contour is cut at a length), leave a gap of `width` at each station, never within 5 mm of a corner (a change of direction over 20°) or of a point in `keepOff` (the ends of the piece's fold lines). Returns open contours.
- In `prepareExport` after kerf compensation: outer cut contours of card and corrugated pieces only; holes are left alone. With `nicks` absent the output is byte-identical.
- *Material & sheet* in the settings card: *Holding nicks* tick, width, spacing. Check `val.nickFew` when an outer contour is too short for two.

**Fill the sheet.** In the yield bar (`src/ui/SplitUI.tsx`), beside *Nest*: *Fill the sheet* (`yield-fill`) for a design with one kind of piece: the largest quantity whose nested layout (`nest`, `nest.ts`) still takes one sheet, found by doubling then bisecting; sets `pieces[key].quantity` in one undo step and stores the nested layout.

**Cost and time.** `MaterialProfile.sheetPrice?: number` and `Design.cutSpeed?: number` (mm/s), both edited where the material's numbers are. `yieldReport` (`split.ts`) gains `costPerUnit` (sheets × price ÷ quantity of the first piece) and `minutes` (metres of cut ÷ speed), shown in the yield bar only when their inputs are set.

**Tests** (`tests/nicks.test.ts`, added cases in `tests/split.test.ts`): a 100 × 60 card rectangle gets at least four nicks, none within 5 mm of a corner, total uncut length = count × width; off is byte-identical; *Fill the sheet* on a 60 mm tray gives a count whose layout is one sheet and count + 1 is two.

---

### D10. Final verification

In the usual form: typecheck, the unit suite, goldens, the specs added here run one by one (not the whole e2e suite), `PROGRESS.md` complete with limitations, `README.md` updated, and the list of what needs the owner:
- a real cut of a hand-built tuck box, a hang tab and a mailer in card and corrugated;
- the artwork PDF opened in the owner's design program and sent once through a printer's preflight;
- the trade codes checked against the code books;
- nick widths on the school's laser;
- the Net view on a Chromebook and in Safari (two canvases side by side);
- outline mode on a touch screen (faint handles under a finger, no hover);
- Hebrew wording of every new string.

## 6. Tests to add (summary)

| File | Milestone | Proves |
| --- | --- | --- |
| `tests/outlineMode.test.ts`, `tests/e2e/outline-mode.spec.ts` | D0 | the mode follows selection, excludes joints, gives each reason; two boards edited without opening a card |
| ported `tests/sketch*.test.ts`, `tests/sketchAdapters.test.ts` | D0b-1 | the engine on `main`; boards and shapes round-trip, edge ids kept |
| `tests/transformFrame.test.ts`, `tests/e2e/transform-2d.spec.ts` | D0c | proportions, sides, Alt, percent |
| `tests/edit2d.test.ts`, `tests/e2e/outline-2d.spec.ts` | D0b-2 | shapes, boards and lines edited in 2D; refusals; one undo per gesture |
| `tests/netpick.test.ts` | D1 | edges and folds of a net are found where they are drawn |
| `tests/netbuild.test.ts` | D2 | the flat ghost is where the board lands; a drag is one undo step |
| `tests/edgefeatures.test.ts` | D3 | the registry changes nothing |
| `tests/flapshapes.test.ts` | D3 | each shape's outline, score, hole and folded pose |
| `tests/closures.test.ts` (more cases) | D4 | closures without a tray; the lip on a side |
| `tests/sizeIntent.test.ts`, more cases in `tests/sizes.test.ts` | D5 | intent round-trips; a board change keeps the stated size; size rows read in the intent |
| `tests/styles.test.ts` | D6 | every style solves, lies flat and exports clean |
| `tests/foldline.test.ts` | D7 | a crease becomes a fold; every refusal |
| `tests/artwork.test.ts` | D8 | layers, bleed, mirror, a well-formed PDF |
| `tests/nicks.test.ts` | D9 | nick count and placement; off changes nothing |

## 7. Decisions still open

| # | Question | Default taken |
| --- | --- | --- |
| 1 | Does Quick build get *Nets*? | No. |
| 2 | Is *Inside* the default size intent for a new packaging style? | Yes for styles; existing designs stay *Outside*. |
| 3 | Spot colour names | `CutContour`, `Crease`, `Perforation`, `Bleed`, `Safe`, `Glue`, `Info`; editable in the dialog. |
| 4 | Bleed and safe zone | 3 mm each. |
| 5 | Should the artwork template also be offered per sheet (several nets, as nested)? | No: one net per page. A run sheet is the cut file. |
| 6 | Hang tab hole sizes | Round 6 mm; slot 32 × 6 mm. Check against the hooks the school or client uses. |
| 7 | Which board grades to list | The twelve in D5. |
| 8 | **(new)** Go ahead with D4's *closures without a tray* (`ROADMAP.md` §4 deferred it)? | Not until *what is a box* is written down (D4). Items 2 and 4 can go ahead. |
| 9 | **(new)** Go ahead with D6's style catalogue (`ROADMAP.md` §4 deferred it)? | No for now; Quick build's *Kind* covers the first styles. |
| 10 | **(new)** *Nets* as a switch in the cut plan, or a third top tab? | A switch (less busy). |
| 11 | **(new)** Outline mode: handles on the hovered board too, or only on the clicked one? | Hovered too (faint), so a corner can be grabbed directly. |
| 12 | **(new)** Entering a shape stores it as a sketch (`Detail.sketch`) from then on. Fine, or keep shapes as `path` and flatten curves? | Keep the sketch (curves and corners stay editable). |
| 13 | **(new)** Should board outlines in 2D get Bezier handles (needs a board sketch that stores them), or only *Straight · Curved* as today's `curve: 'auto'`? | Only Straight · Curved for now. |
| 14 | **(new)** Port `src/sketch/` as is, or rewrite it? | Port as is with its tests; the branch's decisions (§0b lessons) stay. |

## 8. Risks

| Risk | What limits it |
| --- | --- |
| `View3D` mounted beside `Plan2D` is slow on a Chromebook | The preview can be turned off and is remembered; under 900 px it is not mounted. |
| The registry changes output | Step 1 of D3 ships alone, proven by byte-identical goldens, before any new shape. |
| Closures without a tray find walls that are not an opening | The tray path runs first and is unchanged; the wider search needs a fold hinge and a front wall, as today. |
| `angle: 180` or a free outline does not fit a grown board (D7) | The spike decides before the milestone starts; D7 is last and nothing depends on it. |
| A PDF a viewer opens but a RIP rejects | Uncompressed, PDF 1.4, paths only; the owner's preflight is on the D10 list. |
| Size intent disagrees with the clear-size helper | One table in `boxSize.ts`, tested against `clearSpans` and a measured export. |
| Other work touches the same files (`View3D.tsx` is ~2900 lines and holds the stage toggles; `EdgeBar.tsx` the grow and flap blocks; `ExportDialog.tsx` has grown with 86–90) | D0 touches `View3D`'s gates, the store and `Inspector`'s button; D1–D3 touch `Plan2D`, `Inspector`'s edge line, `EdgeBar`'s flap block and `geometry.ts`. Each milestone is one commit on fresh `origin/main`. |

## 9. Left for later

- **Crash-lock (pre-glued) bottoms:** diagonal creases and gluing in the flat.
- **Curved creases** (pillow packs): a fold that is not a straight line is not a fold in this model.
- **Ends on tubes that are not four-sided.**
- **Tear strip in one action** and **a window with its patch:** after the Line tool (79).
- **Artwork brought back onto the 3D box:** with `IMAGES_ON_BOARDS.md`.
- **CF2 / DDES files** for die makers: when one asks.
- **Stacking-strength hints** for corrugated.
- **A shareable read-only 3D link** for approval: needs the server.

## 10. Relation to other plans

| Plan | Relation |
| --- | --- |
| `PACKAGING_PLAN.md` (61–72, built) | The base. This plan does §14's items 1–8 and its first engine change (the registry). Items 9–11 stay there. |
| `LIDS_LINES_PROJECTS_PLAN.md` / `ROADMAP.md` (74–91, built) | D7 builds on lines (83–84); D8 on crease styles (85), `annotate` (89) and the spec sheet (90); D5 must work with sizes (88). Their §15 / §4 *Fold along a drawn line* is D7. `ROADMAP.md` §4 defers D4's item 1 and D6. |
| `PACKAGING_AND_LEARNING.md` (on `main`) | Its 48 (styles) and 49 (start from the product) are D6; its 54's artwork guide is D8. Its learning milestones (50–53) are untouched. |
| `UI_CLEANUP_PLAN.md` | Changes the rail and the grow card. Build it first if both are going ahead: D2 then calls whatever the grow card has become. |
| `SENTENCE_BUILDER_PLAN.md` (S1–S7) | Ordered in `ROADMAP.md` §5. Takes D5a (built first for it) and replaces D6. |
| `GUIDED_MODE.md` (G1–G7, brought over from `claude/guided-mode`) | Ordered with this plan in `ROADMAP.md` §5. Shared: D5a's inside sizes (G4), the solo view (G5 beside D0b / D0c), *Make it fit* (G4 beside D6), the things registry (G3, extended by D6). Every control here is `'hide'` in Guided. |
| `claude/waffle-mode` (49–60) | Independent. Its 2D sketch workspace is for sculptures; the Net view is `Plan2D`. Do not merge the two editors. |

## References in the code (`origin/main` at `3709043`)

- `src/views/Plan2D.tsx`: the `layout` memo (solo and sheets), `Placed`, `Drag`, fold lines at `c.ref?.foldId`.
- `src/ui/Inspector.tsx:103`: the edge card is 3D-only.
- `src/App.tsx:55`, `src/ui/TopBar.tsx` (`view-2d`): the view switch.
- `src/views/ghost.ts`: `effectiveGrow`, `doGrow`, `growWith`. `src/model/adapt.ts`: `ghostPanel`, `edgeHasRoom`, `heightTargets`, `snapTo`.
- `src/model/pieces.ts`: `netFolds`, `netGroups`, `foldXform`, `NetPanel`. `src/model/pack.ts`: `pieceCopies`, `PieceCopy`.
- `src/model/geometry.ts`: `extrasByPanel`, `panelExtras`, `edgeFlapGeom`, `flapOn`. `src/model/foldover.ts`: `foldOverGeom`, `allFoldOvers`.
- `src/views/foldOver3d.tsx`, `src/views/foldView.ts` (`foldDisplay`, `flapMatrix`), `src/views/three-geom.ts` (`flatAdds`).
- **(rebased)** `src/model/lines.ts` (`lineContours`, `lineDashes`, `clippedLine`), `src/ui/LinesUI.tsx`; `src/export/annotate.ts` (`annotations`), `src/export/spec.ts` (`specPages`, `SpecText`); `src/model/sizes.ts` (`applySize`, `sizedBox`); `src/easy/lid.ts` (`closeChoices`, `closeChoice`, `boxLid`, `setBoxLid`), `src/views/ghost.ts` (`closeAsGo`); `State.editOutline`, `OutlineHandles` (`src/views/polyTool.tsx`), `viewPrefs.joints` and `toggle-joints` (`View3D.tsx`); `tests/netIn3d.test.ts`, `tests/quickTable.test.ts`.
- `src/model/closures.ts`: `reachFor`, `sealFor`, `sealOf`, `closureGeom`, `lipLength`. `src/model/cartons.ts`: `planOpenTrays`, `endGeom`.
- `src/model/ops.ts`: `addEdgeFlap`, `setEdgeFlap`, `setPanelSize`, `setConnection`, `setMaterial`, `editMaterial`, `growPanel`, `insertVertex`.
- `src/export/prepare.ts`: `prepareExport`, the kiss-score mirror, `shortenOpen`. `src/export/offset.ts`: `offsetContour`. `src/export/layers.ts`.
- `src/model/split.ts`: `yieldReport`. `src/model/nest.ts`: `nest`.
- `src/easy/features.ts`: `FEATURES`. `src/easy/fix.ts`: `fixIssue`. `src/model/check.ts`. `src/model/derived.ts`: `memo`.
- `tests/goldenDesigns.ts`, `tests/golden.test.ts`.
