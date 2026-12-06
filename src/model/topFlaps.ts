// A tray's top flaps (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0416, 0403), after pacxio's tray lid
// `{'kind': 'flaps', 'flap': 'long'}` (pacxio-dev/pacxio at 378fcc1, engine/tray.py, MIT): two lid flaps hinged on the
// long walls' tops, each half the inside across so they meet in the middle, with a dust ear at each end that folds
// down inside the end wall. The flaps are cut a board and a clearance short of the end walls at each end, so their
// ears go in between the walls; they rest on nothing but their hinges.
import { trayRing } from './cartons';
import { longWalls } from './displayTray';
import { matDir } from './frame';
import { tOf } from './materials';
import { addEdgeFlap, growPanel, setEdgeFlap, solve } from './ops';
import type { Design } from './types';
import { v3dot, v3sub } from '../geom/v3';

/** The long walls' top flaps by wall, when the tray has them (`setTopFlaps`). */
export function topFlapsOf(d: Design, trayId: string): string[] {
  const long = longWalls(d, trayId);
  if (!long) return [];
  return Object.values(d.connections)
    .filter((c) => c.grown && long.includes(c.a.panelId) && c.a.edge === 'e2' && d.panels[c.b.panelId]?.edgeFlaps?.some((f) => f.shape === 'dust'))
    .map((c) => c.b.panelId);
}

/**
 * Two half-width lid flaps on the long walls' tops, folded square over the tray, their ends a board and a clearance
 * short of the end walls, a dust ear at each end folded down inside the end wall. False when the tray has no four walls.
 */
export function setTopFlaps(d: Design, trayId: string): boolean {
  const t0 = d.trays?.[trayId];
  const long = longWalls(d, trayId);
  if (!t0 || !long || trayRing(d, t0).length !== 4 || topFlapsOf(d, trayId).length) return false;
  const [A, B] = long.map((id) => d.panels[id]);
  // the walls' frames lie on their outer faces, their material inward: the inside across is the distance between them
  const inside = Math.abs(v3dot(v3sub(B.frame.o, A.frame.o), matDir(A.frame))) - tOf(d, A.id) - tOf(d, B.id);
  for (const w of long) {
    const t = tOf(d, w), c = d.material.clearance;
    const g = t + c;
    const g1 = growPanel(d, w, 'e2', {
      height: inside / 2 - c / 2,
      angle: 90,
      dir: 'up',
      kind: 'fold',
      sketch: { kind: 'wall', corners: { bl: { dx: g, dy: 0 }, br: { dx: -g, dy: 0 }, tl: { dx: g, dy: 0 }, tr: { dx: -g, dy: 0 } } },
    });
    if (!g1) return false;
    for (const e of ['e1', 'e3']) {
      addEdgeFlap(d, g1.panelId, e, { shape: 'dust' });
      setEdgeFlap(d, g1.panelId, e, { angle: 90, dir: 'in' });
    }
  }
  solve(d);
  return true;
}
