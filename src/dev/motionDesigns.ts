// The boards the movements' pictures are taken of (`public/motion`, drawn by `tools/render-presets.mjs --motion`), one for
// each way a board can move: a pointer that turns on a dial, a marker that slides on a scale. Each is ten frames from one
// end of the movement to the other, eased at both, side by side in one file (the card plays them there and back).
import type { MaterialProfile, Design } from '../model/types';
import { MOVE_KINDS, setSlideAxis, startMove, type MoveKind } from '../model/moving';
import { addRootPanel, createDesign, solve } from '../model/ops';
import { updateMotionPlacement } from '../model/motion';

export const FRAMES = 10;
export type MotionShot = { d: Design; view: readonly [number, number, number]; id: string; at: (frame: number) => number };

export function motionShots(m: MaterialProfile): Record<MoveKind, MotionShot> {
  const make = (kind: MoveKind): MotionShot => {
    const d = createDesign(m);
    const base = addRootPanel(d, 0, 0, 66, 44);
    const on = kind === 'spin' ? addRootPanel(d, 100, 0, 42, 13) : addRootPanel(d, 100, 0, 22, 28);
    solve(d);
    const mo = startMove(d, base, on, kind)!;
    let ends: [number, number] = [-62, 62];
    if (kind === 'spin') {
      // (a pointer: its pin near one end, at the dial's lower middle)
      updateMotionPlacement(d, mo.id, { at: { x: 33, y: 12 }, moverAt: { x: 8, y: 6.5 }, angleDeg: 90 });
    } else {
      setSlideAxis(d, mo.id, { x: 1, y: 0 });
      ends = [-15, 15];
      updateMotionPlacement(d, mo.id, { travel: ends });
    }
    // the pins cut from the board lie beside it on the sheet: not part of the picture
    for (const id of [...d.order]) if (d.panels[id].mechHelper) {
      d.order = d.order.filter((x) => x !== id);
      delete d.panels[id];
    }
    return { d, view: [0.45, 1.25, 1], id: mo.id, at: (f) => (ends[0] + ends[1]) / 2 - ((ends[1] - ends[0]) / 2) * Math.cos((Math.PI * f) / (FRAMES - 1)) };
  };
  return Object.fromEntries(MOVE_KINDS.map((k) => [k, make(k)])) as Record<MoveKind, MotionShot>;
}
