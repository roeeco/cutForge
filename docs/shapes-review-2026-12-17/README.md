# Shape stage review, 2026-12-17 (S0)

**This is an agent walkthrough, not a class run.** A script (`walkthrough.cjs`) drove the app in a headless browser.
It built ten forms through the shape stage the way a student would: shape tiles, typed sizes, Esc, Ctrl+D and
Ctrl+G. Then it pressed one of the three Make buttons. It counted the clicks and key presses, recorded the hint line
and the design's problems, and took screenshots. No student took part and nothing was timed by hand. What it can
show is what the screen offers and where a form gets stuck. It cannot show what a student finds unclear or pleasing,
so the order below should be checked against a real class before S5.

Runs: English on a laptop (1440×900) and Hebrew on a tablet (iPad gen 7, landscape), card 0.5 mm, from *Start with
shapes*. Both runs gave the same results.

## The ten forms

| Form | Made as | Actions | What happened |
| --- | --- | --- | --- |
| House (box, roof, door hole) | boards | 24 | Asked to switch from card to plywood 3 mm; then 11 boards with the door cut |
| Rocket (cylinder, cone, fin) | fold | 23 | **Not done**: *Panels 3 and 19 run into each other … and 14 more problems* |
| Mug (two cylinders, hole, torus) | slices | 23 | The handle could not be made: a torus can only be stood on its side with the ring on the stage, and no field turns it. The torus stayed flat, and two slices were *not held by anything* |
| Lamp (base, stem, shade) | boards | 21 | Asked to switch to plywood; 31 boards |
| Chess pawn (cylinder, cone, ball) | slices | 18 | *A slot splits A2-1* |
| Name plate | boards | 9 | No text shape on the shape stage: the name can only be added in Workshop after Make |
| Dog (body, 4 legs, head) | slices | 32 | Made; the most actions of the ten |
| Table (top, 4 legs) | boards | 26 | Made, with a *To look at* list: *A face is too narrow to cut well*, *A corner of 270° cannot take a board joint* (×3), each with *Fold it instead · in Card 0.5 mm* |
| Snowman (three balls) | slices | 14 | The balls came out as ovals: typing a ball's width does not change its height or depth. Then *A slot splits …*, with the labels piled on each other |
| Box | fold | 8 | One piece, ready to cut |

Screenshots: `en-laptop-*.jpg` and `he-tablet-*.jpg` in this folder (*-shapes* before Make, *-made* after).

## What the screens show

1. **The outcome is chosen in two places.** The bottom bar has *Fold it · Build from boards · Slice it*. With
   nothing selected, the card shows the same three again as buttons, under the stale heading *Two ways to make it*.
   The card's help text (*fold it from card or build it from boards*) and the start screen's line say the same two;
   *Slice it* is missing from both. On the bar, the material that *Build from boards* switches to wraps onto its own
   line as *· in Plywood 3 mm*, with a stray leading dot.
2. **Problems name parts, not places.** The rocket's fold refusal names panel numbers the student has never seen.
   The table's list says *a corner of 270°* without lighting which corner, and offers *Fold it instead* for a table.
   On the slices, the problem labels pile up on small forms: three *A slot splits* labels over the snowman's head.
3. **Every form starts from an empty stage.** The forms took 8 to 32 actions; a dog, a table and a house each took
   more than 20, mostly typing sizes and positions. Nothing on the empty stage gives a form to start from.
4. **The material is invisible until Make.** The shapes are the same tan colour on any material. Four of the ten
   forms (all boards) stopped at a question to switch from card to plywood. The bar's small *· in Plywood 3 mm* is
   the only warning.
5. **Small things on the way**:
   - The hint for a selected shape says *press Combine with another shape on the card*. When the selection is the
     only shape (or a group of all of them), the card has no such button.
   - Selecting everything is Ctrl+A only. The hint does not mention it, and there is no button, which leaves a tablet
     without it. Clicking shapes one by one on the stage is unreliable: the view follows the selection (*Follow*),
     shapes move under the card and the bar, and in one run a click landed on the bar and made the model.
   - A ball's width changes its width alone (*Keep proportions* is off by default), so balls become ovals.
   - There are no angle fields: a shape turns only with the ring on the stage.
   - There is no text shape.
6. **What worked.** Every form that could be made was made with the three buttons, in both languages. The Hebrew
   screens mirror correctly, with ״ in מ״מ. The hole in the house was cut where it was placed. The made model is
   framed after Make once the camera has moved (2–4 s).

## The order this gives S1–S6

| Order | Item | Support from the run |
| --- | --- | --- |
| 1 | **S1. One place to choose the outcome**, with finding 1's copy and the stray dot. Also from finding 5: the hint that names a missing button, and a *Select all* button | Strong: seen on every form |
| 2 | **S6. Problems in plain words with the place lit** | Strong: rocket, table, snowman, pawn, mug |
| 3 | **S3. Starters** | Strong: 18–32 actions for the animals and furniture |
| 4 | **S4. Materials on the shapes** | Medium: the card-to-plywood question on 4 of 10 forms |
| 5 | **S5. The made model as a moment** | Weak: the run cannot judge it. Kept last and small: the steps view played once |
| — | **S2. A ghost on hover**: dropped as its own step | The card already shows a picture of each way. S1 lights that picture when the pointer is on a bar button, which covers what S2 was for without a 3D ghost |

Not on the list, found by the run: a ball that keeps its proportions, angle fields, and a text shape. The first two
are small and go with S1. The text shape needs its own plan.
