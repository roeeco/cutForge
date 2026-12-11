// The dividers from above, large, to move by hand (the owner, 11 December 2026: *"if user would like to change default
// divider layout they can tap on the 2D divider layout preview, than it will enlarge and they could drag each divider
// and see the affected changed dimension in each cell"*). The phone's stage has no handles; this is where a divider
// moves. A drag is Guided's own slide (`moveDivider`, stopping where the spaces either side are equal), one change with
// its notes and Undo. Each space shows its size; while a divider moves, the size it changes stands out.
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore, useT } from '../store/store';
import type { Design, P2 } from '../model/types';
import { dividerRow, dividerSpanOf, dividersOn } from '../model/dividers';
import { boxTrayOf, moveDivider, spaces } from '../guided/box';
import { guidedCommit } from '../guided/apply';
import { fmtNum } from '../i18n';
import { Icon } from '../ui/icons';

/** Where a slide stops to make the spaces either side equal (mm away), and the least a space can be (mm). */
const SNAP = 3;
const LEAST = 5;

type Slab = { id: string; n: P2; pts: P2[]; pos: number; t: number; before: number; after: number; equal: number };

/** Each divider on the base as a slab (base-local corners), with the room it can slide in. */
function slabsOf(d: Design): Slab[] {
  const tray = boxTrayOf(d);
  const base = tray && d.trays?.[tray]?.baseId;
  if (!base) return [];
  const out: Slab[] = [];
  for (const id of dividersOn(d, base)) {
    const row = dividerRow(d, id), span = dividerSpanOf(d, id);
    if (!row || !span) continue;
    const dir = span.dir, n = row.n;
    const b0 = span.o.x * dir.x + span.o.y * dir.y + span.t0, b1 = span.o.x * dir.x + span.o.y * dir.y + span.t1;
    const pt = (a: number, b: number): P2 => ({ x: n.x * a + dir.x * b, y: n.y * a + dir.y * b });
    const a0 = row.pos, a1 = row.pos + row.t;
    let before = row.lo, after = row.hi;
    for (const o of row.others) {
      if (o < row.pos) before = Math.max(before, o + row.t);
      else if (o > row.pos) after = Math.min(after, o);
    }
    out.push({ id, n, pts: [pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1)], pos: row.pos, t: row.t, before, after, equal: (before + after - row.t) / 2 });
  }
  return out;
}

const r1 = (v: number) => fmtNum(Math.round(v * 10) / 10);

export function DividerPlan({ onClose }: { onClose: () => void }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const ks = useMemo(() => spaces(d), [d]);
  const slabs = useMemo(() => slabsOf(d), [d]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ s: Slab; dx: number } | null>(null);
  // the divider being moved, and the way its spaces' size runs (across, or front to back)
  const [moving, setMoving] = useState<{ id: string; across: boolean } | null>(null);
  if (!ks.length) return null;
  const x0 = Math.min(...ks.map((k) => k.x0)), y0 = Math.min(...ks.map((k) => k.y0));
  const x1 = Math.max(...ks.map((k) => k.x1)), y1 = Math.max(...ks.map((k) => k.y1));
  const W = x1 - x0, H = y1 - y0;
  const pad = Math.max(W, H) * 0.05;
  // one millimetre of the plan in screen pixels, for sizes that read the same however big the box is
  const px = Math.max(W, H) / 330;
  const local = (e: React.PointerEvent): P2 | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: -p.y };
  };
  const down = (s: Slab) => (e: React.PointerEvent) => {
    e.stopPropagation();
    const q = local(e);
    if (!q) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { s, dx: q.x * s.n.x + q.y * s.n.y - s.pos };
    setMoving({ id: s.id, across: Math.abs(s.n.x) > Math.abs(s.n.y) });
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    const q = g && local(e);
    if (!g || !q) return;
    const s = g.s;
    let v = q.x * s.n.x + q.y * s.n.y - g.dx;
    v = Math.min(s.after - s.t - LEAST, Math.max(s.before + LEAST, v));
    if (Math.abs(v - s.equal) < SNAP) v = s.equal;
    useStore.getState().preview((dd) => moveDivider(dd as Design, s.id, v));
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    setMoving(null);
    guidedCommit();
  };
  const cancel = () => {
    if (drag.current) useStore.getState().cancel();
    drag.current = null;
    setMoving(null);
  };
  const grip = px * 26;
  // a slab's extent inside the box, its middle (plan y down), and the way it moves
  const geo = (s: Slab) => {
    const xs = s.pts.map((p) => Math.min(x1, Math.max(x0, p.x))), ys = s.pts.map((p) => Math.min(y1, Math.max(y0, p.y)));
    const xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys);
    return { xa, xb, ya, yb, cx: (xa + xb) / 2, cy: -(ya + yb) / 2, across: Math.abs(s.n.x) > Math.abs(s.n.y) };
  };
  // drawn inside the box: a divider's tabs into the walls are not part of the plan
  const ring = (pts: P2[]) => pts.map((p) => `${Math.min(x1, Math.max(x0, p.x))},${-Math.min(y1, Math.max(y0, p.y))}`).join(' ');
  return createPortal(
    <div className="ph-viewer ph-divplan" role="dialog" aria-modal="true" aria-label={t('ph.div.title')} data-testid="ph-divplan">
      <header>
        <span className="ph-close-gap" aria-hidden />
        <span className="ttl">{t('ph.div.title')}</span>
        <button type="button" className="ph-close" aria-label={t('ph.close')} onClick={onClose} data-testid="ph-divplan-close">
          <Icon name="close" />
        </button>
      </header>
      <p className="ph-divplan-hint">{t('ph.div.hint')}</p>
      <div className="ph-divplan-body">
        <svg
          ref={svg}
          viewBox={`${x0 - pad} ${-(y1 + pad)} ${W + 2 * pad} ${H + 2 * pad}`}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          style={{ touchAction: 'none' }}
          data-testid="ph-divplan-svg"
        >
          <rect x={x0 - pad / 2} y={-(y1 + pad / 2)} width={W + pad} height={H + pad} rx={pad / 3} className="wall" />
          {ks.map((k, i) => {
            const w = k.x1 - k.x0, h = k.y1 - k.y0;
            const cx = (k.x0 + k.x1) / 2, cy = -(k.y0 + k.y1) / 2;
            const fs = Math.min(px * 14, w / 4.2, h / 2.2);
            const hot = moving ? (moving.across ? 'w' : 'd') : null;
            return (
              <g key={i} data-testid={`ph-divplan-space-${i}`}>
                <rect x={k.x0} y={-k.y1} width={w} height={h} className="space" />
                <text x={cx} y={cy} fontSize={fs} textAnchor="middle" dominantBaseline="central" className="size">
                  <tspan className={hot === 'w' ? 'hot' : hot ? 'cold' : ''}>{r1(w)}</tspan>
                  <tspan className="cold"> × </tspan>
                  <tspan className={hot === 'd' ? 'hot' : hot ? 'cold' : ''}>{r1(h)}</tspan>
                </text>
              </g>
            );
          })}
          {slabs.map((s) => {
            const g = geo(s);
            return (
              <g key={s.id} className={`slab${moving?.id === s.id ? ' on' : ''}`} onPointerDown={down(s)} data-testid={`ph-divplan-div-${s.id}`}>
                <polygon points={ring(s.pts)} className="board" />
                {/* a wide band to catch the finger */}
                <rect x={g.across ? g.cx - grip / 2 : g.xa} y={g.across ? -g.yb : g.cy - grip / 2} width={g.across ? grip : g.xb - g.xa} height={g.across ? g.yb - g.ya : grip} className="hit" />
              </g>
            );
          })}
          {/* the pills over every band: where two dividers meet, each pill still takes its own divider */}
          {slabs.map((s) => {
            const g = geo(s);
            return (
              <rect
                key={s.id}
                x={g.cx - (g.across ? px * 7 : px * 18)}
                y={g.cy - (g.across ? px * 18 : px * 7)}
                width={g.across ? px * 14 : px * 36}
                height={g.across ? px * 36 : px * 14}
                rx={px * 7}
                className={`pill${moving?.id === s.id ? ' on' : ''}`}
                onPointerDown={down(s)}
                data-testid={`ph-divplan-pill-${s.id}`}
              />
            );
          })}
        </svg>
      </div>
      <div className="ph-bottom">
        <button type="button" className="ph-btn primary" onClick={onClose} data-testid="ph-divplan-done">
          {t('ph.done')}
        </button>
      </div>
    </div>,
    document.querySelector('.ph-screen') ?? document.body,
  );
}
