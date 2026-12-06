// The board card's action row (the Workshop brief, milestone 3: "a compact, selection-aware action row on the board
// card … Cut a hole, Add text, Add divider or Sketch on this face when they apply. Each opens the existing tool with
// the selected face or board as its target where supported"). Each button opens a tool of the rail, which the button
// shows as on; the stage's hint then says what the next drag or click does on the board under the pointer, and the
// card's pinned header names the tool. Sketch on this face opens the sketch on this board at once, on its face toward
// the camera.
import type { ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import { makeNow } from '../make/run';
import { isHoleRef, refsOf } from '../make/faces';
import { Icon } from './icons';
import { isBoxBase } from '../easy/recipes';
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

/** Open a tool of the rail from the card: on the 3D stage, where it works. */
function openTool(fn: (st: ReturnType<typeof useStore.getState>) => void) {
  const st = useStore.getState();
  if (st.view !== '3d') st.setView('3d');
  fn(useStore.getState());
}

/**
 * Up to four of: Open this side (a board made from a shape's face) · Cut a window · Add text · Add a divider (a box's
 * base) · Sketch on this face (Workshop). In Quick build and Workshop (ONE_FRAME_PLAN.md U7, `part.actions`); *Add from
 * an edge* is the row above it (GrowEntry).
 */
export function PartTools({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const tool = useStore((s) => s.tool);
  const op = useStore((s) => s.shapeOp);
  const on = shown(useFeature('part.actions'));
  const rail = shown(useFeature('rail.tools'));
  if (!on || !d.panels[panelId] || isConstruction(d, panelId)) return null;
  const hole = tool === 'circle' && op === 'cut';
  const divider = isBoxBase(d, panelId);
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
  actions.push(
    <button
      key="hole"
      className={hole ? 'on' : ''}
      aria-pressed={hole}
      onClick={() =>
        openTool((st) => {
          if (hole) return st.setTool('select');
          st.setShapeOp('cut');
          st.chooseShape('circle', false);
        })
      }
      data-testid="part-cut-hole"
    >
      <Icon name="circle" size={16} /> {t('part.cutHole')}
    </button>,
    <button key="text" className={tool === 'text' ? 'on' : ''} aria-pressed={tool === 'text'} onClick={() => openTool((st) => st.setTool(tool === 'text' ? 'select' : 'text'))} data-testid="part-add-text">
      <Icon name="text" size={16} /> {t('part.addText')}
    </button>,
  );
  if (divider)
    actions.push(
      <button key="divider" className={tool === 'divider' ? 'on' : ''} aria-pressed={tool === 'divider'} onClick={() => openTool((st) => st.setTool(tool === 'divider' ? 'select' : 'divider'))} data-testid="part-add-divider">
        <Icon name="divider" size={16} /> {t('part.addDivider')}
      </button>,
    );
  if (rail)
    actions.push(
      <button key="sketch" onClick={() => openTool((st) => st.openBoardSketch(panelId, faceTowardCamera(st.design, panelId)))} data-testid="part-sketch">
        <Icon name="skBezier" size={16} /> {t('part.sketchFace')}
      </button>,
    );
  return (
    <div className="part-actions part-tools" role="group" aria-label={t('part.tools')} data-testid="part-tools">
      {actions.slice(0, MAX_ACTIONS)}
    </div>
  );
}

/** At most four pictures or buttons in a row (ONE_FRAME_PLAN.md decision 7). */
export const MAX_ACTIONS = 4;

/** The tool a card's pinned header names, as a word of the rail (null: none to name). */
function toolWord(tool: string): 'tool.panel' | 'tool.text' | 'tool.divider' | 'tool.sketch' | 'tool.shapes' | 'tool.part' | null {
  if (tool === 'panel' || tool === 'text' || tool === 'divider' || tool === 'sketch') return `tool.${tool}`;
  if (tool === 'circle' || tool === 'rect' || tool === 'roundrect' || tool === 'polygon') return 'tool.shapes';
  if (tool === 'part') return 'tool.part';
  return null;
}

/** Under the card's title, pinned with it: the tool at work (and a shape tool's operation), with Done back to Select. */
export function ActiveTool() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const op = useStore((s) => s.shapeOp);
  const rail = shown(useFeature('rail.tools'));
  const w = toolWord(tool);
  if (!rail || !w) return null;
  const label = w === 'tool.shapes' ? t('pin.toolOp', { tool: t(w), op: t(`op.name.${op}`) }) : t('pin.tool', { tool: t(w) });
  return (
    <p className="pin-action" role="status" data-testid="active-action">
      <span>{label}</span>
      <button className="link" onClick={() => useStore.getState().setTool('select')} data-testid="active-action-done">
        {t('pin.done')}
      </button>
    </p>
  );
}
