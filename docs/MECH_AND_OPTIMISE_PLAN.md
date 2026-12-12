# CutForge implementation plan · Moving boards and alternative cut plans

**Agent handoff · Revision 2 · 12 December 2026 · Base revision `5415606` · Proposed work, no milestones implemented by this document**

[Research and source review](mechanisms-and-smart-layouts.md) · [Interactive examples](cutforge-comparison.html) · [Existing packaging plan](../PACXIO_PORT_PLAN.md) · [Existing shapes plan](../SHAPES_TO_DIELINES_PLAN.md) · [Third-party policy](../THIRD_PARTY.md)

### Start here

Work in the existing editor. A student selects a board, chooses **Make it move**, tries the movement, and sees which holes, parts and hardware it requires. A student who builds a box sees **Compare ways to build**, compares the original with up to two relevant alternatives, and decides whether to change anything. Keep both actions optional. Keep the current cut plan available.

**First task for an implementing agent:** run the baseline below, reproduce the lost second tray in L0, fix that loss at the logic boundary, and then implement L1. This is the first reviewable change. Do not start by importing another catalogue, adding a physics engine or redesigning the welcome screen.

Use the active checkout. Inspect `git status --short` and `git log -1 --oneline` first. The research was done on `claude/clever-rubin-58475m`. If HEAD moved, locate the named functions again before editing. Preserve unrelated local work. The companion files may still be untracked if this handoff is passed to another checkout. The plan includes the essential fixtures below.

### Decisions carried forward from the parallel plan

The attachment `implementation_plan_agy.md` identifies six owner decisions. This revision adopts their product scope. Geometry proposed in that document remains subject to validation. The delivery units below replace its M1–M5 numbering. A classroom pilot is a subset of V1.

| Decision | Integrated direction | Implementation consequence |
|---|---|---|
| Assembly first | Pick features on two boards, see the fit, then choose **Align only**, **Fixed joint** or **Moving part**. | A0–A1 precede the pivot. A wheel already on a host takes a short path through the same logic. |
| Allowed hardware | New mechanisms use sheet-cut parts or a classroom split pin (סיכה מתפצלת). | No dowels, wire, skewers, bolts, nuts or purchased shafts in newly offered mechanisms. Preserve legacy projects and preset outputs. |
| Flat and standing mechanisms | Include pivot, keyed hub, straight and swivelling slots, captive rails, edge hinges and standing mounts. | The motion type follows the actual constraint. A single slotted pin permits two independent movements. |
| Perpendicular drive | A sheet-cut crown wheel and perpendicular pinion are a V1 engineering target. | M6 starts with a test pair. Keep the option experimental until the pair meshes in the actual stock. No bevel milling. |
| Freehand layouts | Recognize floor, grown and placed boards from any member of the assembly. | Skip Sculpt and Make in V1. Replace the earlier Shapes milestone with L3. Leave the existing preset entry points intact. |
| Custom layouts | Preserve local axes, cutouts, dividers, cap depth and sloped fronts. | Match physical construction as well as envelope. Defer polygonal tubes. |

**Branch check.** The attachment targets `research_mechanisms_smart_layout` at `bbd142a`, 124 commits beyond the reviewed `5415606` checkout. Inspect the actual target before coding. The newer tree already has `src/standards/`, `src/model/displayTray.ts`, `src/ui/StdCode.tsx` and an expanded `DielineOffer` with `better`, `loses` and a metrics comparison. The active checkout lacks those additions. Reuse them where present. If working on the older tree, isolate the adapters and port only the required tested capabilities. Do not assume the files exist or merge an entire branch as part of this task. Run the baseline on the actual target. Preserve any later changes to the layout safeguards.

**Three things to prove before release.** A persistent alignment cannot introduce two competing placements. A sheet-cut fastener must be insertable and retained on the actual material. A gear animation must agree with the physical tooth geometry. The tests below make each decision measurable.

### Delivery sequence

Each row is a reviewable unit. The milestone links jump to the corresponding work instructions. Mark it complete only with evidence from the named tests. Keep later steps behind existing feature controls until they are ready. The dependency column gives the minimum prerequisite.

| Done | Unit | Depends on | What someone can verify |
|---|---|---|---|
| [ ] | [L0–L1](#l0) · Protect edits | Current code | A second tray survives. A repaired candidate previews exactly what Apply commits. |
| [ ] | [L2](#l2) · Compare existing boxes | L1 | Original plus two relevant alternatives on one screen, with actual plans and measurable trade-offs. |
| [~] | [A0](#a0) · Pick features | Current code | Two bores, two edges or a mixed pair reach the same preview by mouse, touch and keyboard. *Done for holes, face centres, points and straight edges (mouse, Shift-click two boards, keyboard lists); slots, gears and a touch-specific flow not yet. See the second and third handoffs.* |
| [~] | [M0](#m0) · Data and checks | A0 | References survive resize, save, removal and Undo. *Partial: pivot record, schema 12, file checks, solve reconciliation, removal; no rigid-graph conflicts beyond the pivot's own check.* |
| [~] | [A1](#a1) · Mate and connect | A0, M0, L1 | Align without cuts, choose a fixed joint, swap the anchor or unlink in place. *Done for a board that is its net's root (Align only, Fixed joint as a laminate, Moving part as the M1 pin); L1 not built, so Apply is one ordinary edit.* |
| [~] | [F0](#f0) · Fastener coupons | Stock profiles | A split pin or same-sheet keeper fits the actual assembly. Verify each stock separately. *Partial: split-pin choice by stock and the same-sheet rules evaluated; no coupons cut.* |
| [~] | [M1](#m1) · Spin and test | A1, F0 for selected stock | A wheel has aligned bores, a retained pin and a view-only motion control. *Done for the short path (a board already lying flat on its host); see the handoff at the end.* |
| [ ] | [L3](#l3) · Recognize more boxes | L2 | Floor, grown and placed boards preserve orientation, windows, dividers, cap depth and display slopes. |
| [~] | [M2](#m2) · Swing | M1 | A free flap or supported hinged lid opens without rotating its frame twice. *Done for the straight-edge hinge between two mated edges (knuckles on split pins, see the fourth handoff), a card flap on its own crease and a pinned lid on its own pins (the fifth handoff); no cut stop or arc-slot limit, no exported-hinge coupon.* |
| [~] | [M3](#m3) · Slide | M1 | A carriage moves between physical stops and cannot lift or rotate out of its guide. *Done for two guides (`sliderSlot`: two split pins in one slot, a drawn slot reused, two markers sharing one track; see the sixth handoff); one pin in a slot, captive rails, the crank-and-yoke and a standing upright not yet.* |
| [~] | [M4](#m4) · Couple gears | M1 | Two supported gears turn together at the correct ratio. *Done for spur gears on pins through one support: Add matching gear (same or half speed), Mesh with / Move to mesh, Unlink, phase and spacing checked on the real teeth (see the seventh handoff); Turn together on a keyed hub (needs F0) not yet.* |
| [~] | [M5](#m5) · Drive a slider | M3, M4 | A pinion moves a rack without running off its teeth. *Done for a separate rack beside a pinned gear (`Panel.rack`, a `rack` coupling, the rack sliding on two pins in a slot, travel cut to the engaged teeth; see the eighth handoff); teeth cut into a board's own edge not yet.* |
| [~] | [M6](#m6) · Right-angle drive | M4, F0 | A flat crown wheel drives a perpendicular pinion on a verified fixture. *Steps 1–3 done, experimental (behind `?experimental`): `crownGear` as `Panel.crown`, a `crown` coupling, engagement sampled on the actual material in `tests/gearMesh.test.ts`, a test fixture to cut (see the ninth handoff). Step 4, cutting and hand-turning it on real stock, not done: it cannot be done from here.* |
| [ ] | [X1](#x1) · Preserve motion when changing layout | L3, M1, then each supported family | A dial on a lid keeps working after a compatible change. Incompatible changes explain why. |
| [ ] | [X2](#x1) · Broaden coverage and pilot | Relevant units above | More standard families, compound assemblies and physical evidence by material. |

### What is left (kept up to date with the table)

Done so far: the pinned wheel (M1 short path), feature picking (A0) for holes, face centres, points and straight edges, mates (A1) with *Align only*, *Fixed joint* and *Moving part*, the edge hinge between two mated edges, creases and pinned lids as moving parts (M2), two pins in a slot (M3), spur gears in mesh (M4), a rack driven by a gear (M5) and, experimental, a crown wheel test pair (M6). Still to build, in plan order:

- **L0–L1 · Protect edits:** reproduce and fix the lost second tray; preview a repaired candidate exactly as Apply commits it. *Not started.*
- **L2 · Compare existing boxes:** the original plus two alternatives on one screen. *Not started.*
- **A0 · Pick features:** slots, gears (pitch circles, teeth) and a touch-specific flow.
- **M0 · Data and checks:** rigid-graph conflicts between motions, mates and joints beyond each motion's own check.
- **A1 · Mate and connect:** mates on boards that are not their net's root; Apply through the L1 preview once L1 exists.
- **F0 · Fastener coupons:** cut and verify split-pin and same-sheet keeper coupons per stock; the same-sheet pin as an option.
- **M1 · Spin and test:** the full A1 route for any wheel (not only one lying flat on its host); an optional limited pivot with a follower in an arc slot.
- **M2 · Swing:** a verified exported hinge with its cut axle and keeper; a physical stop (an optional limited pivot with a follower in an arc slot). *Creases and pinned lids are done.*
- **L3 · Recognize more boxes:** floor, grown and placed boards with windows, dividers, cap depth and slopes. *Not started.*
- **M3 · Slide:** one pin in a slot (`pinSlotLink`), captive rails (`sliderRails`), the crank-and-yoke linkage, a standing upright on a guided foot. *Two pins in a slot are done.*
- **M4 · Couple gears:** *Turn together* on a shared axis (the rotating keyed hub, after F0); a gear from the Shapes menu put on a support in one step (today it is placed, then pinned).
- **M5 · Drive a slider:** teeth cut into a selected straight edge of a board (with its preview of the lost edge, occupied seams and crossed cutouts); load checks on the rack. *A separate rack driven by a pinned gear is done.*
- **M6 · Right-angle drive:** cut the test fixture (*Right-angle test pair*, with `?experimental`) on the intended stock, hand-turn it both ways through a full turn of the wheel, compare the movement with the tooth counts and record binding or disengagement (step 4); only then offer it to students. A section view of the engagement in the app. *The model, the sampled checks and the fixture are done.*
- **X1 · Preserve motion when changing layout**, **X2 · Broaden coverage and pilot:** *not started.*

[L1 preview and commit](#l1) · [M1 wheel fixture](#m1) · [Shared clearance and export checks](#checks) · [Verification checklist](#verification)

**First classroom pilot:** L0–L2, A0–A1, M0–M1 and the split-pin path through F0. Use a locking card tray and a number wheel. Start the sheet-cut fastener coupons early because hinges, journals and gear hubs depend on them. The later units are part of the plan, but the pilot can run before they are complete.

## Common rules and implementation boundaries

- No new editor mode, server or required account. Use the existing React inspector, Three.js view, Zustand/Immer history, model solver, validation, packing and SVG/DXF writers. New code should be TypeScript. Keep model functions independent of React and Three.js.
- Add new entry points through [features.ts](../src/easy/features.ts). Bring up new authoring in Workshop, then enable the tested Quick build routes below. Retain existing safe packaging behavior elsewhere. Respect locked modes, read-only contexts and Guided missions. All modes must load and preserve motion data, show hardware and report invalid geometry even if authoring is hidden.
- Use [en.ts](../src/i18n/en.ts) and [he.ts](../src/i18n/he.ts). Keep trade codes, tooth counts, fit and advanced dimensions under Details. Localize units, isolate numeric runs in RTL and use logical CSS positioning. Offer keyboard alternatives to dragging, visible focus, Escape to cancel and a text explanation for unavailable actions.
- A trial never edits the persisted design, undo stack, saved thumbnail, placements or design selected for export. Cancel restores the previous selection and camera. Applying an in-place edit creates one history entry. Use the existing in-place edit and Undo workflow for V1.
- Treat geometry ownership, data preservation and export as part of each feature. A picture of a working device is insufficient. Keep all measurements in mm. Document which angles are degrees and convert to radians at the math boundary.
- Existing names below refer to files in the repository. New filenames and API sketches are suggestions. Keep existing public signatures until callers and tests have migrated.

### Student access and defaults

Keep the existing rail. Add contextual cards only. Register feature keys in both `FEATURES` and `GUIDED`. Workshop currently returns `show` for every registered key, so check stock compatibility and experimental readiness independently of the mode. Respect `StagePreview`, read-only selections and disabled controls in event handlers as well as in React.

| Feature | Guided | Quick build | Workshop |
|---|---|---|---|
| `dieline.freehand` | Mission-compatible suggestions | Two best fits and an optional third | Two highlights, more valid alternatives and measurements |
| `assembly.mate` | Hidden | Connect, flip or swap | Add angle, gap, offset and unlink |
| `mech.motion` | Hidden | Compatible stock defaults | Show constraints, fastener and range |
| `mech.gears` | Hidden | Automatic settings on supported pairs | Teeth, clearance and verified perpendicular profiles |
| `mech.test` | Hidden | Play, pause, scrub and collision notice | Also show limiting parts and intervals |

In Quick build, `auto` hides a control. Expose the simple action through the visible motion card while deriving the gear parameters internally. An existing complex assembly still needs safe viewing and warnings. Test the mode matrix in [quickTable.test.ts](../tests/quickTable.test.ts).

### Baseline and feedback loop

Run from the repository root with existing dependencies. Use the lockfile if a clean checkout needs installation.

```sh
git status --short
git log -1 --oneline
node_modules/.bin/vitest run --pool=threads --maxWorkers=2 \
  tests/adoptBox.test.ts tests/dielines.test.ts tests/i18n.test.ts \
  tests/templateDetach.test.ts tests/plywood176.test.ts tests/plywood183.test.ts \
  tests/placed.test.ts tests/reassemble.test.ts \
  tests/quickTable.test.ts tests/planesnap.test.ts tests/locktabs.test.ts \
  tests/shapesTool.test.ts tests/turn.test.ts tests/lidPose.test.ts
```

Revision 2 baseline at `5415606` passed **136 existing tests in 14 files**. This checks existing behavior only. The proposed mechanisms and their physical performance remain untested. Add the relevant new suites to the command for each unit. Use [tests/dielines.test.ts](../tests/dielines.test.ts) for box helpers, [tests/adoptBox.test.ts](../tests/adoptBox.test.ts) for the last wall, [tests/solids.ts](../tests/solids.ts) for face graphs and [tests/turn.test.ts](../tests/turn.test.ts) for placed boards.

<a id="l0"></a>

## L0 · Protect the original before showing more offers

**Existing path.** [adoptBox.ts](../src/model/adoptBox.ts) identifies an eligible grown wall ring. [afterEdit.ts](../src/easy/afterEdit.ts) can adopt it as a tray. [TrayUI.tsx](../src/ui/TrayUI.tsx) mounts [DielineOffer.tsx](../src/ui/DielineOffer.tsx) only on the main tray's base. [dielines.ts](../src/templates/dielines.ts) reads, generates, measures and swaps. The current `boxBoards` includes every tray, and `replaceWith` replaces the entire design. The combination can remove another box with no warning.

### Write the failing tests first

Create `tests/layoutPreservation.test.ts`. Extract a small shared fixture if useful. Use exact profile IDs and `setBoxSize(..., 'inside')` rather than assuming the base width is the inside width. Set the store to Workshop and clear prior state between tests.

```ts
// Fixture shape. Import from the same modules as tests/dielines.test.ts.
const d = createDesign(MATERIALS.find(m => m.id === 'corr-1.6')!)
const base = addRootPanel(d, 0, 0, 120, 80)
const tray = addTray(d, base, 50)!
setBoxSize(d, tray, { w: 120, d: 80, h: 50 }, 'inside')
solve(d)
setBoxLid(d, tray, 'liftoff')
solve(d)
const other = addRootPanel(d, 430, 0, 95, 60)
addTray(d, other, 35)
solve(d)
```

1. Record the second tray, its base, walls, connections, shapes and quantities. The initial `validate(d)` should be clean. Generate `rollEndMailer` with `styleById` and `paramsFor`. Reproduce the current empty warning and lost `other` via `swapForDieline` and the store. The **passing** test must expect a blocked in-place change or byte-equivalent preservation of the unrelated records. Test a direct call with previously generated parameters as well as the UI. Never keep a test that expects data loss.
2. Repeat with a custom board grown off a wall, a named loose board, a construction guide, and an unrelated tray carrying a cut and a manual placement. A generic traversal of all grown children must not classify them as disposable template parts.
3. Keep positive controls for a single tray, an owned lift-off lid, a recognized tray/sleeve pair and a divider. A count of tray records cannot distinguish ownership. The existing lower-level loss-reporting tests must continue to work.
4. Reproduce the second issue with an open `card-0.5` tray at the same inside size. On wall `e1` from `trayRing`, call `addDetail(d, wall, 'circle', 'cut', 14, 6, 8, 8)` and solve. The raw `lockTray` swap currently raises `val.flapCovers` although the normal Workshop edit repairs it. L1 must either show the valid repaired result or withhold it.

### Implement the guard

Create `src/templates/layoutScope.ts`. Return an explicit set of owned panel/connection IDs, semantic board roles and a list of unaccounted items. Start with the selected tray's own base and ring. Accept an explicitly linked lid via `lidOf` and the lid helpers, declared closure parts and supported dividers. Accept a sleeve only with proven drawer ownership, not merely a second open tube. Match generated children against a freshly generated template by stable roles where available.

Inventory every panel in the design and all references crossing the scope. Include details, board lines, edits to outlines, material overrides, wall matches, closures, assembly contents, quantities, sizes, user-selected cuts, placements and, once introduced, motion endpoints. Give each an outcome of **preserved**, **replaced construction**, **changed with explanation** or **unmapped**. Give ambiguous records the last outcome. Construction replacement covers the seams and flaps the student explicitly agrees to change. It does not authorize discarding their marks.

For now, refuse whole-design replacement when independent assemblies or unresolved cross-references exist. Include the reason at the action boundary. Leave `leftBehind` usable for diagnostics. Make a single checked entry point the only UI route to an in-place swap. Guard the legacy raw swap against the unrelated-tray case too. Preserve low-level generation on isolated copies for analysis. Disable unsafe conversion in every mode. No bypass through an old button, stale request or “Do it anyway”.

**Exit evidence:** tests for the reported loss, correct owned-lid behavior and safe rejection of an old request. A blocked operation leaves selection, project, history and saved state unchanged.

<a id="l1"></a>

## L1 · Make preview and Apply use the same result

**Why:** `buildStyle` currently checks a generated template and dividers before all student changes arrive. `swapForDieline` subsequently carries details. [store.ts](../src/store/store.ts) then runs further editing logic. The final object can differ from the suggestion.

1. Extract the data-only portion of the store's edit path into a helper such as `prepareEdit(before, edited, mode)`. Mirror the existing order of [derived.settle](../src/model/derived.ts), `solve`, `autoConnect` or `quickGuard`, and `checkEdit`. Return the resulting frozen design, repairs, rejected issues, adoption and guard notes. Keep dialogs, microtasks, store writes and template-detach prompts outside the helper. Characterize the old behavior in tests first. Avoid a second implementation of the solver.
2. Add `src/templates/layoutPreview.ts`. Read the scope, build a candidate on a separate object, transfer student work, prepare the edit, then re-audit the settled result. The source, candidate cache and template definitions must remain immutable. Use the same frozen design in the comparison, metrics and commit.
3. Prefer a short-lived, typed result like the following. Keep this object out of `Design` and persistent settings.

```ts
type LayoutPreview =
  | { ok: false, reason: MsgKey, affected: string[] }
  | { ok: true, source: Design, mode: Mode, target: string, styleId: string,
      result: Design, changes: Change[], metrics: Comparison }
```

4. Check the current design by **object identity**, together with active mode, target and request generation. The design ID survives edits and is insufficient. Reject stale results, a pending edit, an open transaction, changed constraints or a busy Make. An obsolete completion may never enable Apply. A frozen-design cache can use [derived.memo](../src/model/derived.ts). Do not cache mutable test fixtures or use sizing alone as a key for transferred work.
5. Factor the store's final history update into a shared internal operation. Keep the existing history bound, future clearing, selection checks, edit notes and `handOff` behavior. Handle any actual detachment in the preview contract, prompt only on commit and verify one Undo restores the pre-edit template. Select the new base only after success. Do not call `replaceDesign` for in-place edits, as it resets history. Avoid a second solver pass which can diverge from the preview.
6. Revalidate after transfer with `validate`, fold checks, `prepareExport`, and the inventory. A successful `checkEdit` alone does not cover every export issue. Allow only reviewed informational issues such as the existing `NOTE_KEYS`. Check every preserved cut remains open once folded. Disclose divider height reductions, changed closures and repairs before Apply. Reject a repair that changes a protected dimension, authored mark or mechanism.

### Transfer rules

| Data | Implementation and assertion |
|---|---|
| Size and pose | Record inside, outside and stated dimensions via [boxSize.ts](../src/model/boxSize.ts). Treat the source's stated convention as binding. An absent `sizeAs` means outside in the current sizing API. This proposed default changes the current inside-only matcher. Display the chosen convention and let the student choose **Keep inside space** explicitly. Compare to ±0.1 mm per requested axis and preserve the base centre and frame. Show any change in usable space. Reject reductions that violate contents or explicit inside requirements. |
| Faces and marks | Map by role and outward direction in the box's frame, including reflected local axes. Project offsets through [frame.ts](../src/model/frame.ts). Transfer text, paths, arrays, rotations, line endpoints and operations. Keep editable text readable from the same side. Block unsupported cut-through paths or outlines. Test off-centre Hebrew lettering and an asymmetric arrow on a rotated box. |
| Dividers, contents and lids | Reuse the current divider transfer and `settleUnderFlaps`. Compare locations, height, side, materials, labels, holes and contents. Preserve lift-off versus attached access unless the student explicitly accepts a change. |
| Job settings | Preserve name, ID for in-place edits, mission, profiles, split policy, spacing, margin, grain, rotation and meaningful joint overrides. Compare actual copy counts. Use [keys.ts](../src/model/keys.ts) to decode fragments and placements. Never silently turn unequal quantities into a single count. |
| Special cases | Verify every named size using [applySize](../src/model/sizes.ts). Suppress replacement where sizes, custom seams, pinned placements or material mappings cannot be preserved. Explain any optional repack before accepting. A student can always keep the original. |

**Exit evidence:** add `tests/layoutPreview.test.ts`. Check the L0 flap fixture after settlement, exact preview/commit equality, Undo/Redo, stale Apply after edit, cancellation with no history, no preview autosave, and no prompts while evaluating. Compare design JSON rather than serialized wrappers with changing `savedAt` timestamps.


<a id="l2"></a>

## L2 · Recommend useful alternatives for a hand-built box

**Files to extend:** [dielines.ts](../src/templates/dielines.ts), [styles.ts](../src/templates/styles.ts), [DielineOffer.tsx](../src/ui/DielineOffer.tsx), [EditNote.tsx](../src/ui/EditNote.tsx), [Plan2D.tsx](../src/views/Plan2D.tsx), [SplitUI.tsx](../src/ui/SplitUI.tsx). Preserve the existing Save material action. It changes splits and packing, while this feature changes construction.

### Candidate generation and ranking

1. Introduce a lightweight `BoxIntent` independent of the actual tray ID. Include source kind, base frame and face roles, dimensions in each convention, working material and overrides, opening side, access style, required features, student marks and preferred outcome. Keep `readBox` as the tray adapter. Do not fabricate a tray record for other inputs.
2. Generate with `candidateStyles`, `paramsFor` and the existing registry. Separate **can build**, **preserves requirements**, **worth suggesting** and **valid after transfer**. Keep reasons for internal tests. On the earlier checkout `offer` drops styles before a student goal is considered. On the parallel branch use `offer(..., { all: true })` for the existing comparison and retain its `better` and `loses` fields. For custom geometry inspect candidates before record and line deduplication. Build the new ranking on the eligible set before this filter. Retain the old helpers for existing callers during migration.
3. For inside sizing use current generation. For outside or crease sizing use the template's supported size convention, otherwise calculate the necessary inside parameters from an initial build, then regenerate and check the actual result. Do not merely relabel measurements. Test folded, rolled and tube constructions independently. Start by declining cases where both the required fit and stated dimensions cannot be met.
4. Keep material, access side and locked features as hard filters. An open tray stays open. If an attached lid would help, label it clearly as a changed opening method and require deliberate selection. Keep a specifically required removable lid removable. Exclude windows, hanging tabs, extra display panels and tear strips from default suggestions unless present or requested. Never award points merely for adding features.
5. For comparable functionality, discard candidates dominated on sheet count, cut pieces, board area, cut length and assembly effort. Count cut pieces after folding and splitting. Count actual glue operations and joining operations separately. Avoid combining unrelated measurements into one opaque score.
6. Choose one option closest to the existing design that offers a meaningful improvement. Choose a second only if it provides a distinct benefit. Proposed tie-break order is fewer changed functions, fewer sheets, fewer pieces, fewer glue operations, less cut length, less board area, stable style ID. Prefer a stated goal such as **No glue** over this default. Use the existing 5% area and 10% cut thresholds as initial display thresholds. Compare magnitudes when ranking. Keep related standards accessible under **More ways** only if they pass the same preservation checks.
7. Run L1 on shortlisted designs, continue to the next candidate on rejection, and rerank using final measurements. The current `measure` resets piece settings and placements for a single-box comparison. Use [pieceCopies and pack](../src/model/pack.ts) and [prepareExport](../src/export/prepare.ts) for the actual job. Label per-box and full-job metrics separately. Whole-project comparisons must include the other designs via [projectBatches](../src/export/project.ts) or be labelled as current-design only.

### UI and responsiveness

- Extract the existing 600 ms debounce and batched work from `DielineOffer` into a shared request per immutable design and goal. Mount the result once per editor. Any verified member board, the last-wall confirmation and a quiet Cut plan header action open the same comparison. Deduplicate by assembly ID. In V1 skip designs with either `d.sculpt` or `d.make`. Do not add a Make entry. Do not run multiple searches or recompute during drags. Check cancellation between candidates and hold off expensive pictures until the panel opens.
- Keep the editor interactive during generation. Measure the worst single build on a classroom device. If it blocks input, move the pure build/measure stages behind a worker with cancellation by request ID. Keep image rendering and store changes on the main thread.
- Default to a static **Your design** card and one or two alternatives. Show a folded illustration of the settled design with [illustrationSvg](../src/views/illustrate.ts), its prepared sheet at equal scale, one benefit and one cost. Do not use `variantPicture` alone for a customized box. Keep `Keep mine`, `Use this layout` and close accessible. On narrow screens toggle the alternative beside or below the original. Reuse stable test IDs where possible.
- If no matching design helps, keep the current plan. Do not pop up on every edit. On deliberate request show one useful reason, such as “This lid needs to come off. Both alternatives attach it to the box.”

### Interface contract for the pilot

Revisit `dl.note` and `dl.used` in both languages. Their current copy promises identical inside dimensions and closure behavior. Only state those claims when verified. Show any reduction of usable space in mm before confirmation.

| Action | English | Hebrew | Suggested test ID |
|---|---|---|---|
| Compare | Compare ways to build | השוואת דרכי בנייה | `layout-compare` |
| Sizing choice | Keep inside space | שמירה על מידות הפנים | `layout-inside` |
| Dismiss | Keep mine | להשאיר את שלי | `layout-keep` |
| Accept | Use this layout | לבחור בפריסה הזאת | `layout-apply` |
| Pick another feature | Connect to… | חיבור אל… | `mate-pick` |
| Choose what stays put | Swap fixed part | החלפת החלק הקבוע | `mate-swap` |
| Select outcome | Align only · Fixed joint · Moving part | יישור בלבד · חיבור קבוע · חלק נע | `mate-outcome` |
| Keep the pose | Unlink | ביטול הקישור | `mate-unlink` |
| Start motion | Make it move | הוספת תנועה | `motion-add` |
| Choose motion | Spin · Swing · Slide · Link gears | סיבוב · פתיחה על ציר · החלקה · חיבור גלגלי שיניים | `motion-kind-<kind>` |
| Position pivot | Tap where the pin goes | סמנו איפה עובר הציר | `motion-anchor` |
| Trial and acceptance | Test motion · Apply | בדיקת תנועה · אישור | `motion-try`, `motion-apply` |

### Reference example for regression tests

Use the first box from L0 without the second tray. For a test of **inside** intent set `d.sizeAs = 'inside'` explicitly. The setter's last argument alone only sets dimensions. In the research snapshot all four plans fitted a single 600 × 400 mm sheet. Record changes in measured geometry if the engine evolves. Avoid snapshots of random IDs.

| Style | Pieces | Outer area | Cut length | Expected comparison |
|---|---:|---:|---:|---|
| Original lift-off | 2 | 466 cm² | 1,501 mm | Removable lid |
| `hingedTray` | 1 | 505 cm² | 1,220 mm | Attached lid, about 19% less cutting |
| `tuckMailer` | 1 | 594 cm² | 1,585 mm | Double sides, about 27% more area |
| `rollEndMailer` | 1 | 671 cm² | 1,834 mm | FEFCO 0427, about 44% more area |

**Acceptance:** with lid changes allowed, surface the hinged tray ahead of a window carton. With removable lid required, exclude it. Do not elevate 0427 solely because it has a code. The open card example should still offer `lockTray`. An open plywood tray may correctly have no offer. The open corrugated tray must not be steered to a counter display. Recheck the English and Hebrew flows in [dielines.spec.ts](../tests/e2e/dielines.spec.ts) and [box-adopt.spec.ts](../tests/e2e/box-adopt.spec.ts). Add `tests/layoutRanking.test.ts` and a comparison test with a meaningful divider, artwork, quantities and Undo.

<a id="a0"></a>

## A0 · Pick two features, on desktop or by touch

**First student task:** select the marked centre of a base, choose **Connect to…**, pick a wheel's bore, see the wheel move into place, then choose **Moving part → Spin**. A second student can select two existing bores with Shift-click and reach the same preview. The student who has already placed a wheel on a base can choose **Make it move**. Infer the pair and open the same card with the preview ready to test. No permanent tool-rail button.

1. Define `FeatureRef` in a leaf model module. Resolve it on demand to a world origin, orthonormal local axes, outward normal, dimensions, usable interval and source identity. Use the material surface at depth 0 or `tOf` in [frame.ts](../src/model/frame.ts). Persist local references. Never store screen coordinates. Support the following feature families.

| Feature | Stable identity and checks |
|---|---|
| Hole or bore | Panel + detail ID and array instance, or a documented part-bore role. Require an actual circular cut with known centre and diameter. An engraved circle and a square drive hole are different features. |
| Face point or centre | Panel + face side + local point, or an explicit centre rule that follows resize. A point is a virtual target until a fabrication operation requests a hole. |
| Slot | Panel + cut detail ID + instance. Resolve local long axis including rotation, end geometry, width and usable stroke for the chosen pin. Require a straight usable corridor. Square openings have no unique travel axis. |
| Straight edge | Panel + edge key + parameter along the segment. Reject curved, missing or ambiguous split edges. Revalidate the full segment after outline edits. |
| Face | Panel + side + centre, corner or local anchor. Require actual overlapping stock for face glue. |
| Gear or rack | Panel + explicit part metadata for pitch centre, pitch line, tooth count, phase and layer. Introduce in M4–M6. A plausible outline alone is insufficient. |

2. Reuse [Selection.tsx](../src/ui/Selection.tsx) and [MultiPanel.tsx](../src/ui/MultiPanel.tsx). Add a contextual action beside the different-surface warnings when exactly two eligible features or panels are selected. Keep common-plane alignment, existing bulk operations and normal multi-selection intact. The current [Selection union](../src/store/store.ts) can hold multiple panels or details but only one edge. Keep a separate transient `matePick` for mixed pairs and edges. Store first pick, optional second pick, original selection, design identity and preview options. Never save this state in the project.
3. From [EdgeBar](../src/ui/EdgeBar.tsx), [PlacedUI](../src/ui/PlacedUI.tsx) or the inspector, start a target picker patterned on `EdgeChooser` in [GrowEntry](../src/ui/GrowEntry.tsx). Highlight compatible features on other boards. Provide a keyboard list with board and feature names. First selection stays fixed by default. Clearly distinguish the mover and **Swap fixed part**. Flip, turn, slide along edge and gap appear only where meaningful. Highlight what would be cut or removed before Apply. Escape, view changes and stale selections cancel the trial.
4. Use one resolver for every route. A missing reference invalidates the preview. Never guess a replacement from the nearest object. If there is only one valid operation, preselect it and let the student confirm.

| Pair | Physical choices after alignment |
|---|---|
| Hole ↔ hole or point | Coaxial pivot, or a keyed rigid hub if both intended to turn together |
| Face ↔ face | Align by corner or centre, laminate at valid contact, spin at a point, or guide a slide |
| Hole ↔ slot | One pin for sliding and swivelling, two separated guides for straight travel |
| Edge ↔ edge | Align along the line, choose a valid seam, or swing on a supported hinge |
| Edge ↔ face or slot | Stand on a supported foot, use a compatible fixed joint, slide on a captive foot, or swing on a bracket |
| Gear ↔ gear or edge | Mesh supported spur gears, drive a rack or test a perpendicular pair |

**Acceptance:** `tests/featureRefs.test.ts` and `tests/e2e/assembly-pick.spec.ts`. Test a flipped face, rotated slot, array instance, deleted detail, mixed two-click selection, Shift-click, touch, keyboard and Escape. Selecting two ordinary shapes on one face still opens the original alignment tools. No cut or history entry is created by selection.

<a id="m0"></a>

## M0 · Define motion independently of fabrication joints

**Core decision:** keep `Connection` responsible for physical seams and the grown geometry tree. A new motion record describes permitted movement between rigid groups after assembly. A crease may participate in both. Do not add a fake `ConnectionKind` just to animate two panels. Existing `slide` provides fit clearance. A free slider still requires guidance and retention.

### Data model

Start with the pivot branch and add each variant when implemented. Use local points relative to the actual panel frame. A line is defined by two distinct points or a stable edge key plus an offset. A support plane and direction determine the world axis. Avoid storing derived world coordinates, preview matrices or a duplicate set of panel outlines.

```ts
// Proposed shape in src/model/motionTypes.ts. Use existing P2 and Design IDs.
type FaceSide = 1 | -1
type FeatureRef = { panel: string, face: FaceSide } & (
  | { kind: 'hole' | 'slot', detail: string, instance: number }
  | { kind: 'point', at: P2 }
  | { kind: 'face', anchor: 'centre' | { corner: string } | { at: P2 } }
  | { kind: 'edge', edgeKey: string, fraction: number }
  | { kind: 'part', role: 'bore' | 'gearCentre' | 'rackLine' }
)
type MateSpec = {
  fixed: FeatureRef, moving: FeatureRef, flip: boolean, turnDeg: number,
  alongMm: number, gapMm: number, mode: 'align' | 'fixed' | 'moving'
}
type PivotAxis =
  | { via: 'mate', root: string }
  | { via: 'features', fixedRef: FeatureRef, movingRef: FeatureRef }
type Bore = { panel: string, detail: string, ownership: 'generated' | 'reused' }
type MotionBase = { id: string, fixed: string, moving: string, ownedPanels: string[] }
type Fastener =
  | { kind: 'splitPin', diameter: number, fixedPlay: number, movingPlay: number }
  | { kind: 'self', width: number, pinPanel: string, keeperPanel: string, play: number }
type Pivot = MotionBase & {
  kind: 'pivot', axis: PivotAxis, bores: Bore[],
  pin: Fastener
}
type Swing = MotionBase & {
  kind: 'swing', source: 'crease' | 'pinLid' | 'pinEdge',
  edgeKey?: string, connectionId?: string, minDeg: number, maxDeg: number
}
type Rail = MotionBase & {
  kind: 'sliderRails' | 'sliderSlot', origin: P2, direction: P2,
  minMm: number, maxMm: number
}
type SlottedLink = MotionBase & {
  kind: 'pinSlotLink', slot: FeatureRef, pin: Fastener,
  minMm: number, maxMm: number, minDeg: number, maxDeg: number
}
type Coupling =
  | { id: string, kind: 'spur' | 'crown', driver: string, follower: string }
  | { id: string, kind: 'rack', driver: string, rail: string, side: 1 | -1 }
```

Extend [Design](../src/model/types.ts) with optional `motions` and later `couplings` keyed by ID. Couplings reference motion IDs. Use `Panel.mate` as the single rest-pose owner on independent mated roots. Type that field as `MateSpec`. With `via: 'mate'`, read the axis from the root’s selected pair. For an existing placement, resolve `via: 'features'` against the two local features and verify coaxiality. Use a local point for a new hole and a stable cut reference for a reused one. Generated bores follow the axis and cannot drive it. Resolve array instance identity deterministically and invalidate the reference if a pattern edit makes its target ambiguous. The mate mode describes intent only. The presence of a valid motion record determines whether Test Motion is available. Store gear specifications on the actual gear panel in M4. Complete the types for physical hardware, generated ownership and any offset axes as those families arrive. Restrict each discriminated subtype to the fields it requires. A crease must resolve to its actual connection. A pin lid must resolve to the existing lid's geometry. Never infer relationships from coincident coordinates on reload.

**Persistence and edits**

1. Anchor validity belongs in [check.ts](../src/model/check.ts) before solving. Validate finite coordinates, positive hardware sizes, ranges, normalized directions, unique owners, references, graph cycles, and generated IDs. Distinguish a malformed file from valid records that currently lack clearance. Report the latter as editable issues. Check geometry-derived invariants after solve.
2. The checkout uses schema 11. Proposed policy for the first persisted mate or motion is a version bump to 12, with an identity 11→12 migration in [serialize.ts](../src/model/serialize.ts) leaving absent collections empty by convention. Recheck the next free version at implementation time. Older clients could otherwise edit generated holes without understanding ownership. Check all hard-coded versions, saved fixtures, project groups and teacher import paths. Prove old designs still give identical nominal output.
3. Generate IDs once inside the creation operation. Keep a stable mapping for each owned bore, rail, spacer and stop. During solve, update existing records deterministically after placed and grown frames are resolved and before dependent joint geometry is evaluated in `solveOnce`. Never call public operations that recursively invoke `solve` inside the reconciliation pass. Changes that add/remove generated panels should be explicit commands. Test two successive solves for idempotence.
4. Handle rehost, resize, material change, template detachment, duplicate, panel removal and Undo/Redo. Use [removePanelRecord](../src/model/place.ts) or its shared cleanup path, including removal by reconciliation. Remove only explicitly owned geometry and dependent links. Preserve reused holes and student decorations. If a generated part has been customized, offer to detach it as an ordinary board instead of silently deleting it. Keep template settings from regenerating away motion via [handEdited](../src/templates/detach.ts). Exclude linked Shapes and Make results from the new authoring routes in V1.
5. Build a small graph of rigid attachments and movable boundaries. A host transform determines rest placement. A flat placed panel need not be glued to its host. A laminate, finger joint or fixed tab across a proposed moving boundary is a conflict. Reject any remaining rigid path back to the support, self-reference, duplicate driver or coupling cycle. Recompute riders after edits. Never rotate the entire net indiscriminately.
6. Integrate a precise motion-aware test into `autoConnect`, `connectSeams` and manual join actions. Prevent incompatible auto-gluing of an active movable interface while retaining neighboring fixed seams. Do not appropriate `noAutoSeams` entries created by students. Detect and explain conflicting explicit joins before converting them.

**Acceptance:** add `tests/motionModel.test.ts` and `tests/motionFiles.test.ts`. Round-trip old and new projects, verify independent duplication, reject malformed references, delete either endpoint, remove/recreate a pivot, and exercise at least one template hand edit. Designs without mates or motions retain existing editor behavior and laser geometry.

<a id="a1"></a>

## A1 · Persist alignment while keeping the three outcomes distinct

Create `src/model/mate.ts` with pure `resolveFeature`, `planMate`, `mateTransform` and `validateMate` functions. Implement coplanar hole/face pairs first, then edge poses, then gear relationships. Keep a single owner for each rest pose.

1. Build right-handed feature frames. For opposing faces align the normals in opposite directions by a proper rotation, then turn around the target normal. For edges match tangents and rotate about the common line. Apply the signed tangent offset and normal gap in the target frame. For column vectors use `Δ = desiredFeatureWorld × inverse(currentFeatureWorld)`, then `newRoot = Δ × oldRoot`. Check the rotation determinant is +1. Flip by rotation, never mirror text or outlines. Test both face signs and non-world-aligned assemblies.
2. Use [netRoot](../src/model/place.ts) and [moverSet](../src/model/planeSnap.ts) to find the grown root and hosted descendants, then inspect rigid external constraints. A grown root describes the placement tree. It does not prove that all boards are one cut piece. Reject a rigid move that would move its own anchor, strain a fixed joint or introduce a dependency cycle. Allow testing a valid existing fold within that tree. Never detach an existing child behind the student's back.
3. Store one optional `Panel.mate` on the movable **root** with fixed and moving feature refs, orientation, along-edge offset, gap and control mode. The reference can be on a descendant. Compute its root-relative pose first. For an already placed root either express the alignment through its host placement or explicitly convert it to a mate-driven root. Keep only one active source of the transform. Include mate dependencies in the host/grown solve order. Resolve dependency cycles before commit. Apply transforms once, derive descendants again and verify final feature alignment after sizing.
4. **Align only** persists that rest pose. It generates no seam, cuts or hardware. Reserve the intentional interface against `autoConnect` and `connectSeams` so a flush preview cannot become glued on Apply. Retain ordinary unfastened-assembly warnings where appropriate. **Unlink** bakes the solved world pose into a free root or representable host placement with zero jump. Keep existing explicit student seam exclusions. If an active mechanism depends on this mate, remove or detach it explicitly in the same transaction first.
5. **Fixed joint** uses material and geometry checks from [seams.ts](../src/model/seams.ts) and the existing `connectSeam` path. A flat placed board is skipped by `findOpenSeams`, so invoke `laminateFit` and `laminateBoards` explicitly when bonding faces. No glue across a spacer gap. If a new grown connection becomes the placement owner, retire the driving mate in that same edit. Never generate a duplicate slot over a student's existing opening.
6. **Moving part** uses a mate for the nominal pose where needed and one motion record for relative movement. Reference any real fabrication connection by ID. Avoid a second mutable `Connection.motion` copy. A crease already has a placement owner. A gear pair links two supported pivots rather than parenting one gear to the rotating teeth of the other. Apply all changes through L1 in one edit. The first A1 delivery enables alignment and fixed joints only. Each moving choice appears with its corresponding tested family.

**Acceptance:** `tests/mate.test.ts`. Align two bores while keeping the first board fixed. Verify a hosted child follows once. Re-solve after anchor edits, thickness changes, duplicate, reload and Undo. Swap anchor without a jump when feasible. Reject a descendant cycle. Verify Align only adds zero cuts, Fixed generates just the requested joint, and Unlink preserves world coordinates. Introduce the persistence checks in M0 with the first saved mate, before exposing A1.

<a id="f0"></a>

## F0 · Prove the fastener before building families around it

**Applies to new mechanisms only.** Use the stock at the actual interface, including panel overrides. Thin card and corrugated ≤2 mm default to a classroom split pin. Plywood and thick corrugated ≥3 mm target a same-sheet pin and keeper. Between thresholds or with mixed stock, check the complete stack and offer a split pin only when it fits. Offer the split pin on thicker stock as an explicit alternative. If a self-cut design fails, show the reason and ask before changing the fastener. Never substitute prohibited hardware.

| Candidate | Starting geometry for coupons | Required check |
|---|---|---|
| Split pin | Default diameter 3.5 mm, editable 3–5 mm. Start with +0.2 mm on the fixed board and +0.5 mm on the moving one, both diametral. | Measure the real fastener, head, folded legs and usable length. Confirm pull-through resistance and free rotation. There are no cut retainers by default. |
| Fixed sheet-cut axle | Rectangular section of cut width `w` and measured stock thickness `t`. Match a non-rotating socket to both dimensions. Moving bore ≥ `hypot(w,t) + diametralPlay`. | For a 3 × 3 mm post and 0.4 mm play the trial bore is 4.643 mm. The diagonal describes the swept cross-section. It says nothing about retention, runout or resistance to wear. |
| Shared rotating shaft | Key both hubs to a sheet-cut shaft. Use a free journal at the support. | Both hubs must turn together without locking the support. This reverses the fixed-post assignment. Do not reuse a square host lock here. |

**Why the proposed snap pin needs a second design.** In [seams.ts](../src/model/seams.ts), `snapDepth` sets the reach beyond the receiving face. The actual `snapTab` split requires `w ≥ 2 × minWeb + max(2 × barbHeight + 0.2, 0.8)`. [materials.ts](../src/model/materials.ts) sets minimum webs of 2 mm for plywood and 3 mm for corrugated. The table evaluates the existing rule, not measured strength.

| Stock | Proposed width | Slit | Material left per arm | Minimum permissible width under that rule |
|---|---:|---:|---:|---:|
| 3 mm plywood | 3.0 | 1.2 | 0.9 | 5.2 mm |
| 4 mm corrugated | 4.0 | 1.8 | 1.1 | 7.8 mm |

Both proposed pins fall back to the existing unsplit tab geometry. That fallback does not prove a washer can snap over the post. Do not lower `minWeb` to make an example pass. Two candidate constructions should be tested independently.

1. **Wider flat post with a retaining washer.** Size the fork from each stock's web, then recompute its matching socket, rotating bore, keeper, end clearance and minimum hub size. The parallel plan's `3.5t` washer diameter is a starting point only. Check whether the barbs can pass through every layer in assembly order, whether the washer can seat and whether end play remains after assembly.
2. **Rigid headed post and removable cross-key.** Cut a transverse opening through a sufficiently wide flat post beyond the stack, leaving stock around all sides. Slide a sheet-cut key through it after installing the rotor and washer. Verify insertion access, positive retention against the key walking out, free motion and axial play. If the post becomes too large for a small wheel, reject the pairing or offer the permitted split pin. This is an experimental alternative.

Add `tests/mechanismFit.test.ts` covering the two failing sections, wide sections, mixed thickness, keeper interference, accessible installation and material changes. Produce coupon sheets for 0.5 mm card, 1.6 mm corrugated, 3 mm plywood and 4 mm corrugated. Record the actual stock, grain/flute direction, cut profile, achieved dimensions, assembly sequence, wear, jamming and retention. Enable a same-sheet combination only after its own trial. Unverified variants may generate clearly identified test coupons. The split-pin pilot can proceed independently.

Generated pins, keepers, washers, bridges and brackets are ordinary cut panels with stable owner ID and role. Keep auxiliary pieces visible in the parts list and quantities. Ensure every sheet-cut piece has an assembled pose and a separate cutting contour. Do not write permanent helper panels during preview. One owner creates and retires them, and solve updates them idempotently.

<a id="m1"></a>

## M1 · Ship one complete mechanism, a pinned wheel

### The first test model

Create a 120 × 80 mm rectangular base and a 48 mm circular board placed flat on its upper face at centre (60, 40). Use [addPlacedOutline](../src/model/ops.ts) with `(d, base, 1, { kind: "round", x: 36, y: 16, w: 48, h: 48, round: { shape: "circle" } })`. The wheel centre is (24, 24) in wheel coordinates. Verify both local anchors before and after rotating the entire assembly. Add a small engraved arrow to the wheel, and a third board below the base to check the drill path. Use 0.5 mm card and the F0 split-pin fixture for the first automated case. Expect a 3.7 mm fixed bore and a 4.0 mm moving bore for a nominal 3.5 mm pin. Repeat on a separate same-sheet fixture only after its geometry passes F0.

1. **Find a pair.** Add `src/model/motionCandidates.ts`. From a selected board prefer its explicit flat host. Also support a deliberate two-panel selection in [MultiPanel.tsx](../src/ui/MultiPanel.tsx). Check normal alignment, face separation, actual overlap and existing rigid joints. Use [outline.ts](../src/model/outline.ts), [laminate.ts](../src/model/laminate.ts) and [frame.ts](../src/model/frame.ts) as references. Ignore construction panels and empty space inside holes. Prefer a marked centre or circle centre. If no valid default exists, request one click in the highlighted common region.
2. **Make aligned bores.** Transform the anchor to world coordinates and project it into each panel. With `frame.side` and `tOf`, confirm the selected faces and shaft span. Check the entire bore and surrounding material against outlines, joint slots, holes, through cuts and [minWeb](../src/model/validate.ts). For the split pin use two local `addDetail` circle cuts with `through=false`. For the same-sheet version use F0’s matching socket, rotating bore and retaining parts. Reuse a coincident compatible user hole by reference. Reject an incompatible one. Never drill all layers via the global through-cut operation.
3. **Define edit behavior.** The fixed anchor is authoritative. Keep the moving local centre aligned through host transformations. Recompute the rest placement or reject a conflicting manual drag. Offer **Move pin** to edit both holes once. If a resize moves the anchor outside solid material, show the conflict. Never snap it to a new position silently.
4. **Try motion.** Add `MotionSection` in [Inspector.tsx](../src/ui/Inspector.tsx). Use transient trial state outside `Design` with source identity, selected motion and trial value. Add `src/views/motionPose.ts` alongside [lidPose.ts](../src/views/lidPose.ts). For an active pivot use `T(axisPoint) · R(axis, θ) · T(−axisPoint)` in the displayed coordinate frame. Compose with the existing `display.xf` pipeline in [View3D.tsx](../src/views/View3D.tsx) once per moving panel. Move riders, attached decoration and display overlays consistently. Include a **Test motion** scrubber, keyboard steps, Play/Pause and Reset starting with M1. Show degrees for rotation and mm for translation. Stop at the first blocked interval, highlight both parts and give one remedy. For a free pin-in-slot allow separate travel and turn controls. For direct manipulation project the pointer ray to the support plane and unwrap the signed angle across ±180°.
5. **Exclude conflicting views.** Return to rest when drawing on a face, changing tools, folding flat, playing assembly, changing design, undoing or exporting. A motion drag must never call `store.preview` on every frame. Keep contact analysis and packing out of the render loop. If the proposed motion is not yet applied, render its prepared copy in a trial overlay and keep the underlying design unchanged.
6. **Check motion and fabrication.** Use the shared checks below. Present pin type, diameter, material stack and retention needs before Apply. Include a concise instruction such as “Pass the pin through both holes. Leave the wheel free to turn.” Do not assume a particular fastener is available. Make dimensions editable under Details.
7. **Finish the flow.** Apply once via L1. Removing the motion releases its own bores and helper parts while preserving reused features and student work. If an owned hole is selected independently, route editing to the motion inspector. Show **Detach** if the user explicitly wants to keep physical holes as ordinary cuts.

**Acceptance:** `tests/pivot.test.ts`, `tests/motionPose.test.ts`, `tests/e2e/motion-pivot.spec.ts`. Two bores coincide along the axis, the third board remains intact and an existing hole survives removal. The arrow moves while its centre stays fixed. At 0°, 90°, 180° and 360° the prepared paths are identical. A blocked rotation is identified. One Undo removes the newly created motion. Save/reopen and repeated edits introduce no duplicate circles.


<a id="checks"></a>

## Checks shared by every mechanism

### Clearance

Create `src/model/motionChecks.ts` with a pure pose evaluator shared by the checker and renderer. Return the affected pair, obstruction, first conflicting interval and a localized remedy. Separate **clear within tested resolution**, **blocked**, and **unverified**.

- First filter obstacle pairs with conservative swept bounds. For a circular wheel centred on its pivot, use the swept disk and full axial thickness. For a slider, use the extrusion of the carriage along the segment. For swings, include the outer corners of the full slab. Include riders, spacers, fastener heads, guide walls, adjacent flaps and stops.
- For parallel flat stock, project into a common frame and intersect material polygons with holes removed, testing thickness intervals separately. For tilted pieces use transformed slab geometry and refine near possible contact. An eight-step sweep can provide initial feedback only. A narrow obstruction can lie between two samples. Add an adversarial test with an obstacle at 22.5° in a full turn sampled every 45°. Check intermediate positions and endpoints. Choose subdivisions from maximum linear travel at the furthest point, not a fixed number of frames. If the selected resolution or compute budget cannot establish clearance, return unverified.
- [panelContacts](../src/model/contact.ts) skips flat host–child pairs even with `all=true`. Do not use an empty result as proof. Extract reusable pair-level routines or implement a separate posed test. Exempt only the designated bearing faces, valid gear engagement or intended contact at a stop. Never ignore the whole pair. Test a wheel whose pointer strikes an obstacle halfway through a turn, with both endpoints clear.
- Run the full sweep after placement and relevant geometry changes. Reuse [derived.ts](../src/model/derived.ts) for frozen designs. Throttle cheap feedback during interaction. A successful preview is a geometric estimate, not a durability guarantee.

### Validation, quantities and output

- Add targeted motion issues to [validate.ts](../src/model/validate.ts) and audit [fix.ts](../src/easy/fix.ts) and [afterEdit.ts](../src/easy/afterEdit.ts). Keep invalid mechanisms editable and removable. Reject broken references, impossible bores, incompatible hardware and unresolved interference before presenting a fabrication-ready result. Do not convert a moving joint into a fixed joint as an automatic fix.
- Share a fabrication preflight across [ExportDialog](../src/ui/ExportDialog.tsx), sized copies, [project batches](../src/export/project.ts), [teacher batches](../src/export/batch.ts) and relevant [submission previews](../src/net/submit.ts). Today the export dialog checks preparation errors separately from issue rows. Adding a validation key alone may leave download paths active. Do not silently omit a faulty part from a batch. Keep project saving available. Preserve the existing distinction between submitting work for feedback and producing a cut job.
- Cuttable parts remain ordinary panels and contours. [prepareExport](../src/export/prepare.ts) owns kerf compensation once. Running clearance, fit and additional centre spacing are separate design choices. Verify both nominal and compensated SVG and DXF. Never export preview arcs, axes or animation positions as cuts.
- Derive a per-assembly hardware list with quantities from the actual job. For new assemblies list the split pin separately from cut axles, retainers, spacers, rails and stops. A fully self-cut mechanism must list zero purchased fasteners. Extend [specText](../src/ui/printPlan.ts) and [specPages](../src/export/spec.ts) with localized notes. Keep assembly seam numbering unchanged. Test two copies of the assembly and one mismatched wheel quantity.

<a id="l3"></a>

## L3 · Recognize freehand constructions and adapt the layout

### L3a · Select the source and preserve axes

1. Keep the new recognizer read-only. Return no freehand result for `d.sculpt || d.make` before any other work. Leave `src/sculpt/` and `MakeCard.tsx` unchanged. Route active templates through their existing workflow. Put the freehand geometry reader in `src/model/freehandBox.ts` and keep the adapter that calls `readBox` in the templates layer to avoid a circular model dependency.
2. Prefer an existing tray when it belongs to the selection. Otherwise build an adjacency graph over material-bearing panels using solved frames, actual edge overlap, thickness, contact and placement relations. Handle a floor base, grown walls, independently placed walls and six separate panels. Ignore construction guides. Reuse `SAME_HEIGHT` for compatible level runs. Use independent tolerances for gaps and normal alignment. Reject bounding-box coincidences, missing walls, extra bodies, ambiguous shelves and unsupported slopes.
3. Resolve a right-handed box frame and explicitly map face roles. Enumerate at most 24 proper signed axis permutations. Filter by opening direction, selected front, hinge side, marks, material orientation and layer order. Prefer unchanged orientation. Ask which face opens if a closed box remains ambiguous. World-frame orientation is separate from sheet rotation permission. Transform all candidate roots consistently. Do not reflect an inscription or silently reorient flutes.
4. Map windows, details and dividers through physical frames. Compare geometry in both directions. Preserve window shape, offsets, depth and visibility. Carry freehand divider lines in the new base frame and test the flap sweep. Regenerate template-owned divider grooves where supported. Do not turn them into duplicate user marks. Preserve **Keep as boards** when declining an offer.
5. Suppress swapping when a second body is unrelated or its ownership is ambiguous. Recognize a cap only with a unique enclosure fit and explicit ownership or a deliberate base-plus-lid selection. Two nearby trays are insufficient evidence. Verify a rotated six-board box, an ambiguous two-box project, a missing side, a shelf and both excluded design fields independently in `tests/freehandBox.test.ts`.

### L3b · Adapt the physical construction before ranking

- **Separate lid.** Measure the internal rim depth from the underside of the lid to its free edge. Account for the top thickness exactly once. Use the existing representation `rimMm = cap.height − tOf(d, cap.baseId)` for caps. [capRimOf](../src/easy/lid.ts) currently groups depths into shallow, half or full. Preserve a numeric custom depth separately through [box generation](../src/templates/structures/box.ts), regeneration, caching and reopening. Check side clearance, true telescoping overlap, doubled stock and minimum wall height. A customized construction can be based on 0330. Do not call every separate lid a 0330.
- **Sloped display.** Require a low front, a level back and matching side profiles. Measure clear front and back wall heights from one datum. Preserve `frontRatio = frontHeight / backHeight` after solving. For the newer branch, parameterize `setLowFront(d, trayId, ratio = LOW_FRONT)` while retaining the original 0.4 default. Revalidate side corners, flap ownership, windows, crease lengths and double backs. Keep existing preset fingerprints unchanged. A plain missing front is not a sloped display.
- **Code selection.** In the newer branch's `src/standards/entries.ts`, 0817 and 0803 use long-wall flaps, 0826 and 0802 use end-wall flaps. The latter member of each pair has a double back. Match these distinctions as well as the ratio. Prefer that branch's entry builder and identity checks. Its `StdCode` reads the active store, so render a candidate's code from its own settled design using `standardOf(candidate)`. Never show the source code on both cards by accident.
- **Acceptance.** Add `tests/dielineCustom.test.ts` for a non-preset 17 mm cap rim, valid shallow and full caps, a front ratio other than 0.4, all four display constructions, a wall window crossing the slope, invalid inputs and two otherwise identical sources with distinct custom parameters. Assert actual solved dimensions and feature survival, including after reload. Do not conflate a successful parameter assignment with a validated fit. Cache keys must include these new parameters and the selected axes.


## M2–M6 · Extend the mechanism family

Each unit uses M0–M1 ownership, hardware, validation, trial and removal. Add its own model and browser tests. Support only relations for which a physical construction can be generated.

<a id="m2"></a>

### M2 · Swing on an edge

- **First:** select a grown card flap with an existing fold and no other rigid attachment. Reuse its crease, actual sense and pivot in [foldView.ts](../src/views/foldView.ts). Take the assembled angle as zero displacement. Store limits relative to that pose. Never rewrite `Connection.angle` while trying motion.
- **Second:** expose existing pinned lids through [pinAxis and pinLidBoards](../src/model/pinHinge.ts). While the trial is active, suppress the automatic pose for that lid only. Include its moving knuckles and riders. Do not generate a second pin or duplicate the bore geometry. Existing rod-based presets remain compatible as saved. Their hardware is not an authoring option for new joints.
- **Third:** extract the box-independent portion of `pinLayout` into a straight-edge construction. Accept two free, aligned edges on perpendicular panels with room for alternating knuckles, end margins, an insertable shaft, full swing and compatible material. Anchor knuckles and bores to the owning board. With a sheet-cut axle, key the outer leaves and use a rotating journal in the centre leaf. Recalculate knuckle stock around the larger bore. Check axial retention and stop geometry over the actual sweep. Use the existing 105° stop as a test target only where the shoulder supports it. A closed rigid corner must be deliberately freed, with the changed joints shown before Apply.
- **Standing mounts:** for edge-to-face `cabinetHinge`, generate a supporting bracket and check its mounting footprint, pin access and the wall swept by the door. For `tenonPivot`, fix an upright board to a rotating foot, or key its tenon through a free bearing with a keeper below. Check underside access, support clearance and side loads with a test piece. These reuse the swing or pivot constraint. A tab permanently locked in a square base hole cannot spin.
- Treat a plywood living hinge as a separate material-dependent option via [bendPatterns.ts](../src/model/bendPatterns.ts). Respect grain, radius and link limits. Do not imply that a single score on rigid board is a reusable hinge.
- **Pass:** one crease stays one crease, pin knuckles move on the right side, an obstruction at 45° blocks a nominal 90° opening, flipped faces work, and a locked corner is explained. Verify the exported hinge with its cut axle and keeper. For an optional limited pivot, use a second follower in a physical arc slot. Check the swept pin radius and both stops. A scrubber limit alone does not create a stop.

<a id="m3"></a>

### M3 · Distinguish a guide from a swivelling link

- **One pin in a slot** (`pinSlotLink`). Allow both translation and rotation. The pin centre follows the slot centreline in the slot board’s frame. The moving link turns about that point. Intersect permitted travel with the actual opening eroded by pin radius plus running clearance. Check both coordinates together, including corners of the allowed range. A free linkage does not have a unique path from one scrubber value.
- **Two guides** (`sliderSlot`). For a straight capsule slot of overall length L with round pins of diameter D and centre spacing S along travel, the ideal maximum stroke is `L − D − S` before end allowances. With L = 80, D = 4 and S = 20, expect 56 mm. Reject insufficient width, nonpositive travel, binding or a keeper that lifts free. Use separated bearing points and a captive bridge. Test a student-drawn slot without duplicating it. For non-circular guides use the actual swept profile.
- **Linkage test:** after pivot and guide support exists, prototype a crank pin in a transversely slotted guided yoke. The yoke translates with the crank pin’s projection on the guide. For radius 10 mm and perpendicular slot, expect 20 mm total stroke. Check the cross-slot clears the other component of travel, the keeper reaches and the crank makes a full turn. This specific analytical linkage does not require a general closed-loop solver.

- **Captive rails** (`sliderRails`). Start with a rectangular carriage on a flat host. Extract the clearance and paired rail construction from [boardBoxes.ts](../src/templates/structures/boardBoxes.ts), especially `slidePlay`. Keep existing sliding-lid presets reproducible. Choose the longer usable direction by default. Let the student drag two endpoints and reverse the arrow.
- Use a unit direction in the host frame and translate by `direction × travel`. Compute travel from the carriage's entire footprint, available length, end margins and stop widths. Reject zero or negative travel. Add parallel side guides plus retaining lips or a top cover, and a removable final stop so the carriage can actually be installed. Keep the carriage free of its guide's glue and tabs. Show the order of assembly.
- For a perpendicular moving board, compare a T-foot through a slot with a cross-keeper underneath against an upright fixed to a rail carriage. Prevent yaw with a long guided foot or two spaced contacts. Include the entire upright assembly in collision checks. A single pin through a slot leaves unwanted rotation.
- **Pass:** add `tests/motionRail.test.ts`. Model a 200 mm number-line base and two markers. Test independent travel, physical stop contact and the no-crossing condition by checking both marker extents. Start with disjoint ranges or separate tracks. If the ranges overlap on one track, clamp each movement against the other marker's current footprint. Verify that the cover retains both markers and that neither is glued in place.

<a id="m4"></a>

### M4 · Couple two rotating gears

- Reuse `gearOutline`, `gearCircles` and `gearCentres` from [parts.ts](../src/model/parts.ts), plus the spacing and phase examples in [boardGears.ts](../src/templates/structures/boardGears.ts). `addPartBoard` currently bakes a gear into a polygon. Preserve the tooth count, module, pressure angle, backlash, pitch centre and bore metadata when creating a real gear panel. Keep its centre offset through polygon normalization. Never guess these values from imported teeth or engravings.
- Provide **Add matching gear** from one supported gear. Default to same speed or half speed. Provide **Link gears** for two compatible existing ones. Require separate pivots on a common support, parallel axes, overlapping tooth layers, matching module and pressure angle, shaft clearance and suitable tooth profiles. Offer a visible snap to the required spacing. Never silently move the user's fixed shaft.
- For standard external gears use `a = m(z₁ + z₂)/2 + meshPlay`. With 18 and 36 teeth at module 2, nominal spacing is 54 mm. The current preset's extra 0.3 mm gives 54.3 mm. Treat this as a test fixture, not a universal allowance. Start a tooth opposite a gap along the actual centre line. Preserve rest phase as the follower turns by `Δθ₂ = −Δθ₁ z₁/z₂`. Use a common axis sign for both.
- **Pass:** one full turn produces −180° for the large gear. A rotated support keeps the ratio and gap. Test mismatched profiles, too-small bores, colliding spacers, missing shafts, accidental cycles and removal of either gear. Preserve the beta gearbox tests. For a shared-axis pair, offer **Turn together** via the rotating keyed hub in F0. Test both gears have the same signed angular displacement. See M6 for perpendicular shafts.

<a id="m5"></a>

### M5 · Drive a slider with a rack

Add a `rack` part profile in [parts.ts](../src/model/parts.ts), including load checks and parameter limits. For a gear and a selected straight board edge, preview the tooth strip, new guide and loss of usable edge before confirmation. Preserve the original edge as a reversible source and reject occupied seams, insufficient material or cutouts crossed by the tooth roots. Offer a separate rack attached to the carriage if cutting the chosen edge is unsuitable. Use a validated M3 carriage and M4 pinion. Generate a straight toothed rack with pitch `πm`, compatible pressure angle and a pitch line tangent to the pinion pitch circle, subject to calibrated play. Align one tooth to a gap. Use `Δx = sign × (m z / 2) × Δθ` in mm with radians. Intersect the rail's travel interval with the range where the teeth stay engaged. Constrain both the handle and the angle control to that interval.

**Pass:** a 20-tooth, module-2 pinion travels about 31.416 mm over 90° if travel allows it. Test both sides, travel reversal, stopping before the last usable tooth and removal of the coupling without deleting independently authored parts.

<a id="m6"></a>

### M6 · Right-angle drive with a crown wheel

Keep the perpendicular drive in scope. Separate it from the ordinary spur coupling. A pair of visually perpendicular panels does not establish the shaft relationship. First produce a small unpowered test fixture using only the allowed fasteners.

1. Add a distinct `crownGear` part definition and `crown` coupling. Draw a flat annulus with radial tooth spaces and a perpendicular pinion on a rigid support. Start from the proposed pitch radius `m z / 2`. Derive both wheel centres, axes, pitch contact and approach side from the same local coordinate system. Provide a section view of pinion engagement.
2. Treat square slots and straight-sided teeth as an experiment. Compare a matched straight-tooth pinion with the existing involute pinion only as a separately tested variant. At the inner and outer radii check remaining web, tooth width, space for the approaching tooth, penetration, support clearance, tooth release and reversal. Sample the actual material through a mesh cycle and around the full wheel. A ratio-driven animation alone cannot establish engagement.
3. Reject blocked teeth, loss of drive, skipping, insufficient root material or a shaft that cannot be inserted. Report the failing orientation. Use `tests/gearMesh.test.ts` for 90° axes, rotated assemblies, wrong offsets, wrong tooth phase and travel reversals. Preserve the same signed tooth-count relation in a consistent local axis convention.
4. Cut the fixture on the intended stock. Mark both gears, hand-turn through a full operating cycle in both directions and compare measured movement with predicted tooth counts. Record any binding and disengagement. Keep failed profiles out of student choices. The rest of M4 and M5 can ship independently.

<a id="x1"></a>

## X1–X2 · Combine the tracks and expand deliberately

**Integration test:** build a box with a marked wheel on its lid. A compatible change preserves the dial's local centre, scale, label orientation, retained layers, hardware and usable rotation. A conflicting tuck, missing lid, smaller usable surface or relocated flap blocks the offer and names the obstacle.

1. Before X1, withhold layout swaps on designs with persistent mates, motion helpers, couplings or motions. During X1, extend the L0 inventory with moving groups and generated features. Map references by role and local transforms, transfer each authored part once, then regenerate owned features exactly once. Remap coupled IDs together. Never copy generated holes as student artwork.
2. Check the closed box, the lid's swing, and the wheel's sweep with the lid open and closed. For unresolved combined motion, mark it unverified and withhold the change. Save, reload, export, Undo and Redo both constructions. Test a negative example with a dial on a cover the alternative lacks.
3. For a design containing unrelated assemblies, replace only the owned subgraph. Allocate collision-free IDs for regenerated elements, update all references and reconcile the external placements. Generated templates often reuse role IDs. A second independent box must match its original records exactly. Until that passes, retain L0's guard.
4. Expand [styles.ts](../src/templates/styles.ts) family by family. Audit the existing 0200, 0201, 0202, 0203, 0330 and 0427 mappings first. Keep 0951 and 0970 as accessories. At the earlier checkout the 0301 mapping is unverified. Recheck the target branch’s standard identity rules. Show trade codes only where checked and appropriate to the material. Use “based on” after structural edits. Require size sweeps, material eligibility, assembly diagrams, validation, export and a documented sample for each new family before recommending it broadly.
5. Use [pacxio](https://github.com/pacxio-dev/pacxio) for packaging reference and [FEFCO](https://www.fefco.org/technical-information/fefco-code) for identification. Compare gear behavior against [BOSL2](https://github.com/BelfrySCAD/BOSL2/wiki/gears.scad). Follow the repository's third-party policy for attribution. Treat [Boxes.py](https://github.com/florianfesti/boxes) as a behavior reference only. [MotionSmith](https://alansynn.com/motionsmith/) is useful for the try-and-compare experience. No external code or artwork is needed for the pilot.

<a id="verification"></a>

## Verification and handoff checklist

### Automated checks

Run the baseline plus each new suite during development. At each release boundary run the following from a clean test environment. The app-only Playwright config avoids the class-server setup.

```sh
npm run typecheck
npm run build
npm test
node_modules/.bin/playwright test -c pw-app.config.ts \
  dielines.spec.ts box-adopt.spec.ts make-fold.spec.ts make-boards.spec.ts \
  --workers=1 --trace off
```

The Make tests above are regression checks for an unchanged workflow. Add new specs for layout comparison, feature picking, persistent alignment, pivot, swing, slot, rail, spur, rack, crown and combined workflows as they land. Include `tests/golden.test.ts`, `tests/quickTable.test.ts`, `tests/planesnap.test.ts`, `tests/locktabs.test.ts` and `tests/shapesTool.test.ts`. Investigate changes to existing preset fingerprints rather than updating expected results automatically. Run project, submission and teacher batch tests against local fixtures when changing output behavior. Never use real class submissions as test data. Existing useful suites include [export](../tests/export.test.ts), [batch](../tests/batch.test.ts), [library](../tests/library.test.ts), [i18n](../tests/i18n.test.ts), [Quick build](../tests/easymode.test.ts) and [Guided](../tests/guidedmode.test.ts).

If the local server cannot bind, run mounted React interaction tests under jsdom as a fallback. Record WebGL, drag and visual verification separately as outstanding. Passing DOM tests alone do not establish correct 3D rendering.

### Physical and classroom checks

| Sample | Demonstration | Record before release |
|---|---|---|
| 0.5 mm card tray | Compare the original with locking corners | Measured inside dimensions, hole visibility, assembly sequence and closure |
| 1.6 mm corrugated box | Fold the hinged tray and 0427 alternatives | Usable space, lid behavior, crease alignment and actual sheet count |
| Number wheel | Spin a retained wheel with an asymmetric arrow | Actual fastener and stack dimensions, free rotation, rubbing, play and tear-out |
| Hinge and number line | Swing to the limit and slide both markers | Pin insertion, repeatability, binding, end retention and any unintended motion |
| Fastener coupons | Compare a 3 mm plywood turntable, 4 mm corrugated keeper and thin-stock split pin | Bore, insertion, usable pin length, wear, end play, retention and helper count |
| Upright and slotted movements | Test paired guides, T-foot, swinging door and slotted yoke | Side clearance, lift-out, unintended yaw, binding and full stroke |
| 90° drive | Hand-turn a crown and pinion pair | Tooth contact, skipping, release, reversal and actual ratio |
| Display and cap | Fold an adapted low front and separate lid | Slope, flap sides, rim depth, fit, opening and preserved artwork |
| 3 mm plywood gears and rack | Drive through complete cycles in both directions | Measured thickness, kerf mode, bore fit, tooth engagement, ratio and travel |

Cut a small fit coupon for the actual stock and hardware first. Record material, measured thickness, hardware, profile settings, observed failure and adjustment. Treat untested combinations as experimental. Ask a student to find each action unaided, predict the result, try it and return to the original. Note where an explanation was needed. Verify English, Hebrew, keyboard navigation and a narrow viewport.

### What to leave for the next agent

Update the milestone table and add a short entry per finished unit with changed files, tests run, remaining failures, physical evidence and the next unblocked task. Record significant decisions in [DECISIONS.md](../DECISIONS.md) and progress in [PROGRESS.md](../PROGRESS.md) following their existing conventions. Keep source changes and unrelated local files separate. Report implementation, test status, physical validation and deployment as distinct outcomes.

**Completion means** the current workflow still works, a chosen alternative preserves student work, a motion generates buildable parts and instructions, and the user can inspect, reject, save, reopen and undo the result.


## Handoff · first change (mechanisms first, on main after `fe9afc6`)

The owner asked to start with the mechanical connections, so L0–L2 were not started. This change delivers the M1
pinned wheel through the short path that A0 describes (a board already lying flat on another → **Make it move**),
with the parts of M0, F0 and A0 it needs. A1 (mates) and the two-feature picker came in the second change (below).

**Changed files.** Model: `src/model/motionTypes.ts` (records), `motion.ts` (leaf: reconcile inside `solveOnce`,
removal), `motionOps.ts` (candidate, add, remove, detach, Move pin, pin size, hardware list), `featureRefs.ts`
(resolver), `mechanismFit.ts` (F0 rules), `motionPose.ts` (pure pose), `motionChecks.ts` (sweep and issues).
Hooks: `types.ts` (`Design.motions`, schema 12), `serialize.ts` (identity 11→12), `check.ts` (malformed records
dropped), `ops.ts` (reconcile before placed frames), `place.ts` (`removePanelRecord` drops motions and their bores),
`validate.ts` (`val.motion*`). UI: `src/ui/MotionUI.tsx` (card in the Inspector), `src/store/motionTrial.ts`
(view-only trial, reset on any design, tool, view, fold, assembly or export change), `src/views/motionPose.ts`
(display matrices), `View3D.tsx`, `features.ts` (`mech.motion`: Workshop and Quick build show, Guided hides),
`printPlan.ts`/`export/spec.ts` (a *To buy* line per piece), `en.ts`/`he.ts`.

**Decisions taken here.** The fixed board's point is authoritative: a drag of the wheel is undone on solve, and
*Move pin* moves both holes once. Generated bores are non-through circle cuts on their own board, re-made if deleted;
a coincident student hole that takes the pin (up to 1 mm play) is reused and never edited. Thick stock also gets the
split pin, said on the card, because no same-sheet coupon has passed. The sweep tests outlines in the plane of the
turn and slab hulls across it, counts holes as material (conservative), steps so no point moves more than 0.5 mm, and
reports *unverified* past its budget. Bearing contact (the wheel on its host's face) is not a collision.

**Tests run.** `tests/pivot.test.ts` (18), `tests/featureRefs.test.ts`, `tests/mechanismFit.test.ts`,
`tests/e2e/motion-pivot.spec.ts`; the baseline command plus these (168 pass); `npm test` (3959 pass; the 2 failures
in `tests/netIn3d.test.ts` fail on main too); `npm run typecheck`; `npm run build`; the plan's Playwright regression
specs (12 pass; `make-fold.spec.ts:216` is flaky on main as well, 2 of 4 runs fail there).

**Not done / next.** No physical coupons or classroom trial (no evidence for any stock). No highlight of the two
parts at a blocked angle (the card names them); no pointer drag of the wheel on the stage (scrubber, keys, Play).
Export is not blocked by `val.motion*` beyond the existing issue list (shared preflight for batches not done). An
owned bore selected on its own is edited as an ordinary shape (re-made on the next solve). Joint slots from seams are
not checked against a bore's web. Next unblocked: A0 picker on `featureRefs`, then A1 mates; F0 coupon sheets.


## Handoff · second change (A0 picker and A1 mates)

**What it does.** *Connect to…* on a board's card (or *Connect these* with two boards selected) opens a pick: the
first feature stays fixed, the second board is previewed lying face to face on it (display only: the design and its
history do not change until Apply). Features are a board's centre, each round cut hole, or a clicked point; a hole on
the centre shows one marker. Swap, Flip, Turn and (Workshop) Gap change the preview. The outcome is chosen
afterwards: **Align only** (no cuts or joints; seams between the two are not auto-made), **Fixed joint** (the
existing laminate), **Moving part** (the M1 pin, reusing holes that take it). Each disabled outcome says why. Apply
is one undo step and selects the moved board; Escape or Cancel restore the selection. A connected board's card shows
the connection with Flip, Swap fixed part, Turn, Gap (Align only) and Unlink (no jump; a pin goes with it).

**Model.** `Panel.mate` (`MateSpec`: fixed and moving `FeatureRef`, flip, turn, gap, mode) in schema 12 (optional,
so no new migration). `solveOnce` derives a mated root after its fixed board, canonically from the anchor
(`mateFrame`, idempotent across reloads). `place` is deleted when a mate is applied; a drag of a mated board is undone
on solve. Deleting the fixed board bakes the frame and drops the mate. `val.mateBroken` when a feature no longer
resolves or the lay does not match. Files: `src/model/mate.ts`, `mateFrame.ts`, hooks in `ops.ts`, `place.ts`,
`check.ts`, `motion.ts`, `motionOps.ts`, `motionChecks.ts`; UI `src/ui/MateUI.tsx`, `src/store/matePick.ts`,
`src/views/matePick3d.tsx`, `View3D.tsx`, `Inspector.tsx`, `MultiPanel.tsx`; features `assembly.mate` (Workshop and
Quick build) and `assembly.mateMore` (Gap; Workshop), both hidden in Guided.

**Limits.** The moving feature must be on its net's root (refused with a reason otherwise); edges came in the third change;
no touch-specific flow beyond tap = click; the mate is one ordinary edit until L1 exists.

**Tests run.** `tests/mate.test.ts` (13), `tests/e2e/assembly-pick.spec.ts` (2: mouse pick, preview without change,
Escape, Moving part as one step and Undo; Shift-click two boards, keyboard list, Flip, Align only adds no cuts or
joints, Swap), the M1 tests, `npm test`, `npm run typecheck`, `npm run build`.

## Handoff · third change (edges as features)

**What it does.** A straight sketch edge is a feature (`{ kind: 'edge', edge, fraction }`, the key from the board's
sketch so a hole near it does not rename it; curved and missing edges do not resolve). A click within 3 mm of an edge
picks its middle; the lists offer *Edge n (length)*; the stage shows a bar along each edge. Its frame: n out across
the edge, y out of the picked face, x = y × n. Two edges meet along one line, running against each other, the picked
faces flush (the second edge is read on the first's face); Turn swings the moving board about that line (+: up off the
picked face) and *Along the edge* (Workshop) slides it. An edge with any other feature lies as before (n against n, Turn
about the fixed normal): a wall stood on a face, a board laid on an edge. **Fixed joint** on an edge pair makes the
joint the seam finder offers where they meet on a picked edge (`connectSeam`, the default kind), else says no joint
fits; **Moving part** became the edge hinge in the fourth change. `MateSpec.alongMm` is optional (schema 12
unchanged); the mate check and `val.mateBroken` include it.

**Also changed.** While a pick is open the selected board's handles and gizmo are hidden (a click near an edge picks
it) and a click on the floor no longer clears the selection (which closed the pick).

**Frame math.** `mateFrame` now works for any feature: the moving feature's axes are fixed coefficients of its board's
(u, v, W) (`edgeAxes`, or x = u, y = face·side·v, n = face·W), so the root's axes are Cᵀ times the laid-out axes; still
computed from the anchor alone (idempotent across solves and reloads). `measuredLay` returns turn, gap and along.

**Tests run.** `tests/mate.test.ts` (19: six new for edges: listing and picking, side by side and stable, fold/along/
flip/swap, an edge on a face, Fixed joint makes one connection, file check), `tests/e2e/assembly-pick.spec.ts` (3: the
new one clicks two edges, folds −90°, applies a Fixed joint), the M1 spec.

**Not done.** Slots and gears; choosing a point along an edge by the click (the middle is picked, Along moves it); an
edge-to-edge hinge; side-by-side flat edges have no joint to offer.

## Handoff · fourth change (the edge hinge, M2 *Third*)

**What it does.** Two boards mated edge to edge (A1) can be a **Moving part**: they swing on one or two hinges along
the shared line (two a fifth in from each end; one in the middle of a short edge). Each hinge is three knuckles, the
fixed board's at both ends and the moving board's between, a play (0.5 mm) apart, on one classroom split pin; the
pin's length is the shortest of 12/16/20/25/32 mm that passes the stack and folds its legs (card 12, 3 mm ply 16).
The knuckles are boards of their own, cut from their board's material, standing square to the line on each board's
picked face, joined to it by the joint the seam finder offers there (card: glue or tab and slot; ply: tab and slot).
Moving knuckles turn with the moving board; the fixed knuckles are obstacles.

**Geometry** (`src/model/edgeHinge.ts`). The hinge line A lies h = R + 0.5 off both picked faces (R: the moving bore's
radius plus max(2.5, 0.8t)), on the bisector of the two faces, so the boards never enter the circle of radius h
round A. A knuckle's foot runs along its face from a leaf behind the pin to 0.5 mm short of the edge, then only the
round under the pin. From side by side the lid opens about 189° towards the picked faces (to lying on the base, 2h
above it, and a little past), and not at all the other way; folded into an L the knuckles sit inside the corner.
Refused with a reason: not two edges, a gap, folded back past ~134° (no room between the faces), edges too short, a
board too narrow behind its edge for a leaf, a stack too long for the longest pin.

**Model.** `Swing` motion (`kind: 'swing'`, `axis: { via: 'mate' }`, `knuckles` owned with their side, hinge and
place, `pin`, `bores: []`); the rest pose stays the mate's. `reconcileSwings` lays the knuckles out on every solve
(after the pin-hinged lids); `pivotAxis` and the sweep take a swing's line; `sweepPivot` sweeps either way
(`back`) and `swingRange` gives the clear angles each way. Removing the motion, Unlink, deleting a knuckle or either
board removes the hinge and all its knuckles (`dropMotionRecord`, through `removePanelRecord`); Remove keeps the board
lined up (mate mode back to *Align only*). File check: a swing's knuckles are boards of its own, owned once. The
contact check treats a motion's two boards as held. Print plan: *n × split pin d × l mm (hinge of …)*.

**UI.** The Moving part note names the hinges, knuckles and pin; the swing card has Test motion between the clear
angles (view only), what blocks past them, the pins to buy, how to put it together, and Remove movement. While a
pick is open, a click on a board's edge hit zone picks that edge (it used to select the edge and close the pick).

**Tests run.** `tests/edgeHinge.test.ts` (7), `tests/mate.test.ts`, `tests/pivot.test.ts`, the e2e
`tests/e2e/assembly-pick.spec.ts` (4: the new one picks two edges by clicking their edges, applies Moving part in one
step, swings the lid on the stage only and undoes it) and `motion-pivot.spec.ts`; `npm test`, typecheck, build.

**Not done.** No physical coupon of the knuckle or its joint on any stock; no stop (it opens until it lies on the
base); a hinge on an existing crease or a pinned lid (M2 *First*/*Second*); a same-sheet axle instead of the split pin;
a cabinet hinge between an edge and a face.

## Handoff · fifth change (creases and pinned lids, M2 *First* and *Second*)

**What it does.** *Make it move* on a grown card flap whose only tie to the rest of its net is its own fold offers
**Swing on its fold**; on a pin-hinged lid (or one of its knuckles), **Open on its pins**. Apply adds one record
(`Hinge`, `kind: 'hinge'`, `axis.via` `'crease'` with the connection id, or `'pinLid'`) and nothing else. Test motion
turns the flap about the fold view's crease line, or the lid (with its own knuckles and riders, not the wall's) about
`pinAxis`, from its assembled pose (0), positive opening.

**Range.** A crease: from lying on its board's face (−(angle − 2°)) to lying on its underside (360° − angle − 2°); a
pinned lid: 0 to its knuckles' stop (`pinLid.open`). Within that, `swingRange` sweeps against every other board (the
fold's own board is left out: it always meets the flap at the crease) and stops 1° short of the first contact.

**Refusals.** A flap glued or seamed to any board outside its part of the net: *It is joined to {board}* (a box wall
with its corners glued). A curved fold (a band): refused with why. Shapes and Make results: not offered.

**Code.** `src/model/existingHinge.ts` (offer, record, axis, group, limits); `motionPose.pivotAxis`,
`motionOps.motionGroup`, `motionChecks.swingRange` (`ignore` and the hinge's limits), `check.ts` (a hinge carries no
pin and no bores), `hardwareList` and the printed plan skip it (nothing to buy). `MotionUI`: `HingeOfferCard`, and the
swing card takes a hinge. View3D: the trial's boards count as selected for the lid poses, so a lid under trial is shown
shut and turned by the trial only.

**Tests.** `tests/existingHinge.test.ts` (record only, angle untouched, range on both faces, a fold the other way, a
far flap blocking at about 53°, a glued wall refused, a pinned lid adds no pin and opens to its stop with its knuckles);
`tests/e2e/existing-hinge.spec.ts` (Apply is one step, scrub limits, design and cut file unchanged by the trial,
refusal text, the pinned lid's range).

**Not done.** A cut stop or arc-slot limit; physical evidence of a crease's fatigue; a flap on a grown board that
also carries a mate.

## Handoff · sixth change (two pins in a slot, M3 *Two guides*)

**What it does.** *Make it move* on a board lying flat on another now asks **How it moves**: *Spin* (the M1 pin) or
*Slide*. A slide is two classroom split pins fixed in the moving board, S apart along the travel, in one straight
round-ended slot through the board under it; the slot's ends are the stops, so the stroke is `L − W − S` (L the slot's
overall length, W its width, the pin plus running play). The legs fold across the slot underneath, keeping the board
on; two pins keep it from turning. Apply is one step; Test motion is in mm; Remove takes the slot and the pins' holes.

**Choices.** The way: the fixed board's longer usable way through the moving board's middle (*Slide the other way*
for the other). The slot runs as far as the fixed board allows from the rest pins (a web from its outline and other
cuts, every half millimetre); S is six tenths of the moving board's usable length along the travel, at least two slot
widths. A round-ended slot the student drew under the board's middle (its centre line within 0.5 mm) is used as it is,
its own way and length, and kept on Remove. A second board on a slot another slide made shares it (one track); each
then stops at the other's footprint (the sweep), so markers on one number line never cross, and when the first goes
its slot passes to the second.

**Code.** `src/model/slide.ts` (offer, add), `Slide` in `motionTypes.ts`, `slotOf`/`onHost` and the slide's
reconciliation in `motion.ts`, `motionPose` (a translation along the fixed board's own axes), `sweepSlide`,
`slideRange` and the slide's issues in `motionChecks.ts` (the turning and sliding sweeps share `bodies`, `firstHit`,
`poseHit`), `flatPair` shared with the pivot in `motionOps.ts`, `check.ts` (two pins, three bores, a shared slot),
`MotionUI` (`Segmented` kind, `SlideOfferBody`, `SlideCard`), the printed plan (`spec.slidePins`).

**Tests.** `tests/slide.test.ts` (stroke formula, slot sized and turned, symmetric travel, pose along the fixed board's
x, a board in the way, a drawn slot reused and kept, refusals), `tests/motionRail.test.ts` (the plan's number line: two
markers on one track, no crossing, not glued, the slot handed over), `tests/e2e/motion-slide.spec.ts`.

**Not done.** One pin in a slot (a swivelling link), captive rails and lips with a removable end stop, the crank and
yoke, a standing upright on a guided foot, and a physical coupon of the split pin's legs across a slot.

## Handoff · seventh change (gears in mesh, M4)

**What it does.** A board cut as a spur gear keeps what it is (`Panel.gear`: module, teeth, pressure angle, backlash
and its pitch centre in its own coordinates; set by the Shapes menu's gear and by `addGearOn`), so its pin goes
through its pitch centre (`boardCentre`) and it can be meshed without reading its teeth. On a gear turning on its pin
(M1) the card shows **Add matching gear** / **Add gear at half speed** (a new gear on the same support at
`m(z₁ + z₂)/2 + MESH_PLAY`, in the first of eight directions with room, its tips on the support and clear of the
boards there; pinned; coupled), **Mesh with {gear}** for another pinned gear on the support that already fits, **Move
{gear} to mesh and link** when its spacing or phase is off (the driven gear and its pin move; the driving gear's never),
and **Unlink**.

**Coupling.** `Design.couplings` (`Coupling`: `kind`, motion `a`, motion `b`, signed `ratio`), apart from the
motions: Test motion on either gear turns every motion coupled to it (`coupledValues`, either way along a chain) by its
ratio, `−z₁/z₂` for a mesh, with one axis sign (both pins through the same face). Removing a pin or a gear removes its
couplings; Unlink leaves both turning on their own. A link that would close a loop is refused.

**Phase.** A gear's teeth stand on the line of centres at `frac((φ − rot)/p)` pitches (0 a tooth, ½ a gap; a tooth on
+x of its own coordinates). Two gears mesh when the two sum to ½; turning the driver by ε and the follower by
`−ε z₁/z₂` keeps the sum. `tests/gears.test.ts` checks it on the real outlines (no overlap at rest or every 2.5° for
40°, a clash half a pitch out) for 18/36, 13/13 and 20/40.

**Checks.** `meshState` refuses: the same gear, not a gear, no pin, another support, the other face, another module
or pressure angle, already linked, a loop; spacing and phase are fixable. `val.meshOff` reports a linked pair that no
longer fits. The meshing teeth are left out of each other's sweep (the coupling is the drive).

**Tests.** `tests/gears.test.ts` (the plan's 54 / 54.3 mm, −180° for a turn, either gear drives, a standing wall at a
turn, Move to mesh never moving the driver, refusals, loops, removal), `tests/e2e/motion-gears.spec.ts`.

**Not done.** Turn together on a shared axis; gears of other profiles; a gear's outline edited by hand keeps its sizes
(not re-read from the teeth); spacers between stacked layers.


## Handoff · eighth change (a rack driven by a pinion, M5)

**What it does.** On a gear turning on its pin (M4) the card offers **Add rack**: a straight toothed board
(`rack` in the Shapes menu too: module, teeth, pressure angle, body depth, backlash; `Panel.rack` keeps them and the
left end of its pitch line) on the same support, its pitch line tangent to the pinion's pitch circle plus `MESH_PLAY`,
on the first of eight sides where it lies on the support, clears the boards there and a slot along it has travel. A
tooth faces the pinion's gap. The rack then slides on two split pins in one slot (M3's slide, the slot along the rack,
`slideOffer(…, { dir })`), and a `rack` coupling joins the pin to the slide. One edit; Undo takes all three away.

**Coupling.** `ratio` is mm per degree, `s · (m z / 2) · π/180`, `s` the sign of the pinion's axis against the support's
normal; Test motion on either side moves the other (`coupledValues`). The rack's phase stays tooth-to-gap since
both move by the same pitches (`rackGeometry`: `frac(f − g) = ½`, `g` the rack's pitch at the contact).

**Travel.** `rackEngaged` keeps the contact a tooth in from either end of the rack; `slideRange` takes the smaller of
that and the slot's stops, and the pinion's scrub is limited to the same angles (no Play, since it cannot turn round).
`val.rackOff` reports a linked pair whose pitch line or phase no longer fits.

**Tests.** `tests/rack.test.ts`: the plan's 31.416 mm over 90° for a module-2, 20-tooth pinion, the real outlines
clear through the whole travel and clashing half a pitch out, the rack on the other side when one side has no room,
reversal, the travel stopping before the last tooth (an eight-tooth rack in a longer slot), Unlink keeping all parts.
`tests/e2e/motion-rack.spec.ts`: Add rack, the scrub's limits, the stage only, one Undo.

**Not done.** Teeth cut into a board's own edge (the plan's first option: preview of the lost edge, occupied seams,
cutouts crossed by tooth roots); load checks; dragging the rack by a handle on the stage (the slide's scrub is
limited to the engaged travel).

## Handoff · ninth change (a crown wheel and a perpendicular pinion, M6, experimental)

**What it does.** With `?experimental` in the address (or `cutforge.experimental` set to `1` in the browser's
storage) the project menu offers **Right-angle test pair (experimental)**: in one edit, a base, a crown wheel pinned
flat on it, an upright grown from its back edge with a notch at its foot where the wheel's rim passes, an involute
pinion pinned on the upright's inner face, and a `crown` coupling. Test motion on either turns the other by `±z/N`.
Without the flag nothing of it is offered. It is tried on a copy first; a pair that does not mesh adds nothing.

**The pair** (`src/model/crown.ts`). The wheel is a disc with `N` radial spaces cut through it (`CrownWheel`: half-angle,
`rIn`–`rOut`, rim `rDisc`) at the pitch radius `R = m N / 2`; the pinion stands square to it, its axis along the
wheel's radius, its mid-plane at `R`. `crownMesh` never trusts the ratio: it cuts the wheel in the pinion's plane at
both faces and the middle of the pinion's stock (each a strip of the wheel's thickness with the spaces as gaps; the
spaces narrow inwards), overlays the pinion's real outline, and steps both ways from rest through two pinion pitches.
At each step it measures the wheel's free play both ways (scan, then halving). It reports `blocked` (a clash, with the
section), `loose` (play over 0.3 of a pitch), `skip` (free a whole pitch), `tight` (less than `CROWN_PLAY` = 0.3 mm,
so it would bind), `web` and `rim` (material left), `band` (the pinion off the spaces), `support` (tips through the
wheel onto its board), `shallow`, and `axes` (the pinion's axis off the radius). `crownPair` searches from the
narrowest spaces and the deepest engagement outwards and remembers its answer. Clipping is Sutherland–Hodgman against
each rectangle of material, which is exact for the area and fast.

**What the sampling found, module 2 on 3 mm stock.** Involute pinion (20°, 0.2 backlash): 10/30, 12/24 and 8/32 all
mesh with spaces half a pitch wide, tips 1.8–2.1 mm into the wheel, least backlash 0.30–0.33 mm and webs 2.75–2.85 mm.
Straight-sided pinion (square slots, square teeth): 10/30 and 12/24 never mesh (the inner section blocks); 8/32 does,
with about 0.9 mm of play. So the fixture uses the involute pinion; the straight one is a variant the tests keep.

**In the design** (`src/model/crownDrive.ts`). `Panel.crown` keeps the wheel's sizes and the placement it was
verified with. `crownGeometry` measures the pinion against the wheel in the world (reach, height above the top face,
axis angle, both phases); `crownState` (`val.crownOff`) says when they no longer match. `crownRatio` takes its sign
from each pin's axis against the section's convention, so the pitch point moves the same way under either turn (a test
flips the sign and sees it fail). The sweep now cuts a board standing across the plane to the moving board's depth,
each remaining piece hulled on its own, so the notch counts as an opening (all earlier sweep tests unchanged).

**Tests.** `tests/gearMesh.test.ts`: the pair finer and round the whole wheel; too low, too high, off the band, off the
radius, half a pitch out, spaces too wide; the straight variant; the fixture's 90° axes, reach and height, ±1/3, both
directions through the coupling, the contact's signed motion, a clean design; the same after turning it 37° on the floor;
a wheel turned on its own reported. `tests/e2e/crown-fixture.spec.ts`: hidden without the flag, one edit with it, the
stage only, clear.

**Not done.** Step 4 of the plan: cut the fixture on the intended stock, hand-turn it, compare with the tooth counts,
record binding. This cannot be done here, and until it is the option stays experimental. A section view of the
engagement in the app. Pairs other than the fixture's (any wheel the student draws).
