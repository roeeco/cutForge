// The standard a design is (STANDARD_LIBRARY_PLAN.md L4): its trade code and name while its words are still that
// package (`styleOf` and the style's checked code on this board); after a hand edit took its settings away (Workshop's
// detach), the code it was based on, from what the design is recognised as (its record). Nothing is stored.
import type { Design } from '../model/types';
import type { MsgKey } from '../i18n';
import { styleById, styleCode, styleName, styleOf } from '../templates/styles';
import { recognise } from '../templates/catalogue';

export type StandardName = { code: string; name: MsgKey; holds: boolean };

export function standardOf(d: Pick<Design, 'template' | 'material'> & Partial<Design>): StandardName | null {
  const kind = d.material.kind;
  if (d.template) {
    const s = styleOf(d.template.id, d.template.params);
    const code = styleCode(s, kind);
    return code ? { code, name: styleName(s!), holds: true } : null;
  }
  if (!d.order?.length) return null;
  try {
    const r = recognise(d as Design);
    const s = r?.v.style ? styleById(r.v.style) : undefined;
    const code = styleCode(s, kind);
    return code ? { code, name: styleName(s!), holds: false } : null;
  } catch {
    return null;
  }
}

/** The code when it still holds (for the export's lines), else null. */
export const heldCode = (d: Design): string | null => {
  const s = standardOf(d);
  return s?.holds ? s.code : null;
};
