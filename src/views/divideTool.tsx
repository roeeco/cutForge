// The Divider tool on a box (the owner, 5 December 2026: "the divider tool can be upgraded and differentiated from the
// board tool … explore what else can be achieved"; and an automatic divide on hover): over a compartment it shows the
// divider a click would make (the compartment split across its longer side); over a box, *Divide box…* opens rows ×
// columns with the dividers they make shown before ✓. The dividers made are ordinary ones, each edited as any other,
// and the tool still draws lines as before.
import { useEffect, useMemo } from 'react';
import type { Design, P2, Panel, V3 } from '../model/types';
import { useStore, useT } from '../store/store';
import { toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { panelEdges, rectSketch } from '../model/edges';
import { placeFrame } from '../model/place';
import { dividersOn } from '../model/dividers';
import { frameMatrix, panelGeometry } from './three-geom';
import { STAGE } from './palette';
import { MeshEdges, StageHtml } from './widgets';
import { ConfirmBar, dividerGhost } from './panelTool';
import { divideGrid, splitLine } from '../easy/dividerTools';
import { compartments } from '../easy/objects';

/** A board drawn as a ghost: what a click or ✓ would make. */
function GhostBoard({ d, p }: { d: Design; p: Panel }) {
  const geom = useMemo(() => panelGeometry(d, p, { joints: false }), [d, p]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <group matrixAutoUpdate={false} matrix={frameMatrix(p.frame)} userData={{ noAO: true }}>
      <mesh geometry={geom} raycast={() => null}>
        <meshStandardMaterial color={STAGE.ghost} transparent opacity={STAGE.ghostOpacity} depthWrite={false} />
        <MeshEdges geometry={geom} threshold={25} lineWidth={2} color={STAGE.ghostEdge} />
      </mesh>
    </group>
  );
}

/** The divider a click here would make: the compartment under the pointer split in two across its longer side. */
export function SplitHover({ d, host, at }: { d: Design; host: string; at: P2 }) {
  const ghost = useMemo((): Panel | null => {
    const l = splitLine(d, host, at);
    if (!l) return null;
    const dv = dividerGhost(d, { host, face: 1, pose: 'standing', a: l.a, b: l.b, height: 40, side: 1, drawing: false, divider: true });
    if (!dv || dv.plan.kind !== 'divider') return null;
    const frame = placeFrame(d, dv.gp.place);
    return frame ? { id: 'split-ghost', name: '', w: dv.gp.w, h: dv.gp.h, sketch: rectSketch(dv.gp.w, dv.gp.h), frame, details: [] } : null;
  }, [d, host, at.x, at.y]);
  return ghost ? (
    <group userData={{ splitGhost: true }}>
      <GhostBoard d={d} p={ghost} />
    </group>
  ) : null;
}

type DividePreview = { design: Design; made: string[]; n: number } | null;
const previews = new WeakMap<Design, Map<string, DividePreview>>();

/** A box divided into rows × columns, on a copy of the design (kept for that design): the dividers made, and the compartments. */
export function dividePreview(d: Design, host: string, rows: number, cols: number): DividePreview {
  let m = previews.get(d);
  if (!m) previews.set(d, (m = new Map()));
  const k = `${host}|${rows}|${cols}`;
  if (!m.has(k)) {
    const copy: Design = JSON.parse(JSON.stringify(d));
    const before = new Set(copy.order);
    const made = divideGrid(copy, host, rows, cols);
    m.set(k, made === null ? null : { design: copy, made: copy.order.filter((id) => !before.has(id)), n: compartments(copy, host).length });
  }
  return m.get(k)!;
}

/** Over a box's back wall, at its middle: where *Divide box…* and its bar stand, clear of the dividers they show. */
function overBox(d: Design, host: string): V3 | null {
  const B = d.panels[host];
  if (!B) return null;
  const es = panelEdges(B);
  const xs = es.flatMap((e) => [e.a.x, e.b.x]), ys = es.flatMap((e) => [e.a.y, e.b.y]);
  const walls = Object.values(d.connections)
    .filter((c) => c.grown && c.a.panelId === host && c.dir === 'up' && d.panels[c.b.panelId])
    .map((c) => d.panels[c.b.panelId].h);
  const h = walls.length ? Math.max(...walls) : 40;
  return toWorld(B.frame, (Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...ys), tOf(d, host) + h + 6);
}

const MAX_SPLIT = 12;

/** *Divide box…* over a box with the Divider tool, and once opened, its rows × columns with the dividers shown before ✓. */
export function DivideBox({ d, host }: { d: Design; host: string }) {
  const t = useT();
  const box = useStore((s) => s.divideBox);
  const open = box?.host === host ? box : null;
  const at = useMemo(() => overBox(d, host), [d, host]);
  if (!at) return null;
  const st = () => useStore.getState();
  if (!open)
    return (
      <StageHtml position={at} zIndexRange={[60, 50]}>
        <button className="pill stage-pill" onPointerDown={(e) => e.stopPropagation()} onClick={() => st().set({ divideBox: { host, rows: 2, cols: 2 } })} data-testid="divide-box">
          {t('divide.button')}
        </button>
      </StageHtml>
    );
  const pre = dividePreview(d, host, open.rows, open.cols);
  const had = dividersOn(d, host).length;
  const set = (k: 'rows' | 'cols', v: number) => st().set({ divideBox: { ...open, [k]: Math.max(1, Math.min(MAX_SPLIT, v)) } });
  const ok = () => {
    if (!pre) return;
    st().apply((x) => void divideGrid(x, host, open.rows, open.cols));
    st().set({ divideBox: null });
  };
  const stepper = (k: 'rows' | 'cols') => (
    <span className="divide-field">
      <span className="label">{t(k === 'rows' ? 'divide.rows' : 'divide.cols')}</span>
      <span className="stepper-row">
        <button disabled={open[k] <= 1 || (k === 'rows' ? open.cols : open.rows) * (open[k] - 1) < 2} onClick={() => set(k, open[k] - 1)} aria-label="−" data-testid={`divide-${k}-less`}>
          −
        </button>
        <span className="num" data-testid={`divide-${k}`}>
          {open[k]}
        </span>
        <button disabled={open[k] >= MAX_SPLIT} onClick={() => set(k, open[k] + 1)} aria-label="+" data-testid={`divide-${k}-more`}>
          +
        </button>
      </span>
    </span>
  );
  return (
    <>
      {pre?.made
        .filter((id) => pre.design.panels[id])
        .map((id) => (
          <GhostBoard key={id} d={pre.design} p={pre.design.panels[id]} />
        ))}
      <ConfirmBar at={at} onOk={ok} onCancel={() => st().set({ divideBox: null })} okDisabled={!pre} okLabel={t('divide.go')} testId="divide-bar" okTestId="divide-go" cancelTestId="divide-cancel">
        <span className="divide-fields" dir="auto">
          {stepper('rows')}
          {stepper('cols')}
          <span className={`note ${pre ? '' : 'refused'}`} data-testid="divide-makes">
            {pre ? t('divide.makes', { n: pre.n }) : t('divide.cannot')}
          </span>
          {had > 0 && pre && (
            <span className="note" data-testid="divide-replaces">
              {had === 1 ? t('divide.replacesOne') : t('divide.replaces', { n: had })}
            </span>
          )}
        </span>
      </ConfirmBar>
    </>
  );
}
