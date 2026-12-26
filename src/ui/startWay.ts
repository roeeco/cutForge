// The ways in from the welcome screen (ONE_FRAME_PLAN.md U11): describe it (the sentence, or a mission from it), start
// blank, or build from shapes. Each lands on the same first step: the Shape step in 3D, the Select tool on, nothing
// selected and nothing left half-made from the design before. Each then shows one labelled first action: *Draw your
// first board* on an empty stage, *Add your first shape* on an empty workbench, or the made box with its sizes open on
// the card.
import { boxesFirst, useStore } from '../store/store';
import { boxesIn } from '../easy/wholeBox';
import { generate, templateById } from '../templates/registry';
import { createDesign, setMaterial } from '../model/ops';
import { createWaffleDesign, isSculpture } from '../sculpt/ops';
import { startShapesMission } from '../sculpt/missionDefs';
import { missionById, startMission } from '../easy/missions';
import type { MaterialProfile } from '../model/types';
import type { SentenceValue } from '../sentence/model';

/** `what`: '' (blank), 'shapes', 'shapes-mission:<id>', 'sentence' or 'mission:<id>'. */
export function startWay(what: string, mat: MaterialProfile, sentence: Pick<SentenceValue, 'id' | 'params'>) {
  const s = useStore.getState();
  const sm = what.startsWith('shapes-mission:') ? what.slice(15) : undefined;
  const ms = what.startsWith('mission:') ? missionById(what.slice(8)) : undefined;
  const tp = what === 'sentence' ? templateById(sentence.id) : null;
  if (sm) s.replaceDesign(startShapesMission(sm, mat), false);
  else if (what === 'shapes') s.replaceDesign(createWaffleDesign(mat), false);
  else if (ms) s.replaceDesign(startMission(ms, mat), false);
  else if (tp) s.replaceDesign(generate(tp, mat, sentence.params), false);
  else if (s.design.order.length || isSculpture(s.design)) {
    // a design is open: a new blank one beside it (the open one is saved). A sculpture has no boards before Make,
    // and Start blank is a box of boards, never the shapes workbench it was opened from
    // (the logo and *Designs* open this screen over the design)
    s.replaceDesign(createDesign(mat), false);
  } else {
    s.apply((d) => setMaterial(d, mat));
    useStore.setState({ past: [], future: [], needsMaterial: false });
  }
  // every way in opens the 3D stage on the Shape step with the Select tool and nothing left half-made, from whichever
  // view and tool were in use (the Workshop brief, 5 December 2026; ONE_FRAME_PLAN.md U1 T1 for the shapes, U11 for all)
  useStore.getState().enterBlank();
  // the described box's first action is its sizes, on the card (they fold away again once folded by hand)
  if (tp || ms) useStore.setState({ sizesFirst: true });
  // Workshop: a mission's box is selected, its essentials on its card (CASCADING_WORKSHOP_PLAN.md §4). A described box
  // opens on its own settings instead: changing it by hand on the box's card would give them up
  if (ms) {
    const now = useStore.getState(), box = boxesFirst(now) ? boxesIn(now.design)[0] : undefined;
    if (box) now.select({ kind: 'panel', id: box });
  }
}
