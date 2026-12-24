// The design's own facts, first on the card when nothing is selected (ONE_FRAME_PLAN.md U7): what it is, its size,
// how many pieces it cuts into and how many sheets they take. Read only; each fact is changed where it is set (the
// template's sizes, the box's card, the Cut step).
import { useDeferredValue, useMemo } from 'react';
import type { Design } from '../model/types';
import { pieceCopies } from '../model/pack';
import { sheetUse } from '../easy/sheet';
import type { Laid } from '../model/layout';
import { useLayout } from './useLayout';
import { boxSize } from '../model/boxSize';
import { sizedBox } from '../model/sizes';
import { templateById } from '../templates/registry';
import { isAlias, styleName, styleOf } from '../templates/styles';
import { isSculpture } from '../sculpt/ops';
import { fmtNum } from '../i18n';
import { useStore, useT } from '../store/store';
import { cutDesign } from '../templates/optimise';

type Translate = ReturnType<typeof useT>;

export type Facts = { what: string; size: string | null; pieces: number; sheets: number; pct: number };

/** The facts of a design with something to cut; null before it has a piece. */
/** `laid`: the layout of what is cut. */
export function designFacts(t: Translate, d: Design, laid?: Laid): Facts | null {
  if (!d.order.length) return null;
  // what it cuts into: the dieline that is cut (*Optimise*); what it is and its size are the design's
  const cut = cutDesign(d);
  const copies = pieceCopies(cut);
  if (!copies.length) return null;
  const tpl = d.template && templateById(d.template.id);
  // a named kind says its name (a crate was *A box*), as its Template section does
  const style = tpl ? styleOf(tpl.id, d.template!.params) : null;
  const named = style && !isAlias(style) ? t(styleName(style)) : tpl ? t(tpl.name) : null;
  const what = named ? named.charAt(0).toUpperCase() + named.slice(1) : isSculpture(d) ? t('facts.shapes') : t('facts.own');
  const box = sizedBox(d);
  // in the design's own intent (inside, outside or middle), as its sizes are typed beside it
  const s = box ? boxSize(d, box) : null;
  const size = s ? `${[s.w, s.d, s.h].map((v) => fmtNum(v, 1)).join(' × ')} ${t('unit.mm')}` : null;
  const use = sheetUse(cut, laid);
  return { what, size, pieces: copies.length, sheets: use.sheets, pct: use.pct };
}

export function DesignFacts() {
  const t = useT();
  // the pieces are packed to count the sheets: on a settled design, not on every frame of a drag
  const d = useDeferredValue(useStore((s) => s.design));
  const laid = useLayout(cutDesign(d));
  const f = useMemo(() => designFacts(t, d, laid), [t, d, laid]);
  if (!f) return null;
  // two short lines: what it is and its size, then what it cuts into (each label is the line's tooltip)
  return (
    <div className="design-facts" data-testid="design-facts" data-pieces={f.pieces} data-sheets={f.sheets}>
      <p className="facts-what">
        <span dir="auto" title={t('facts.what')} data-testid="facts-what">
          {f.what}
        </span>
        {f.size && (
          <span className="facts-size" title={t('facts.size')} data-testid="facts-size">
            {f.size}
          </span>
        )}
      </p>
      <p className="facts-cut" title={t('facts.pieces')} data-testid="facts-pieces">
        {t('facts.cut', { n: f.pieces, s: f.sheets, pct: f.pct })}
      </p>
    </div>
  );
}
