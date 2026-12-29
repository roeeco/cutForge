// A box's corner radius (the owner, 29 December 2026: Cuttle's hinge box has one, with a tab width, as options): one
// number for the corners of its boards that stand free, on plywood. Those are the base's, where the walls stand in from
// its edge on tabs; the walls' upper ones, where they run on past a slotted corner; and the front ones of an
// ear-hinged lid that reaches past the walls. A corner where two boards are joined is square, so a box fingered all
// round has none, and no radius to ask for. Each kind of corner takes as much of the number as it has room for.
import type { ConnGeom, Design, P2, Panel, Tray } from './types';
import { trayRing } from './cartons';
import { boxLidOverhang } from './earHinge';
import { matOf, minWeb } from './materials';
import { panelEdges, segDir, segLength } from './edges';

export type CornerRoom = { base: number; walls: number; lid: number };

/** The largest radius each kind of free corner has room for (0: it has none). */
export function cornerRoom(d: Design, t: Tray): CornerRoom {
  const none = { base: 0, walls: 0, lid: 0 };
  const B = d.panels[t.baseId];
  if (!B || t.lidOf || matOf(d, B.id).kind !== 'plywood' || B.sketch.kind !== 'poly' || B.sketch.round || B.sketch.pts.some((q) => q.curve)) return none;
  const reach = t.slotCorners ?? 0;
  const offs = Object.values(d.connections).filter((c) => c.grown && c.trayId === t.id && c.a.panelId === B.id).map((c) => (c.kind === 'tabslot' ? c.offset : 0));
  const inset = offs.length && !t.openEdges.length ? Math.min(...offs) : 0;
  // the base: past the walls' ends on slotted corners, as far as they stand in; else until it nears the corner they make
  const base = inset <= 0 ? 0 : reach > 0 ? Math.max(0, inset + Math.max(0, inset - reach)) : (inset * Math.SQRT2 - minWeb(matOf(d, B.id)) / 2) / (Math.SQRT2 - 1);
  return { base: Math.min(base, Math.min(B.w, B.h) / 4), walls: reach, lid: boxLidOverhang(d, t.id) > 0 ? Math.min(B.w, B.h) / 4 : 0 };
}

/** The largest radius worth asking for on this box: past it no corner gets rounder. 0: it has no free corner. */
export const cornerRadiusMax = (d: Design, t: Tray): number => {
  const r = cornerRoom(d, t);
  // (a lid alone could take much more than the boards under it: it follows them)
  return Math.floor(Math.min(20, Math.max(r.base, r.walls, r.lid > 0 ? 12 : 0)) * 10) / 10;
};

/** What is cut off a board at a corner to round it: at `C`, `a` and `b` running along its two edges into the board. */
function sliver(C: P2, a: P2, b: P2, r: number): P2[] {
  const at = (x: number, y: number) => ({ x: C.x + a.x * x + b.x * y, y: C.y + a.y * x + b.y * y });
  const e = 0.5, n = Math.max(4, Math.ceil(r * 2));
  // along the first edge, round outside the corner, and back along the arc about (r, r)
  return [at(r, -e), at(-e, -e), at(-e, r), ...Array.from({ length: n + 1 }, (_, i) => {
    const w = (Math.PI / 2) * (i / n);
    return at(r - r * Math.cos(w), r - r * Math.sin(w));
  })];
}

/** Round every box's free corners (`solve`, after the joints are worked out); an ear-hinged lid's are in its outline. */
export function applyCornerRadius(d: Design, parentOf: (id: string) => { geom?: ConnGeom } | null) {
  for (const t of Object.values(d.trays ?? {})) {
    if (!t.cornerRadius) continue;
    const room = cornerRoom(d, t), ring = trayRing(d, t);
    const cut = (on: string, P: Panel, poly: P2[]) => {
      const g = parentOf(on)?.geom;
      if (g) g.cuts = [...(g.cuts ?? []), { panelId: P.id, poly }];
    };
    const B = d.panels[t.baseId];
    const rb = Math.min(t.cornerRadius, room.base);
    if (rb > 0.05 && ring.length) {
      const es = panelEdges(B);
      es.forEach((e, i) => {
        const p = es[(i + es.length - 1) % es.length];
        const u = segDir(e), w = segDir(p);
        // square corners only, and room along both edges
        if (Math.abs(u.x * w.x + u.y * w.y) > 1e-6 || w.x * u.y - w.y * u.x < 0 || Math.min(segLength(e), segLength(p)) < 2 * rb) return;
        cut(ring[0].wall, B, sliver(e.a, u, { x: -w.x, y: -w.y }, rb));
      });
    }
    const rw = Math.min(t.cornerRadius, room.walls);
    if (rw <= 0.05) continue;
    const ears = d.order.some((id) => d.panels[id]?.pinLid?.tray === t.id && d.panels[id].pinLid!.style === 'ears');
    ring.forEach((r) => {
      const W = d.panels[r.wall], x = W?.ext;
      if (!W || !x?.slot) return;
      // (the back wall is lower under an ear hinge's lid, and the sides' back ends carry its ears)
      if (ears && r.edge === 'e2') return;
      const down = { x: 0, y: -1 };
      if (x.s > 0 && !(ears && r.edge === 'e3')) cut(W.id, W, sliver({ x: -x.s, y: W.h }, { x: 1, y: 0 }, down, rw));
      if (x.e > 0 && !(ears && r.edge === 'e1')) cut(W.id, W, sliver({ x: W.w + x.e, y: W.h }, { x: -1, y: 0 }, down, rw));
    });
  }
}
