// *Inside* (PHONE_SENTENCE_PLAN.md §2.4, milestone PS5): the spaces as the sentence says them (by count or by size,
// its own sheet with a top view), then Guided's hands-on spaces: tap a space on the stage and split it, slide a
// divider by its grip, take one away; *What goes inside*, each lot with *fits* or *needs n mm more* and *Make it fit*.
// The actions are Guided's own (`split`, `addLot`, `Lots`), so they do the same here as there.
import { useMemo } from 'react';
import { useStore, useT } from '../../store/store';
import type { Design } from '../../model/types';
import { fmtNum } from '../../i18n';
import { isDivider } from '../../model/dividers';
import { OBJECTS } from '../../easy/objects';
import { Icon } from '../../ui/icons';
import { canSplit, kindOf, removeDivider, spaces } from '../../guided/box';
import { guidedApply } from '../../guided/apply';
import { ObjectPic } from '../../guided/pictures';
import { addLot, Lots, split } from '../../guided/steps/Build';
import { shownNow } from '../../sentence/resolve';
import { usePhone } from '../state';
import { cardText, paramOf } from '../text';
import type { Words } from '../words';

export function InsideStep({ w, d }: { w: Words | null; d: Design }) {
  const t = useT();
  const kind = useMemo(() => kindOf(d), [d]);
  const ks = useMemo(() => (kind === 'box' ? spaces(d) : []), [d, kind]);
  const spaceSel = useStore((s) => s.guidedSpace);
  const sel = useStore((s) => s.selection);
  const space = spaceSel !== null && ks[spaceSel] ? spaceSel : null;
  const k = space !== null ? ks[space] : null;
  const divider = sel?.kind === 'panel' && isDivider(d.panels[sel.id]) ? sel.id : null;
  const by = w && paramOf(w.def, 'spacesBy');
  const byShown = !!w && !!by && shownNow(by, w.params, w.m);
  const r1 = (v: number) => fmtNum(Math.round(v * 10) / 10);
  const spacesText = () => {
    if (!w) return '';
    const v = String(w.params.spacesBy);
    if (v === 'none') return t('ph.spaces.none');
    const n = v === 'size' ? `${fmtNum(Number(w.params.sx))} × ${fmtNum(Number(w.params.sy))} ${t('unit.mm')}` : `${w.params.nx} × ${w.params.ny}`;
    return `${cardText(t, w.def, 'spacesBy', v)} · ${n}`;
  };
  return (
    <div className="ph-panel" data-testid="ph-step-inside">
      {byShown && (
        <button type="button" className="ph-row" onClick={() => usePhone.getState().set({ sheet: { kind: 'spaces' } })} data-testid="ph-row-spaces">
          <span className="txt">
            {t('ph.sheet.spaces')}
            <small dir="auto">{spacesText()}</small>
          </span>
          <span className="ph-fwd" aria-hidden>
            <Icon name="chevRight" />
          </span>
        </button>
      )}
      {kind === 'box' && (
        <>
          <h5>{t('ph.inside.spaces')}</h5>
          {k ? (
            <div className="ph-sub" data-testid="g-space">
              <p className="ph-hint">
                {t('g.space')}{' '}
                <bdi dir="ltr">{t('g.space.size', { w: r1(k.x1 - k.x0), d: r1(k.y1 - k.y0) })}</bdi>
              </p>
              <div className="ph-chips">
                {(['frontToBack', 'sideToSide'] as const).map((dir) => (
                  <button key={dir} type="button" className="ph-chip-btn" disabled={!canSplit(d, k, dir)} onClick={() => split(space, dir)} data-testid={`g-split-${dir}`}>
                    <Icon name="divider" />
                    {t(dir === 'sideToSide' ? 'g.split.sideToSide' : 'g.split.frontToBack')}
                  </button>
                ))}
              </div>
            </div>
          ) : divider ? (
            <div className="ph-sub" data-testid="g-divider">
              <p className="ph-hint">{t('ph.inside.divider')}</p>
              <button
                type="button"
                className="ph-chip-btn"
                onClick={() => {
                  guidedApply((x) => removeDivider(x as Design, divider));
                  useStore.getState().select(null);
                }}
                data-testid="g-divider-remove"
              >
                <Icon name="trash" /> {t('g.divider.remove')}
              </button>
            </div>
          ) : (
            <div className="ph-sub">
              <p className="ph-hint">{t('ph.inside.tap')}</p>
              <button type="button" className="ph-chip-btn" onClick={() => split(null)} data-testid="g-add-divider">
                <Icon name="divider" /> {t('g.add.divider')}
              </button>
            </div>
          )}
          <h5>{t('g.add.inside')}</h5>
          <p className="ph-hint">{t(space !== null ? 'g.inside.here' : 'g.inside.help')}</p>
          <div className="ph-objects" role="group" aria-label={t('g.add.inside')}>
            {OBJECTS.filter((o) => o.id !== 'custom').map((o) => (
              <button key={o.id} type="button" onClick={() => addLot(o.id, space)} data-testid={`g-obj-${o.id}`}>
                <ObjectPic id={o.id} />
                <span>{t(o.key)}</span>
              </button>
            ))}
          </div>
          <div className="ph-lots">
            <Lots d={d} space={null} />
          </div>
        </>
      )}
    </div>
  );
}
