// The add bar under the 3D view (ONE_FRAME_PLAN.md U6; LEAN_LEVELS_PLAN.md): Quick build's only toolbar, the step's
// tools as words, as Guided's own bar is. Workshop has its rail instead, and shows this bar only on a shapes design's
// workbench, where the two ways to make it live. A tool pressed again goes back to Select.
//   Build:  Box, Board, Wall, Divider, Lid.     A shapes design's workbench: Shape, Hole, Open a side, Make a lid,
//   Shapes: Rectangle, Rounded, Circle, Text, Sticker, and what they do (Cut out · Engrave).      and its two ways.
// Cut has none (the Cut plan, the badge and Download). Guided fills its own (its steps' sheets).
import type { ReactNode } from 'react';
import { selectedShapeIds, shapeSel, useStore, useT, type Tool } from '../store/store';
import type { Design } from '../model/types';
import type { MsgKey } from '../i18n';
import { isSculpture, setHole } from '../sculpt/ops';
import { outcomeUi } from '../sculpt/outcomes';
import { canMake } from '../make/can';
import { startAction, startShapeTool, setQuickOp } from '../easy/QuickRail';
import { Segmented } from './NumField';
import { shown, useFeature } from '../easy/features';
import { mainTray } from '../templates/structures/box';
import { addEdgeFlap } from '../model/ops';
import { edgeFeatureKind } from '../model/edgeFeatures';
import { AddBar } from './AddBar';
import { MakeButtons } from './MakeButtons';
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
const toggle = (on: boolean, start: () => void) => (on ? st().setTool('select') : start());

/** *Lid* on a board design: the box's card, at its Lid section; with no box, the grow that closes it (Wall / lid). */
function addLid() {
  const s = st();
  const tray = mainTray(s.design);
  const baseId = tray ? s.design.trays?.[tray]?.baseId : undefined;
  const base = baseId && s.design.panels[baseId] ? baseId : null;
  if (!base) return startAction('wall');
  s.setTool('select');
  s.select({ kind: 'panel', id: base });
  requestAnimationFrame(() => document.querySelector('[data-testid="lid-section"]')?.scrollIntoView({ block: 'nearest' }));
}

/** *Open a side*: the selected shape (or the last one), whose sides are then picked on the stage (U2). */
function openSide() {
  const s = st();
  const sc = s.design.sculpt;
  if (!sc) return;
  const sel = selectedShapeIds(s.selection);
  const id = sel.length === 1 ? sel[0] : [...sc.order].reverse().find((x) => !sc.shapes[x]?.hole && sc.shapes[x]?.kind !== 'group') ?? sc.order[sc.order.length - 1];
  if (!id) return;
  s.setTool('select');
  s.select(shapeSel([id]));
  s.setSculpt({ sideHint: id });
}

/** *Hole*: the selected shapes become holes (or solids again), or the next shape is one. */
function toggleHole() {
  const s = st();
  const ids = selectedShapeIds(s.selection);
  if (!ids.length) return s.setSculpt({ nextHole: !s.sculpt.nextHole });
  const all = ids.every((id) => s.design.sculpt?.shapes[id]?.hole);
  s.apply((d) => setHole(d as Design, ids, !all));
}

/** The kind a shapes design is made as when nothing chose one: its own, else Fold it when its board folds. */
const kindOf = (d: Design) => (d.outcome === 'fold' || d.outcome === 'boards' ? d.outcome : canMake('fold', d.material) ? 'fold' : 'boards');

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
  const nextHole = useStore((s) => s.sculpt.nextHole);
  const workshop = useStore((s) => (s.viewPrefs.mode ?? 'workshop') === 'workshop');
  const hidden = useStore((s) => s.needsMaterial || !!s.tour || !!s.exactBoard);
  const flaps = shown(useFeature('edgeFlap'));
  const on = shown(useFeature('addbar'));
  // the face-on view of one board (solo) is about its face: Details' shapes there, whatever the step
  const solo = view === 'solo';
  if (!on || hidden || (view !== '3d' && !solo) || (step === 'cut' && !solo)) return null;
  const sculpture = isSculpture(d);
  const workbench = sculpture && (stage === 'shape' || !d.outcome);
  // a sliced waffle's stage 2: its card and steps bar are its own (W0)
  if (sculpture && stage === 'make' && d.outcome === 'waffle') return null;
  // Workshop's tools are its rail's; only the workbench's ways to make the form are here
  if (workshop && (!workbench || solo)) return null;
  let body: ReactNode;
  if (workbench && !solo) {
    const ids = selectedShapeIds(sel);
    const holes = ids.length ? ids.every((id) => d.sculpt?.shapes[id]?.hole) : nextHole;
    const empty = !d.sculpt?.order.length;
    body = (
      <>
        <Btn icon="shapes" label={t('add.shape')} on={tool === 'shapes'} onClick={() => toggle(tool === 'shapes', () => st().setTool('shapes'))} testId="add-shape" />
        <Btn icon="hole" label={t('add.hole')} on={holes} title={t('sculpt.tool.hole')} onClick={toggleHole} testId="add-hole" />
        <Btn icon="box" label={t('add.openSide')} title={t('face.openHelp')} disabled={empty} onClick={openSide} testId="add-open-side" />
        <Btn icon="closure" label={t('add.makeLid')} title={t('add.makeLidHelp')} disabled={empty || !outcomeUi(kindOf(d))?.makeLid} onClick={() => outcomeUi(kindOf(d))?.makeLid?.()} testId="add-make-lid" />
        <span className="addbar-sep" aria-hidden />
        <MakeButtons />
      </>
    );
  } else if (step === 'shape' && !sculpture && !solo) {
    const is = (x: Tool) => tool === x;
    body = (
      <>
        <Btn icon="box" label={t('quick.box')} title={t('quick.boxHelp')} on={is('box')} onClick={() => toggle(is('box'), () => startAction('box'))} testId="add-box" />
        <Btn icon={pose === 'standing' ? 'panelStanding' : 'panel'} label={t('tool.panel')} on={is('panel')} onClick={() => toggle(is('panel'), () => startAction('board'))} testId="add-board" />
        <Btn icon="wall" label={t('add.wall')} title={t('quick.wallHelp')} on={is('wall')} onClick={() => toggle(is('wall'), () => startAction('wall'))} testId="add-wall" />
        <Btn icon="divider" label={t('quick.divider')} on={is('divider')} onClick={() => toggle(is('divider'), () => startAction('divider'))} testId="add-divider-tool" />
        <Btn icon="closure" label={t('add.lid')} title={t('add.lidHelp')} onClick={addLid} testId="add-lid" />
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
        <span className="addbar-sep" aria-hidden />
        {/* what the next shape does: the same shape cuts a hole or engraves (Workshop's operations, two of them) */}
        <div className="addbar-op" title={t('add.opHelp')} data-testid="add-op">
          <Segmented
            value={op === 'engrave' ? 'engrave' : 'cut'}
            options={[
              { value: 'cut', label: t('quick.cutOut'), testId: 'add-op-cut' },
              { value: 'engrave', label: t('quick.engrave'), testId: 'add-op-engrave' },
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
