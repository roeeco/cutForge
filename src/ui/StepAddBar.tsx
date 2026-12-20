// The add bar under the 3D view (ONE_FRAME_PLAN.md U6; LEAN_LEVELS_PLAN.md; EDITOR_CLARITY_PLAN.md §4):
// Quick build's only toolbar, and on a shapes workbench either a single Make… button (Workshop) or
// Select · Add shape · Magnet | Make… (Quick build). A tool pressed again goes back to Select.
import type { ReactNode } from 'react';
import { useStore, useT, type Tool } from '../store/store';
import type { MsgKey } from '../i18n';
import { isSculpture } from '../sculpt/ops';
import { startAction, startShapeTool, setQuickOp } from '../easy/QuickRail';
import { Segmented } from './NumField';
import { shown, useFeature } from '../easy/features';
import { mainTray } from '../templates/structures/box';
import { addEdgeFlap } from '../model/ops';
import { edgeFeatureKind } from '../model/edgeFeatures';
import { AddBar } from './AddBar';
import { Icon } from './icons';

function Btn({ icon, label, on, title, disabled, onClick, testId }: { icon: string; label: string; on?: boolean; title?: string; disabled?: boolean; onClick: () => void; testId: string }) {
  return (
    <button className={on ? 'on' : ''} aria-pressed={on} title={title ?? label} disabled={disabled} onClick={onClick} data-testid={testId}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

const st = useStore.getState;
/** A tool from the bar: on, or back to Select when it was already on. */
const toggle = (on: boolean, start: () => void) => {
  const s = st();
  if (s.sculpt.makeChooserOpen) s.setSculpt({ makeChooserOpen: false, pendingDestination: null });
  if (on) s.setTool('select');
  else start();
};

/** *Lid* on a board design: the box's card, at its Lid section; with no box, the grow that closes it (Wall / lid). */
function addLid() {
  const s = st();
  const tray = mainTray(s.design);
  const baseId = tray ? s.design.trays?.[tray]?.baseId : undefined;
  const base = baseId && s.design.panels[baseId] ? baseId : null;
  if (!base) return startAction('wall');
  s.setTool('select');
  s.select({ kind: 'panel', id: base });
  s.requestRevealSection('lid');
}

export function StepAddBar() {
  const t = useT();
  const step = useStore((s) => s.step);
  const view = useStore((s) => s.view);
  const tool = useStore((s) => s.tool);
  const pose = useStore((s) => s.panelPose);
  const op = useStore((s) => s.shapeOp);
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.design);
  const stage = useStore((s) => s.sculpt.stage);
  const magnet = useStore((s) => !!s.sculpt.magnet);
  const makeChooserOpen = useStore((s) => !!s.sculpt.makeChooserOpen);
  const workshop = useStore((s) => (s.viewPrefs.mode ?? 'workshop') === 'workshop');
  const hidden = useStore((s) => s.needsMaterial || !!s.tour || !!s.exactBoard);
  const flaps = shown(useFeature('edgeFlap'));
  const on = shown(useFeature('addbar'));
  const solo = view === 'solo';
  if (!on || hidden || (view !== '3d' && !solo) || (step === 'cut' && !solo)) return null;
  const sculpture = isSculpture(d);
  const workbench = sculpture && (stage === 'shape' || !d.outcome);
  if (sculpture && stage === 'make' && d.outcome === 'waffle') return null;
  if (workshop && (!workbench || solo)) return null;

  let body: ReactNode;
  if (workbench && !solo) {
    const empty = !d.sculpt?.order.length;
    const toggleChooser = () => {
      if (empty) return;
      st().setSculpt({ makeChooserOpen: !st().sculpt.makeChooserOpen });
    };
    if (workshop) {
      body = (
        <button
          type="button"
          className={`make-btn${makeChooserOpen ? ' on' : ''}`}
          aria-pressed={makeChooserOpen}
          aria-expanded={makeChooserOpen}
          disabled={empty}
          title={empty ? t('make.openEmpty') : t('make.open')}
          onClick={toggleChooser}
          data-testid="make-open"
        >
          <Icon name="fold" />
          <span>{t('make.open')}</span>
        </button>
      );
    } else {
      body = (
        <>
          <Btn icon="select" label={t('tool.select')} on={tool === 'select'} onClick={() => st().setTool('select')} testId="add-select" />
          <Btn icon="ruler" label={t('tool.ruler')} on={tool === 'ruler'} onClick={() => toggle(tool === 'ruler', () => st().setTool('ruler'))} testId="add-ruler" />
          <Btn icon="shapes" label={t('add.shape')} on={tool === 'shapes'} onClick={() => toggle(tool === 'shapes', () => st().setTool('shapes'))} testId="add-shape" />
          <Btn icon="magnet" label={t('sculpt.tool.magnet')} on={magnet} onClick={() => st().setSculpt({ magnet: !magnet })} testId="add-magnet" />
          <span className="addbar-sep" aria-hidden />
          <button
            type="button"
            className={`make-btn${makeChooserOpen ? ' on' : ''}`}
            aria-pressed={makeChooserOpen}
            aria-expanded={makeChooserOpen}
            disabled={empty}
            title={empty ? t('make.openEmpty') : t('make.open')}
            onClick={toggleChooser}
            data-testid="make-open"
          >
            <Icon name="fold" />
            <span>{t('make.open')}</span>
          </button>
        </>
      );
    }
  } else if (step === 'shape' && !sculpture && !solo) {
    const is = (x: Tool) => tool === x;
    body = (
      <>
        <Btn icon="box" label={t('quick.box')} title={t('quick.boxHelp')} on={is('box')} onClick={() => toggle(is('box'), () => startAction('box'))} testId="add-box" />
        <Btn icon={pose === 'standing' ? 'panelStanding' : 'panel'} label={t('tool.panel')} on={is('panel')} onClick={() => toggle(is('panel'), () => startAction('board'))} testId="add-board" />
        <Btn icon="wall" label={t('add.wall')} title={t('quick.wallHelp')} on={is('wall')} onClick={() => toggle(is('wall'), () => startAction('wall'))} testId="add-wall" />
        <Btn icon="divider" label={t('quick.divider')} on={is('divider')} onClick={() => toggle(is('divider'), () => startAction('divider'))} testId="add-divider-tool" />
        <Btn icon="closure" label={t('add.lid')} title={t('add.lidHelp')} onClick={addLid} testId="add-lid" />
        <Btn icon="ruler" label={t('tool.ruler')} on={is('ruler')} onClick={() => toggle(is('ruler'), () => st().setTool('ruler'))} testId="add-ruler" />
      </>
    );
  } else {
    const edge = sel?.kind === 'edge' ? sel : null;
    const p = edge ? d.panels[edge.panelId] : undefined;
    // a flap goes on a free edge picked on the stage; one already there is set on its edge bar
    const flapWhy: MsgKey | null = p && edge && !p.edgeFlaps?.some((f) => f.edge === edge.edge) ? edgeFeatureKind('flap').blocked!(d, p, edge.edge) : 'add.flapHelp';
    const shapeBtn = (x: Tool, icon: string, label: string, testId: string, title?: string) => (
      <Btn key={x} icon={icon} label={label} title={title} on={tool === x} onClick={() => toggle(tool === x, () => startShapeTool(x))} testId={testId} />
    );
    body = (
      <>
        {shapeBtn('rect', 'rect', t('tool.rect'), 'add-rect')}
        {shapeBtn('roundrect', 'roundrect', t('add.rounded'), 'add-rounded', t('tool.roundrect'))}
        {shapeBtn('circle', 'circle', t('tool.circle'), 'add-circle')}
        {shapeBtn('text', 'text', t('quick.text'), 'add-text')}
        {shapeBtn('sticker', 'sticker', t('add.sticker'), 'add-sticker')}
        <Btn icon="ruler" label={t('tool.ruler')} on={tool === 'ruler'} onClick={() => toggle(tool === 'ruler', () => st().setTool('ruler'))} testId="add-ruler" />
        <span className="addbar-sep" aria-hidden />
        {/* what the next shape does: the same shape cuts a hole or engraves (Workshop's operations, two of them) */}
        <div className="addbar-op" title={t('add.opHelp')} data-testid="add-op">
          <Segmented
            value={op === 'engrave' ? 'engrave' : 'cut'}
            options={[
              { value: 'cut', label: <><Icon name="opCut" size={14} /> {t('quick.cutOut')}</>, testId: 'add-op-cut' },
              { value: 'engrave', label: <><Icon name="opEngrave" size={14} /> {t('quick.engrave')}</>, testId: 'add-op-engrave' },
            ]}
            onChange={(o) => setQuickOp(o as 'cut' | 'engrave')}
          />
          <span className="addbar-op-label">{t('add.op')}</span>
        </div>
        {flaps && d.material.kind !== 'plywood' && (
          <Btn
            icon="fold"
            label={t('add.flap')}
            title={t(flapWhy ?? 'flap.addHelp')}
            disabled={!!flapWhy}
            onClick={() => edge && st().apply((x) => void addEdgeFlap(x, edge.panelId, edge.edge))}
            testId="add-flap"
          />
        )}
      </>
    );
  }
  return (
    <AddBar testId="add-bar" className="step-addbar">
      {body}
    </AddBar>
  );
}
