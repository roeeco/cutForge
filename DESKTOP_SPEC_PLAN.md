# The desktop's sentence as a spec sheet (milestones DS1–DS4)

11 December 2026, at `3c89e3f` (main). Confirmed the same day (*"go ahead, yes to all three proposals"*) and built:
DS1–DS4 are done, and the settings card after Start (§6, question 1) shows the same rows (see `PROGRESS.md`). Short
names (§6, question 3) are still to come.

The owner, after the phone's spec sheet (`PHONE_SENTENCE_PLAN.md`, *The sentence became a spec sheet*): *"this went
out amazing. your challenge now is to transform the sentence interface in the desktop version into this. plan first in
detail, and tell me in points what youre up to."*

## 1. What is there now

- **Where.** The desktop's sentence is the start screen's *Describe it* composer (`src/ui/StartScreen.tsx` →
  `src/sentence/Sentence.tsx`), shown in Quick build and the Workshop. Guided's start has no sentence
  (`GuidedStart.tsx`: things to pick). The development page `?sentence` (`SentenceDev.tsx`) shows the same component.
- **How it reads.** A wrapping sentence of dashed-underlined words (`Word.tsx`: a dropdown list with small pictures;
  `NumberWord.tsx`: a number field that opens a slider with − +, its range and why it ends there), add-ons as clauses
  with ×, *+ more* at the end, a line of values, notes, *Start*. Under 600 px it already becomes labelled rows.
- **What goes wrong** (screenshots at 1440 × 900 and 1024 × 768): with a lid and a window the sentence runs to six
  lines of mixed words and underlines; the lid's list is a narrow column of long phrases (*a lid with a brim of strips
  that fits inside the walls*) falling off the card; at 1440 × 900 the *Start* button is below the fold, under a
  card stretched to the picture's height.
- **The in-app settings card** (Workshop and Quick build, *Design settings → Template*: `TemplateSection` in
  `src/ui/TemplateUI.tsx`) sets the same words after Start, as form fields. It is not the sentence; see §6, question 1.

## 2. The idea

The phone's spec sheet, laid out for a wide screen: the same rows from the same code, the picture beside them, and a
row's choices opening in place instead of in a bottom sheet, so the picture stays in view while a choice is made.

```
┌ Choose a material  (Card) (Corr 1.6) (Corr 4) [Plywood 3] ─────────────────────────────────────────┐
│ ┌ Tray + lid ────────────────────────────┐ ┌──────────────────────────────────────┐ ┌ Start blank ┐ │
│ │ ┌───────┐ ┌───────┐ ┌───────┐          │ │                                      │ │ Build from  │ │
│ │ │ 160mm │ │ 110mm │ │  45mm │          │ │          the 3D picture              │ │ Standards   │ │
│ │ │ Width │ │ Depth │ │ Height│          │ │   (the open row's boards glow)       │ │ Missions    │ │
│ │ └───────┘ └───────┘ └───────┘          │ │                                      │ └─────────────┘ │
│ │        [ inside | outside ]            │ │                                      │                 │
│ │ ┌────────────────────────────────────┐ │ │                                      │                 │
│ │ │ ▢ What to make        Tray + lid › │ │ │                                      │                 │
│ │ │ ▢ Shape           Square corners › │ │ │                                      │                 │
│ │ │ ▢ Lid         Lid that lifts off ⌄ ×│ │ │                                      │                 │
│ │ │   ┌──────┐ ┌──────┐ ┌──────┐       │ │ │                                      │                 │
│ │ │   │ pic  │ │ pic ✓│ │ pic  │ ...   │ │ │                                      │                 │
│ │ │   │No lid│ │Lifts │ │Hinged│       │ │ └──────────────────────────────────────┘                 │
│ │ │ ▢ Window        Round window  › × │ │                                                          │
│ │ │ ＋ Add to it  Lid depth · Handles… │ │                                                          │
│ │ └────────────────────────────────────┘ │                                                          │
│ │ ⓘ Lid: lifts off — …          Undo     │                                                          │
│ │ outside 166 × 116 × 48 · 6 pieces · 1 sheet, 27 %          [ Start ]                              │
│ └────────────────────────────────────────┘                                                          │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## 3. The parts

### 3.1 One set of rows for the phone and the desktop
The phone's rows are worked out in `src/phone/` (`rowsOf`, `valueText`, `shortText`, `optionText`, a row's other
words). They move to `src/sentence/spec.ts`, pure functions of the words and the language, with no phone state; the
phone imports them from there. One source, so a word a template gains shows on both, said the same way.

### 3.2 The card
- **Its title** is the thing's name (*Tray + lid*, as the phone's top bar), not *Describe it*.
- **Wide (900 px and up):** the spec column (about 460 px) and the picture beside it, as now; the card is as tall as
  the column, the picture fills its side; the line of values and *Start* sit at the column's foot, always in view
  (at 1440 × 900 too).
- **Narrower:** the picture above, the spec under it, like the phone. The separate *narrow rows* layout goes: the
  spec sheet is already rows.

### 3.3 The sizes
Three tiles (as many as the thing has sizes), each the existing number field (`NumberWord`) drawn large: a click
selects the number to type over; its slider, − +, range and *why it ends there* open under the tiles; Enter or Tab
commits and moves on; Esc puts it back; a refused number says why and stays as it was. *inside / outside* as a small
segmented control under them (a click sets it; no list).

### 3.4 The rows
As the phone's: an icon, the word's name, its value said short (two lines at most), ›; an add-on's row with its ×.
Hover and keyboard focus show. Rows: *What to make*, the main words (*Shape*), the clauses about size (*Sides*), then
each add-on that is on, in the template's order; *Add to it* last, listing what can be added.

### 3.5 A row opened in place
A click (or Enter) opens the row **in place**, one at a time, the rows under it moving down; the picture beside it
stays in view, so the change can be watched.
- Its choices as **picture cards**, three across, the short names (*Lid that lifts off*), the current one ticked;
  *What to make* keeps its groups (*Boxes*, *Cartons* …) and each entry's line, and scrolls within a set height.
- The row's **other words** under the cards, as on the phone (*Rounded corners* with its radius; *divided by count*
  with its two numbers; *Spaces* as the phone's spaces with the small plan).
- A pick on a one-word row closes it; a row with more words stays open until closed. Esc, ›, or a click on another
  row closes it; focus goes back to the row.
- Keyboard: the cards are a radio group (arrows move, Enter or Space picks, type-ahead by name), as `Word.tsx`'s
  list is now.
- Not a popover over the picture: it would hide what the choice changes.

### 3.6 Add to it
Opens in place as tiles (an icon and a name each; the picture of the thing with it on, drawn after the tiles have
painted). A pick puts it on; when it has more than one way, its row opens to choose.

### 3.7 The picture
While a row is open, the boards it is about glow in the 3D picture (the lid for *Lid*, the dividers for *Spaces*), as
the phone's stage lights them (`affects` on the word; a `lit` set passed to `Preview3D`). Turning it by drag stays.

### 3.8 Notes and Undo
The last change's note under the list (*Lid depth: as the board makes it — a lid that lifts off has no rim*), with
**Undo** for that change (the composer's own last step, before Start); a refused choice's reason, as now; the screen
reader hears each change, as now.

### 3.9 Hebrew
Mirrored: names at the start, values at the end, › pointing the reading way, the picture on the left.

## 4. Building it

### 4.1 Files
- `src/sentence/spec.ts` (new): the rows and values (from `src/phone/`).
- `src/sentence/SpecSheet.tsx` (new): the desktop's spec column (tiles, rows, a row opened, *Add to it*, notes), with
  `Sentence.tsx`'s props (`m`, `value`, `onChange`, `notes`, `top`, `actions`, `picture`), so `StartScreen` and the
  development page change one import. `Sentence.tsx` stays until DS4, then goes.
- `src/sentence/ChoiceCards.tsx` (new): picture cards as a radio group (keyboard, type-ahead, groups, lazy pictures),
  shared with the phone's `ChoiceGrid` where they agree.
- `src/views/Preview3D.tsx`: a `lit` prop.
- `src/styles.css`: the spec column (the phone's tokens and look, a desktop size).
- `src/phone/*`: imports from `spec.ts`; nothing changes on screen.

### 4.2 Tests
- Test ids kept so most of the ~200 uses in e2e carry on: `sentence`, `sen-<key>` (a row's button, a size's field),
  `sen-<key>-list` and `sen-<key>-opt-<value>` (an open row's cards), `sen-clause-<key>` (an add-on's row),
  `sen-remove-<key>`, `sen-more` / `sen-more-opt-<key>`, `sen-out`, `sen-note`, `sen-refused`, `start-sentence`.
- Updated: the tests that read the sentence's words as text (`sentence.spec.ts`, `start-sentence.spec.ts`,
  `styles.spec.ts`, `pacxio-styles.spec.ts`, `sentence-card.spec.ts`).
- New: a row opened in place and its picture cards; a two-word row; *Add to it*; Undo; the keyboard (Tab through
  tiles and rows, arrows in the cards, Esc); Hebrew; *Start* in view at 1440 × 900 and 1024 × 768.
- Run: those specs, `guided`, `phone`, `flow`, `start`/`welcome`, the unit suite, `npm run typecheck`.

### 4.3 Milestones

| | What | Done when |
|---|---|---|
| DS1 | `spec.ts` shared; the phone uses it | phone e2e unchanged and green |
| DS2 | `SpecSheet`: tiles, rows, a row opened in place with cards and its other words, *Add to it*, *Start* at the foot | start-screen e2e green with the kept ids; screenshots EN/HE at 1440, 1024 |
| DS3 | the picture's glow, Undo, keyboard, Hebrew | the new e2e; a keyboard-only pass |
| DS4 | the old sentence removed; docs (`PROGRESS.md`, this plan) | full runs listed above |

## 5. Not in this plan
- Guided's start (no sentence there).
- Writing short names by hand for every option (the rows say the existing ones short; §6, question 3).
- The phone, apart from taking its rows from `spec.ts`.

## 6. Questions for the owner
1. **The settings card after Start** (Workshop and Quick build, *Design settings → Template*) sets the same words as
   plain form fields. Turn it into the same rows too, as a step after this? *Proposed: yes, after DS4.*
2. **A row opens in place** (the rows below move down, the picture stays in view), not as a popover over the
   picture. *Proposed: in place.*
3. **Short names.** Values are the options' own words said short (*Lid that lifts off*). Hand-written short names
   (*Lifts off*) for the most used words (box, tray, carton, lid, corners, spaces)? *Proposed: later, the most used
   first, both languages.*
