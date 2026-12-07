// The add bar in Quick build and Workshop (ONE_FRAME_PLAN.md U6): the labelled way to the step's tools, bottom centre
// of the 3D view, beside the rails that stay as they are. Each button starts the same tool or operation as the rail,
// the card or the edge bar; a tool pressed again goes back to Select.
//   Shape, boards: Board, Wall, Lid, Divider.        Shape, a shapes design: Shape, Hole, Open a side, Make a lid,
//   Details: Window, Text, Sticker, Flap.                                     and its two ways to make it.
// Cut has none (the Cut plan, the badge and Download). Guided fills its own (its steps' sheets).
import type { ReactNode } from 'react';
import { selectedShapeIds, shapeSel, useStore, useT, type Tool } from '../store/store';
import type { Design } from '../model/types';
import type { MsgKey } from '../i18n';
import { isSculpture, setHole } from '../sculpt/ops';
import { outcomeUi } from '../sculpt/outcomes';
import { canMake } from '../make/can';
import { startAction } from '../easy/QuickRail';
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
  const hidden = useStore((s) => s.needsMaterial || !!s.tour || !!s.exactBoard);
  const flaps = shown(useFeature('edgeFlap'));
  const on = shown(useFeature('addbar'));
  if (!on || hidden || view !== '3d' || step === 'cut') return null;
  const sculpture = isSculpture(d);
  const workbench = sculpture && (stage === 'shape' || !d.outcome);
  let body: ReactNode;
  if (workbench) {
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
  } else if (step === 'shape' && !sculpture) {
    const is = (x: Tool) => tool === x;
    body = (
      <>
        <Btn icon="panel" label={t('tool.panel')} on={is('panel') && pose === 'flat'} onClick={() => toggle(is('panel') && pose === 'flat', () => (st().setBoardPose('flat'), st().setTool('panel')))} testId="add-board" />
        <Btn icon="wall" label={t('add.wall')} title={t('quick.wallHelp')} on={is('wall')} onClick={() => toggle(is('wall'), () => startAction('wall'))} testId="add-wall" />
        <Btn icon="closure" label={t('add.lid')} title={t('add.lidHelp')} onClick={addLid} testId="add-lid" />
        <Btn icon="divider" label={t('quick.divider')} on={is('divider')} onClick={() => toggle(is('divider'), () => startAction('divider'))} testId="add-divider-tool" />
      </>
    );
  } else {
    const hole = (tool === 'circle' || tool === 'rect' || tool === 'roundrect') && op === 'cut';
    const edge = sel?.kind === 'edge' ? sel : null;
    const p = edge ? d.panels[edge.panelId] : undefined;
    // a flap goes on a free edge picked on the stage; one already there is set on its edge bar
    const flapWhy: MsgKey | null = p && edge && !p.edgeFlaps?.some((f) => f.edge === edge.edge) ? edgeFeatureKind('flap').blocked!(d, p, edge.edge) : 'add.flapHelp';
    body = (
      <>
        <Btn icon="hole" label={t('add.window')} title={t('quick.holeHelp')} on={hole} onClick={() => toggle(hole, () => startAction('hole'))} testId="add-window" />
        <Btn icon="text" label={t('quick.text')} on={tool === 'text'} onClick={() => toggle(tool === 'text', () => (st().setTool('text'), st().setShapeOp('engrave')))} testId="add-text" />
        <Btn icon="sticker" label={t('add.sticker')} on={tool === 'sticker'} onClick={() => toggle(tool === 'sticker', () => (st().setTool('sticker'), st().setShapeOp('engrave')))} testId="add-sticker" />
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
