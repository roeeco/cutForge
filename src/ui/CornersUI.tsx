// A tray's rounded corners on its card (milestone 64, PACKAGING_PLAN.md §4.4):
// how they join the next wall, all at once, and where a plywood strip that
// runs all round is keyed shut.
import { CRASH_LOCK_OFFERED, tearBand } from '../model/cartons';
import { useStore, useT } from '../store/store';
import { setClosingCorner, setTrayCorners, setTrayCurveKind, setTrayEnds, setTrayHanger, setTrayTear } from '../model/ops';
import { NumField } from './NumField';
import { HANGER, TEAR } from '../model/cartonRules';
import { trayRing } from '../model/cartons';
import { closingCorner, curveKindOf, curveKinds, trayCorners, wingId, wingKinds } from '../model/wings';
import { matOf } from '../model/materials';
import { panelLabel } from '../model/names';
import { connKindKey } from './connLabel';
import type { ConnectionKind, Tray, TrayBottom, TrayTop } from '../model/types';
import { shown, useFeature } from '../easy/features';
import type { MsgKey } from '../i18n';

export function TrayCorners({ tray }: { tray: Tray }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const f = shown(useFeature('tray.corners'));
  const corners = trayCorners(d, tray);
  if (!f || !corners.length) return null;
  const wings = corners.map((k) => d.connections[wingId(k.a, k.b)]).filter(Boolean);
  const kinds = wingKinds(matOf(d, tray.baseId));
  const prefs = new Set(wings.map((c) => c.pref ?? c.kind));
  const value = prefs.size === 1 ? [...prefs][0] : '';
  const keyed = wings.filter((c) => c.kind === 'key').length;
  const close = matOf(d, tray.baseId).kind === 'plywood' && wings.every((c) => (c.pref ?? c.kind) === 'fold') ? closingCorner(d, tray, corners) : undefined;
  return (
    <div className="subsection" data-testid="tray-corners">
      <div className="field">
        <label htmlFor={`tc-${tray.id}`}>{t('corners.join', { n: corners.length })}</label>
        <select id={`tc-${tray.id}`} value={value} onChange={(e) => apply((x) => setTrayCorners(x, tray.id, e.target.value as ConnectionKind))} data-testid="tray-corners-kind">
          {!value && <option value="">{t('corners.mixed')}</option>}
          {kinds.map((k) => (
            <option key={k} value={k}>
              {t(connKindKey(d, { a: { panelId: tray.baseId, edge: '' }, wing: true }, k))}
            </option>
          ))}
        </select>
      </div>
      {curveKinds(matOf(d, tray.baseId)).length > 1 && (
        <div className="field">
          <label htmlFor={`tch-${tray.id}`}>{t('corners.holds')}</label>
          <select id={`tch-${tray.id}`} value={curveKindOf(d, tray)} onChange={(e) => apply((x) => setTrayCurveKind(x, tray.id, e.target.value as 'teeth' | 'tabslot' | 'none'))} data-testid="tray-corners-holds">
            {curveKinds(matOf(d, tray.baseId)).map((k) => (
              <option key={k} value={k}>
                {t(`corners.holds.${k}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      {close && (
        <div className="field">
          <label htmlFor={`tcl-${tray.id}`}>{t('corners.closeAt')}</label>
          <select id={`tcl-${tray.id}`} value={close.a} onChange={(e) => apply((x) => setClosingCorner(x, tray.id, e.target.value))} data-testid="tray-close-at">
            {corners.map((k) => (
              <option key={k.a} value={k.a}>
                {t('corners.between', { a: panelLabel(d, k.a, t), b: panelLabel(d, k.b, t) })}
              </option>
            ))}
          </select>
        </div>
      )}
      {keyed > (close ? 1 : 0) && <p className="note" data-testid="tray-strip-keys">{t('corners.sheetKeys', { n: keyed - (close ? 1 : 0) })}</p>}
    </div>
  );
}

/** Why an end's flaps are as deep as they are (the rule that sized them), or nothing for an open end. */
const ENDS_WHY: Partial<Record<TrayTop | TrayBottom, MsgKey>> = { tuck: 'carton.why.tuck', tuckBack: 'carton.why.tuck', seal: 'carton.why.seal', rsc: 'carton.why.rsc', overlap: 'carton.why.overlap', full: 'carton.why.full', snap: 'carton.why.snap' };
const endWhy = (e: TrayTop | TrayBottom | 'open' | undefined): MsgKey | undefined => (e && e !== 'open' ? ENDS_WHY[e] : undefined);

/** A tray as a carton (milestone 68): its base cut or open (a tube), how its top and an open bottom close. */
export function TrayEnds({ tray }: { tray: Tray }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const f = shown(useFeature('tray.ends'));
  const ring = trayRing(d, tray);
  const four = ring.length === 4;
  const card = matOf(d, tray.baseId).kind !== 'plywood';
  if (!f || !card) return null;
  return (
    <div className="subsection" data-testid="tray-ends">
      <div className="field">
        <label htmlFor={`tb-${tray.id}`}>{t('carton.base')}</label>
        <select id={`tb-${tray.id}`} value={tray.base ?? 'cut'} onChange={(e) => apply((x) => setTrayEnds(x, tray.id, { base: e.target.value as 'cut' | 'open' }))} data-testid="tray-base">
          <option value="cut">{t('carton.base.cut')}</option>
          <option value="open">{t('carton.base.open')}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={`tt-${tray.id}`}>{t('carton.top')}</label>
        <select id={`tt-${tray.id}`} value={tray.top ?? 'open'} onChange={(e) => apply((x) => setTrayEnds(x, tray.id, { top: e.target.value as 'open' | TrayTop }))} data-testid="tray-top">
          <option value="open">{t('carton.open')}</option>
          <option value="tuck">{t('carton.tuck')}</option>
          {four && <option value="seal">{t('carton.seal')}</option>}
          {four && <option value="rsc">{t('carton.rsc')}</option>}
          {four && <option value="overlap">{t('carton.overlap')}</option>}
          {four && <option value="full">{t('carton.full')}</option>}
        </select>
      </div>
      {/* the same choice as the Lid section's *Hinged* (6 December 2026: the two changed each other, unsaid) */}
      {tray.base !== 'open' && tray.top === 'tuck' && (
        <p className="note muted" data-testid="tray-top-is-lid">
          {t('carton.topIsLid')}
        </p>
      )}
      {tray.base === 'open' && (
        <div className="field">
          <label htmlFor={`tbo-${tray.id}`}>{t('carton.bottom')}</label>
          <select id={`tbo-${tray.id}`} value={tray.bottom ?? 'open'} onChange={(e) => apply((x) => setTrayEnds(x, tray.id, { bottom: e.target.value as 'open' | TrayBottom }))} data-testid="tray-bottom" disabled={!four}>
            <option value="open">{t('carton.open')}</option>
            <option value="snap">{t('carton.snap')}</option>
            <option value="tuck">{t('carton.tuck')}</option>
            <option value="tuckBack">{t('carton.tuckBack')}</option>
            <option value="seal">{t('carton.seal')}</option>
            <option value="rsc">{t('carton.rsc')}</option>
            <option value="overlap">{t('carton.overlap')}</option>
            <option value="full">{t('carton.full')}</option>
            {(CRASH_LOCK_OFFERED || tray.bottom === 'crash') && <option value="crash">{t('carton.crash')}</option>}
          </select>
        </div>
      )}
      {/* how the chosen ends' flaps are sized (PACXIO_PORT_PLAN.md §3 step 2: each rule with its reason on the card) */}
      {[...new Set([tray.top, tray.base === 'open' ? tray.bottom : undefined].map(endWhy).filter((k): k is MsgKey => !!k))].map((k) => (
        <p key={k} className="note" data-testid="tray-ends-why">
          {t(k)}
        </p>
      ))}
      {tray.top === 'tuck' && tray.base === 'open' && (
        <div className="field">
          <label htmlFor={`th-${tray.id}`}>{t('carton.hanger')}</label>
          <select id={`th-${tray.id}`} value={tray.hanger?.hole ?? 'off'} onChange={(e) => apply((x) => setTrayHanger(x, tray.id, { hole: e.target.value as 'off' | 'euro' | 'round' | 'none' }))} data-testid="tray-hanger">
            <option value="off">{t('carton.hanger.off')}</option>
            <option value="euro">{t('carton.hanger.euro')}</option>
            <option value="round">{t('carton.hanger.round')}</option>
            <option value="none">{t('carton.hanger.plain')}</option>
          </select>
        </div>
      )}
      {tray.top === 'tuck' && tray.base === 'open' && tray.hanger && (
        <NumField label={t('carton.hanger.h')} value={tray.hanger.h} unit={t('unit.mm')} min={HANGER.min} max={HANGER.max} onCommit={(v) => apply((x) => setTrayHanger(x, tray.id, { h: v }))} testId="tray-hanger-h" />
      )}
      {tray.top === 'tuck' && tray.base === 'open' && tray.hanger && <p className="note" data-testid="tray-hanger-note">{t('carton.hangerHelp')}</p>}
      {tray.base === 'open' && (
        <div className="field">
          <label htmlFor={`tt-${tray.id}`}>{t('carton.tear')}</label>
          <select id={`tt-${tray.id}`} value={tray.tear ? 'on' : 'off'} onChange={(e) => apply((x) => setTrayTear(x, tray.id, { on: e.target.value === 'on' }))} data-testid="tray-tear">
            <option value="off">{t('carton.tear.off')}</option>
            <option value="on">{t('carton.tear.on')}</option>
          </select>
        </div>
      )}
      {tray.base === 'open' && tray.tear && <TearFields tray={tray} />}
      {tray.base === 'open' && <p className="note">{t('carton.openHelp')}</p>}
      {(tray.bottom === 'snap' || tray.bottom === 'snapBack') && <p className="note" data-testid="tray-snap-note">{t('carton.snapHelp')}</p>}
    </div>
  );
}

/** A carton's tear strip (after pacxio): its width and where its centre is, or why there is no room for it. */
function TearFields({ tray }: { tray: Tray }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const band = tearBand(d, tray);
  return (
    <>
      <NumField label={t('carton.tear.w')} value={tray.tear?.w ?? TEAR.w} unit={t('unit.mm')} min={TEAR.min} max={TEAR.max} onCommit={(v) => apply((x) => setTrayTear(x, tray.id, { w: v }))} testId="tray-tear-w" />
      {band && <NumField label={t('carton.tear.y')} value={Math.round(((band.lo + band.hi) / 2) * 10) / 10} unit={t('unit.mm')} min={0} onCommit={(v) => apply((x) => setTrayTear(x, tray.id, { y: v }))} testId="tray-tear-y" />}
      <p className="note" data-testid="tray-tear-note">{t(band ? 'carton.tearHelp' : 'carton.tearNoFit')}</p>
    </>
  );
}
