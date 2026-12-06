// What the next drag or click will do, and on which board (the Workshop brief, milestone 3: "Show what the next gesture
// will do before drawing, such as *Cut a circle on Front wall*, *Engrave text on Front wall* or *Draw a standing board
// on Base* … Explain when the tool is waiting for a valid face or board"). Over a board the stage's hint says it, naming
// the board (which is lit); over nothing it keeps the tool's own help, which says what to point at.
import type { Design, DetailOp } from '../model/types';
import { isConstruction } from '../model/place';
import type { MsgKey } from '../i18n';

export type GestureState = {
  tool: string;
  shapeOp: DetailOp;
  shapeThrough: boolean;
  shapeBoard: boolean;
  panelPose: 'flat' | 'standing';
  polyMode: 'click' | 'ngon' | 'round' | 'rounded' | 'line';
  roundShape: 'circle' | 'oval' | 'stadium';
  hoverPart: string | null;
};

export type GestureHint = { key: MsgKey; shape?: MsgKey; board?: string };

/** The shape a shape tool draws, as a word (null: the tool draws no shape on a board). */
function shapeWord(s: GestureState): MsgKey | null {
  if (s.tool === 'rect') return 'next.shape.rect';
  if (s.tool === 'roundrect') return 'next.shape.roundrect';
  if (s.tool === 'circle') return 'next.shape.circle';
  if (s.tool === 'polygon') {
    if (s.polyMode === 'line') return null;
    if (s.polyMode === 'rounded') return 'next.shape.roundrect';
    if (s.polyMode === 'round') return s.roundShape === 'circle' ? 'next.shape.circle' : s.roundShape === 'stadium' ? 'next.shape.slot' : 'next.shape.oval';
    return 'next.shape.polygon';
  }
  return null;
}

/** What the next gesture does on the board under the pointer; null: the tool's own help. */
export function gestureHint(d: Design, s: GestureState): GestureHint | null {
  const id = s.hoverPart && d.panels[s.hoverPart] && !isConstruction(d, s.hoverPart) ? s.hoverPart : null;
  // over the floor or nothing the tool's own help says what to point at (and, for the Board tool, how it snaps)
  if (!id) return null;
  if (s.tool === 'panel') return { key: s.panelPose === 'standing' ? 'next.boardStanding' : 'next.board', board: id };
  if (s.tool === 'text') return { key: 'next.text', board: id };
  if (s.tool === 'sketch') return { key: 'next.sketch', board: id };
  const shape = shapeWord(s);
  // a polygon drawn as a board of its own lies on the face; the others work on the board
  if (!shape || (s.tool === 'polygon' && s.shapeBoard)) return null;
  if (s.shapeOp === 'cut') return { key: s.shapeThrough ? 'next.cutThrough' : 'next.cut', shape, board: id };
  return { key: s.shapeOp === 'engrave' ? 'next.engrave' : s.shapeOp === 'score' ? 'next.score' : 'next.add', shape, board: id };
}
