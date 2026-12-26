// The board card's action row (the Workshop brief, milestone 3; trimmed by LEAN_LEVELS_PLAN.md to what no toolbar
// offers): Open this side, and Sketch on this face, which opens the sketch on this board at once, on its face toward
// the camera. The card's pinned header names a tool at work (ActiveTool).
import type { ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import { makeNow } from '../make/run';
import { isHoleRef, refsOf } from '../make/faces';
import { Icon } from './icons';
import { shown, useFeature } from '../easy/features';
import { isConstruction } from '../model/place';
import { matDir } from '../model/frame';
import { tOf } from '../model/materials';
import { stageCamera } from '../tour/stage';
import type { Design } from '../model/types';

/** The face of a board toward the camera (1: its material side), or 1 when the stage is not shown. */
export function faceTowardCamera(d: Design, panelId: string): 1 | -1 {
  const p = d.panels[panelId];
  const cam = stageCamera();
  if (!p || !cam) return 1;
  const o = p.frame.o, m = matDir(p.frame);
  const z = (cam[0] - o[0]) * m[0] + (cam[1] - o[1]) * m[1] + (cam[2] - o[2]) * m[2];
  return z > tOf(d, panelId) / 2 ? 1 : -1;
}

/** Open a shape, or a board made by a sketch, in the 2D sketcher again, seen from the side the view shows. */
export function editSketch(t: { kind: 'detail' | 'panel'; id: string }, panelId: string) {
  const st = useStore.getState();
  st.reopenBoardSketch(t, st.view === '3d' ? faceTowardCamera(st.design, panelId) : (st.design.panels[panelId]?.frame.side ?? 1));
}

/** Sketch on a board as it lies flat (the cut plan, the nets, the face-on view). */
export function sketchFlat(panelId: string) {
  const st = useStore.getState();
  st.openBoardSketch(panelId, st.design.panels[panelId]?.frame.side ?? 1);
}

/** The Sketch tool: a board's face is picked next; in the face-on view it is picked already. */
export function chooseSketch() {
  const st = useStore.getState();
  if (st.view === 'solo' && st.soloPanel) sketchFlat(st.soloPanel);
  else st.setTool('sketch');
}

/** Open a tool of the rail from the card: on the 3D stage, where it works. */
function openTool(fn: (st: ReturnType<typeof useStore.getState>) => void) {
  const st = useStore.getState();
  if (st.view !== '3d') st.setView('3d');
  fn(useStore.getState());
}

/**
 * The actions only a board's card offers: Open this side (a board made from a shape's face) and Sketch on this face
 * (Workshop). In Quick build and Workshop (ONE_FRAME_PLAN.md U7, `part.actions`); *Add from an edge* is the row above it
 * (GrowEntry). Cut a window, Add text and Add a divider left the row (LEAN_LEVELS_PLAN.md): each level's toolbar has them.
 */
export function PartTools({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const on = shown(useFeature('part.actions'));
  const rail = shown(useFeature('rail.tools'));
  if (!on || !d.panels[panelId] || isConstruction(d, panelId)) return null;
  // milestone 130 and U2: a board made from a shape's face leaves that side open (Make again, the same kind)
  const face = d.panels[panelId].src?.face;
  const spec = d.make;
  const holeFace = !!face && refsOf(face).every(isHoleRef);
  const actions: ReactNode[] = [];
  if (face && spec)
    actions.push(
      <button key="open" disabled={holeFace} title={holeFace ? t('face.hole') : undefined} onClick={() => void makeNow(spec.as, { open: [...(spec.open ?? []), face] }, { play: false })} data-testid="made-leave-open">
        <Icon name="box" size={16} /> {t('face.open')}
      </button>,
    );
  if (rail)
    actions.push(
      <button key="sketch" onClick={() => openTool((st) => st.openBoardSketch(panelId, faceTowardCamera(st.design, panelId)))} data-testid="part-sketch">
        <Icon name="skBezier" size={16} /> {t('part.sketchFace')}
      </button>,
    );
  if (!actions.length) return null;
  return (
    <div className="part-actions part-tools" role="group" aria-label={t('part.tools')} data-testid="part-tools">
      {actions.slice(0, MAX_ACTIONS)}
    </div>
  );
}

/** At most four pictures or buttons in a row (ONE_FRAME_PLAN.md decision 7). */
export const MAX_ACTIONS = 4;

import { shapeOf } from './Toolbar';
import type { Tool } from '../store/store';

type ShapeOfTool = Parameters<typeof shapeOf>[0];
type ShapeOfPoly = Parameters<typeof shapeOf>[1];

/**
 * Resolve the effective operation for the active drawing tool (shared between DrawToolCard and ActiveTool
 * so the header, chosen action, and next gesture always agree for Board, Cut, Engrave, Score, Add, Line, Part, and SVG).
 */
export function resolveActiveDrawOp(
  tool: Tool,
  polyMode: string,
  shapeBoard: boolean,
  shapeOp: 'add' | 'cut' | 'engrave' | 'score',
  view: string,
): { foot: string; effOp: 'board' | 'cut' | 'engrave' | 'score' | 'add' | 'line' | 'svg' } | null {
  const cur = shapeOf(tool as ShapeOfTool, polyMode as ShapeOfPoly, shapeBoard);
  if (!cur) return null;
  if (cur.foot === 'line') return { foot: 'line', effOp: 'line' };
  if (cur.foot === 'svg') return { foot: 'svg', effOp: cur.board && view === '3d' ? 'board' : 'svg' };
  if (cur.board && view === '3d') return { foot: cur.foot, effOp: 'board' };
  return { foot: cur.foot, effOp: shapeOp };
}

/** The tool a card's pinned header names, as a word of the rail (null: none to name). */
function toolWord(tool: string): 'tool.panel' | 'tool.text' | 'tool.divider' | 'tool.sketch' | 'tool.shapes' | 'tool.part' | null {
  if (tool === 'panel' || tool === 'text' || tool === 'divider' || tool === 'sketch') return `tool.${tool}`;
  if (tool === 'circle' || tool === 'rect' || tool === 'roundrect' || tool === 'polygon') return 'tool.shapes';
  if (tool === 'part') return 'tool.part';
  return null;
}

/** Under the card's title, pinned with it: the tool at work (and its effective operation), with Done back to Select.
 * Hidden when DrawToolCard is shown so there is never a duplicate Done button. */
export function ActiveTool({ suppressed }: { suppressed?: boolean } = {}) {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const op = useStore((s) => s.shapeOp);
  const polyMode = useStore((s) => s.polyMode);
  const shapeBoard = useStore((s) => s.shapeBoard);
  const view = useStore((s) => s.view);
  const rail = shown(useFeature('rail.tools'));
  if (suppressed) return null;
  const resolved = resolveActiveDrawOp(tool, polyMode, shapeBoard, op, view);
  const w = toolWord(tool);
  if (!rail || (!w && !resolved)) return null;
  const label = resolved
    ? resolved.effOp === 'line'
      ? t('pin.tool', { tool: t('tool.line') })
      : resolved.effOp === 'svg'
        ? t('pin.tool', { tool: t('tool.import') })
        : resolved.effOp === 'board'
          ? t('pin.toolOp', { tool: t(`tool.${resolved.foot === 'rounded' ? 'roundrect' : resolved.foot}` as 'tool.rect'), op: t('op.name.board') })
          : t('pin.toolOp', { tool: t(`tool.${resolved.foot === 'rounded' ? 'roundrect' : resolved.foot}` as 'tool.rect'), op: t(`op.name.${resolved.effOp}`) })
    : t('pin.tool', { tool: t(w!) });
  return (
    <p className="pin-action" role="status" data-testid="active-action">
      <span>{label}</span>
      <button className="link" onClick={() => useStore.getState().setTool('select')} data-testid="active-action-done">
        {t('pin.done')}
      </button>
    </p>
  );
}
