// 2D Snapping Ruler overlay for the Cut Plan / Solo panel view (Plan2D).
// Snaps to cut/score vertices, circle/arc centers, edge midpoints, and segments.
import { useMemo } from 'react';
import { useStore, useT } from '../store/store';
import {
  extractFeatures2D,
  measure2D,
  snap2DTarget,
  type Features2D,
  type RulerPin2D,
  type RulerSnapKind,
  type SnapResult2D,
} from '../model/ruler';
import type { P2 } from '../model/types';
import type { Contour, Xform2 } from '../geom/types';
import { applyX } from '../geom/vec';
import { fmtNum } from '../i18n';
import { Icon } from '../ui/icons';

let pinSeq = 0;

export type Ruler2DPlaced = {
  copy: { contours: { op: string; contour: Contour }[] };
  xf: Xform2;
  ox: number;
  H: number;
};

/** Build 2D snapping features in SVG coordinates from all placed pieces in Plan2D. */
export function buildPlacedFeatures2D(placed: Ruler2DPlaced[]): Features2D {
  const segs: { a: P2; b: P2 }[] = [];
  const centers: P2[] = [];
  const toSvg = (pl: Ruler2DPlaced, q: P2): P2 => {
    const w = applyX(pl.xf, q);
    return { x: w.x + pl.ox, y: pl.H - w.y };
  };
  for (const pl of placed) {
    for (const tc of pl.copy.contours) {
      if (tc.op !== 'cut' && tc.op !== 'score') continue;
      for (const s of tc.contour.segs) {
        if (s.k === 'L') {
          segs.push({ a: toSvg(pl, s.a), b: toSvg(pl, s.b) });
        } else {
          centers.push(toSvg(pl, s.c));
          // Sample arc endpoints as vertices
          segs.push({ a: toSvg(pl, s.a), b: toSvg(pl, s.b) });
        }
      }
    }
  }
  return extractFeatures2D(segs, centers);
}

export function handleRuler2DClick(snap: SnapResult2D) {
  const st = useStore.getState();
  const curDraft = st.ruler.draft2d;
  if (!curDraft && snap.kind === 'edge' && snap.edge) {
    const m = measure2D(snap.edge.a, snap.edge.b);
    const pin: RulerPin2D = {
      id: `r2-${++pinSeq}-${Date.now()}`,
      a: snap.edge.a,
      b: snap.edge.b,
      ...m,
      kindA: 'vertex',
      kindB: 'vertex',
      edge: true,
    };
    st.addRulerPin2D(pin);
  } else if (!curDraft) {
    st.setRulerDraft2D({ p: snap.point, kind: snap.kind });
  } else {
    const m = measure2D(curDraft.p, snap.point);
    if (m.dist > 0.05) {
      const pin: RulerPin2D = {
        id: `r2-${++pinSeq}-${Date.now()}`,
        a: curDraft.p,
        b: snap.point,
        ...m,
        kindA: curDraft.kind,
        kindB: snap.kind,
      };
      st.addRulerPin2D(pin);
    } else {
      st.setRulerDraft2D(null);
    }
  }
}

export function snapAt2D(pt: P2, features: Features2D, px: number): SnapResult2D {
  const threshold = Math.max(2, Math.min(20, px * 14));
  return snap2DTarget(pt, features, threshold);
}

function SvgBadge({ kind, p, px }: { kind: RulerSnapKind; p: P2; px: number }) {
  const r = px * 5;
  const sw = px * 1.8;
  const color =
    kind === 'vertex'
      ? '#0d9488'
      : kind === 'midpoint'
        ? '#d97706'
        : kind === 'center'
          ? '#7c3aed'
          : kind === 'edge'
            ? '#0284c7'
            : '#475569';
  return (
    <g transform={`translate(${p.x}, ${p.y})`} pointerEvents="none">
      {kind === 'vertex' && <rect x={-r} y={-r} width={r * 2} height={r * 2} fill="#fff" stroke={color} strokeWidth={sw} />}
      {kind === 'midpoint' && <polygon points={`0,${-r * 1.15} ${r * 1.1},${r * 0.9} ${-r * 1.1},${r * 0.9}`} fill="#fff" stroke={color} strokeWidth={sw} strokeLinejoin="round" />}
      {kind === 'center' && (
        <>
          <circle r={r} fill="#fff" stroke={color} strokeWidth={sw} />
          <circle r={r * 0.32} fill={color} />
        </>
      )}
      {kind === 'edge' && (
        <>
          <line x1={-r} y1={-r} x2={r} y2={r} stroke={color} strokeWidth={sw} strokeLinecap="round" />
          <line x1={r} y1={-r} x2={-r} y2={r} stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {kind === 'free' && <circle r={r * 0.65} fill={color} stroke="#fff" strokeWidth={px} />}
    </g>
  );
}

export function Ruler2DLayer({ hover, px }: { hover: SnapResult2D | null; px: number }) {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const pins = useStore((s) => s.ruler.pins2d);
  const draft = useStore((s) => s.ruler.draft2d);
  const active = tool === 'ruler';

  const preview = useMemo(
    () => (draft && hover ? measure2D(draft.p, hover.point) : null),
    [draft, hover],
  );

  if (!active && !pins.length) return null;

  const pillW = px * 116;
  const pillH = px * 32;

  return (
    <g className="ruler-2d-layer">
      {pins.map((pin) => {
        const mx = (pin.a.x + pin.b.x) * 0.5;
        const my = (pin.a.y + pin.b.y) * 0.5;
        return (
          <g key={pin.id} data-testid="ruler-pin-2d">
            <line
              x1={pin.a.x}
              y1={pin.a.y}
              x2={pin.b.x}
              y2={pin.b.y}
              stroke="#0f766e"
              strokeWidth={px * 2.2}
              strokeLinecap="round"
              pointerEvents="none"
            />
            <circle cx={pin.a.x} cy={pin.a.y} r={px * 3} fill="#0f766e" pointerEvents="none" />
            <circle cx={pin.b.x} cy={pin.b.y} r={px * 3} fill="#0f766e" pointerEvents="none" />
            <foreignObject x={mx - pillW / 2} y={my - pillH - px * 6} width={pillW} height={pillH} style={{ overflow: 'visible' }}>
              <div className="ruler-pill svg-pill" dir="ltr">
                <strong className="ruler-dist">
                  {fmtNum(pin.dist, 1)} {t('unit.mm')}
                </strong>
                <span className="ruler-deltas">
                  {t('ruler.dx')} {fmtNum(Math.abs(pin.dx), 1)} · {t('ruler.dy')} {fmtNum(Math.abs(pin.dy), 1)}
                </span>
                <button
                  type="button"
                  className="ruler-pin-x"
                  aria-label={t('ruler.remove')}
                  title={t('ruler.remove')}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    useStore.getState().removeRulerPin('2d', pin.id);
                  }}
                  data-testid="ruler-pin-remove"
                >
                  ×
                </button>
              </div>
            </foreignObject>
          </g>
        );
      })}

      {active && hover?.kind === 'edge' && hover.edge && (
        <line
          x1={hover.edge.a.x}
          y1={hover.edge.a.y}
          x2={hover.edge.b.x}
          y2={hover.edge.b.y}
          stroke="#0284c7"
          strokeWidth={px * 3.8}
          strokeLinecap="round"
          pointerEvents="none"
        />
      )}

      {active && draft && (
        <circle cx={draft.p.x} cy={draft.p.y} r={px * 4} fill="#ea580c" stroke="#fff" strokeWidth={px} pointerEvents="none" />
      )}

      {active && draft && hover && preview && preview.dist > 0.05 && (
        <g pointerEvents="none">
          <line
            x1={draft.p.x}
            y1={draft.p.y}
            x2={hover.point.x}
            y2={hover.point.y}
            stroke="#ea580c"
            strokeWidth={px * 2}
            strokeDasharray={`${px * 5} ${px * 3}`}
          />
          <foreignObject
            x={(draft.p.x + hover.point.x) * 0.5 - pillW / 2}
            y={(draft.p.y + hover.point.y) * 0.5 - pillH - px * 6}
            width={pillW}
            height={pillH}
            style={{ overflow: 'visible' }}
          >
            <div className="ruler-pill preview svg-pill" dir="ltr">
              <strong className="ruler-dist">
                {fmtNum(preview.dist, 1)} {t('unit.mm')}
              </strong>
              <span className="ruler-deltas">
                {t('ruler.dx')} {fmtNum(Math.abs(preview.dx), 1)} · {t('ruler.dy')} {fmtNum(Math.abs(preview.dy), 1)}
              </span>
            </div>
          </foreignObject>
        </g>
      )}

      {active && hover && <SvgBadge kind={hover.kind} p={hover.point} px={px} />}
    </g>
  );
}

/** Floating HTML bar for clearing/managing 2D Cut Plan ruler pins. */
export function Ruler2DHud() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const pins = useStore((s) => s.ruler.pins2d);
  const draft = useStore((s) => s.ruler.draft2d);
  if (tool !== 'ruler' && !pins.length) return null;
  return (
    <div className="ruler-hud plan-ruler-hud" role="status" data-testid="ruler-hud-2d">
      <Icon name="ruler" size={14} />
      <span>
        {tool === 'ruler'
          ? draft
            ? t('ruler.hintNext')
            : t('ruler.hint2d')
          : (pins.length === 1 ? t('ruler.pinsCountOne') : t('ruler.pinsCount', { n: pins.length }))}
      </span>
      {pins.length > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => useStore.getState().clearRulerPins('2d')}
          data-testid="ruler-clear-2d"
        >
          {t('ruler.clearAll')}
        </button>
      )}
      {tool === 'ruler' && (
        <button
          type="button"
          className="ghost icon-btn"
          aria-label={t('ruler.exit')}
          title={t('ruler.exit')}
          onClick={() => useStore.getState().setTool('select')}
          data-testid="ruler-exit-2d"
        >
          <Icon name="close" size={13} />
        </button>
      )}
    </div>
  );
}
