// A Make never changes the material without saying so (ONE_FRAME_PLAN.md §3 decision 10, U1 T3): a Make button the
// design's material cannot make names the board it switches to, and its press asks first.
import { useStore } from '../store/store';
import { translate, type Lang } from '../i18n';
import { MATERIALS } from '../model/materials';
import type { MaterialProfile } from '../model/types';
import { askConfirm } from '../ui/AppDialog';
import { materialFor } from './can';

/** A material's name as the top bar and the Make card name it. */
export function materialName(lang: Lang, m: Pick<MaterialProfile, 'id' | 'thickness'>): string {
  const b = MATERIALS.find((x) => x.id === m.id);
  return b ? translate(lang, b.nameKey as 'mat.ply3') : translate(lang, 'mat.customNamed', { mm: m.thickness });
}

/** What a Make button adds to its label when the design's material cannot make it (*· in Plywood 3 mm*), or ''. */
export function switchLabel(lang: Lang, as: 'fold' | 'boards', m: Pick<MaterialProfile, 'kind' | 'thickness'>): string {
  const to = materialFor(as, m);
  return to ? ` · ${translate(lang, 'make.inMaterial', { mat: materialName(lang, to) })}` : '';
}

/** Before a Make the design's material cannot make: ask to switch, naming both boards. Resolves true to go on. */
export async function okToSwitch(as: 'fold' | 'boards'): Promise<boolean> {
  const st = useStore.getState();
  const to = materialFor(as, st.design.material);
  if (!to) return true;
  const lang = st.lang;
  const vars = { from: materialName(lang, st.design.material), to: materialName(lang, to) };
  return askConfirm(translate(lang, as === 'fold' ? 'make.switchFold' : 'make.switchBoards', vars), translate(lang, 'make.switchGo', vars));
}
