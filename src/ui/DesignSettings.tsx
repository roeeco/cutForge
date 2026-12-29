// The card when nothing is selected (milestone 24): the design's own facts (ONE_FRAME_PLAN.md U7), the template's
// sizes (if any), then design-wide joint kinds, the material's fit values and snapping. View options stay in View
// settings. Each section folds (milestone 27), its header summing up what is set; all but the template's sizes start
// folded, and which are open is kept per viewer with the view options.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { refusedOn, useStore, useT, whenKept, type SettingsSection } from '../store/store';
import { NumField } from './NumField';
import { KerfField } from './KerfField';
import { defaultKerf } from '../model/boards';
import { setAllJoints, setDefaultFlap, setDividerFeet } from '../model/ops';
import { crossesAnother } from '../model/dividerJoints';
import { groupKinds, groupMix, groupShown, inactiveChoice, jointsOf, noGlueOn, type JointGroup } from '../model/jointDefaults';
import type { JointChange } from '../model/ops';
import { jointResultText } from './jointNote';
import { autoFlap } from '../model/seams';
import type { ConnectionKind, Design } from '../model/types';
import { fmtNum } from '../i18n';
import { groupKindWhy } from '../easy/jointWhy';
import { useKindWhys } from './useKindWhys';
import { KindWhyNote } from './KindWhyNote';
import { cornerKindKey, cornerKindShort } from './connLabel';
import { JointMenu } from './JointMenu';
import { TemplateSection, templateSummary } from './TemplateUI';
import { PresetEditor, presetSummary } from './PresetEditor';
import { useMaterialEdit } from './MaterialDrawer';
import { Icon } from './icons';
import { Section } from './Section';
import { DesignFacts } from './DesignFacts';
import { sizedBox, sizesWhy } from '../model/sizes';
import { angledTrays } from '../model/trays';
import { BoxRows } from './BoxCard';
import { templateById } from '../templates/registry';
import type { Tray } from '../model/types';
import { shown, useFeature, useMode } from '../easy/features';

const SECTIONS: SettingsSection[] = ['template', 'preset', 'joints', 'material', 'snapping', 'sizes'];

export function DesignSettings({ inCut = false, hasSelection = false }: { inCut?: boolean; hasSelection?: boolean } = {}) {
  const fSz = useFeature('sizes');
  const fj = useFeature('settings.joints'), fs = useFeature('settings.snapping'), fm = useFeature('settings.material'), fNoGlue = shown(useFeature('joints.noGlue'));
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const prefs = useStore((s) => s.viewPrefs);
  const sizesFirst = useStore((s) => s.sizesFirst);
  const reveal = useStore((s) => s.revealSection);
  const [revealUnfold, setRevealUnfold] = useState(false);
  const setPrefs = useStore((s) => s.setPrefs);
  const setM = useMaterialEdit();
  const [result, setResult] = useState<({ group: JointGroup; design: unknown } & JointChange) | null>(null);
  // ONE_FRAME_PLAN.md U7: the design's facts first, then every section folded until the viewer opens it; only the
  // template's sizes start open on Build (while Cut keeps design settings closed independently of Build)
  const ref = useRef<HTMLElement>(null);
  const [cutSections, setCutSections] = useState<Partial<Record<SettingsSection, boolean>>>({});
  // Independent outer open/closed state in Cut mode (EDITOR_CLARITY_PLAN §4) so opening/closing
  // Cut settings never mutates or gets trapped open by `cutSections.template`.
  const [cutOpen, setCutOpen] = useState(false);
  // the viewer's own choice for any of these sections (other cards keep theirs in the same place)
  const saved = SECTIONS.some((k) => prefs.sections?.[k] !== undefined) ? prefs.sections : undefined;
  const isOpen = (k: SettingsSection) => (inCut ? (cutSections[k] ?? false) : (saved?.[k] ?? k === 'template'));
  const toggle = (k: SettingsSection) => {
    if (inCut) {
      setCutSections((prev) => ({ ...prev, [k]: !isOpen(k) }));
      return;
    }
    const all = Object.fromEntries(SECTIONS.map((x) => [x, isOpen(x)])) as Record<SettingsSection, boolean>;
    setPrefs({ sections: { ...prefs.sections, ...all, [k]: !all[k] } });
  };
  const section = (k: SettingsSection, title: string, summary: string, body: ReactNode) => (
    <Section id={inCut ? `cut.${k}` : k} revealKey={!inCut && k === 'joints' ? 'joints' : undefined} open={isOpen(k)} onToggle={() => toggle(k)} title={title} summary={summary} testId={`settings-${k}`} headTestId={`settings-head-${k}`} sumTestId={`settings-sum-${k}`}>
      <div className="section-body">{body}</div>
    </Section>
  );
  const tplSum = templateSummary(t, d);
  // milestone 158: a record editor in Workshop only (Quick build keeps to the template's own words)
  const workshop = useMode() === 'workshop';
  const presetSum = workshop ? presetSummary(t, d) : null;
  const short_ = (k: ConnectionKind | undefined, group?: JointGroup) => (k ? t(group === 'corner' ? cornerKindShort(k) : (`conn.short.${k}` as 'conn.short.fold')) : t('settings.mixedShort'));
  const m = d.material;
  // boxes with angled corners (rigid corners change them); a template with its own corners word sets them there
  const angled = useMemo(() => angledTrays(d), [d.trays, d.connections, d.panels]);
  const tplCorners = !!(d.template && templateById(d.template.id)?.params.some((p) => p.key === 'corners'));
  const mm = t('unit.mm');
  const paper = m.kind !== 'plywood';
  const choose = (group: JointGroup, kind: ConnectionKind) => {
    let r: JointChange = { changed: 0, kept: 0, held: 0, dividers: 0, other: 0 };
    const before = useStore.getState().design;
    apply((x) => void (r = setAllJoints(x, group, kind)));
    // the note belongs to this design as it now is: any later edit clears it (milestone 135)
    const report = () => setResult({ group, design: useStore.getState().design, ...r });
    // refused (it would have broken the box): the edit's note says why, and this says what it did only once it is made
    if (refusedOn(before)) return setResult(null), whenKept(before, report);
    report();
  };
  // what a group's joints are, for the list: one kind, or *Mixed (3 Tabs, 1 Fingers)* (milestone 135)
  const mixLabel = (group: JointGroup) => groupMix(d, group).map((x) => `${x.n} ${short_(x.kind, group)}`).join(', ');
  const list = (group: JointGroup, label: string) => {
    return (
      <>
        <GroupKindSelect d={d} group={group} label={label} mixed={t('settings.mixed', { mix: mixLabel(group) })} onChoose={(k) => choose(group, k)} />
        {(() => {
          const off = inactiveChoice(d, group);
          if (!off) return null;
          const named = (k: ConnectionKind) => t(group === 'corner' ? cornerKindKey(k) : (`conn.${k}` as 'conn.fold'));
          const kind = named(off.kind);
          const used = off.used ? named(off.used) : '–';
          return (
            <p className="note" data-testid={`joints-${group}-inactive`}>
              {off.material
                ? t('settings.inactiveOther', { kind, used, here: t(`settings.matIn.${d.material.kind}` as 'settings.matIn.card'), there: t(`settings.matIn.${off.material}` as 'settings.matIn.card') })
                : t('settings.inactiveHere', { kind, used })}
            </p>
          );
        })()}
        {result?.group === group && result.design === d && (
          <p className="note" data-testid={`joints-${group}-result`} data-changed={result.changed} data-kept={result.kept} data-held={result.held} data-dividers={result.dividers} data-other={result.other}>
            {jointResultText(t, result)}
          </p>
        )}
      </>
    );
  };
  // Quick build (milestone 37): the app chooses joints and snapping; the material is shown, not changed
  const fJoints = shown(fj), fSnap = shown(fs), fMaterial = shown(fm), matRO = fm === 'readonly';
  const fSizes = shown(fSz);
  // the dividers' own list (the owner, 5 December 2026): shown once the design has a divider, or a choice for them
  const hasDividers = d.order.some((id) => d.panels[id]?.divider) || !!jointsOf(d)?.divider;
  const crossed = d.order.some((id) => d.panels[id]?.divider && crossesAnother(d, id));
  const sizesNo = sizesWhy(d);
  // milestone 78 (UI_CLEANUP_PLAN.md Part 6.1): once there is a board on the stage, the card folds to its header until opened
  // ONE_FRAME_PLAN.md U11: the box the sentence just made shows its sizes, until the card is folded by hand
  const folded = !revealUnfold && (inCut ? !cutOpen : d.order.length > 0 && !prefs.settingsOpen && !sizesFirst);
  const foldCard = () => {
    if (inCut) {
      setCutOpen((v) => !v);
      return;
    }
    if (revealUnfold) setRevealUnfold(false);
    setPrefs({ settingsOpen: folded });
    if (sizesFirst) useStore.setState({ sizesFirst: false });
  };
  useEffect(() => {
    if (reveal?.key === 'joints' && !inCut) setRevealUnfold(true);
    else if (!reveal) setRevealUnfold(false);
  }, [reveal, inCut]);
  const head = (
    <button className="settings-fold" aria-expanded={!folded} onClick={foldCard} data-testid="settings-toggle">
      {!(inCut && hasSelection) && <span className="kicker">{t('settings.kicker')}</span>}
      <span className="settings-title">
        {t('settings.title')} <Icon name={folded ? 'chevRight' : 'chevDown'} size={16} />
      </span>
    </button>
  );
  const boxRows = workshop && !inCut && <BoxRows />;
  if (folded)
    return (
      <section ref={ref} data-testid="inspector-design" data-folded="true">
        {head}
        <DesignFacts />
        {boxRows}
      </section>
    );
  return (
    <section ref={ref} data-testid="inspector-design">
      {d.order.length > 0 ? (
        head
      ) : (
        <>
          <p className="kicker">{t('settings.kicker')}</p>
          <h3>{t('settings.title')}</h3>
        </>
      )}
      <DesignFacts />
      {boxRows}
      {tplSum !== null && section('template', t('tpl.title'), tplSum, <TemplateSection bare />)}
      {/* milestone 158: the box or carton as a record, its slots as choices, saved as a preset of its own (Workshop) */}
      {presetSum !== null && section('preset', t('custom.title'), presetSum, <PresetEditor />)}
      {fJoints &&
        section(
        'joints',
        t('settings.joints'),
        [short_(groupShown(d, 'base')), short_(groupShown(d, 'corner'), 'corner'), ...(hasDividers ? [short_(groupShown(d, 'divider'))] : [])].join(' · '),
        <>
          {fNoGlue && paper && groupKinds(d, 'corner').includes('lock') && (
            // one switch for slit locks at every corner (LIDS_LINES_PROJECTS_PLAN.md §10.2)
            <label className="check" title={t('settings.noGlueHelp')}>
              <input
                type="checkbox"
                checked={noGlueOn(d)}
                onChange={(e) => choose('corner', e.target.checked ? 'lock' : (groupKinds(d, 'corner').find((k) => k !== 'lock') ?? 'glue'))}
                data-testid="settings-no-glue"
              />
              {t('settings.noGlue')}
            </label>
          )}
          {list('base', t('settings.jointsBase'))}
          {list('corner', t('settings.jointsCorner'))}
          {hasDividers && list('divider', t('settings.jointsDivider'))}
          {/* DIVIDER_JOINTS_PLAN.md step 5: crossed dividers are glued at their ends only, unless their feet are glued too */}
          {paper && crossed && (
            <label className="check" title={t('settings.dividerFeetHelp')}>
              <input type="checkbox" checked={jointsOf(d)?.dividerFeet === 'glue'} onChange={(e) => apply((x) => setDividerFeet(x, e.target.checked ? 'glue' : 'ends'))} data-testid="settings-divider-feet" />
              {t('settings.dividerFeet')}
            </label>
          )}
          {/* no glue flaps to size while *No glue* is on (6 December 2026: it took a value that changed nothing) */}
          {paper && !noGlueOn(d) && (
            <NumField
              label={t('settings.flap')}
              value={jointsOf(d)?.flap ?? autoFlap(m)}
              unit={mm}
              min={3}
              max={100}
              onCommit={(v) => apply((x) => setDefaultFlap(x, v))}
              testId="settings-flap"
            />
          )}
          {paper && !noGlueOn(d) && jointsOf(d)?.flap !== undefined && (
            <button className="link" onClick={() => apply((x) => setDefaultFlap(x, null))} data-testid="settings-flap-auto">
              {t('settings.flapAuto', { n: fmtNum(autoFlap(m), 1) })}
            </button>
          )}
          {/* STRONG_FLAPS.md: square ends where nothing is in the way; a design saved before has it off */}
          {paper && !noGlueOn(d) && (
            <label className="check" title={t('settings.strongFlapsHelp')}>
              <input type="checkbox" checked={!!d.strongFlaps} onChange={(e) => apply((x) => void (x.strongFlaps = e.target.checked))} data-testid="settings-strong-flaps" />
              {t('settings.strongFlaps')}
            </label>
          )}
          {/* rigid corners (exploratory test report, the coffin box): a box with angled corners, not one whose template has the word */}
          {angled.length > 0 && !tplCorners && (
            <label className="check" title={t('settings.rigidHelp')}>
              <input
                type="checkbox"
                checked={angled.every((id) => d.trays[id]?.outsideCorners === 'reach')}
                onChange={(e) => apply((x) => void angled.forEach((id) => (e.target.checked ? ((x.trays[id] as Tray).outsideCorners = 'reach') : delete (x.trays[id] as Tray).outsideCorners)))}
                data-testid="settings-rigid-corners"
              />
              {t('settings.rigid')}
            </label>
          )}
          <p className="note" title={t('settings.jointsHelp')}>
            {t('settings.jointsShort')}
          </p>
        </>,
      )}
      {fMaterial &&
        section(
        'material',
        t('settings.material'),
        t('settings.sumMaterial', { kind: t(`settings.kind.${m.kind}` as 'settings.kind.card'), t: fmtNum(m.thickness, 2), c: fmtNum(m.clearance, 2) }),
        <>
          <p className="note">{t(m.nameKey as 'mat.ply3')}</p>
          <NumField label={t('mat.thickness')} value={m.thickness} decimals={2} unit={mm} min={0.1} max={20} disabled={matRO} onCommit={(v) => setM({ thickness: v })} testId="settings-thickness" />
          <KerfField value={m.kerf} base={defaultKerf(m)} disabled={matRO} onCommit={(v) => setM({ kerf: v })} testId="settings-kerf" />
          <NumField label={t('mat.clearance')} value={m.clearance} decimals={2} unit={mm} min={0} max={2} disabled={matRO} onCommit={(v) => setM({ clearance: v })} testId="settings-clearance" />
          <button onClick={() => useStore.getState().set({ drawerOpen: true })} data-testid="open-drawer">
            {t('settings.changeMaterial')}
          </button>
        </>,
      )}
      {fSnap &&
        section(
        'snapping',
        t('settings.snapping'),
        [prefs.snap ? t('settings.sumSmart') : t('settings.sumSmartOff'), prefs.grid ? t('settings.sumGrid', { n: fmtNum(prefs.gridStep, 1) }) : t('settings.sumGridOff'), `${fmtNum(prefs.turnStep, 0)}°`].join(' · '),
        <>
          <div className="snap-toggles">
            <button className={prefs.snap ? 'on' : ''} aria-pressed={prefs.snap} title={t('settings.smartSnapHelp')} onClick={() => setPrefs({ snap: !prefs.snap })} data-testid="settings-snap">
              <Icon name="magnet" size={16} /> {t('settings.smartSnap')}
            </button>
            <button className={prefs.grid ? 'on' : ''} aria-pressed={prefs.grid} title={t('settings.gridSnapHelp')} onClick={() => setPrefs({ grid: !prefs.grid })} data-testid="settings-grid-snap">
              <Icon name="grid" size={16} /> {t('settings.gridSnap')}
            </button>
          </div>
          <NumField label={t('settings.grid')} value={prefs.gridStep} unit={mm} min={0.1} max={50} disabled={!prefs.grid} onCommit={(v) => setPrefs({ gridStep: v })} testId="settings-grid" />
          <NumField label={t('settings.turn')} value={prefs.turnStep} decimals={0} unit={t('unit.deg')} min={1} max={90} onCommit={(v) => setPrefs({ turnStep: v })} testId="settings-turn" />
          <p className="note">{t('settings.altHelp')}</p>
        </>,
      )}
      {/* milestone 88: sizes of the design, each the master with its numbers (worked out when cut, never stored) */}
      {fSizes && d.order.length > 0 &&
        section(
          'sizes',
          t('sizes.title'),
          d.sizes?.length ? d.sizes.map((x) => x.name).join(' · ') : '—',
          sizesNo ? (
            <p className="note" data-testid="sizes-why">{t(sizesNo)}</p>
          ) : (
            <div className="sizes-table" data-testid="sizes-table">
              {(d.sizes ?? []).map((sz, i) => (
                <div className="sizes-row" key={sz.id} data-testid={`size-row-${i}`}>
                  <input value={sz.name} aria-label={t('sizes.name')} onChange={(e) => apply((x) => void (x.sizes![i].name = e.target.value))} data-testid={`size-name-${i}`} />
                  {(['w', 'd', 'h'] as const).map((k) => (
                    <NumField key={k} label={t(k === 'w' ? 'sizes.width' : k === 'd' ? 'sizes.depth' : 'sizes.height')} value={sz[k] ?? 0} unit={mm} min={10} max={2000} onCommit={(v) => apply((x) => void (x.sizes![i][k] = v))} testId={`size-${k}-${i}`} />
                  ))}
                  <button className="ghost icon-btn" aria-label={t('lib.delete')} onClick={() => apply((x) => void (x.sizes = x.sizes!.filter((_, j) => j !== i), x.sizes!.length || delete x.sizes))} data-testid={`size-delete-${i}`}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              ))}
              <button
                onClick={() =>
                  apply((x) => {
                    const box = sizedBox(x);
                    const B = box ? x.panels[x.trays[box].baseId] : undefined;
                    const n = (x.sizes?.length ?? 0) + 1;
                    (x.sizes ??= []).push({ id: `sz${Date.now().toString(36)}${n}`, name: String.fromCharCode(64 + Math.min(26, n)), ...(B ? { w: B.w, d: B.h, h: x.trays[box!].height } : {}) });
                  })
                }
                data-testid="size-add"
              >
                {t('sizes.add')}
              </button>
            </div>
          ),
        )}
    </section>
  );
}

/**
 * A group's kind list (*Wall to base*, *Corners*): every kind its joints may take by material and angle, the ones this
 * design's construction does not take greyed, with why under the list (26 November, `groupKindWhy`).
 */
function GroupKindSelect({ d, group, label, mixed, onChoose }: { d: Design; group: JointGroup; label: string; mixed: string; onChoose: (k: ConnectionKind) => void }) {
  const t = useT();
  const kinds = groupKinds(d, group);
  const shown = groupShown(d, group);
  const whys = useKindWhys(d, kinds, (k) => groupKindWhy(d, group, k), group);
  const name = (k: ConnectionKind) => t(group === 'corner' ? cornerKindKey(k) : (`conn.${k}` as 'conn.fold'));
  return (
    <>
      <JointMenu board={d.material.kind} value={shown ?? null} corner={group === 'corner'} kinds={kinds} name={name} whys={whys} label={label} mixed={mixed} onChange={onChoose} again testId={`joints-${group}`} />
      <KindWhyNote whys={whys} label={name} testId={`joints-${group}-why`} />
    </>
  );
}

