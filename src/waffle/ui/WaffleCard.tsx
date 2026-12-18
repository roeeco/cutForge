// Stage 2's card (WAFFLE_MODE.md §6.1): both families' spacing, the turn,
// the clearance, + Slice, equal spacing, the selected slice, and what was left out.
import { useStore, useT } from '../../store/store';
import type { Design, WaffleFamily } from '../../model/types';
import { NumField, Segmented, Stepper } from '../../ui/NumField';
import { Section } from '../../ui/Section';
import { Pic } from '../../ui/Pictures';
import { Icon } from '../../ui/icons';
import { fmtNum, type MsgKey } from '../../i18n';
import { LETTER, type Fam } from '../derive';
import { addSlice, deleteSlice, ensureSpec, equalSpacing, moveSlice, ROLL_MAX, setAngle, setClearance, setPartnerLines, setRatio, setSliceAngles, setSpacing, setTurn, setWindows, TILT_MAX } from '../ops';
import { waffleParts } from '../pieces';
import type { WaffleWindows } from '../../model/types';
import { baseModel, useWaffle } from './model';
import { WaffleChecks } from './WaffleChecks';
import { PlateFields } from './PlateFields';

const st = () => useStore.getState();
/** An edit with the model of the design it applies to. */
function edit(fn: (d: Design, m: NonNullable<ReturnType<typeof baseModel>>) => void) {
  const m = baseModel();
  if (m) st().apply((d) => fn(d as Design, m));
}

function FamilyFields({ fam }: { fam: Fam }) {
  const t = useT();
  const { model } = useWaffle();
  if (!model) return null;
  const sp = model.spec[fam].spacing;
  const n = model.slices.filter((s) => s.fam === fam).length;
  const byHand = !!model.spec[fam].slices;
  const set = (spacing: WaffleFamily['spacing']) => edit((d, m) => setSpacing(d, m, fam, spacing));
  const summary = byHand ? t('waffle.byHand') : sp.by === 'count' ? t('waffle.count') : `${fmtNum(sp.mm, 0)} ${t('unit.mm')}`;
  return (
    <Section id={`waffle.family.${fam}`} icon="layers" title={t('waffle.family', { f: LETTER[fam] })} count={n} summary={summary} testId={`family-${fam}`}>
      <Segmented
        label={t('waffle.spacing')}
        value={sp.by}
        options={[
          { value: 'count', label: t('waffle.count'), testId: `family-${fam}-count` },
          { value: 'gap', label: t('waffle.gap'), testId: `family-${fam}-gap` },
        ]}
        onChange={(v) => set(v === 'count' ? { by: 'count', n } : { by: 'gap', mm: Math.round((model.ext[fam][1] - model.ext[fam][0]) / Math.max(1, n)) })}
      />
      {sp.by === 'count' ? (
        <Stepper label={t('waffle.slices')} value={byHand ? n : sp.n} min={1} max={30} onCommit={(v) => set({ by: 'count', n: v })} testId={`family-${fam}-n`} />
      ) : (
        <NumField label={t('waffle.gapMm')} value={sp.mm} unit={t('unit.mm')} min={model.t + 2} onCommit={(v) => set({ by: 'gap', mm: Math.max(model.t + 2, v) })} testId={`family-${fam}-mm`} />
      )}
      <button className="inline-btn" onClick={() => edit((d, m) => void addSlice(d, m, fam))} data-testid={`add-slice-${fam}`}>
        <Icon name="plus" /> {t('waffle.addSlice', { f: LETTER[fam] })}
      </button>
    </Section>
  );
}

function SliceFields() {
  const t = useT();
  const sel = useStore((s) => s.selection);
  const { model } = useWaffle();
  if (!model || sel?.kind !== 'slice') return null;
  const sl = model.slices.find((s) => s.fam === sel.family && s.id === sel.id);
  if (!sl) return null;
  return (
    <div className="subsection" data-testid="slice-card">
      <div className="card-head">
        <h3>{t('waffle.slice', { label: sl.label })}</h3>
        <button className="ghost icon-btn danger" onClick={() => (edit((d, m) => deleteSlice(d, m, sl.fam, sl.id)), st().select(null))} aria-label={t('insp.delete')} title={t('insp.delete')} data-testid="slice-delete">
          <Icon name="trash" />
        </button>
      </div>
      <NumField label={t('waffle.position')} value={sl.at} unit={t('unit.mm')} onCommit={(v) => edit((d, m) => moveSlice(d, m, sl.fam, sl.id, v))} testId="slice-at" />
      <NumField label={t('waffle.tilt')} value={sl.tilt} unit="°" decimals={1} min={-TILT_MAX} max={TILT_MAX} onCommit={(v) => edit((d, m) => setSliceAngles(d, m, sl.fam, sl.id, { tilt: v }))} testId="slice-tilt-field" />
      <NumField label={t('waffle.roll')} value={sl.roll} unit="°" decimals={1} min={-ROLL_MAX} max={ROLL_MAX} onCommit={(v) => edit((d, m) => setSliceAngles(d, m, sl.fam, sl.id, { roll: v }))} testId="slice-roll-field" />
      {(sl.tilt !== 0 || sl.roll !== 0) && (
        <button className="link" onClick={() => edit((d, m) => setSliceAngles(d, m, sl.fam, sl.id, { tilt: 0, roll: 0 }))} data-testid="slice-straighten">
          {t('waffle.straighten')}
        </button>
      )}
      <SliceSlots fam={sl.fam} id={sl.id} />
    </div>
  );
}

/** The selected slice's crossings, each with where its two slots meet (W2: by hand, or chosen so nothing splits). */
function SliceSlots({ fam, id }: { fam: 'a' | 'b'; id: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const { model } = useWaffle();
  if (!model) return null;
  const label = (f: 'a' | 'b', sid: string) => model.slices.find((x) => x.fam === f && x.id === sid)?.label ?? '';
  const mine = waffleParts(d).crossings.filter((c) => (fam === 'a' ? c.a : c.b) === id);
  if (!mine.length) return null;
  return (
    <div data-testid="slice-slots">
      <p className="note">{t('waffle.ratioHelp')}</p>
      {mine.map((c) => {
        const other = fam === 'a' ? label('b', c.b) : label('a', c.a);
        return (
          <div key={`${c.a}|${c.b}`}>
            <NumField label={t('waffle.ratioOf', { label: other })} value={Math.round(c.ratio * 100)} unit="%" min={35} max={65} onCommit={(v) => edit((dd, m) => setRatio(dd, m, c.a, c.b, v / 100))} testId={`slot-ratio-${fam === 'a' ? c.b : c.a}`} />
            {c.forced && (
              <button className="link" onClick={() => edit((dd, m) => setRatio(dd, m, c.a, c.b, null))} data-testid={`slot-ratio-auto-${fam === 'a' ? c.b : c.a}`}>
                {t('waffle.ratioAuto')}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

const WIN_STYLES = ['none', 'ring', 'hexagon', 'circle', 'square'] as const;
/** Windows in the slices and the partners' lines (W2). */
function SliceFinish() {
  const t = useT();
  const win = useStore((s) => s.design.waffle?.windows);
  const lines = useStore((s) => !!s.design.waffle?.partnerLines);
  const split = useStore((s) => !!s.design.waffle?.splitBig);
  const big = useStore((s) => waffleParts(s.design).problems.some((p) => p.kind === 'big'));
  const styleKey = `waffle.win.${win?.style ?? 'none'}` as MsgKey;
  return (
    <Section id="waffle.finish" icon="pattern" title={t('waffle.windows')} summary={t(styleKey)} testId="slice-finish">
      <Segmented
        value={win?.style ?? 'none'}
        options={WIN_STYLES.map((k) => ({ value: k, label: t(`waffle.win.${k}`), testId: `windows-${k}` }))}
        onChange={(v) => edit((d, m) => setWindows(d, m, v === 'none' ? null : { style: v as WaffleWindows['style'] }))}
      />
      {win && (
        <>
          <NumField label={t('waffle.wall')} value={win.wall} unit={t('unit.mm')} min={1} onCommit={(v) => edit((d, m) => setWindows(d, m, { wall: v }))} testId="windows-wall" />
          {win.style !== 'ring' && <NumField label={t('waffle.cell')} value={win.size ?? 12} unit={t('unit.mm')} min={4} onCommit={(v) => edit((d, m) => setWindows(d, m, { size: v }))} testId="windows-size" />}
          <p className="note">{t('waffle.windowsHelp')}</p>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={lines} onChange={(e) => edit((d, m) => setPartnerLines(d, m, e.target.checked))} data-testid="partner-lines" /> {t('waffle.partnerLines')}
      </label>
      {(split || big) && (
        <label className="check">
          <input type="checkbox" checked={split} onChange={(e) => edit((d, m) => void (ensureSpec(d, m).splitBig = e.target.checked || undefined))} data-testid="split-big" /> {t('waffle.splitBig')}
        </label>
      )}
    </Section>
  );
}

export function WaffleCard() {
  const t = useT();
  const { model } = useWaffle();
  const mat = useStore((s) => s.design.material);
  const clearance = useStore((s) => s.design.waffle?.clearance);
  if (!model) return <p className="note">{t('sculpt.loading')}</p>;
  const byHand = !!(model.spec.a.slices || model.spec.b.slices);
  const countA = model.slices.filter((s) => s.fam === 'a').length;
  const countB = model.slices.filter((s) => s.fam === 'b').length;
  const angleVal = model.spec.angle ?? 90;
  const angleWarn = angleVal < 75 && mat.kind !== 'plywood';
  const hasTiny = model.tiny > 0;
  const slotsSummary = `${angleVal}° · ${fmtNum(clearance ?? mat.clearance, 2)} ${t('unit.mm')}`;
  return (
    <section data-testid="waffle-card">
      <div className="card-head waffle-head">
        <span className="head-title-row">
          <Pic name="waffle" size={28} />
          <h3>{t('waffle.slicesTitle')}</h3>
        </span>
      </div>
      <p className="note" data-testid="waffle-counts">{t('waffle.counts', { a: countA, b: countB })}</p>
      {hasTiny && (
        <p className="note" data-testid="tiny-note">
          {t('waffle.tiny', { n: model.tiny })}
        </p>
      )}
      <SliceFields />
      <WaffleChecks />
      <div className="row-buttons">
        <button className="inline-btn" onClick={() => useStore.setState({ steps: 0 })} data-testid="steps-open">
          <Icon name="play" /> {t('steps.open')}
        </button>
        <button className="link" onClick={() => (st().setSculpt({ stage: 'shape' }), st().select(null))} data-testid="to-shape">
          {t('sculpt.toShape')}
        </button>
      </div>
      <FamilyFields fam="a" />
      <FamilyFields fam="b" />
      <Section
        id="waffle.slots"
        icon="sliders"
        title={t('waffle.slotsTitle')}
        summary={slotsSummary}
        warning={angleWarn ? <p className="note warn" data-testid="waffle-angle-card">{t('waffle.angleCard')}</p> : undefined}
        testId="waffle-slots-section"
      >
        {byHand && (
          <button onClick={() => edit((d, m) => equalSpacing(d, m))} data-testid="equal-spacing">
            {t('waffle.equal')}
          </button>
        )}
        <NumField label={t('waffle.turn')} value={model.spec.turn} unit="°" min={0} max={90} onCommit={(v) => edit((d, m) => setTurn(d, m, v))} testId="waffle-turn-field" />
        <NumField label={t('waffle.angle')} value={angleVal} unit="°" min={60} max={90} onCommit={(v) => edit((d, m) => setAngle(d, m, v))} testId="waffle-angle" />
        <NumField label={t('waffle.clearance')} value={clearance ?? mat.clearance} unit={t('unit.mm')} decimals={2} onCommit={(v) => edit((d, m) => setClearance(d, m, v))} testId="waffle-clearance" />
        {clearance !== undefined && (
          <button className="link" onClick={() => edit((d, m) => setClearance(d, m, undefined))} data-testid="clearance-reset">
            {t('waffle.clearanceReset', { mm: fmtNum(mat.clearance, 2) })}
          </button>
        )}
      </Section>
      <SliceFinish />
      <PlateFields />
    </section>
  );
}
