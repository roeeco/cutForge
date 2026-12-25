// Printed pictures in the cut plan (cut and print): see-through, cut to the outline of the piece they lie on, and the
// selected one's frame: drag it to move, a corner to resize keeping its proportions (Shift: freely), the knob to turn
// it (15° steps; Shift: 1°). A picture on the face down (back) shows fainter, as seen through the sheet.
import { useRef } from 'react';
import type { Design, P2, Print } from '../model/types';
import type { Contour } from '../geom/types';
import type { NetPanel } from '../model/pieces';
import { contourPathD } from '../export/svg';
import { boardRings, findPrint, imageMatrix, printAxes, printClip, printCorners, printFlip, updatePrint } from '../model/prints';
import { usePreview } from '../io/images';
import { selectPrint, useStore } from '../store/store';

type ToSvg = (panelId: string, p: P2) => P2;
type ToLocal = (panelId: string, p: P2) => P2;

const OPACITY = 0.62, BACK_OPACITY = 0.45;

/** What stands for a printed picture this browser does not have (cut and print: pictures are kept locally). */
export const PrintMissing = () => (
  <pattern id="print-missing" width="0.08" height="0.08" patternUnits="userSpaceOnUse">
    <rect width="0.08" height="0.08" fill="#00000012" />
    <line x1="0" y1="0" x2="0.08" y2="0.08" stroke="#00000030" strokeWidth="0.01" />
  </pattern>
);

/** The prints of one placed copy, cut to its outline (`contours`: the copy's own, in SVG through `pathOf`). */
export function PlanPrints(props: { d: Design; copyKey: string; panels: NetPanel[]; contours: { op: string; contour: Contour }[]; pathOf: (c: Contour) => string; toSvg: ToSvg; /** The picture picked, where the plan has its own way to show it (the optimised dieline's). */ onPick?: (print: Print, panelId: string) => void; /** The one drawn whole there. */ whole?: string | null }) {
  const { d, panels } = props;
  const on = useStore((s) => s.viewPrefs.printsPlan !== false);
  const selPanel = useStore((s) => (s.selection?.kind === 'panel' && !s.selection.ids?.length ? s.selection.id : null));
  const printSel = useStore((s) => s.printSel);
  const items = panels.flatMap((n) => (d.panels[n.panelId]?.prints ?? []).map((print) => ({ panelId: n.panelId, print, mirror: !!n.xf.mirror })));
  if (!on || !items.length) return null;
  const clipId = `prc-${props.copyKey.replace(/[^\w-]/g, '_')}`;
  const clipD = printClip(props.contours).map(props.pathOf).join(' ');
  return (
    <g className="plan-prints" data-testid="plan-prints">
      <defs>
        <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
          <path d={clipD} clipRule="evenodd" />
        </clipPath>
      </defs>
      {items.map(({ panelId, print, mirror }) => {
        const pick = selPanel === panelId || (!!printSel && items.some((x) => (x.print.of ?? x.print.id) === printSel));
        const img = <PlanImage key={`${panelId}/${print.id}`} print={print} panelId={panelId} mirror={mirror} toSvg={props.toSvg} clip={`url(#${clipId})`} pick={pick} sel={(props.whole ?? printSel) === print.id} onPick={() => (props.onPick ? props.onPick(print, panelId) : selectPrint(print.id))} />;
        if (!print.only) return img;
        // kept to its own board: cut to the board's outline too
        const bId = `${clipId}-${print.id.replace(/[^\w-]/g, '_')}`;
        const bd = (print.within ?? boardRings(d, panelId))
          .map((r) => r.map((q) => props.toSvg(panelId, q)))
          .map((r) => `M${r.map((q) => `${q.x} ${q.y}`).join('L')}Z`)
          .join(' ');
        return (
          <g key={`${panelId}/${print.id}`} data-only={print.id}>
            <clipPath id={bId} clipPathUnits="userSpaceOnUse">
              <path d={bd} />
            </clipPath>
            <g clipPath={`url(#${bId})`}>{img}</g>
          </g>
        );
      })}
    </g>
  );
}

/** A print's matrix for an `<image width=1 height=1>` in the plan. */
function matrixOf(print: Print, mirror: boolean, panelId: string, toSvg: ToSvg) {
  const [bl, , tr, tl] = printCorners(print, printFlip(print, mirror)).map((q) => toSvg(panelId, q));
  return `matrix(${imageMatrix(tl, tr, bl).join(' ')})`;
}

function PlanImage({ print, panelId, mirror, toSvg, clip, pick, sel, onPick }: { print: Print; panelId: string; mirror: boolean; toSvg: ToSvg; clip: string; pick: boolean; sel: boolean; onPick: () => void }) {
  const pv = usePreview(print.image);
  const m = matrixOf(print, mirror, panelId, toSvg);
  const back = print.face === 'back';
  const onDown = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    onPick();
  };
  const missing = pv === 'missing' || !pv;
  return (
    <g data-print={print.id}>
      {/* the selected picture whole, faint, so what the outline cuts off can be seen */}
      {sel && !missing && <image href={pv.url} width={1} height={1} preserveAspectRatio="none" transform={m} opacity={0.16} pointerEvents="none" />}
      <g clipPath={clip}>
        {missing ? (
          <rect width={1} height={1} transform={m} fill={pv === 'missing' ? 'url(#print-missing)' : '#00000010'} pointerEvents={pick ? 'all' : 'none'} onPointerDown={pick ? onDown : undefined} />
        ) : (
          <image href={pv.url} width={1} height={1} preserveAspectRatio="none" transform={m} opacity={back ? BACK_OPACITY : OPACITY} style={{ cursor: pick ? 'pointer' : undefined }} pointerEvents={pick ? 'visiblePainted' : 'none'} onPointerDown={pick ? onDown : undefined} data-testid={`print-${print.id}`} />
        )}
      </g>
    </g>
  );
}

type Gesture =
  | { kind: 'move'; start: P2; c0: P2 }
  | { kind: 'corner'; k: number; anchor: P2; w0: number; h0: number }
  | { kind: 'turn'; a0: number; rot0: number };

/** The selected print's frame and handles (`px`: mm a screen pixel). */
export function PrintGizmo({ d, panelId, mirror, toSvg, toLocal, svgPoint, px }: { d: Design; panelId: string; mirror: boolean; toSvg: ToSvg; toLocal: ToLocal; svgPoint: (ev: { clientX: number; clientY: number }) => P2; px: number }) {
  const id = useStore((s) => s.printSel);
  const g = useRef<Gesture | null>(null);
  const f = id ? findPrint(d, id) : null;
  if (!f || f.panelId !== panelId) return null;
  const pr = f.print;
  const flip = printFlip(pr, mirror);
  const ax = printAxes(pr, flip);
  const corners = printCorners(pr, flip);
  const cs = corners.map((q) => toSvg(panelId, q));
  const local = (ev: { clientX: number; clientY: number }) => toLocal(panelId, svgPoint(ev));
  const dot = (a: P2, b: P2) => a.x * b.x + a.y * b.y;
  const begin = (ev: React.PointerEvent, gesture: Gesture) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    g.current = gesture;
    const st = useStore.getState();
    const onMove = (e: PointerEvent) => {
      const q = local(e);
      const ge = g.current;
      if (!ge) return;
      st.preview((dd) => {
        if (ge.kind === 'move') updatePrint(dd as Design, pr.id, { cx: ge.c0.x + q.x - ge.start.x, cy: ge.c0.y + q.y - ge.start.y });
        else if (ge.kind === 'corner') {
          // the corner dragged, the one opposite fixed; its signs along the picture's width and height
          const su = ge.k === 1 || ge.k === 2 ? 1 : -1, sv = ge.k >= 2 ? 1 : -1;
          const rel = { x: q.x - ge.anchor.x, y: q.y - ge.anchor.y };
          let w = Math.max(1, dot(rel, ax.u) * su), h = Math.max(1, dot(rel, ax.v) * sv);
          if (!e.shiftKey) {
            // keep the proportions: the nearest size on the diagonal
            const s = Math.max(1 / Math.min(ge.w0, ge.h0), (w * ge.w0 + h * ge.h0) / (ge.w0 * ge.w0 + ge.h0 * ge.h0));
            w = ge.w0 * s;
            h = ge.h0 * s;
          }
          const c = { x: ge.anchor.x + (su * w * ax.u.x + sv * h * ax.v.x) / 2, y: ge.anchor.y + (su * w * ax.u.y + sv * h * ax.v.y) / 2 };
          updatePrint(dd as Design, pr.id, { cx: c.x, cy: c.y, w, h });
        } else {
          const a = (Math.atan2(q.y - pr.cy, q.x - pr.cx) * 180) / Math.PI;
          const step = e.shiftKey ? 1 : 15;
          // both of the picture's axes turn counter-clockwise with `rot`, mirrored or not
          let rot = ge.rot0 + a - ge.a0;
          rot = Math.round(rot / step) * step;
          rot = ((((rot + 180) % 360) + 360) % 360) - 180;
          updatePrint(dd as Design, pr.id, { rot });
        }
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      g.current = null;
      useStore.getState().commit();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const hs = 9 * px;
  const poly = cs.map((q) => `${q.x},${q.y}`).join(' ');
  // the turn knob: off the middle of the picture's top edge, outwards
  const topMid = { x: (cs[2].x + cs[3].x) / 2, y: (cs[2].y + cs[3].y) / 2 };
  const ctr = toSvg(panelId, { x: pr.cx, y: pr.cy });
  const out = { x: topMid.x - ctr.x, y: topMid.y - ctr.y };
  const ol = Math.hypot(out.x, out.y) || 1;
  const knob = { x: topMid.x + (out.x / ol) * 26 * px, y: topMid.y + (out.y / ol) * 26 * px };
  return (
    <g className="print-gizmo" data-testid="print-gizmo">
      <polygon points={poly} fill="transparent" stroke="#1fb8ac" strokeWidth={1.5 * px} strokeDasharray={pr.face === 'back' ? `${5 * px} ${3 * px}` : undefined} style={{ cursor: 'move' }} onPointerDown={(ev) => begin(ev, { kind: 'move', start: local(ev), c0: { x: pr.cx, y: pr.cy } })} data-testid="print-move" />
      <line x1={topMid.x} y1={topMid.y} x2={knob.x} y2={knob.y} stroke="#1fb8ac" strokeWidth={1.2 * px} pointerEvents="none" />
      <circle cx={knob.x} cy={knob.y} r={hs * 0.6} fill="#fff" stroke="#1fb8ac" strokeWidth={1.5 * px} style={{ cursor: 'grab' }} onPointerDown={(ev) => {
        const q = local(ev);
        begin(ev, { kind: 'turn', a0: (Math.atan2(q.y - pr.cy, q.x - pr.cx) * 180) / Math.PI, rot0: pr.rot ?? 0 });
      }} data-testid="print-turn" />
      {cs.map((q, k) => (
        <rect key={k} x={q.x - hs / 2} y={q.y - hs / 2} width={hs} height={hs} fill="#fff" stroke="#1fb8ac" strokeWidth={1.5 * px} style={{ cursor: k % 2 ? 'nesw-resize' : 'nwse-resize' }} onPointerDown={(ev) => begin(ev, { kind: 'corner', k, anchor: corners[(k + 2) % 4], w0: pr.w, h0: pr.h })} data-testid={`print-corner-${k}`} />
      ))}
    </g>
  );
}
