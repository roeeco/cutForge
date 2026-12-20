// A placed panel's card (milestone 29): what it is on (*On panel 3, inner
// face*), Flat or Standing, Flip side for a standing one (milestone 42), and
// Construction for any panel's net.
import { useState } from 'react';
import { Section } from './Section';
import { refusedOn, useStore, useT, whenKept } from '../store/store';
import { NumField, Segmented } from './NumField';
import { dividerCrossing, flipPlacedSide, normDeg, rotatePlaced, setAllJoints, setConstruction, setDividerOffset, setPlacedPose, setPlacedTurn, solve, type JointChange } from '../model/ops';
import { TURN_MAX } from '../model/turn';
import { groupKinds, groupMix, groupShown } from '../model/jointDefaults';
import { shown as featureShown, useFeature } from '../easy/features';
import { jointResultText } from './jointNote';
import type { ConnectionKind } from '../model/types';
import { dividerEnds, dividerRow, rowGaps, stepDividerEnd } from '../model/dividers';
import { duplicateDivider, rowCompartments, rowMaxCompartments, setRowCompartments } from '../easy/dividerTools';
import { Icon } from './icons';
import { faceOut, isConstruction } from '../model/place';
import { panelLabel } from '../model/names';
import type { Design, MsgKeyLike } from './placedTypes';

/** Where a placed panel sits, for its card's kicker; null for other panels. */
export function placedWhere(d: Design, id: string, t: (k: MsgKeyLike, v?: Record<string, string | number>) => string): string | null {
  const pl = d.panels[id]?.place;
  if (!pl) return null;
  if (pl.host === null) return t('place.onFloor');
  const H = d.panels[pl.host];
  if (!H) return null;
  const out = faceOut(H.frame, pl.face);
  const face = Math.abs(out[1]) > 0.9 ? (out[1] > 0 ? 'place.face.top' : 'place.face.under') : pl.face === 1 ? 'place.face.inner' : 'place.face.outer';
  return t('place.on', { panel: panelLabel(d, pl.host, t as never), face: t(face as MsgKeyLike) });
}

export function PlacedSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const p = d.panels[panelId];
  if (!p) return null;
  const guide = isConstruction(d, panelId);
  return (
    <div className="subsection placed" data-testid="placed-section">
      {p.place && !p.divider && (
        <Segmented
          label={t('place.pose')}
          value={p.place.pose}
          options={[
            { value: 'flat', label: t('ghost.flat'), testId: 'place-pose-flat' },
            { value: 'standing', label: t('ghost.standing'), testId: 'place-pose-standing' },
          ]}
          onChange={(v) => apply((x) => setPlacedPose(x, panelId, v as 'flat' | 'standing'))}
        />
      )}
      {p.place?.pose === 'standing' && (
        // which side of its line the material is on
        <button className="btn-flip" onClick={() => apply((x) => flipPlacedSide(x, panelId))} title={t('ghost.flip')} data-testid="placed-flip">
          <Icon name="flip" size={16} /> {t('placed.flip')}
        </button>
      )}
      <label className="check" title={t('insp.constructionNote')}>
        <input type="checkbox" checked={guide} onChange={(e) => apply((x) => setConstruction(x, panelId, e.target.checked))} data-testid="panel-construction" />
        {t('insp.construction')}
      </label>
      {guide && <p className="note" data-testid="construction-note">{t('insp.constructionNote')}</p>}
    </div>
  );
}

/**
 * A placed board's turns off its host (the owner, 5 December 2026: "rotate added boards and dividers in all axes"):
 * its tilt about its own line (the red ring) and its side tilt, one end lifted (the blue ring).
 */
export function TurnFields({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pl = d.panels[panelId]?.place;
  if (!pl) return null;
  const deg = t('unit.deg');
  return (
    <>
      <NumField label={t('insp.tilt')} value={pl.tilt ?? 0} unit={deg} min={-TURN_MAX} max={TURN_MAX} onCommit={(v) => apply((x) => void setPlacedTurn(x, panelId, { tilt: v }))} testId="panel-tilt" />
      <NumField label={t('insp.roll')} value={pl.roll ?? 0} unit={deg} min={-TURN_MAX} max={TURN_MAX} onCommit={(v) => apply((x) => void setPlacedTurn(x, panelId, { roll: v }))} testId="panel-roll" />
      {!!(pl.tilt || pl.roll) && (
        <p className="note" data-testid="turn-help">
          {t(pl.pose === 'standing' ? 'insp.turnHelpStanding' : 'insp.turnHelpFlat')}
        </p>
      )}
    </>
  );
}

/**
 * A divider's card section (milestone 44): the clear size behind it (typed,
 * it moves the divider along its normal), its angle, and what each end
 * meets, with ‹ › to stop a board sooner or reach one further.
 */
export function DividerSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const fJoints = featureShown(useFeature('settings.joints'));
  const p = d.panels[panelId];
  const row = dividerRow(d, panelId);
  const ends = dividerEnds(d, panelId);
  const [noRoomFor, setNoRoomFor] = useState<Design | null>(null);
  if (!p?.divider || !row) return null;
  const noRoom = noRoomFor === d;
  const nRow = rowCompartments(d, panelId), maxRow = rowMaxCompartments(d, panelId);
  const [behind, ahead] = rowGaps(row);
  const totalGap = Math.max(1, behind + ahead);
  const gapFrac = Math.min(0.92, Math.max(0.08, behind / totalGap));
  const mm = t('unit.mm');
  // shown 0–180°: a line has no sense
  const shown = Math.round(((((p.divider.rot % 180) + 180) % 180) * 10)) / 10;
  const tilt = p.place?.tilt ?? 0;
  const hasMoreNonDefault = Math.abs(tilt) > 0.05 || (shown > 0.05 && Math.abs(shown - 90) > 0.05);
  const moreSummary = hasMoreNonDefault ? `${shown}°${tilt ? ` · ${tilt}°` : ''}` : undefined;
  const name = (id: string | null, band?: boolean) => (id ? t(band ? 'div.end.band' : 'div.end.board', { name: panelLabel(d, id, t as never) }) : t('div.end.edge'));
  return (
    <div className="subsection divider" data-testid="divider-section">
      <h4>{t('div.card.title')}</h4>
      <div className="div-pos-row">
        <svg className="div-gap-diagram" viewBox="0 0 48 32" width={48} height={32} aria-hidden>
          <rect x={2} y={2} width={44} height={28} rx={2} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.5} />
          <rect x={3} y={3} width={Math.max(2, gapFrac * 42)} height={26} fill="var(--accent-bright)" fillOpacity={0.2} />
          <line x1={3 + gapFrac * 42} y1={2} x2={3 + gapFrac * 42} y2={30} stroke="var(--accent-bright)" strokeWidth={2.5} />
        </svg>
        <div className="div-pos-field">
          <NumField label={t('div.position')} value={behind} unit={mm} min={0.5} onCommit={(v) => apply((x) => setDividerOffset(x, panelId, row.pos - behind + v))} testId="div-behind" />
        </div>
      </div>
      {/* the owner, 5 December 2026: what a divider can do that a board cannot */}
      <div className="field div-row" data-testid="div-row">
        <span className="label">{t('div.row')}</span>
        <span className="stepper-row">
          <button disabled={nRow <= 2} onClick={() => apply((x) => void setRowCompartments(x, panelId, nRow - 1))} title={t('div.rowLess')} aria-label={t('div.rowLess')} data-testid="div-row-less">
            −
          </button>
          <span className="num" data-testid="div-row-n">
            {nRow}
          </span>
          <button disabled={nRow >= maxRow} onClick={() => apply((x) => void setRowCompartments(x, panelId, nRow + 1))} title={t('div.rowMore')} aria-label={t('div.rowMore')} data-testid="div-row-more">
            +
          </button>
        </span>
      </div>
      {!p.place?.tilt && dividerCrossing(d, panelId) && (
        <p className="note" data-testid="div-tilt-crossing">
          {t('div.leanCrossing')}
        </p>
      )}
      {noRoom && (
        <p className="note warn-text" data-testid="div-repeat-no">
          {t('div.repeatNo')}
        </p>
      )}
      {ends?.some((e) => !e.board) &&
        Object.values(d.connections).some((c) => c.grown && c.a.panelId === p.place?.host && c.dir === 'up' && Math.abs(c.angle - 90) > 1e-6 && !d.panels[c.b.panelId]?.divider) && (
          <p className="note warn" data-testid="div-slanted">
            {t('div.slanted')}
          </p>
        )}
      <Section id="workshop.divider.more" title={t('base.settings')} summary={moreSummary} testId="divider-more-section" headTestId="divider-more-head">
        <NumField
          label={t('div.angle')}
          value={shown}
          unit={t('unit.deg')}
          min={-360}
          max={360}
          onCommit={(v) => apply((x) => rotatePlaced(x, panelId, normDeg(v - shown)))}
          testId="div-angle"
        />
        <NumField label={t('div.lean')} value={tilt} unit={t('unit.deg')} min={-TURN_MAX} max={TURN_MAX} disabled={!tilt && dividerCrossing(d, panelId)} onCommit={(v) => apply((x) => void setPlacedTurn(x, panelId, { tilt: v }))} testId="div-tilt" />
        <div className="field">
          <button
            className="pill"
            title={t('div.repeatHelp')}
            onClick={() => {
              let id: string | null = null;
              apply((x) => void (id = duplicateDivider(x, panelId)));
              setNoRoomFor(id ? null : useStore.getState().design);
              if (id) useStore.getState().select({ kind: 'panel', id });
            }}
            data-testid="div-repeat"
          >
            {t('div.repeat')}
          </button>
        </div>
        {ends && (
          <div className="div-ends" data-testid="div-ends">
            <span className="label">{t('div.ends')}</span>
            {ends.map((e, k) => (
              <div className="div-end" key={k} data-testid={`div-end-${k}`}>
                <button className="ghost icon-btn" disabled={!e.less} onClick={() => apply((x) => (stepDividerEnd(x, panelId, k as 0 | 1, -1), solve(x)))} title={t('div.end.less')} aria-label={t('div.end.less')} data-testid={`div-end-${k}-less`}>
                  ‹
                </button>
                <span dir="auto" data-testid={`div-end-${k}-name`}>
                  {t('div.end', { n: k + 1 })}: {name(e.board, e.band)}
                </span>
                <button className="ghost icon-btn" disabled={!e.more} onClick={() => apply((x) => (stepDividerEnd(x, panelId, k as 0 | 1, 1), solve(x)))} title={t('div.end.more')} aria-label={t('div.end.more')} data-testid={`div-end-${k}-more`}>
                  ›
                </button>
              </div>
            ))}
          </div>
        )}
        {fJoints && <DividerJoints />}
        <p className="note">{t('div.note')}</p>
        <p className="note" data-testid="div-keys">
          {t('div.keys')}
        </p>
      </Section>
    </div>
  );
}

/**
 * *Joints of every divider* (the owner, 5 December 2026: "all divisions attached with a glue flap, without redefining
 * each division's joint"): the settings card's *Dividers* list, on the card a divider is chosen with. Every divider's
 * joints take the kind where they can, and new dividers take it too; the walls keep theirs.
 */
function DividerJoints() {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const [result, setResult] = useState<({ design: unknown } & JointChange) | null>(null);
  const kinds = groupKinds(d, 'divider');
  const cur = groupShown(d, 'divider');
  if (kinds.length < 2 && cur !== undefined) return null;
  const short_ = (k: ConnectionKind) => t(`conn.short.${k}` as 'conn.short.fold');
  const choose = (kind: ConnectionKind) => {
    let r: JointChange = { changed: 0, kept: 0, held: 0, dividers: 0, other: 0 };
    const before = useStore.getState().design;
    apply((x) => void (r = setAllJoints(x, 'divider', kind)));
    // the note belongs to the design as it now is: any later edit clears it
    const report = () => setResult({ design: useStore.getState().design, ...r });
    if (refusedOn(before)) return setResult(null), whenKept(before, report);
    report();
  };
  return (
    <>
      <div className="field" title={t('div.jointsHelp')}>
        <label htmlFor="div-joints">{t('div.joints')}</label>
        <select id="div-joints" value={cur ?? ''} onChange={(e) => e.target.value && choose(e.target.value as ConnectionKind)} data-testid="div-joints" data-mixed={cur === undefined || undefined}>
          {cur === undefined && (
            <option value="" disabled>
              {t('settings.mixed', { mix: groupMix(d, 'divider').map((x) => `${x.n} ${short_(x.kind)}`).join(', ') })}
            </option>
          )}
          {kinds.map((k) => (
            <option key={k} value={k}>
              {t(`conn.${k}` as 'conn.fold')}
            </option>
          ))}
        </select>
      </div>
      {result && result.design === d && (
        <p className="note" data-testid="div-joints-result" data-changed={result.changed} data-kept={result.kept} data-held={result.held}>
          {jointResultText(t, result)}
        </p>
      )}
    </>
  );
}
