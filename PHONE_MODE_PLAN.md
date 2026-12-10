# Phone mode: say what you need, get a box that fits (milestones PH0–PH10)

10 December 2026, at `129abb3` (main). Nothing here is built. A plan first, as for every new mode; building starts
only when the owner says so.

The owner, 10 December 2026: *"I'd like to create another mode of operation — this time it will be the first mode
that uses a smartphone. The user writes in Hebrew or English what they need, chooses a material, and gets a simple
wizard with a turnable preview and choices from our presets that best fit their needs, with customisations from the
preset features applied. Or they take another route: attach a photo and a short description, and the app analyses
the photo and continues the same way. Figure out viability, and most importantly whether it can run without an LLM
API."*

## 0. The answer in six lines

1. **Viable, and it does not need an LLM.** What the user can ask for is a closed set: about 40 catalogue cards, 75
   structures, and a few dozen words (sizes, lid, dividers, counts, what goes inside). Turning a sentence into *card +
   words* is slot filling over a fixed vocabulary. A rule-based parser with a Hebrew and English lexicon does that
   well, in the browser, offline, at no cost per use.
2. **The wizard is the safety net.** The parser only has to pre-fill. Whatever it misses or gets wrong is one tap away
   on the next screen. This is why rules are enough here, when they would not be for an open chatbot.
3. **Most of the engine exists.** The sentence resolver (`src/sentence/resolve.ts`) already knows which words are shown,
   what each list allows on each material, and the range of each number. The catalogue (`src/templates/catalogue.ts`)
   and the records (`records.ts`) already name every preset. `easy/objects.ts` already has object sizes and works out
   compartments. The phone mode is a new front end and a parser, not a new engine.
4. **The photo route is viable without an LLM if it is scoped right.** A photo can give two things without a language
   model: the **size of the item** (photographed on an A4 sheet, measured with plain geometry) and **what the item is**
   (a small on-device image model of a few MB, not an LLM, no API, self-hosted). The description still carries the
   intent.
5. **What is not viable without a large model:** reading a photo of someone else's box, or a sketch, and working out
   its structure. The plan does not promise that; such a photo falls back to *pick the closest of these three*.
6. **Main costs:** the Hebrew lexicon and morphology (§3.3), a lean phone build (§5.3), and an end to the flow that makes
   sense on a phone, which is the owner's call (§9, question 1).

## 1. What was found

| Piece | Where | What the phone mode takes from it |
| --- | --- | --- |
| The sentence: every word is a template parameter, with `when`, `allowed`, `fallback`, `limits` | `src/sentence/resolve.ts`, `model.ts`, `src/templates/types.ts` | The wizard's questions are the sentence's words that are `shownNow`, in order; their lists are `optionsNow`; their ranges `rangeNow`. Changing one re-checks the later ones, as now. |
| The catalogue: one card per thing, variants, groups, Guided entries | `src/templates/catalogue.ts` (~40 cards) | The set the ranker chooses from, and the card titles in `en.ts` / `he.ts` seed the lexicon. |
| Records and `recognise` | `src/templates/records.ts` | Features a request can ask for (lid, dividers, window, stacking, hang hole, round footprint…) are record fields, so *with a window* scores the cards whose pattern has `window`. |
| Named styles and limits per material | `src/templates/styles.ts`, each template's `limits` | *Hidden, not greyed*: a card the material cannot make is never offered. |
| Everyday objects and compartments | `src/easy/objects.ts` (`OBJECTS`, `compartments`) | *A box for 12 pencils* becomes an inside size and a divider count. The table grows (§3.4). |
| Inside / outside sizes | `src/model/boxSize.ts` | The parser's sizes are inside sizes unless the user says *outside*. |
| Pictures without WebGL | `views/illustrate.ts` (`illustrateDesign`, `illustrationSvg`) | The three choice cards are SVG pictures: cheap on a phone. |
| A turnable 3D preview | `views/Preview3D.tsx` (OrbitControls, no pan, no zoom, `dpr` 1–2) | Touch-rotates already; the phone uses it for the one chosen design only. |
| Narrow-screen CSS | `styles.css` (sentence at 760 px, welcome cards at 700 / 600 px) | A start, but the app is built for a desktop. The phone mode is its own lazy entry, like `GuidedApp` and `TeacherApp`. |
| The backend | `worker/` (classes, submissions) | A phone design can be sent to a class or to the student's own computer (§9, question 1). |
| LLMs in the code today | none (`grep` for anthropic / openai / llm / gemini finds none) | Nothing to remove; nothing to depend on. |

Bundle today (`dist/`, 23 Nov): `three` 800 KB, `registry` 700 KB, `index` 416 KB, `r3f` 408 KB, `manifold.wasm`
532 KB (used by `sculpt/`, which the phone does not need). See §5.3.

## 2. The flow on the phone

```
 ┌──────────────┐   ┌──────────────┐   ┌────────────────┐   ┌────────────────┐   ┌──────────┐
 │ 1. Tell us   │──▶│ 2. Material  │──▶│ 3. Three       │──▶│ 4. Wizard,     │──▶│ 5. Done  │
 │ text  or     │   │ (pre-picked  │   │ choices, best  │   │ one question   │   │ (§9 Q1)  │
 │ photo + text │   │ if said)     │   │ first          │   │ a screen, 3D   │   │          │
 └──────────────┘   └──────────────┘   └────────────────┘   └────────────────┘   └──────────┘
        ▲ "We read: box · 20 × 10 × 5 cm · lid · 6 spaces"  (chips, each tappable to fix)
```

1. **Tell us.** One text box (Hebrew or English, the app's language does not limit it) and a camera button. Under the
   box, as the user types, the parser shows what it read as **chips**: *box · 200 × 100 × 50 mm inside · lid that lifts
   off · 6 spaces · for pencils*. A wrong chip is tapped and fixed or removed. Nothing is hidden behind a guess.
2. **Material.** As on the welcome screen. If the text named one (*קרטון*, *plywood 3 mm*) it is pre-picked. It
   decides what step 3 may offer.
3. **Three choices.** The three cards that fit best on this material, each with the words from step 1 already applied
   (sizes, lid, dividers), drawn as SVG pictures with one line each (*outside 206 × 106 × 56 mm · 7 pieces · 1 sheet*).
   *None of these* opens the card list for the group.
4. **Wizard.** The chosen design in the turnable 3D view on top; under it, one question per screen, only the words that
   are shown now and were not already settled by the text. Sizes are one screen, dividers one, lid one. Each answer
   rebuilds the design (`generate`) and the view. A *Back* at every step.
5. **Done.** What happens here is the owner's call (§9).

## 3. Text to presets with no LLM

### 3.1 What the parser produces

One plain object, the **intent**. The ranker and the wizard only ever see this, so a different parser (or, one day, an
optional LLM behind a switch) can be plugged in without touching anything else.

```ts
type Intent = {
  things: { term: string; score: number }[];          // "box", "pen holder", "drawer", "carton", …
  sizes: { w?: number; d?: number; h?: number; as: 'inside' | 'outside'; unitGuessed: boolean };
  contents?: { object: string; count?: number; size?: { w: number; d: number; h: number } };
  features: Partial<PresetRecord>;                     // lid, spaces, window, stack, hang hole, footprint, sides…
  words: Params;                                       // sentence words said outright: lid style, spacesBy, count…
  material?: { kind: MaterialKind; t?: number };
  purpose?: 'gift' | 'ship' | 'store' | 'display' | 'desk' | 'game' | 'wall';
  unknown: string[];                                   // tokens nothing matched (shown to the user, §3.6)
};
```

### 3.2 The steps

1. **Normalise.** Unicode NFC; strip Hebrew niqqud; one form for quotes (`״` `"` `''` → `"`), for the times sign (`x` `X`
   `×` `*` `על` between numbers → `×`), for final letters when matching (`ם→מ`, `ן→נ`, `ץ→צ`, `ף→פ`, `ך→כ`); lower case.
2. **Numbers and units.** Digits, decimals with `.` or `,`, Hebrew and English number words up to twenty and the tens
   (*שלוש / שלושה*, *שתיים / שני / שתי*, *a dozen*, *חצי*). Units: `mm`, `מ"מ`, `מילימטר`, `cm`, `ס"מ`, `סמ`,
   `סנטימטר`, `inch`/`"`. Patterns: `a×b×c`, `a×b`, and labelled (*גובה 5*, *5 tall*, *רוחב 20*). Without a unit: if every
   number is ≤ 40 it is read as cm, otherwise mm (the app's sizes are 5–300 mm), and the chip says *cm (guessed)* so a
   tap can flip it.
3. **Tokens and Hebrew prefixes.** A Hebrew word is looked up as written; if not found, with up to three prefix letters
   removed from the set ו ה ב כ ל מ ש (*ולעפרונות* → *עפרונות*), keeping the longest lexicon hit. Plural and construct
   forms (*ים*, *ות*, *ת*) are listed in the lexicon rather than worked out, because Hebrew plurals are too irregular to
   strip safely (*קופסה → קופסאות*, *עיפרון → עפרונות*).
4. **Phrases first.** Multi-word entries are matched before single words (*מחזיק עטים*, *pen holder*, *מכסה על ציר*,
   *hinged lid*, *תיבת משלוח*).
5. **Typos.** For a token of five letters or more with no hit: the closest lexicon entry at edit distance 1 (Damerau,
   so a swap counts as one). Shorter tokens are never fuzzed (too many false hits in Hebrew).
6. **Negation.** *without a lid*, *בלי מכסה*, *ללא*, *no*, *not* flip the next feature.
7. **Fill the intent.** Each lexicon hit adds to `things`, `features`, `words`, `material`, `purpose` or `contents`;
   a number next to an object is its count (*12 עפרונות*); a number next to *spaces / תאים / מחיצות* is the divider
   count; sizes go to `sizes`.

### 3.3 The lexicon

One file per language (`src/phone/lexicon.he.ts`, `lexicon.en.ts`), each entry a surface form and what it means:

```ts
{ he: ['קופסה', 'קופסא', 'קופסאות', 'קופסת'], to: { thing: 'box' } },
{ he: ['מכסה', 'מכסים', 'מכסה של'],        to: { feature: { lid: 'any' } } },
{ he: ['ציר', 'צירים', 'נפתח כמו ספר'],     to: { words: { lid: 'hinged' } } },
{ he: ['עפרון', 'עיפרון', 'עפרונות'],        to: { object: 'pencil' } },
{ he: ['מתנה', 'למתנה'],                     to: { purpose: 'gift' } },
```

- **Seeded automatically** from the catalogue's titles and words in `en.ts` / `he.ts` (every card is matched by its own
  name from day one), then **added to by hand**: synonyms, plurals, school words (*קלמר*, *מארגן*, *מגירה*, *מעמד
  לטלפון*), purposes, materials, features.
- A size estimate for the work: about 150 things and features × 4–6 forms per language ≈ 1,500 entries. Two to three
  days of careful writing, then it grows from what users type (§3.6). The owner checks the Hebrew.
- A test in `tests/` checks that every catalogue card is reachable by at least one Hebrew and one English phrase, and
  that no surface form maps to two different things.

### 3.4 What goes inside

The most useful thing a user says is often *what it is for*, not the box (*משהו לשמור בו 30 קלפים*, *a box for my
earphones*). `easy/objects.ts` has seven objects today; the phone mode needs about 60 (school, desk, kitchen, games,
phones and cables, jewellery, cosmetics, tea and coffee, cards, dice, Lego, paints, tools), each with a typical
W × D × H and how it is stored (lying, standing, in a row). From object and count, the ranker works out an inside size
and a divider layout with the material's clearance, using `compartments` to check, before any card is scored. The
sizes the user typed always win over the object's.

### 3.5 From intent to the three choices

For each card variant the material can make (`makes`, `styleListed`, the template's `materials`):

| Score part | Weight (start; tuned on the corpus) |
| --- | --- |
| The thing named matches the card or its word | high |
| Each feature asked for that the variant's `match` has (lid, spaces, window, stack, round…) | medium each; a feature asked *not* to have that it has: minus |
| Purpose fits the card's group (gift → boxes with lids and cartons; ship → mailer, RSC; desk → organiser, pen holder…) | low |
| The sizes fit the template's limits on this material (`rangeNow`) | must, or it is dropped |
| The card is `stable` (not `beta`) | small bonus |

The top three are built: the intent's words and sizes are applied through the resolver in sentence order, so a word a
card cannot take falls back as it does in the sentence, and each change is listed under its picture (*lid: lift-off,
your material cannot make hinged*). Two choices that come out the same design are merged.

When nothing scores (an empty or unrelated text), the phone shows the group cards to pick from, as a beginner would see.

### 3.6 Knowing what it did not understand

Unmatched words are shown under the chips in grey (*לא הבנו: "אלגנטי"*). This is honest and costs nothing. To grow the
lexicon, those words could be sent to the backend without anything else from the request (§9, question 4).

### 3.7 How good it has to be (PH0's bar)

A test corpus of 200 requests, 100 Hebrew and 100 English, written by us and the owner from the kinds of things
students and teachers ask for, with the answer for each (card, sizes, features). Go if, on requests the catalogue can
make:

- the right card is in the top three for ≥ 85 %, and first for ≥ 65 %;
- sizes and counts are read right for ≥ 95 % of the requests that give them;
- no request crashes or offers a card the material cannot make (100 %).

The corpus stays in `tests/` and runs with the unit tests, so a lexicon change that breaks an old request fails.

### 3.8 Why not an on-device language model, as a middle way

A small multilingual sentence-embedding model run in the browser could match text that the lexicon misses. Such models
are tens of MB or more, slow to load on a phone over mobile data, and weak in Hebrew compared with English. With the
wizard behind the parser, the gain is small. Not planned; the `Intent` interface leaves room for it, or for an LLM the
owner chooses to switch on later.

## 4. The photo route with no LLM

### 4.1 What a photo can give without a language model

| From the photo | How | Viable? |
| --- | --- | --- |
| The item's footprint, W × D in mm | The item lies on an **A4 sheet**, photographed from above. The sheet's four corners give a perspective correction (a homography) to a top view at known mm per pixel; the item is what is not white inside the sheet; its smallest bounding rectangle is W × D. Plain geometry, no model. | **Yes.** Accuracy to measure in PH0; expect a few mm. Shadows and a white item on white paper are the known failures (a hint: *put it on a dark-edged sheet, or draw its outline*). |
| The item's height | A second photo from the side, with the sheet's edge as the scale; or typed; or taken from the object's typical size once it is known. | Yes, with the second photo or a typed number. |
| What the item is | A small image model run on the phone (an object detector or classifier of the kind MediaPipe Tasks Vision runs in a mobile browser: a few MB, Apache 2.0, files served from our own site, no call to any API). Its labels (*cell phone, cup, bottle, scissors, book, remote, mouse, clock, toothbrush…*) map to the objects of §3.4. | **Yes, for common things.** It knows a fixed list of everyday objects; anything else is named by the user in the short description, which the route asks for anyway. |
| The structure of a box in the photo (*make me one like this*) | Needs a large vision-language model. | **No, without an LLM.** The route says so plainly and offers the three closest cards by the item's proportions and the description. |
| Reading a hand sketch | Same. | **No.** |

### 4.2 The steps

1. **Take or pick a photo** (`<input type="file" accept="image/*" capture="environment">`: works on iPhone and Android
   browsers, no app). The photo never leaves the phone.
2. **Find the sheet.** Downscale to about 640 px, threshold, find the largest four-cornered outline. Written in our own
   few hundred lines of TypeScript rather than OpenCV.js, whose WebAssembly is several MB. If it is not found, or the
   user does not agree, they drag the four corners themselves (PH7 ships this manual way first; PH8 adds finding it).
3. **Measure** the item as in §4.1 and show the outline drawn on the photo with its numbers, each one tappable.
4. **Name it** with the small model (PH9), or from the description.
5. **Merge** with the parsed description into one `Intent` (the photo's sizes are the item's, so they become an inside
   size plus clearance), and continue at step 2 of §2.

## 5. Building it

### 5.1 Where it lives

`src/phone/`: `PhoneApp.tsx` (lazy, like `GuidedApp`), `intent.ts`, `parse.ts`, `numbers.ts`, `lexicon.he.ts`,
`lexicon.en.ts`, `rank.ts`, `wizard.ts` (the steps from `resolve.ts`'s word states), `photo/` (`sheet.ts`,
`measure.ts`, `classify.ts`). Parser, ranker and measurement are pure TypeScript with unit tests, like `resolve.ts`.

### 5.2 Hebrew and right-to-left

The phone mode follows the app's language for its own text and accepts either language in the text box. Chips and
numbers use the existing i18n; mixed text (*קופסה 20x10*) needs `dir="auto"` on the input. The owner checks the Hebrew.

### 5.3 Speed on a phone

- The phone entry imports neither the editor, the sculpt code nor `manifold.wasm`.
- `registry` (700 KB) is needed to build designs; it is loaded while the user types.
- The three choices are SVG pictures; WebGL (`three` + `r3f`, about 1.2 MB) loads only when a choice is opened.
- The 3D view: `dpr` capped at 1.5, `frameloop="demand"`, rebuilt only when an answer changes.
- PH0 measures `generate` time on a mid-range Android phone; the ranker builds at most three designs per change.
- The image model (PH9) loads only on the photo route.

## 6. Milestones

| # | What | Done when |
| --- | --- | --- |
| **PH0** | **Spike, go / no-go.** Parser and ranker core on the 200-request corpus; A4 measurement on 20 photos; `generate` timing on a phone. | §3.7's bar is met; footprint error reported; owner decides. |
| PH1 | `Intent`, numbers and units, normaliser, Hebrew prefixes, phrases, typos, negation. | Unit tests on every rule. |
| PH2 | Lexicons (seeded from the catalogue, then by hand), objects table to about 60, the reachability test. | Every card reachable in both languages. |
| PH3 | Ranker: material filter, scores, words applied through the resolver, merged duplicates, change notes. | Corpus bar met in CI. |
| PH4 | Phone shell: tell us → material → three choices → wizard → done, RTL, chips, *None of these*. | Runs on an iPhone and an Android phone. |
| PH5 | Wizard steps from the resolver's word states, with the turnable 3D view. | Every word of every stable card reachable as a step. |
| PH6 | The end of the flow (§9, question 1). | — |
| PH7 | Photo route: capture, manual sheet corners, measure, outline with numbers. | Within the PH0 accuracy on the test photos. |
| PH8 | Finding the sheet's corners automatically. | Found on ≥ 80 % of the test photos; manual fallback always there. |
| PH9 | On-device image model, lazy and self-hosted; labels mapped to objects. | Names the test objects it knows; no network call to anyone else. |
| PH10 | Unknown-words loop, if the owner agrees (§9, question 4). | — |

PH1–PH3 can be built and tested with no phone UI at all. PH7–PH9 can run in parallel with PH4–PH5.

## 7. Risks

| Risk | What it does | Answer |
| --- | --- | --- |
| Users write things the lexicon has never seen | Fewer chips, weaker top three | The wizard still works; unknown words are shown; the lexicon grows from the corpus and, if allowed, the unknown-words loop. |
| Hebrew word forms | Missed matches | Forms are listed, not derived; prefix stripping only from a fixed set; the reachability test. |
| Units left out | A box ten times too big or small | Guess by size, show *(guessed)*, one tap to flip. |
| Photo measurement errors | A box that does not fit the item | Show the outline and numbers on the photo for checking; clearance from the material; the user can type over. |
| The phone is slow | A sluggish wizard | Lean entry, SVG first, WebGL late, PH0 measures it. |
| The photo route promises too much | Disappointment | Its first screen says what it does: *photograph the thing that goes inside, on an A4 sheet*. |

## 8. Fit with the other plans

- **Three levels (Guided · Quick build · Workshop):** the phone mode is a mode of its own, closest to Guided in
  spirit. Its result opens in Workshop on a computer like any design (§9, question 1).
- **The sentence builder:** the phone mode is the sentence asked one word at a time, with a parser that fills the words
  first. A later step could put the same text box above the sentence on the desktop welcome screen.
- **Standard library (L1–L13):** its entries are structures with words, so when built they join the ranker's set with
  no change here. Their *Use* filter (gift, shipping, retail, display, food…) is the same idea as `purpose`.
- **Welcome, three equal ways (fourth decided):** on a phone the phone mode replaces the welcome screen; on a computer
  nothing changes unless the owner wants it (§9, question 2).

## 9. Questions for the owner

1. **What does the user do at the end, on the phone?** a) download the cutting file (SVG / DXF / PDF) through the phone's
   share sheet; b) send it to their class (the existing submissions); c) send it to themselves and open it on a
   computer in Workshop (needs a small saved-designs store in the worker); d) a mix.
2. **How is it reached?** Automatically on a phone-sized screen, its own address (for example `/phone`), or both?
3. **The photo route's scope:** *photograph the thing that goes inside, on an A4 sheet* (recommended, viable without an
   LLM), rather than *photograph a box you want copied* (not viable without one). Agreed?
4. **May the app send words it did not understand to the backend**, anonymously and with nothing else from the request,
   to grow the lexicon? Students use the app, so off unless the owner says yes.
5. **Materials on the phone:** all of them, or the common ones (card, corrugated, 3 mm plywood) to keep the list short?
6. **Should a later LLM option exist at all**, switched off by default, behind the same `Intent`? Not needed for
   anything in this plan.
