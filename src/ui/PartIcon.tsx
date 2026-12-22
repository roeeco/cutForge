// A part's picture in the parts list (the owner, 22 December 2026: icons that show the parts in place of plain colour
// swatches): the board's own cut outline, its joints and holes included, drawn small in the board's colour. A board cut
// as part of a folded net shows the whole net, with its own panel marked in the accent colour.
import type { PieceCopy } from '../model/pack';
import type { Design } from '../model/types';
import { contourPathD } from '../export/svg';
import { xformContour } from '../geom/vec';
import type { Contour } from '../geom/types';

const rect = (w: number, h: number): Contour => ({
  closed: true,
  segs: [
    { k: 'L', a: { x: 0, y: 0 }, b: { x: w, y: 0 } },
    { k: 'L', a: { x: w, y: 0 }, b: { x: w, y: h } },
    { k: 'L', a: { x: w, y: h }, b: { x: 0, y: h } },
    { k: 'L', a: { x: 0, y: h }, b: { x: 0, y: 0 } },
  ],
});

export function PartIcon({ d, id, copy, color }: { d: Design; id: string; copy: PieceCopy | undefined; color: string }) {
  // no outline to draw (a design that does not cut yet): the colour alone, as before
  if (!copy || !copy.w || !copy.h) return <i className="part-swatch" style={{ background: color }} aria-hidden />;
  const { w, h } = copy;
  const pad = Math.max(w, h) * 0.06;
  // outer outlines and holes as one even-odd path, so holes and slots show through
  const shape = copy.contours
    .filter((c) => c.op === 'cut' && (c.role === 'outer' || c.role === 'hole') && c.contour.closed)
    .map((c) => contourPathD(c.contour, h))
    .join(' ');
  const net = copy.panels.length > 1;
  const own = net ? copy.panels.find((p) => p.panelId === id) : undefined;
  const panel = d.panels[id];
  const ownD =
    own && panel
      ? contourPathD(xformContour({ ...own.xf, tx: own.xf.tx - copy.origin.x, ty: own.xf.ty - copy.origin.y }, rect(panel.w, panel.h)), h)
      : '';
  return (
    <svg className="part-icon" viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
      <path
        d={shape}
        fillRule="evenodd"
        fill={color}
        fillOpacity={net ? 0.6 : 1}
        stroke="rgba(43, 38, 34, 0.55)"
        strokeWidth={1}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* the board's own panel in the net, in the accent (a card's own colour is near white) */}
      {ownD && <path className="part-icon-own" d={ownD} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
