// A lid's closure on its card (milestone 67, PACKAGING_PLAN.md §7): shown
// while it seals its box. Its style (only the material's), the lip's length,
// a thumb notch and dust flaps, and what each edge does.
import { useStore, useT } from '../store/store';
import { NumField } from './NumField';
import { closureId, closureOf, closureStyleOf, closureStyles, lipLength, sealOf, sealRolled, styleFits } from '../model/closures';
import { mailerTuck, rollCover } from '../model/cartonRules';
import { BETWEEN_ROLLS } from '../model/foldover';
import { matOf } from '../model/materials';
import { setClosure } from '../model/ops';
import { panelLabel } from '../model/names';
import type { ClosureStyle } from '../model/types';
import { shown, useFeature } from '../easy/features';
import { PictureChoice, type PicName } from './Pictures';
import { v3cross } from '../geom/v3';

export function ClosureSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  // the lip, dust flaps and thumb notch are the app's in Quick build; the style stays (PACKAGING_PLAN.md decision 8)
  const adv = shown(useFeature('lid.advanced'));
  const seal = d.connections[closureId(panelId)] ? sealOf(d, panelId) : null;
  if (!seal) return null;
  const cl = closureOf(d, panelId);
  const rolled = sealRolled(d, seal);
  // the styles its material offers there that fit (a front lock, a tear-off seal: pacxio's checks), and the one it has
  const style = closureStyleOf(d, seal, cl);
  const styles = closureStyles(matOf(d, panelId).kind, rolled).filter((s) => s === style || styleFits(d, seal, s));
  const between = rolled && BETWEEN_ROLLS.includes(style);
  const lipped = style !== 'rest' && style !== 'lock' && style !== 'tear';
  const flapped = style === 'tuck' || style === 'tuckLock' || style === 'tab' || style === 'roll' || style === 'lock' || style === 'tear';
  const thumbed = style !== 'lock' && style !== 'tear';
  const L = d.panels[panelId];
  const frontH = d.panels[seal.front]?.h;
  const tL = matOf(d, panelId).thickness;
  // a roll-end cover's tuck is as deep as the front (pacxio's fefco_0427); a mailer's inner tuck its own (mailer_tuck)
  const lip = style === 'roll' && frontH ? rollCover(frontH, tL, L.h, cl.lip).tuck : between && frontH ? (cl.lip ?? mailerTuck(frontH - tL).tuck) : lipLength(cl, seal.lipOn ? L.w : L.h, frontH);
  // its closing edge (DIELINE_DNA_PLAN.md D4 item 2): the far edge, or a side with a wall under it, named by that wall
  const edges = lipped && seal.lipSides?.length ? (['e2', ...seal.lipSides] as const) : [];
  const into = (e: 'e2' | 'e1' | 'e3') =>
    e === (seal.lipOn ?? 'e2') ? seal.front : !seal.lipOn ? seal.sides.find((x) => x.under === e)?.panelId : e === 'e2' ? seal.sides[0]?.panelId : seal.rests?.[0];
  // seen from above and in front, the hinge at the back: the lid's e1 side is on the right when its frame turns down
  const right = v3cross(L.frame.u, L.frame.v)[1] < 0 ? 'e1' : 'e3';
  const pic = (e: 'e2' | 'e1' | 'e3'): PicName => (e === 'e2' ? 'lipFar' : e === right ? 'lipRight' : 'lipLeft');
  return (
    <div className="subsection closure" data-testid="closure-section">
      <h4>{t('closure.title')}</h4>
      <p className="note" data-testid="closure-seals">
        {t('closure.seals', { front: panelLabel(d, seal.front, t) })}
      </p>
      {styles.length > 1 && (
        <div className="field">
          <label htmlFor={`cs-${panelId}`}>{t('closure.style')}</label>
          <select id={`cs-${panelId}`} value={style} onChange={(e) => apply((x) => setClosure(x, panelId, { style: e.target.value as ClosureStyle }))} data-testid="closure-style">
            {styles.map((s) => (
              <option key={s} value={s}>
                {t(`closure.${s}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="note">{t(between && style === 'tuck' ? 'closure.tuckRolled.help' : `closure.${style}.help`)}</p>
      {adv && edges.length > 1 && (
        <PictureChoice
          label={t('closure.lipOn')}
          value={seal.lipOn ?? 'e2'}
          options={edges.map((e) => {
            const w = into(e);
            return { value: e, label: w ? t('closure.lipOn.into', { wall: panelLabel(d, w, t) }) : t(e === right ? 'closure.lipOn.right' : 'closure.lipOn.left'), pic: pic(e), testId: `closure-lipon-${e}` };
          })}
          onChange={(e) => apply((x) => setClosure(x, panelId, { lipOn: e }))}
          testId="closure-lipon"
        >
          <p className="note">{t('closure.lipOn.help')}</p>
        </PictureChoice>
      )}
      {adv && lipped && style !== 'glued' && (
        <NumField label={t('closure.lip')} value={lip} unit={t('unit.mm')} min={6} max={style === 'roll' ? 300 : 60} onCommit={(v) => apply((x) => setClosure(x, panelId, { lip: v }))} testId="closure-lip" />
      )}
      {adv && flapped && (
        <label className="check">
          <input type="checkbox" checked={cl.dust !== false} onChange={(e) => apply((x) => setClosure(x, panelId, { dust: e.target.checked }))} data-testid="closure-dust" /> {t('closure.dust', { n: seal.sides.length })}
        </label>
      )}
      {adv && flapped && thumbed && (
        <label className="check">
          <input type="checkbox" checked={!!cl.thumb} onChange={(e) => apply((x) => setClosure(x, panelId, { thumb: e.target.checked }))} data-testid="closure-thumb" /> {t('closure.thumb')}
        </label>
      )}
    </div>
  );
}
