# The sentence on a phone, and a wizard to make it yours (milestones PS1–PS9)

10 December 2026, at `129abb3` (main). A plan and a mockup. The mockup is `redesign mocks/phone-sentence-wizard.html`
(kept local, like the other mocks).

**Built, 10 December 2026: PS1–PS8** (`src/phone/`, the entry in `PROGRESS.md`). The owner's questions (§5) were not
answered yet; each was built with the answer written under it, and each is a small change if the owner picks another.
That first build left out five things this plan asks for: the class material first on the start screen (§2.1), the
size arrow on the stage (§2.3), a swipe between steps and the lid opened and shut in *Lid* (§2.4), and the view chips
on the sentence's stage (§2.5). **PS9, 11 December 2026**, built them, laid the add-ons out as lines of their own (§2.2),
and brought the screens closer to the mockup (below, §4). Not done: the speed check on a real mid-range Android phone
(§3.3), and the owner's Hebrew check (PS7).

**The sentence became a spec sheet, 11 December 2026.** The owner: *"make that interface more readable and less busy.
we can also ditch the "sentence" definition of it"*. Three mockups (`redesign mocks/setup-variants/`, local) were a spec
sheet, size and chips, and one topic at a time; the owner chose *"A, with C's pictures in the row sheets"*. §2.2 below
describes the sentence as first built; the screen is now the sizes as three large numbers with *inside / outside*, then
a row a word (its name, its value said short, a tap to its sheet), the add-ons that are on as rows with ×, and *Add*
last (`SpecSheet` in `PhoneSentence.tsx`). A row's sheet shows its choices as picture cards and, under them, the row's
other words (a card's *Rounded corners* with its radius). The sentence's words still drive the design; only the screen
stopped reading as one. The desktop's sentence followed the same day (`DESKTOP_SPEC_PLAN.md`).

The owner, 10 December 2026: *"Let's focus on adapting a great interface for our already functioning sentence builder
for smartphones, and integrate it within a new wizard interface for further customisations (it could have the
customisation level of Guided mode, expanded to the sentence builder's capabilities). Plan the interface and provide a
gorgeous HTML mockup before building the whole thing."*

This narrows `PHONE_MODE_PLAN.md`. Typing a request and the photo route stay planned there, for later. When built
they fill the same sentence this plan puts on the phone, so nothing here has to change for them.

## 0. The idea in five lines

1. **The sentence stays a sentence on the phone**, in large type. Its words are pills big enough for a thumb.
   Today's narrow layout turns it into labelled rows, which loses what makes it readable.
2. **Every word opens a bottom sheet, never a dropdown.** A choice word shows picture cards. A number word shows a
   big value with − / + buttons and a ruler you can drag. *+ more* shows the add-ons as tiles.
3. **The 3D design stays on screen the whole time**, on top. One finger turns it. When a word's sheet is open, the
   boards that word changes are lit (the word's `affects`, which exists today).
4. **"Make it yours" is a wizard of six steps**: *Size & shape · Lid · Inside · Extras · Decorate · Check & send*.
   Each step holds the sentence's own words for that topic, plus Guided's hands-on actions: split a space, put
   things inside and see if they fit, add a name, a sticker or a window, check, then send or download.
5. **The engine does not change.** Steps, lists and ranges come from `resolve.ts`, and the line of values comes from
   `readout`. The actions come from `guided/box.ts`, `fit.ts`, `decorate.ts` and the Send step's code. The phone mode
   is a new front end in `src/phone/`.

## 1. What was found

| Piece | Where | On the phone |
| --- | --- | --- |
| The sentence: one whole sentence per language, words as buttons, add-on clauses with × and *+ more*, the line of values, change notes, 3D picture | `src/sentence/Sentence.tsx`, `Word.tsx`, `NumberWord.tsx` | The model and resolver are kept. The views are new: pills, sheets, the stage on top. |
| Narrow layout: under 600 px the words become labelled rows | `Sentence.tsx` (`useNarrow`, `.sen-rows`) | Replaced in the phone mode by the sentence in large type. Rows stay elsewhere. |
| The words' rules: `when`, `allowed`, `fallback`, `addon`, `clause`, `affects` | `src/templates/types.ts` | Steps show only the words `shownNow`. Lists show only allowed options (hidden, not greyed). The stage lights `affects`. |
| Ranges and why they stop | `rangeNow` in `resolve.ts` | Shown on the number sheet: *20–280 mm in 3 mm plywood · the sheet is 300 mm*. |
| Pictures of each option | `picture()` in `Sentence.tsx`, `designPicture` / `illustrate.ts` | The choice sheet's cards. |
| 3D view with touch rotation | `views/Preview3D.tsx` (OrbitControls, no pan, no zoom) | The stage. Pinch to zoom is added, double tap resets, `dpr` is capped at 1.5. |
| Guided Build: spaces split by tapping, dividers with grips, the lid, *What goes inside* with *fits* / *needs n mm more* and *Make it fit*, joints under *More about this box* | `guided/steps/Build.tsx`, `guided/box.ts`, `guided/fit.ts` | Steps *Inside* and *Lid*. Joints go in *Extras*, collapsed, with Guided's line *The app has chosen*. |
| Guided Decorate: tap a side, then Name / Sticker / Window, drag to place | `guided/steps/Decorate.tsx`, `guided/decorate.ts` | Step *Decorate*. |
| Guided Send: the sheet picture, the check with *Fix*, *Use less board*, *Watch it go together*, *Send to my teacher* / *Download the file* | `guided/steps/Send.tsx` | Step *Check & send*. On a phone, *Download* uses the share sheet. |
| The box sentence's add-ons: lid (and its rim, handle and pins), spaces by count or size, window, finger notch, handles, overhang, stacking feet, rack, corner lock, double walls, header, closing | `templates/structures/box.ts` params | All of them are reachable from *+ more* on the sentence screen, and grouped into steps in the wizard (§3.2). |

## 2. Screens

The mockup shows each screen working, in English and Hebrew.

### 2.1 Start

- **Material.** Swatch chips in a row that scrolls sideways: card, corrugated 1.6, corrugated 4, plywood 3 mm…. The
  class's material comes first when there is a class.
- **What are you making.** The sentence's first word as a gallery: picture cards in two columns, under the
  catalogue's group headings (*Boxes · Cartons · Flat · More*). Only cards the material can make are shown. The list
  is `sentenceEntries`, as today.
- Tapping a card opens the sentence screen with that card's default words.

### 2.2 The sentence

```
┌───────────────────────────────┐
│ ‹  Box             EN | עב  ⋯  │  top bar: back, the card's name, language, menu
│                               │
│        [ 3D design ]          │  the stage, ~42 % of the height; drag to turn
│  ↻ drag to turn               │
│  166 × 116 × 51 mm outside    │  measured from the built design (`readout`)
├───────────────────────────────┤
│ I'd like to make (an open box) │  the sentence, 21 px, words as pills
│ that is (160) wide, (110) deep │
│ and (45) mm tall (inside),     │
│ (with square corners),         │
│ with (a lid that lifts off) ×, │  an add-on clause, with × to remove it
│ divided (into) (3 × 2) spaces ×│
│ (+ more)                       │
│ ⓘ Lid: lifts off — hinged needs│  the last change note, with Undo
│   plywood                      │
├───────────────────────────────┤
│ 11 pieces · 1 sheet · 58 %     │  the rest of the line of values
│ [ Make it yours → ] [ Get file ]│  the main button and a second one
└───────────────────────────────┘
```

- **Pills**: the word's text with a soft teal fill and a dotted underline. The line height is about 2.1, so each pill
  is at least 44 px tall to a thumb even though the text is 21 px. A pill whose word just changed by itself (a
  fallback) flashes amber once, and the note says why.
- **Sizes**: one tap on any of the three size pills opens one *Size* sheet with all three sizes and *inside / outside*,
  because sizes are usually changed together.
- **Readout**: the outside size sits on the stage. Pieces and sheets sit above the buttons. *Not ready to cut: …*
  turns the strip amber and names what is wrong.
- **Two ways out**: *Make it yours* opens the wizard. *Get the file* goes straight to the wizard's last step, for
  someone who is happy with the sentence alone.

### 2.3 Sheets

All sheets share one component: a handle, a title, a body, a *Done*. Drag down or tap outside to close. On Android
the Back button closes the sheet, not the page, because opening a sheet pushes a history entry. Focus stays inside
the sheet while it is open.

| Sheet | For | What it holds |
| --- | --- | --- |
| **Choice** | a choice word (`structure`, `shape`, `lid`, `rim`, `window`…) | Picture cards in two columns, the current one ticked. Only allowed options. When options have no pictures (*inside / outside*), a segmented control. |
| **Number** | a number word | The value, large; − and + (holding repeats); a ruler you drag, snapping to 1 mm (5 mm when moving fast); the range now, with why it stops (`rangeNow().why`); tap the value for the number keypad. A typed value outside the range is refused with the reason, as today. |
| **Size** | width, depth and height together | Three number rows, each with its own ruler, and *inside / outside*. The stage shows the dimension being changed as an arrow. |
| **Spaces** | `spacesBy` with `nx` / `ny` or `sx` / `sy` | *By count / By size*; two steppers; a small top-view grid that redraws as the numbers change; the size of each space, measured. |
| **More** | *+ more* | The add-ons not yet on (`addable`), as tiles with an icon and a name. Tap one to add its clause with its first allowed option, then its choice sheet opens. |

### 2.4 Make it yours: the wizard

```
┌───────────────────────────────┐
│ ‹ Sentence    Make it yours  ✓ │
│ ● ● ◉ ○ ○ ○   Inside  3 / 6   │  steps as dots with a name; swipe or tap
│        [ 3D design ]          │  the stage, ~38 %; tap a space or a side
│ (an open box · 160×110×45 ·…) │  the sentence, collapsed to one line; tap = back
├───────────────────────────────┤
│ Spaces       [By count|By size]│
│   Across  − 3 +   Back − 2 +   │
│   each 51 × 53 mm             │
│ What goes inside               │
│   ✎ 12 pencils    fits ✓       │
│   ▢  1 deck       needs 6 mm   │
│      [ Make it fit ]           │
├───────────────────────────────┤
│ [ ‹ Lid ]          [ Extras › ]│
└───────────────────────────────┘
```

| Step | The sentence's words in it | Guided's actions in it |
| --- | --- | --- |
| **Size & shape** | width, depth, height, `sizeAs`, shape, sides | pull an arrow on the stage to resize (Guided's arrows) |
| **Lid** | lid, rim, lidHandle, pin, top / bottom (cartons), close | open and close the lid on the stage |
| **Inside** | spacesBy, nx, ny, sx, sy | tap a space to split it; tap the little plan to move the dividers on it, large (no grips on the stage); *What goes inside* with fit badges and *Make it fit* |
| **Extras** | window, finger, handles, overhang, stack, rack, cornerLock, double, header, and every other add-on; *How the corners hold* collapsed at the bottom | — |
| **Decorate** | — | tap a side; *Name*, *Sticker*, *Window*; drag to place; size and letters |
| **Check & send** | — | the sheet as it will be cut; the check with *Fix*; *Use less board*; *Watch it go together*; *Send to my teacher* or *Download* / *Share* |

- **Steps with nothing in them are not shown.** A flat card has no *Inside*; a carton's lid words are its top and
  bottom. The steps are worked out from the design, never a fixed list.
- **Step of a word**: a table in `src/phone/steps.ts` from a word's key to its step (the keys above). A key not in the
  table goes to *Extras*, so a new template's words appear with no extra work. A template may override a word's step
  with an optional `step` on its `ParamDef`, needed only where the table guesses wrong.
- **The sentence is always one tap away.** The collapsed line under the stage opens it. A change in the sentence or
  in a step is the same change (`choose`), with the same notes and the same undo.
- **Order is a suggestion.** The steps can be visited in any order. *Next* and *Back* follow the order; the dots jump.

### 2.5 The stage on a phone

- One finger turns, two fingers zoom, a double tap goes back to the usual view.
- Chips at the stage's corner: *Look around · From above · Watch it fold* (the last where the design folds).
- While a sheet or step is about some boards, they are lit and the rest are faded (`affects`).
- In *Inside* and *Decorate* a tap selects instead of turning: a space or a side, as in Guided.
- If there is no WebGL, the flat picture is shown, as today.

### 2.6 Hebrew

The whole layout mirrors: back on the right, *Next* on the left, sheets' rulers grow leftwards. The sentence comes
whole from `he.ts`, as today. Numbers and sizes are in `<bdi>`. The language switch in the top bar works without
losing anything.

## 3. Building it

### 3.1 Files

`src/phone/`: `PhoneApp.tsx` (lazy-loaded like `GuidedApp`), `PhoneStart.tsx`, `PhoneSentence.tsx`, `Pill.tsx`,
`sheets/` (`Sheet.tsx`, `ChoiceSheet.tsx`, `NumberSheet.tsx`, `SizeSheet.tsx`, `SpacesSheet.tsx`, `MoreSheet.tsx`),
`Wizard.tsx`, `steps.ts`, `steps/` (one per step; Inside, Decorate and Send wrap Guided's code rather than copy it),
`Stage.tsx` (Preview3D with pinch, reset and lit boards), `phone.css`.

### 3.2 What is reused, and what is new

- **Reused as is**: `resolve`, `choose`, `listOf`, `rangeNow`, `clausesOf`, `addable`, `readout`, `parts`,
  `sentenceEntries`, `entryChoice`, `picture`, `Preview3D`, Guided's `split`, `fitContent`, `addName`, `addSticker`,
  `addWindow`, `blockers`, `fixIssue`, `lessBoard`, `playAssembly`, `submitDesign`, `downloadNominalSvg`.
- **Changed a little**: `Preview3D` gets pinch zoom and lit boards behind props, off by default, so other users of it
  do not change. Guided's step bodies are split from their side sheets so the phone can place them in its own layout.
- **New**: the sheets, the pills, the wizard shell, `steps.ts`, the phone CSS.

### 3.3 Speed

The phone entry does not import the editor, `sculpt/` or `manifold.wasm`. Builds run 150 ms after the last change, as
the sentence does now, and a ruler drag rebuilds only when it pauses. `frameloop="demand"`. Measured on a mid-range
Android phone in PS2.

## 4. Milestones

| # | What | Done when |
| --- | --- | --- |
| PS1 | The sheet component, with the choice, number and size sheets | Unit tests for the number sheet's snapping, refusing and keypad; Back closes a sheet |
| PS2 | The phone start screen and the sentence screen: pills, sheets, readout, notes with Undo, *+ more* | Every word of every stable card can be changed on a 390 px screen, in both languages |
| PS3 | The stage: pinch, reset, lit boards, flat fallback | Lit boards follow the open sheet |
| PS4 | The wizard shell and `steps.ts`, with *Size & shape*, *Lid* and *Extras* from the words | A test: every shown word of every stable card is in exactly one step |
| PS5 | *Inside*: spaces sheet, tap-to-split, *What goes inside* with fit | Same results as in Guided for the same actions |
| PS6 | *Decorate* and *Check & send*, wrapping Guided's | Send and download work on a phone; share sheet where offered |
| PS7 | How it is reached (§5, question 1), Hebrew mirror pass, phone speed | The owner's Hebrew check |
| PS8 | Light tests: typecheck, unit tests, one quick look at a phone viewport | As the testing routine says |
| PS9 | The five pieces PS1–PS8 left out; the add-ons as lines; the screens against the mockup; the cut plan off the stage | e2e for each piece; each screen side by side with the mockup's |

**PS9, what changed** (the owner, 10 December 2026: *"make the sentence much less chaotic once addons are added … keep
looking back at the mockup … when going to layout view the sheet is half out of screen and half the screen is
empty"*):
- *The sentence with add-ons.* The sentence keeps only the thing and its size (*I'd like to make an open box that is
  160 wide, 110 deep and 45 mm tall inside*). Each add-on is then a line of its own under it (*with a round window in
  front*), grouped by the wizard's steps (*Lid*, *Inside*, *Extras*) when there are several, each with its icon (a tap
  opens its sheet), its pills and its own ×. *Add to it* (was *+ more*) names a few of what can still be added. A long
  sentence no longer wraps its add-ons into one paragraph, and one can be found, changed and taken away on its own.
- *Layout view.* The phone's screen scrolled inside itself (an `overflow: hidden` box can still be scrolled, and
  opening sheets did), and the cut plan's own view did not fit the stage. The screen now clips (`overflow: clip`), the
  stage only ever shows the 3D view, and *Check & send* shows the sheet as a picture of the very file sent; a tap opens
  it on the whole screen, to zoom in.
- *The five pieces.* The material first, chosen for the class (§2.1); the size's arrow, in its colour, across the box
  while that size is open (`SizeArrow.tsx`); a swipe sideways on a step; *Put the lid on / Take it off* (*Open / Close*)
  in *Lid*; *Look around*, *From above* and *Watch it go together* on both stages.
- *Against the mockup.* Sheets end with a big *Done* and have a × at the top; sizes are rows, only the open one with its
  ruler; the wizard's steps hold their controls in place (sizes, the lid's kinds as cards with *More kinds*, the
  spaces beside their little plan, add-ons with their picture and switch); *Back* and *Next: Lid*; the start cards
  are named as the cards are (*Open box*); the stage frames the thing as it is shown (a lid lying beside its tray)
  for the stage's own shape, and lights the step's boards (the lid in *Lid*, the dividers in *Inside*) with a teal
  outline.
- *No drag handles on the stage* (the owner, 11 December 2026: too messy on a small screen). The size rows resize;
  the open row's one arrow shows which size. The dividers' grips went too (11 December): in *Inside* the little plan,
  tapped, opens large, and the dividers drag there (`DividerPlan.tsx`).

## 5. Questions for the owner

1. **How is the phone mode reached?** Automatically on a phone-sized touch screen, at its own address (`/phone`), or
   both?
   *Built: both.* A phone opens it by itself (touch only, shorter side under 600 px, as the old notice measured);
   `#/phone` opens it anywhere. *Open the full app* (the menu) leaves it for the rest of the visit; the full app's
   notice then says it is made for a computer and offers *Use the phone version*. A tablet never sees either.
2. **Which cards on the phone?** All stable and beta cards, as the sentence offers, or a shorter list to start?
   *Built: all of them*, the sentence's own list (`sentenceEntries`) for the material.
3. **Should *Get the file* skip the wizard?** The mockup offers it beside *Make it yours*.
   *Built: yes*, it opens the wizard at *Check & send*.
4. **Does a design started on the phone open in Workshop on a computer?** If yes, it needs a way across (send to
   class, or a saved-designs store).
   *Built: no way across yet.* The design autosaves in the phone's browser, as everywhere.
5. **Decorate on the phone:** the same three things as Guided (name, sticker, window), or more?
   *Built: the same three*, Guided's own step.
