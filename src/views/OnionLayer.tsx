// The other boards on a board's face, faint and named (src/model/onion.ts): the face view and a sketch on the face
// draw them alike.
import type { Design } from '../model/types';
import type { Vec2 } from '../geom/types';
import type { Onion } from '../model/onion';
import { panelLabel } from '../model/names';
import { useT } from '../store/store';

export function OnionLayer({ d, onion, toSvg, px, lit }: { d: Design; onion: Onion[]; toSvg: (p: Vec2) => Vec2; px: number; /** What a shape being dragged lined up with: the boards with a point there are lit. */ lit?: Vec2[] }) {
  const t = useT();
  if (!onion.length) return null;
  const at = (q: Vec2) => !!lit?.some((l) => Math.hypot(l.x - q.x, l.y - q.y) < 1e-6);
  const on = (o: Onion) => {
    if (!lit?.length) return false;
    const xs = o.pts.map((q) => q.x), ys = o.pts.map((q) => q.y);
    return at({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }) || o.pts.some((q, i) => at(q) || at({ x: (q.x + o.pts[(i + 1) % o.pts.length].x) / 2, y: (q.y + o.pts[(i + 1) % o.pts.length].y) / 2 }));
  };
  return (
    <g className="onion-2d" pointerEvents="none" data-testid="onion-2d">
      {onion.map((o) => {
        const pts = o.pts.map(toSvg);
        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
        const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
        const name = panelLabel(d, o.id, t);
        const fs = px * 11;
        // named along its length when there is room for the name
        const room = Math.max(w, h) > name.length * fs * 0.62;
        return (
          <g key={o.id} data-testid={`onion-${o.id}`}>
            <polygon points={pts.map((q) => `${q.x},${q.y}`).join(' ')} className={on(o) ? 'onion lit' : 'onion'} strokeWidth={px * 1.1} strokeDasharray={`${px * 4} ${px * 3}`} />
            {room && (
              <text x={cx} y={cy} className="onion-name" fontSize={fs} textAnchor="middle" dominantBaseline="central" transform={h > w ? `rotate(-90 ${cx} ${cy})` : undefined}>
                {name}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
