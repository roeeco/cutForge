// The flat view of the optimised dieline (OPTIMISE_PLAN.md §3 and §7), in place of the cut plan while it is the one
// chosen. It is looked at and measured, never edited: its boards are not the design's. Clicking a board or a shape on it
// selects the design's own one it stands for, which the card beside it and the 3D view then show. A printed picture is the
// exception: it changes no cut, so one is dropped, moved, sized and turned here as on the design's own dieline
// (src/model/carryPrints.ts lays the design's pictures on these boards).
import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { applyX, invertPoint, pointInPolygon, xformContour } from '../geom/vec';
import { withPrints } from '../model/carryPrints';
import { toLocal, toWorld } from '../model/frame';
import { boardRings, findPrint, hasPrints, netMirror, printAt, printFlip, printUV } from '../model/prints';
import type { Print } from '../model/types';
import { isImageFile } from '../io/images';
import { insertPicture } from '../ui/insertPicture';
import { tellUser } from '../ui/AppDialog';
import { PlanPrints, PrintGizmo, PrintMissing } from './prints2d';
import type { Vec2 } from '../geom/types';
import { placementXform, sheetGroups, type PieceCopy } from '../model/pack';
import { pieceRoot } from '../model/pieces';
import { panelLabel } from '../model/names';
import { contourPathD } from '../export/svg';
import { LAYERS } from '../export/layers';
import { annotations, glueAreaPolys } from '../export/annotate';
import { optimise } from '../templates/optimise';
import { selectedDetailIds, selectedPanelIds, selectPrint, uiDir, useStore, useT } from '../store/store';
import { materialName } from '../ui/materialName';
import { Icon } from '../ui/icons';
import { DielineSwitch } from '../ui/Optimise';
import { EMPTY_FEATURES_2D, type SnapResult2D } from '../model/ruler';
import { useViewBox, type VB } from './canvas2d';
import { MATERIAL_COLORS, boardTintCss } from './palette';
import { SheetChip, planFreeArea, scoreDashArray } from './Plan2D';
import { Ruler2DHud, Ruler2DLayer, buildPlacedFeatures2D, handleRuler2DClick, snapAt2D } from './Ruler2D';
import { useWide } from './useWide';
import { useLayout } from '../ui/useLayout';

const Preview3D = lazy(() => import('./Preview3D').then((m) => ({ default: m.Preview3D })));

const GAP = 40;

type Placed = { copy: PieceCopy; xf: ReturnType<typeof placementXform>; ox: number; H: number };

export function OptimisedPlan() {
  const t = useT();
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selection);
  const hoverPart = useStore((s) => s.hoverPart);
  const tool = useStore((s) => s.tool);
  const dims = useStore((s) => !!s.viewPrefs.planDims);
  const folded = useStore((s) => s.viewPrefs.netPreview !== false);
  const textDir = useStore((s) => (s.lang === 'he' ? 'rtl' : 'ltr'));
  const wide = useWide(1200);
  const svgRef = useRef<SVGSVGElement>(null);
  const printSel = useStore((s) => s.printSel);
  const printsOn = useStore((s) => s.viewPrefs.printsPlan !== false);
  // while a picture is dragged the dieline stays as it is: only the pictures are laid on it again
  const held = useStore((s) => (s.printSel ? s.txnBase : null));
  const o = useMemo(() => optimise(held ?? d), [held ?? d]);
  const cut = useMemo(() => (!o.ok ? d : held ? withPrints(d, o.design, o.bottoms) : o.design), [o, held && d]);

  const laid = useLayout(cut);
  const layout = useMemo(() => {
    const { copies, placements } = laid;
    const slots: { mat: string; i: number; ox: number; W: number; H: number; profile: ReturnType<typeof sheetGroups>[number]['profile'] }[] = [];
    let x = 0;
    for (const g of sheetGroups(cut, placements))
      for (let i = 0; i < g.sheets; i++) {
        slots.push({ mat: g.mat, i, ox: x, W: g.sizes[i].w, H: g.sizes[i].h, profile: g.profile });
        x += g.sizes[i].w + GAP;
      }
    const placed = copies.flatMap((copy): Placed[] => {
      const pl = placements[copy.key];
      const k = pl && (slots.find((s) => s.mat === (pl.mat ?? cut.material.id) && s.i === pl.sheet) ?? slots[0]);
      return k ? [{ copy, xf: placementXform(pl, copy.h, copy.w), ox: k.ox, H: k.H }] : [];
    });
    return { slots, placed };
  }, [cut, laid]);

  const fitVB = (): VB => {
    const last = layout.slots[layout.slots.length - 1];
    const W = last ? last.ox + last.W : cut.material.sheetW, H = Math.max(1, ...layout.slots.map((s) => s.H));
    const { cw, ch, left, right, topPx, bottomPx } = planFreeArea(svgRef.current);
    const aw = Math.max(200, cw - left - right), ah = Math.max(160, ch - topPx - bottomPx);
    const k = Math.min(aw / W, ah / H);
    return { x: -(left + (aw - W * k) / 2) / k, y: -(topPx + (ah - H * k) / 2) / k, w: cw / k, h: ch / k };
  };
  const { vb, setVB, svgPoint, mmPerPx, onWheel, zoom, panFrom } = useViewBox(svgRef, `optimised:${d.id}`, fitVB);
  const px = mmPerPx();
  const features = useMemo(() => (tool === 'ruler' ? buildPlacedFeatures2D(layout.placed) : EMPTY_FEATURES_2D), [tool, layout]);
  const [hover, setHover] = useState<SnapResult2D | null>(null);

  const bottoms = o.ok ? o.bottoms : new Map<string, string>();
  const ownShapes = useMemo(() => new Set(Object.values(d.panels).flatMap((p) => p.details.map((x) => x.id))), [d]);
  const boards = new Set(selectedPanelIds(sel)), shapes = new Set(selectedDetailIds(sel));
  const at = (pl: Placed, q: Vec2): Vec2 => {
    const r = applyX(pl.xf, q);
    return { x: r.x + pl.ox, y: pl.H - r.y };
  };
  /** A board's own point on the sheet. */
  const onSheet = (pl: Placed, panelId: string, q: Vec2): Vec2 => {
    const n = applyX(pl.copy.panels.find((x) => x.panelId === panelId)!.xf, q);
    return at(pl, { x: n.x - pl.copy.origin.x, y: n.y - pl.copy.origin.y });
  };

  const outer = (pl: Placed) =>
    pl.copy.contours
      .filter((c) => c.role === 'outer')
      .map((c) => contourPathD(xformContour(pl.xf, c.contour), pl.H, pl.ox, 0))
      .join(' ');
  /** The board of this dieline whose part of the selected picture is held (`Print.of`): the one clicked, else its own. */
  const [grip, setGrip] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const holding = useMemo(() => {
    const f = printSel ? findPrint(d, printSel) : null;
    if (!f || !printsOn) return null;
    const parts = layout.placed
      .filter((pl) => pl.copy.copy === 0)
      .flatMap((pl) => pl.copy.panels.flatMap((n) => (cut.panels[n.panelId]?.prints ?? []).filter((x) => (x.of ?? x.id) === printSel).map((part) => ({ pl, n, part }))));
    const at = parts.find((x) => x.part.id === grip) ?? parts.find((x) => x.n.panelId === f.panelId) ?? parts[0];
    if (!at) return null;
    // the picture as the design has it and as it lies here: a point of its board, by where it is on the picture
    const mirror = netMirror(d, f.panelId), own = printFlip(f.print, mirror), here = printFlip(at.part, !!at.n.xf.mirror);
    const via = (from: Print, a: boolean, to: Print, b: boolean, q: Vec2) => printAt(to, b, ...printUV(from, a, q));
    return {
      panelId: f.panelId,
      mirror,
      part: at.part.id,
      toSvg: (q: Vec2) => onSheet(at.pl, at.n.panelId, via(f.print, own, at.part, here, q)),
      toLocal: (s: Vec2) => {
        const q = invertPoint(at.pl.xf, { x: s.x - at.pl.ox, y: at.pl.H - s.y }), o = at.pl.copy.origin;
        return via(at.part, here, f.print, own, invertPoint(at.n.xf, { x: q.x + o.x, y: q.y + o.y }));
      },
    };
  }, [d, cut, layout, printSel, printsOn, grip]);
  /** A picture dropped on a board here is the design's, on that board alone: past its edges other boards lie here than there. */
  const dropPicture = (file: File, s: Vec2) => {
    for (const pl of layout.placed) {
      const q = invertPoint(pl.xf, { x: s.x - pl.ox, y: pl.H - s.y });
      for (const n of pl.copy.panels) {
        const P = d.panels[n.panelId], Q = cut.panels[n.panelId];
        if (!P || !Q) continue;
        const b = invertPoint(n.xf, { x: q.x + pl.copy.origin.x, y: q.y + pl.copy.origin.y });
        if (!boardRings(cut, n.panelId).some((r) => pointInPolygon(b, r))) continue;
        const at = toLocal(P.frame, toWorld(Q.frame, b.x, b.y));
        return void insertPicture(file, t, { panelId: n.panelId, at: { x: at.x, y: at.y }, only: true });
      }
    }
    void tellUser(t('print.dropOnPiece'));
  };
  /** Hovering and clicking a board here does it to the design's own. */
  const picks = (id: string) => ({
    onPointerEnter: () => useStore.getState().set({ hoverPart: id }),
    onPointerLeave: () => useStore.getState().hoverPart === id && useStore.getState().set({ hoverPart: null }),
    onPointerDown: (ev: React.PointerEvent) => {
      if (tool === 'ruler' || ev.button !== 0) return;
      ev.stopPropagation();
      useStore.getState().clickPanel(id, ev.shiftKey || ev.ctrlKey || ev.metaKey);
    },
  });
  return (
    <div className="cutplan optimised" data-testid="optimised-plan" data-pieces={layout.placed.length} data-sheets={layout.slots.length}>
      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(ev) => {
          if (tool === 'ruler' && ev.button === 0) return handleRuler2DClick(snapAt2D(svgPoint(ev), features, px));
          if (ev.button === 0) useStore.getState().select(null);
          panFrom(ev);
        }}
        onPointerMove={(ev) => tool === 'ruler' && setHover(snapAt2D(svgPoint(ev), features, px))}
        onPointerLeave={() => hover && setHover(null)}
        className={dropOver ? 'drop-over' : undefined}
        onDragOver={(e) => {
          if (!Array.from(e.dataTransfer.items ?? []).some((it) => it.kind === 'file')) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!dropOver) setDropOver(true);
        }}
        onDragLeave={() => dropOver && setDropOver(false)}
        onDrop={(e) => {
          setDropOver(false);
          const file = Array.from(e.dataTransfer.files ?? []).find(isImageFile);
          if (!file) return;
          e.preventDefault();
          dropPicture(file, svgPoint(e));
        }}
      >
        <defs>
          <pattern id="opt-flutes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform={cut.material.grain === 'x' ? 'rotate(90)' : undefined}>
            <line x1="0" y1="0" x2="0" y2="4" stroke="#7a5a30" strokeOpacity="0.07" strokeWidth="0.6" />
          </pattern>
          <PrintMissing />
        </defs>
        {layout.slots.map((k) => {
          const fs = Math.max(8, px * 12);
          return (
            <g key={`${k.mat}#${k.i}`}>
              <rect x={k.ox} y={0} width={k.W} height={k.H} rx={2} className="sheet" fill={MATERIAL_COLORS[k.profile.kind].sheet} />
              {k.profile.kind === 'corrugated' && <rect x={k.ox} y={0} width={k.W} height={k.H} fill="url(#opt-flutes)" pointerEvents="none" />}
              <rect x={k.ox + cut.sheetMargin} y={cut.sheetMargin} width={k.W - 2 * cut.sheetMargin} height={k.H - 2 * cut.sheetMargin} className="sheet-margin" strokeWidth={px} />
              <SheetChip x={k.ox} fs={fs} px={px} dir={textDir} swatch={MATERIAL_COLORS[k.profile.kind].face} text={`${t('view.sheet', { n: k.i + 1 })} · ${materialName(t, k.profile)} · ${k.W} × ${k.H} ${t('unit.mm')}`} />
            </g>
          );
        })}
        {layout.placed.map((pl) => {
          const walls = pl.copy.panels.filter((n) => bottoms.has(n.panelId)), base = walls.length ? bottoms.get(walls[0].panelId)! : null;
          return (
          <g key={pl.copy.key} data-piece={pl.copy.pieceKey}>
            <path d={outer(pl)} className="piece" fillRule="evenodd" fill={boardTintCss(cut, pieceRoot(pl.copy.pieceKey), 0)} fillOpacity={0.75} stroke={LAYERS.cut.hex} strokeWidth={px} />
            {/* the flaps of the bottom: what hangs under the walls' feet, for the design's own bottom */}
            {base && (
              <>
                <clipPath id={`opt-under-${pl.copy.key}`}>
                  {walls.map((n) => {
                    const p = cut.panels[n.panelId];
                    return p && <polygon key={n.panelId} points={[{ x: 0, y: 0 }, { x: p.w, y: 0 }, { x: p.w, y: -2000 }, { x: 0, y: -2000 }].map((q) => onSheet(pl, n.panelId, q)).map((q) => `${q.x},${q.y}`).join(' ')} />;
                  })}
                </clipPath>
                <path
                  d={outer(pl)}
                  fillRule="evenodd"
                  clipPath={`url(#opt-under-${pl.copy.key})`}
                  className={`opt-board${boards.has(base) ? ' sel' : ''}${hoverPart === base ? ' hov' : ''}`}
                  strokeWidth={px * 2}
                  {...picks(base)}
                  data-testid={pl.copy.copy === 0 ? 'opt-bottom' : undefined}
                />
              </>
            )}
            {/* each board, to pick the design's own one by */}
            {pl.copy.panels.map((n) => {
              const p = cut.panels[n.panelId], mine = n.panelId;
              if (!p || !d.panels[mine]) return null;
              const pts = [{ x: 0, y: 0 }, { x: p.w, y: 0 }, { x: p.w, y: p.h }, { x: 0, y: p.h }].map((q) => onSheet(pl, n.panelId, q));
              return (
                <polygon
                  key={n.panelId}
                  points={pts.map((q) => `${q.x},${q.y}`).join(' ')}
                  className={`opt-board${boards.has(mine) ? ' sel' : ''}${hoverPart === mine ? ' hov' : ''}`}
                  strokeWidth={px * 2}
                  {...picks(mine)}
                  data-testid={pl.copy.copy === 0 ? `opt-board-${n.panelId}` : undefined}
                  data-from={mine}
                />
              );
            })}
            <PlanPrints
              d={cut}
              copyKey={pl.copy.key}
              panels={pl.copy.panels}
              contours={pl.copy.contours}
              pathOf={(c) => contourPathD(xformContour(pl.xf, c), pl.H, pl.ox, 0)}
              toSvg={(pid, q) => onSheet(pl, pid, q)}
              onPick={(x) => {
                setGrip(x.id);
                selectPrint(x.of ?? x.id);
              }}
              whole={holding?.part ?? null}
            />
            {pl.copy.contours
              .filter((c) => c.role !== 'outer')
              .map((c, i) => {
                const mine = c.ref?.detailId && ownShapes.has(c.ref.detailId) ? c.ref.detailId : undefined;
                const on = !!mine && shapes.has(mine);
                return (
                  <path
                    key={i}
                    d={contourPathD(xformContour(pl.xf, c.contour), pl.H, pl.ox, 0)}
                    className={`detail op-${c.op}${c.ref?.foldId ? ' fold-line' : ''}${on ? ' sel' : ''}`}
                    stroke={on ? '#1fb8ac' : LAYERS[c.op].hex}
                    strokeWidth={px * (on ? 2.5 : 1)}
                    strokeDasharray={c.op === 'score' && !c.contour.closed ? scoreDashArray(c.contour) : undefined}
                    pointerEvents={mine ? undefined : 'none'}
                    onPointerDown={
                      mine
                        ? (ev) => {
                            if (tool === 'ruler' || ev.button !== 0) return;
                            ev.stopPropagation();
                            useStore.getState().clickDetail(mine, ev.shiftKey || ev.ctrlKey || ev.metaKey);
                          }
                        : undefined
                    }
                    data-testid={mine && pl.copy.copy === 0 ? `opt-shape-${mine}` : undefined}
                  />
                );
              })}
            {pl.copy.copy === 0 &&
              pl.copy.panels.map((n) => {
                const p = cut.panels[n.panelId];
                if (!p) return null;
                const name = panelLabel(cut, n.panelId, t);
                const c = onSheet(pl, n.panelId, { x: p.w / 2, y: p.h / 2 }), side = onSheet(pl, n.panelId, { x: p.w, y: p.h / 2 });
                const w = 2 * Math.hypot(side.x - c.x, side.y - c.y), across = Math.abs(side.x - c.x) >= Math.abs(side.y - c.y);
                const flat = across ? w : (p.h * w) / Math.max(1, p.w);
                // a name wider than its board is left out: the board says it when it is picked
                const fs = Math.max(6, px * 12);
                return name.length * fs * 0.55 > flat ? null : (
                  <text key={n.panelId} x={c.x} y={c.y} className="piece-label" fontSize={fs} textAnchor="middle" direction={textDir} pointerEvents="none">
                    {name}
                  </text>
                );
              })}
            {dims &&
              glueAreaPolys(cut, pl.copy).map((poly, k) => (
                <polygon key={`g${k}`} className="plan-glue-area" pointerEvents="none" points={poly.map((q) => at(pl, q)).map((q) => `${q.x},${q.y}`).join(' ')} />
              ))}
            {dims &&
              annotations(cut, pl.copy, (id) => panelLabel(cut, id, t), t('unit.mm'))
                .filter((a) => a.kind !== 'name')
                .map((a, k) => {
                  const q = at(pl, a.at);
                  return (
                    <text key={`a${k}`} x={q.x} y={q.y} className={`plan-ann ann-${a.kind}`} fontSize={Math.max(a.size, px * 10)} textAnchor={a.kind === 'size' ? 'start' : 'middle'} pointerEvents="none" direction="ltr">
                      {a.kind === 'glue' ? t('ann.glue') : a.text}
                    </text>
                  );
                })}
          </g>
          );
        })}
        {holding && tool !== 'ruler' && <PrintGizmo d={d} panelId={holding.panelId} mirror={holding.mirror} toSvg={(_, q) => holding.toSvg(q)} toLocal={(_, q) => holding.toLocal(q)} svgPoint={svgPoint} px={px} />}
        {tool === 'ruler' && <Ruler2DLayer hover={hover} px={px} />}
      </svg>
      <div className="plan-dock" dir={uiDir()}>
        <DielineSwitch />
        <div className="cluster">
          <button onClick={() => zoom(0.8)} aria-label={t('view.zoomIn')} title={t('view.zoomIn')}>
            <Icon name="plus" />
          </button>
          <button onClick={() => zoom(1.25)} aria-label={t('view.zoomOut')} title={t('view.zoomOut')}>
            <Icon name="minus" />
          </button>
          <button onClick={() => setVB(fitVB())} aria-label={t('view.fit')} title={t('view.fit')} data-testid="fit-view">
            <Icon name="fit" />
          </button>
        </div>
        <button className={dims ? 'on' : ''} aria-pressed={dims} onClick={() => useStore.getState().setPrefs({ planDims: !dims })} data-testid="plan-dims">
          {t('ann.dims')}
        </button>
        <button type="button" className={tool === 'ruler' ? 'on' : ''} aria-pressed={tool === 'ruler'} onClick={() => useStore.getState().setTool(tool === 'ruler' ? 'select' : 'ruler')} title={`${t('tool.ruler')} (I)`} data-testid="plan-ruler-btn">
          <Icon name="ruler" size={14} /> {t('tool.ruler')}
        </button>
        {hasPrints(d) && (
          <button className={printsOn ? 'on' : ''} aria-pressed={printsOn} onClick={() => useStore.getState().setPrefs({ printsPlan: printsOn ? false : undefined })} data-testid="plan-prints-toggle">
            {t('print.show')}
          </button>
        )}
        {wide && (
          <button className={folded ? 'on' : ''} aria-pressed={folded} onClick={() => useStore.getState().setPrefs({ netPreview: folded ? false : undefined })} data-testid="optimised-fold-toggle">
            {t('opt.fold')}
          </button>
        )}
      </div>
      {wide && folded && o.ok && (
        <figure className="opt-inset" data-testid="optimised-folded" aria-label={t('opt.folded')}>
          <Suspense fallback={null}>
            <Preview3D design={cut} />
          </Suspense>
        </figure>
      )}
      <div className="plan-bottom">
        <Ruler2DHud />
        {tool !== 'ruler' && (
          <div className="view-hint" dir={uiDir()}>
            {t('opt.pick')}
          </div>
        )}
      </div>
    </div>
  );
}
