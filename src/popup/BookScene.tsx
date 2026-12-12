import { useId, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { usePreview } from '../io/images';
import type { P2 } from '../model/types';
import { STRIP, TAB, artBase, artBottom, artLeft, hasStep, opening, points, posed, remaining, supportHeight, type Art, type ArtCorner, type Book, type Layer, type Support } from './model';
import { layerStep, mechanismsFor, stepPose, stepRise, vFoldPattern, vFoldPose, type Mechanism, type Point3, type VFold } from './mechanisms';
import { projection, svgMatrix, type Camera } from './camera';
import { DEFAULT_SPREAD } from './sizes';
import { sampleImage, sampleKind } from './sample';

const pair = ({ x, y }: P2) => `${x},${y}`;
const polygon = (pts: P2[]) => pts.map(pair).join(' ');
const path = (pts: P2[]) => `M${polygon(pts)}Z`;

export function ArtworkImage({ art, thumbnail = false, x = 0, y = 0, w = art.w, h = art.h }: { art: Art; thumbnail?: boolean; x?: number; y?: number; w?: number; h?: number }) {
  const kind = sampleKind(art.id);
  const preview = usePreview(kind ? undefined : art.id);
  const url = kind ? sampleImage(kind).url : typeof preview === 'object' ? preview.url : undefined;
  if (thumbnail) return url ? <img src={url} alt="" draggable={false} /> : <span className="popup-art-fallback" aria-hidden="true">▧</span>;
  return url ? <image href={url} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid meet" pointerEvents="none" /> : null;
}

export function ArtImage({ layer, thumbnail = false }: { layer: Layer; thumbnail?: boolean }) {
  return <ArtworkImage art={layer.art} w={layer.w} h={layer.h} thumbnail={thumbnail} />;
}

export function PaperArt({ layer, face = true }: { layer: Layer; face?: boolean }) {
  const id = useId();
  const poly = polygon(points(layer.surface === 'stand' ? layer : { ...layer, outline: undefined }).map((p) => ({ x: p.x, y: layer.h - p.y })));
  return (
    <>
      <defs><clipPath id={id}><polygon points={poly} /></clipPath></defs>
      {layer.surface === 'stand' && <polygon points={poly} fill={face ? '#f5ebd7' : '#e8d9bd'} stroke="#9f8d74" strokeWidth=".35" />}
      {face && <g clipPath={`url(#${id})`}><ArtImage layer={layer} /></g>}
    </>
  );
}

type Props = {
  book: Book; angle: number; camera: Camera; selected?: Layer; supports: Map<string, Support>;
  mechanismId?: string; blockedMechanisms: ReadonlyMap<string, string>;
  lesson: boolean; closing: boolean; sceneRef: RefObject<SVGSVGElement | null>; label: string;
  outsideLabel: (n: number) => string; depthLabel: (n: number) => string;
  onSelect: (e: ReactPointerEvent<SVGGElement>, layer: Layer) => void;
  resizeLabel: (corner: ArtCorner) => string;
  onResize: (e: ReactPointerEvent<SVGGElement>, layer: Layer, corner: ArtCorner) => void;
  onResizeKey: (layer: Layer, corner: ArtCorner, delta: number) => void;
  onMechanism: (e: ReactPointerEvent<SVGGElement>, m: Mechanism) => void;
  drop?: { x: number; y: number; surface: 'stand' | 'back' };
};

export function BookScene({ book, angle, camera, selected, mechanismId, blockedMechanisms, supports, lesson, closing, sceneRef, label, outsideLabel, depthLabel, onSelect, onMechanism, onResize, onResizeKey, resizeLabel, drop }: Props) {
  const id = useId();
  const view = projection(angle, camera, book.size), { at } = view;
  const allMechanisms = mechanismsFor(book);
  const floor = polygon(view.floorPoints);
  const back = polygon(view.backPoints);
  const ink = book.layers.some((l) => l.art.id === 'sample:sun') ? '#a5c6ce' : '#efe5cf';
  const stand = book.layers.filter((l) => l.surface === 'stand');
  const selectedSupport = selected && supports.get(selected.id);
  const cutaway = angle < 26;
  const backLast = cutaway || !view.front;
  const cutouts = allMechanisms.flatMap((m) => {
    if (m.kind !== 'step') return [];
    const a = m.x, b = m.x + m.width, d = m.depth, h = stepRise(m);
    return [{ floor: path([at(a, 0), at(b, 0), at(b, d), at(a, d)]), back: path([at(a, 0), at(b, 0), at(b, 0, h), at(a, 0, h)]) }];
  });
  const sceneLayer = (l: Layer, face: boolean) => {
    const poly = polygon(points(l.surface === 'stand' ? l : { ...l, outline: undefined }).map((p) => ({ x: p.x, y: l.h - p.y })));
    const active = l.id === selected?.id && (!closing || lesson);
    return (
      <g key={l.id} className={lesson || closing ? undefined : 'popup-placed'} data-layer={l.id} transform={view.artFrame(l).transform} onPointerDown={(e) => onSelect(e, l)}>
        {l.surface === 'stand' && <polygon points={poly} transform="translate(.65 .9)" fill="#6f5f45" opacity=".36" />}
        <PaperArt layer={l} face={face} />
        <polygon points={poly} fill="transparent" stroke={active ? (lesson ? '#f7bc55' : '#157f75') : 'none'} strokeWidth={active ? '2' : 0} vectorEffect="non-scaling-stroke" />
      </g>
    );
  };
  const cover = (transparent: boolean) => (
    <g opacity={transparent ? 0.46 : 1} pointerEvents={transparent ? 'none' : undefined} clipPath={`url(#${id}-back)`}>
      <polygon points={back} fill={ink} stroke={transparent ? '#739caa' : '#e5eeea'} strokeWidth="2" />
      <polygon points={back} filter={`url(#${id}-grain)`} />
      {(view.front || transparent) && book.layers.filter((l) => l.surface === 'back').map((l) => sceneLayer(l, true))}
    </g>
  );
  const order = (pts: Point3[]) => pts.reduce((sum, p) => sum + view.depth(p), 0) / pts.length;
  const mechanisms = allMechanisms.map((m) => {
    const stroke = blockedMechanisms.has(m.id) ? '#b95938' : m.id === (mechanismId ?? selected?.id) ? '#157f75' : '#a99170';
    const active = m.id === (mechanismId ?? selected?.id);
    const classes = closing ? undefined : 'popup-placed';
    if (m.kind === 'step') {
      const { floor: feet, ridge, back: hinge } = stepPose(m, angle);
      const layer = stand.find((l) => l.id === m.id);
      const paintArtAbove = view.front || cutaway;
      const art = layer && sceneLayer(layer, paintArtAbove);
      const panels = [
        { pts: [...feet, ...ridge.slice().reverse()], fill: '#e5c89a' },
        { pts: [...hinge, ...ridge.slice().reverse()], fill: '#f7e3b8' },
      ].sort((a, b) => order(a.pts) - order(b.pts));
      return { depth: order([...feet, ...hinge]), element: <g key={m.id} data-mechanism={m.id} data-mechanism-kind={m.kind} className={classes} onPointerDown={(e) => layer ? onSelect(e, layer) : onMechanism(e, m)}>
        {!paintArtAbove && art}
        {panels.map((panel, i) => <polygon key={i} points={polygon(panel.pts.map(view.project))} fill={panel.fill} stroke={stroke} strokeWidth={active ? 2.1 : 1} />)}
        <polyline points={polygon(ridge.map(view.project))} stroke={active ? '#b78a42' : '#9b815e'} fill="none" strokeWidth="1.1" strokeDasharray="4 3" pointerEvents="none" />
        {paintArtAbove && art}
      </g> };
    }
    const pose = vFoldPose(m, angle);
    const wings = [{ tip: pose.floor, sign: 1, fill: '#c57c63' }, { tip: pose.back, sign: -1, fill: '#dda287' }]
      .sort((a, b) => view.depth(a.tip) - view.depth(b.tip));
    return { depth: order([pose.floor, pose.back, pose.ridge]), element: <g key={m.id} data-mechanism={m.id} data-mechanism-kind={m.kind} className={classes} onPointerDown={(e) => onMechanism(e, m)}>
      {wings.map((wing) => <VFoldFace key={wing.sign} fold={m} here={view.project(pose.root)} tip={view.project(wing.tip)}
        ridge={view.project(pose.ridge)} sign={wing.sign} fill={wing.fill} stroke={stroke} active={active} />)}
      <polyline points={polygon([view.project(pose.root), view.project(pose.ridge)])} fill="none" stroke={active ? '#e9ce9e' : '#9e5239'} strokeWidth="1" pointerEvents="none" />
    </g> };
  });
  const spineSegments = [{ x: 0, end: 0 }, ...allMechanisms.filter((m) => m.kind === 'step')
    .map((m) => ({ x: m.x, end: m.x + m.width })).sort((a, b) => a.x - b.x), { x: book.size.width, end: book.size.width }];
  const markLayer = selected?.surface === 'stand' ? selected : undefined;
  const showDepth = markLayer && angle >= 45 && !closing;
  const over = [...stand].sort((a, b) => remaining(a, book.size) - remaining(b, book.size))[0];
  const excess = over ? Math.max(0, -remaining(over, book.size)) : 0;
  const showOverflow = angle <= 18 && (closing || lesson) && excess > 0;
  const apex = showOverflow ? points(over).reduce((a, p) => p.y > a.y ? p : a) : null;
  const outside = apex && (supportHeight(over) > artBottom(over) + apex.y
    ? at(supports.get(over.id)?.x ?? over.x + over.w / 2, over.depth, supportHeight(over))
    : at(artLeft(over) + apex.x, over.depth, artBottom(over) + apex.y));
  const end = outside && { x: Math.max(25, Math.min(610, outside.x + 54)), y: Math.min(568, outside.y + 37) };
  const handles = selected && !lesson && !closing && (view.front || selected.surface === 'floor') && view.artFrame(selected);
  const corners: ArtCorner[] = [{ right: false, bottom: false }, { right: true, bottom: false }, { right: true, bottom: true }, { right: false, bottom: true }];
  const dot = drop && (drop.surface === 'back' ? at(drop.x, 0, drop.y) : at(drop.x, drop.y));
  return (
    <svg ref={sceneRef} className="popup-book-svg" viewBox="0 0 728 585" aria-label={label} direction="ltr">
      <defs>
        <linearGradient id={`${id}-paper`} x1="0" y1="0" x2=".2" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#e5d3b0" /><stop offset=".33" stopColor="#f3e7cd" /><stop offset="1" stopColor="#fff5df" />
        </linearGradient>
        <filter id={`${id}-shadow`} x="-20%" width="140%" y="-80%" height="250%"><feGaussianBlur stdDeviation="13" /></filter>
        <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".67" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer><feFuncA type="linear" slope=".11" /></feComponentTransfer>
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <linearGradient id={`${id}-bridge`}><stop stopColor="#c0a071" /><stop offset="1" stopColor="#e8d4a6" /></linearGradient>
        <clipPath id={`${id}-floor`}><path d={path(view.floorPoints) + cutouts.map((c) => c.floor).join('')} clipRule="evenodd" /></clipPath>
        <clipPath id={`${id}-back`}><path d={path(view.backPoints) + cutouts.map((c) => c.back).join('')} clipRule="evenodd" /></clipPath>
      </defs>
      <rect width="728" height="585" fill="transparent" />
      <polygon points={floor} fill="#263934" opacity=".29" transform="translate(5 23)" filter={`url(#${id}-shadow)`} pointerEvents="none" />
      {view.floorPoints.map((a, i) => {
        const b = view.floorPoints[(i + 1) % 4];
        return <polygon key={i} points={polygon([a, b, { ...b, y: b.y + 5 }, { ...a, y: a.y + 5 }])} fill={i % 2 ? '#b3a082' : '#cbb999'} pointerEvents="none" />;
      })}
      <g clipPath={`url(#${id}-floor)`}>
        <polygon points={floor} fill={`url(#${id}-paper)`} stroke="#fff6e5" strokeWidth="1.5" />
        <polygon points={floor} filter={`url(#${id}-grain)`} pointerEvents="none" />
        {book.layers.filter((l) => l.surface === 'floor').map((l) => sceneLayer(l, true))}
      </g>
      {!backLast && cover(false)}
      {spineSegments.slice(0, -1).map((line, i) => {
        const next = spineSegments[i + 1];
        if (next.x <= line.end) return null;
        return <polyline key={i} points={polygon([at(line.end, 0), at(next.x, 0)])} fill="none" stroke="#8e8066" strokeOpacity=".68" strokeWidth="1.2" pointerEvents="none" />;
      })}
      {[...mechanisms, ...stand.filter((layer) => !hasStep(layer)).map((l) => {
        const s = supports.get(l.id);
        const a = s ? s.x - STRIP / 2 : 0, b = a + STRIP;
        const board = sceneLayer(l, view.front || cutaway);
        const bridge = s && <g fill={`url(#${id}-bridge)`} stroke="#9f865e" strokeWidth=".65" pointerEvents="none">
          <polygon points={polygon([at(a, l.depth - TAB), at(b, l.depth - TAB), at(b, l.depth), at(a, l.depth)])} />
          <polygon points={polygon([at(a, 0, s.height), at(b, 0, s.height), at(b, l.depth, s.height), at(a, l.depth, s.height)])} />
          <polygon points={polygon([at(a, l.depth), at(b, l.depth), at(b, l.depth, s.height), at(a, l.depth, s.height)])} />
        </g>;
        return { depth: view.layerDepth(l), element: <g key={l.id}>{view.front ? bridge : board}{view.front ? board : bridge}</g> };
      })].sort((a, b) => a.depth - b.depth).map((p) => p.element)}
      {backLast && cover(cutaway)}
      {selectedSupport && markLayer && lesson && angle > 18 && (
        <polyline points={polygon([at(selectedSupport.x, 0, selectedSupport.height), at(selectedSupport.x, markLayer.depth, selectedSupport.height), at(selectedSupport.x, markLayer.depth)])} fill="none" stroke="#ffd278" strokeWidth="3" strokeDasharray="6 5" pointerEvents="none" />
      )}
      {showDepth && markLayer && (() => {
        const foot = at(artLeft(markLayer), markLayer.depth), far = at(artLeft(markLayer) + markLayer.w, markLayer.depth);
        const rule = at(artLeft(markLayer), 0), middle = at(artLeft(markLayer), markLayer.depth / 2);
        return <g pointerEvents="none" aria-hidden="true">
          <polyline points={polygon([rule, foot])} fill="none" stroke="#497970" strokeWidth="1.4" strokeDasharray="4 4" />
          <line x1={foot.x} y1={foot.y} x2={far.x} y2={far.y} stroke="#deb65f" strokeWidth="3" strokeLinecap="round" />
          <circle cx={foot.x} cy={foot.y} r="3.5" fill="#ffdf9c" stroke="#856326" />
          <text x={middle.x - 7} y={middle.y + 1} textAnchor="end" className="popup-dimension">{depthLabel(markLayer.depth)}</text>
        </g>;
      })()}
      {selected && handles && handles.local(handles.at(0, 0)) && <g data-testid="popup-transform-box">
        <polygon points={polygon(corners.map((c) => handles.at(c.right ? selected.w : 0, c.bottom ? selected.h : 0)))}
          fill="none" stroke="#157f75" strokeWidth="1.45" strokeDasharray="5 4" pointerEvents="none" />
        {corners.map((c, i) => {
          const p = handles.at(c.right ? selected.w : 0, c.bottom ? selected.h : 0);
          return <g key={i} className="popup-resize-handle" data-corner={i} role="button" tabIndex={0} aria-label={resizeLabel(c)}
            onPointerDown={(e) => onResize(e, selected, c)} onKeyDown={(e) => {
              const delta = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0;
              if (delta) { e.preventDefault(); onResizeKey(selected, c, delta * (e.shiftKey ? 5 : 1)); }
            }}>
            <circle cx={p.x} cy={p.y} r="19" fill="transparent" />
            <circle className="popup-resize-dot" cx={p.x} cy={p.y} r="4.7" fill="#fffdf3" stroke="#166f66" strokeWidth="1.65" pointerEvents="none" />
          </g>;
        })}
      </g>}
      {dot && <g pointerEvents="none"><circle cx={dot.x} cy={dot.y} r="16" fill="#f4faf6" stroke="#16766a" strokeDasharray="4 3" strokeWidth="2" /><path d={`M${dot.x - 5} ${dot.y}h10m-5 -5v10`} stroke="#16766a" strokeWidth="2" /></g>}
      {outside && end && <g pointerEvents="none">
        <path d={`M${outside.x} ${outside.y} L${end.x} ${end.y - 8}`} stroke="#bd5936" strokeWidth="2" />
        <circle cx={outside.x} cy={outside.y} r="5" fill="#ef936a" stroke="#fff5e8" strokeWidth="2" />
        <rect x={end.x - 18} y={end.y - 12} width="116" height="27" rx="7" fill="#fffaf3" />
        <text x={end.x + 40} y={end.y + 5} textAnchor="middle" className="popup-excess">{outsideLabel(excess)}</text>
      </g>}
    </svg>
  );
}

function VFoldFace({ fold, here, tip, ridge, sign, fill, stroke, active }: {
  fold: VFold; here: P2; tip: P2; ridge: P2; sign: number; fill: string; stroke: string; active: boolean;
}) {
  const { wing, art } = vFoldPattern(fold);
  const up = { x: (ridge.x - here.x) / fold.size, y: (ridge.y - here.y) / fold.size };
  const across = {
    x: (tip.x - here.x - up.x * wing.y) / (sign * wing.x),
    y: (tip.y - here.y - up.y * wing.y) / (sign * wing.x),
  };
  const id = useId();
  const triangle = polygon([here, tip, ridge]);
  return <>
    <polygon points={triangle} fill={fill} stroke={stroke} strokeWidth={active ? 2 : 1} />
    {fold.art && <>
      <defs><clipPath id={id}><polygon points={triangle} /></clipPath></defs>
      <g clipPath={`url(#${id})`} pointerEvents="none">
        <g transform={svgMatrix(across, { x: -up.x, y: -up.y }, here)}>
          <ArtworkImage art={fold.art} x={art.x} y={-art.y - art.h} w={art.w} h={art.h} />
        </g>
      </g>
    </>}
  </>;
}

export function SideView({ angle, layer, support, name, paper, size = DEFAULT_SPREAD }: { angle: number; layer: Layer; support?: Support; name: string; paper: string; size?: typeof DEFAULT_SPREAD }) {
  const pose = opening(angle);
  const step = layerStep(layer);
  const k = DEFAULT_SPREAD.depth / size.depth;
  const P = (d: number, h = 0) => {
    const { y, z } = posed(0, d, h, pose);
    return { x: 17 + y * 1.22 * k, y: 104 - z * 0.72 * k };
  };
  const line = (a: P2, b: P2, stroke: string, width = 4) => <polyline points={polygon([a, b])} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" />;
  const pageEdge = P(size.depth), coverEnd = P(0, size.depth);
  const closed = angle < 16;
  const over = closed && remaining(layer, size) < 0;
  return (
    <svg viewBox="0 0 220 123" role="img" aria-label={name} className="popup-side-svg">
      {line({ ...coverEnd, y: coverEnd.y - (closed ? 5 : 0) }, { ...P(0), y: P(0).y - (closed ? 5 : 0) }, '#8eafb7', 5)}
      {line(P(0), P(size.depth), '#aa9c83', 5)}
      {support && <polyline points={polygon([P(0, support.height), P(layer.depth, support.height), P(layer.depth)])} fill="none" stroke="#c3983c" strokeWidth="3" strokeLinejoin="round" />}
      {step && <polyline points={polygon([P(0, stepRise(step)), P(step.depth, stepRise(step)), P(step.depth)])} fill="none" stroke="#c3983c" strokeWidth="3" strokeLinejoin="round" />}
      {line(P(layer.depth, artBase(layer)), P(layer.depth, artBottom(layer) + Math.max(...points(layer).map((p) => p.y))), '#a9573d', 5)}
      {over && <line x1={pageEdge.x} x2={pageEdge.x} y1={pageEdge.y - 19} y2={pageEdge.y + 11} stroke="#ab5638" strokeDasharray="3 2" />}
      {over && line(pageEdge, P(size.depth - remaining(layer, size)), '#e8926f', 3)}
      {support && <text x="128" y="19" textAnchor="middle" className="popup-side-label">{paper}</text>}
      {support && <path d={`M128 24L${pair(P(layer.depth / 2, support.height))}`} fill="none" stroke="#a48448" strokeWidth="1" strokeDasharray="2 2" />}
    </svg>
  );
}
