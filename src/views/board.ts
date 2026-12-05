// The Board tool's result (milestone 42), without the stage: what a ghost
// drawn on the floor or a face makes when the drag is released. Flat, a
// rectangle lying on it; standing, a board along the line. A Divider tool
// ghost makes a divider (milestone 44); the Board tool never does.
import type { Design, P2, PanelPlace } from '../model/types';
import type { PanelGhost } from '../store/store';
import { addPlacedPanel, addRootPanel, MIN_PANEL, solve } from '../model/ops';
import { dividerLine } from '../easy/recipes';
import { placeFrame } from '../model/place';
import { matDir } from '../model/frame';
import { panelEdges } from '../model/edges';
import { pointInPolygon } from '../geom/vec';
import { dividersOn, footprints } from '../model/dividers';

/** The panel a ghost stands for: its place on the host and its size (null while too small). */
export function ghostPlace(g: PanelGhost): { place: PanelPlace; w: number; h: number } | null {
  if (g.pose === 'flat') {
    const x0 = Math.min(g.a.x, g.b.x), y0 = Math.min(g.a.y, g.b.y);
    const w = Math.abs(g.b.x - g.a.x), h = Math.abs(g.b.y - g.a.y);
    if (w < MIN_PANEL || h < MIN_PANEL) return null;
    return { place: { host: g.host, face: g.face, x: x0, y: y0, rot: 0, pose: 'flat' }, w, h };
  }
  const w = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  if (w < MIN_PANEL) return null;
  const rot = (Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x) * 180) / Math.PI;
  return { place: { host: g.host, face: g.face, x: g.a.x, y: g.a.y, rot, pose: 'standing', side: g.side }, w, h: Math.max(MIN_PANEL, g.height) };
}

/**
 * Make what a released ghost stands for (the Board tool, milestone 42): a
 * floor board, a board flat or standing on a face, or (a divider line) a
 * divider or a standing board on the base. Null when it is too small.
 */
export function boardFromGhost(d: Design, g: PanelGhost): { kind: 'flat' | 'standing' | 'divider'; id: string } | null {
  if (g.divider && g.host) {
    const r = dividerLine(d, g.host, g.a, g.b, g.height);
    return r ? { kind: 'divider', id: r.id } : null;
  }
  const gp = ghostPlace(g);
  if (!gp) return null;
  const { place, w, h } = gp;
  if (place.host === null && place.pose === 'flat') {
    // flat on the floor: an ordinary floor panel, as before
    const id = addRootPanel(d, place.x, -place.y, w, h);
    solve(d);
    return { kind: 'flat', id };
  }
  const id = addPlacedPanel(d, place, w, h);
  return id ? { kind: place.pose, id } : null;
}

/**
 * Which side of its line a standing board's material goes (the owner, 5 December 2026: a board drawn along an edge of
 * its host, or against a wall, is joined there only if it stands on the host and clear of the wall): the side whose
 * slab lies on the host and outside the boards standing on it; `cur` when both sides do (or neither).
 */
export function standingSide(d: Design, host: string | null, face: 1 | -1, a: P2, b: P2, cur: 1 | -1): 1 | -1 {
  const hp = host !== null ? d.panels[host] : undefined;
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (!hp || host === null || L < 1e-6) return cur;
  const rot = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const f = placeFrame(d, { host, face, x: a.x, y: a.y, rot, pose: 'standing', side: 1 });
  if (!f) return cur;
  const m = matDir(f), H = hp.frame;
  const m2 = { x: m[0] * H.u[0] + m[1] * H.u[1] + m[2] * H.u[2], y: m[0] * H.v[0] + m[1] * H.v[1] + m[2] * H.v[2] };
  const t = d.material.thickness;
  const ring = panelEdges(hp).map((e) => e.a);
  // the boards standing on the host's top face (walls, boards, dividers), as footprints
  const feet = face === 1 ? footprints(d, host, new Set(dividersOn(d, host))) : [];
  const score = (s: 1 | -1) => {
    let n = 0;
    for (const k of [0.1, 0.5, 0.9]) {
      const q = { x: a.x + (b.x - a.x) * k + (s * m2.x * t) / 2, y: a.y + (b.y - a.y) * k + (s * m2.y * t) / 2 };
      if (pointInPolygon(q, ring) && !feet.some((fp) => pointInPolygon(q, fp.quad))) n++;
    }
    return n;
  };
  const s1 = score(1), s2 = score(-1);
  return s1 > s2 ? 1 : s2 > s1 ? -1 : cur;
}
