# Lamina as a model for an STL → laser-cut mode: evaluation and routes (2026-12-16)

Status: research only. Nothing here is built. It is written so the owner can decide whether a *From a 3D file* mode is
worth a round of milestones, and if so which route.

**Read at:** [marcelfarres/lamina](https://github.com/marcelfarres/lamina) `5df8d5c` (2026-12-12), version 0.4.3.
**Licence: AGPL-3.0-or-later.** Under `THIRD_PARTY.md` it is a **behaviour reference only**, like SketchForge-3D and
layerling: no code may be copied or translated into CutForge. Everything proposed below as "taken from Lamina" means an
idea re-designed in CutForge's own terms. Nothing was copied for this document.

**Earlier work this builds on:** `MODEL_MODES_RESEARCH.md` and `WAFFLE_MODE.md` on `claude/waffle-mode` (PR #6, open)
already surveyed Lamina on 2026-11-12 and planned 3D-file import (§4 there). Lamina has grown a lot since: radial
lobes, curve branches, the band lattice, folded panels with 15 joints, printed hinges, holding bridges.

---

## 1. The short answer

- **Yes, an STL mode is worth it, but not by taking Lamina's code.** The licence rules that out for a closed app, and
  it would not fit anyway: Lamina is Python (trimesh, shapely, scipy, scikit-image, manifold3d), about 11,000 lines of
  core, and its in-browser build loads Pyodide, about 60 MB the first time, without manifold3d or the fast simplifier.
- **The step that pays for everything else is mesh import.** Once an STL becomes a CutForge solid, the *Fold it* and
  *Build from boards* we already have work on it, and so does the waffle on PR #6 when it lands. Lamina's lesson is
  that most of the effort goes into making broken downloaded meshes usable, not into the techniques.
- **Several of Lamina's ideas improve our engine whether or not the mode is built** (§5, route D): more unfolding
  strategies, a check for folds that cannot close in thick card, holding bridges, splitting a board that is too big
  for the sheet, a fit-test sheet made from the design's own joints.
- **Recommended:** route **E** (§6): link to Lamina now at no cost to see whether students ask for this, harvest the
  cheap engine ideas, then build mesh import (C1) as the gate before any slicing technique.

## 2. What Lamina is

| | |
| --- | --- |
| What | A free replacement for Autodesk's *Slicer for Fusion 360*: load a model, pick a technique, get checked, nested cut files |
| Techniques | Stacked (dowels, pegs, spacers, printed standoffs, ring slices), Interlocked, Radial (several axes, a spine), Curve (ribs and branches), Folded panels (papercraft, 15 joint types), Plaque, Band lattice |
| Pipeline | `core/plan.py`: mesh → modify form → technique → sections → cuts → checks → split → pack → export |
| Input | Anything trimesh loads (STL, OBJ, 3MF, PLY, OFF, GLB); STEP/BREP via CadQuery; broken meshes are shrinkwrapped automatically |
| Output | SVG, DXF, PDF, EPS with cut/score/engrave layers; 3MF plates for printed prototypes; STEP of the assembly |
| Runs | FastAPI server on the user's machine, Docker, or Pyodide in the browser |
| Maturity | Alpha, one author, very active (0.4.3 in December 2026), about 490 tests |

## 3. What CutForge already has (so it is not rebuilt)

| Need | State | Where |
| --- | --- | --- |
| A Tinkercad-style shape stage (primitives, Solid/Hole, groups, sketches extruded or revolved) on `manifold-3d` WASM | Live | `src/sculpt/*` |
| Face graph from a solid | Live, **capped at 200 faces** | `src/model/polyhedron.ts` `MAX_FACES`; `src/sculpt/polyhedron.ts` |
| Unfolder: greedy join with union-find, seeded restarts, flaps fitted during the search, the crease shift laid into the net it checks | Live | `src/model/unfold.ts`, `foldRules.ts` |
| *Fold it* (card, corrugated) and *Build from boards* (plywood, corrugated), each joint chosen by material | Live | `src/model/reassemble.ts`, `src/make/*`, `boardRelief.ts` |
| Interlocked slices (the waffle): two families, consistent slot directions, labels, base plate, steps view, checks with fixes | Built on PR #6, **not merged** (about 1,600 lines in `src/waffle/`, forked at milestone 43) | `claude/waffle-mode`; `OutcomeKind 'waffle'` and `Design.kind 'waffle'` are still reserved on main |
| Layers glued face to face (what stacked slices need) | Live since milestone 173 | `src/model/laminate.ts` (`laminate` joint) |
| Nesting by true shape | Live: raster masks, cells of 1 mm or more, four turns | `src/model/nest.ts` |
| Export checks, SVG/DXF, classroom submission, Hebrew and English | Live | `src/model/validate.ts`, `src/export/*`, `worker/` |
| **3D-file import** | **Missing** | Planned in `MODEL_MODES_RESEARCH.md` §4 |

## 4. Algorithms compared

### 4.1 Getting a usable model from a file

| | Lamina | CutForge |
| --- | --- | --- |
| Load | trimesh, any common format, an up-axis setting, size per axis or uniform | None. The kernel (`manifold-3d`) has `Mesh.merge()`, `ofMesh`, `levelSet`, `simplify`, `hull`, which are the building blocks |
| Mend | Merge, then a signed-distance-field remesh with marching cubes when the mesh is broken ("shrinkwrap"), also used for *hollow*, *thicken*, *round*; Taubin smoothing | None |
| Fewer faces | Quadric decimation; vertex clustering; small faces merged into neighbours; chosen faces flattened into one plane; a boxy model turned square to the axes (`square_up`) | Facet counts chosen per primitive (`autoFacets`): fine for CSG, not applicable to meshes |

Lamina's lesson: this layer is the long tail. Its changelog and bug numbers are dominated by broken meshes, slivers
and faces too small to fold.

### 4.2 Unfolding (papercraft and boards)

| | Lamina (`core/unfold.py`) | CutForge (`src/model/unfold.ts`) |
| --- | --- | --- |
| Unit | Triangles of a decimated mesh (300–400 by default); a flat piece's triangles are laid together when it has a window | Polygons: each flat face of the CSG solid is one face, holes included |
| Search | Grows one panel at a time from the largest unvisited face (Prim-style): a heap of its boundary edges, the best is laid if it does not overlap or leave the sheet, else it becomes a seam | Joins all edges globally in weight order (Kruskal-style, after the Blender add-on), islands merged with union-find, each join refused on overlap or sheet fit in 8 turns |
| Strategies | `flat` (dihedral angle), `strip` (edges across the model's main axis first: long bendable strips), `area` (largest neighbour), `auto` = all three plus two random orders, keeping the fewest panels then the most compact | One weighting (flat and long first) with about 40 seeded restarts of jittered weights, keeping the fewest pieces then the shortest cut; deterministic per design |
| Overlap test | Area of the union equals the sum of the areas (shapely), because a plain intersection misses fans past 360° at saddle vertices; also refuses two faces lying edge to edge where they share no edge | Exact convex clip for convex pairs, `polygon-clipping` otherwise, area first |
| Flaps | Room for each free edge's flap reserved as a trapezoid zone while growing; the flap is drawn afterwards | Flaps placed and sized during the search: shrunk, moved to the other side, tapered at one end, then dropped with an issue; sized for the face they glue to |
| Thickness | `closing_shortfall`: a face keeps some area only while Σ dᵢ·Lᵢ ≤ 2·area, dᵢ = t·tan(θ/2); folds that cannot close are counted per panel | The crease shift (`creaseSum`) is laid into the net that is checked; foldability limits 5°–355° |
| User control | Seams chosen by clicking edges, stored by their two end points in model space (so they survive re-simplification) | Fixed fold/cut per `EdgeKey` (stable for CSG, not for a re-simplified mesh) |
| Joints | 15 papercraft joints (tab, multitab, diamond, gear, tongue, puzzle, laced, rivet, strip, rib…), printed living hinges, snap clips | Material-aware: fold, glue flap, slit lock on card; finger joints, tab-and-slot, butt, laminate on plywood and corrugated |
| Result | Flat pieces with seam numbers | Real panels and connections: every Workshop tool still works on them |

**Where ours is ahead:** polygon faces (far fewer pieces on anything built from shapes), flaps that shape the net,
deterministic results, material-aware joints, and an editable result. **Where Lamina is ahead:** scale (triangle
meshes of hundreds of faces), several search strategies, the thick-sheet closing check, seams kept by position, and
the robust overlap test at saddle vertices.

### 4.3 Slicing techniques (compared with the waffle on PR #6)

| | Lamina | PR #6 waffle |
| --- | --- | --- |
| Slots | The crossing line is cast against the mesh: one slot per stretch of shared material, split by a ratio, open end past the outline, a through-slot where the line leaves the material and comes back; mouth flare; dog-bone or T-bone reliefs for a router | Split height per crossing (the general form of one slot per stretch), consistent directions per family |
| Assembly checks | Slides every part along its slot and reports what blocks it (`check_insertion`); union-find for pieces nothing holds, with a one-click crossing slice through them; thin spots by erosion then dilation; two sheets meeting with no slot between them (`give_way`) | Floating pieces with a fix button; named errors after Slicer for Fusion 360 |
| Parts too big | Split with puzzle tabs, or butt joints with marks for dowels | Reported |
| Other techniques | Stacked, radial, curve, plaque, band lattice | None |

### 4.4 Sheets and files

| | Lamina | CutForge |
| --- | --- | --- |
| Nesting | No-fit polygons: each outline cut into convex pieces, Minkowski sums as unions of hulls, the part placed at the lowest-then-leftmost free point; turned first to its minimum-rectangle angle | Raster masks (≥ 1 mm cells, about 200,000 per sheet), largest first, top-left, four turns. Fills concavities, but coarsely; the difference in sheets used has not been measured |
| Holding bridges | Short uncut stretches so parts stay in the sheet, placed on straight stretches away from corners | Not found in `src/` |
| Fit testing | A kerf test and a fit set: the job's own joints on a small stand-in, as cut files or 3D prints | `src/export/bendTest.ts` (bend patterns) |

## 5. Routes

Estimates are rough, by the size of comparable modules here (`unfold.ts` 816 lines, `reassemble.ts` 863, the waffle
about 1,600) and of Lamina's (`stacked.py` 444, `notch.py` 243, `remesh.py` 197, `nest.py` + `nofit.py` 573). They
count focused milestones with tests, as this repository writes them.

### Route A: link out to Lamina (days)

An *Open in Lamina* card on the welcome screen or the shapes stage, with a short guide: export the model as STL, slice
it there, bring the SVG back with *Import SVG*.

- **For:** costs nothing, needs no licence work (a link is not a combined work), and shows whether students want this.
- **Against:** a second interface in English, no class submission or teacher view, a 60 MB first load on school
  machines, and the parts do not come back as CutForge boards.

### Route B: run Lamina beside CutForge and import its output (1–3 weeks, plus running costs)

Host an unmodified Lamina (its Docker image) as a separate service, or load its browser build in a frame, and import
its plan or SVG into the cut plan as flat pieces so they can be nested, exported and submitted.

- **Licence:** AGPL §13 obliges us to offer Lamina's source (with any change we make) to its users. CutForge stays a
  separate program only while the two talk at arm's length (files or HTTP). **Get a lawyer's view before choosing
  this route.**
- **Against:** Python does not run on Cloudflare Workers, so it needs a container host and pays per job in CPU time.
  Student models leave the browser unless the Pyodide build is used. It depends on a one-person alpha whose formats
  change between releases. The imported parts are flat pieces only, not 3D boards.

### Route C: a native *From a 3D file* mode, written fresh (about 7–10 weeks for C1–C4)

Lamina as behaviour reference only, built on what CutForge already has.

| Step | What | Size | Notes |
| --- | --- | --- | --- |
| **C1** | **Mesh import**: STL, OBJ, 3MF, GLB loaders (three.js, MIT); weld; a size dialog in mm and an up axis; `manifold-3d` `merge` and `ofMesh`, with a shrinkwrap fallback on `levelSet` for broken meshes; simplification (meshoptimizer, MIT); the import as a **leaf of the shape tree** | 1.5–2 weeks | Students can then use Solid/Hole between a downloaded model and a box. Feeds every later step |
| **C2** | **Fold it and Build from boards on meshes**: merge coplanar faces into polygons, grow near-flat regions to 20–80 panels (VSA, as `MODEL_MODES_RESEARCH.md` §4 says), raise `MAX_FACES` with a spatial index (flatbush, ISC) in the Worker; seams kept by position; the `strip` and `area` strategies | 2–3 weeks | The flagship result: a downloaded animal as a card papercraft |
| **C3** | **Land the waffle** from PR #6 by path onto today's main (the outcome hooks are still reserved), fed by meshes; add the slide-in check and *give way* | 1.5–2 weeks | Most of the technique exists; the work is the port across about 150 milestones |
| **C4** | **Stacked slices**: plane sections with `manifold-3d` `slice`, dowel holes in the area all layers share, the `laminate` joint that already exists, ring slices to save material, the next layer's outline engraved | ~2 weeks | The most forgiving technique for any closed mesh |
| C5 | Later, if asked for: radial, curve ribs, plaque, band lattice | 1–2 weeks each | Less common in a classroom |

- **For:** one interface, Hebrew and English, offline, class submission, the result is CutForge boards that every
  tool can edit; `manifold-3d` already does the hard geometry in WASM.
- **Against:** the largest investment; broken meshes are a long tail whatever the route.

### Route D: engine upgrades only, no new mode (each days to two weeks)

Ideas from Lamina, re-designed fresh, that help the existing modes now:

| Upgrade | Helps | Size |
| --- | --- | --- |
| `strip` and `area` weightings in the unfolder's restarts, keeping the best | Fewer pieces on cylinders, cones, lofts | Small |
| A thick-sheet closing check (Σ dᵢ·Lᵢ ≤ 2·area per face) | Corrugated and thick card on small curved forms | Small |
| A union-area overlap test at vertices where faces fan past 360° | Robustness on saddle shapes (dents, T-pipes) | Small |
| Holding bridges on the cut layer, as an export option | Plywood parts that drop through the bed | Small–medium |
| A fit-test sheet made from the design's own joints (fingers, tab and slot) at the chosen kerf and clearance | Fewer failed cuts in class | Medium |
| Splitting a board too big for the sheet with puzzle or dowel joints | An item already on the open list ("splitting card boards across sheets") | Medium |
| No-fit-polygon nesting | Material, if it beats the raster nest. **Measure first** on the preset sheets | Medium–large |

### Route E: staged (recommended)

1. **Now:** route A (days), to see whether students and teachers ask for 3D files.
2. **Now, in parallel:** the small items of route D (`strip` weighting, closing check, bridges). They help the
   existing modes either way.
3. **Gate:** C1, mesh import. It is useful by itself (a downloaded model inside the shape stage) and is what every
   later step needs.
4. **Then, by demand:** C3 (the waffle exists) and C4 (stacked), and C2 if papercraft of organic models is what
   students make.

## 6. Questions for the owner

1. Where would students' models come from: downloads (Thingiverse, Printables), Tinkercad exports, phone scans, or
   our own shape stage? Downloads and scans make C1's mending essential; Tinkercad exports are usually clean.
2. Which outcome matters most in class: papercraft of organic models (C2), interlocked slices (C3), or stacked
   slices (C4)? It sets the order after C1.
3. Is route B worth a legal opinion at all, given that route C keeps everything in one app?
4. Should the waffle on PR #6 be ported now (C3), independent of the 3D-file decision? It already works on shapes.
