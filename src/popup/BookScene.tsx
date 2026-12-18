import { useId, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { usePreview } from '../io/images';
import { PULLTAB_HANDLE_LEN, pullTabsFor, wheelGeometry, wheelPoint, wheelsFor, type PageFace, type PullTab, type Wheel } from './attachments';
import { fitSize } from '../model/prints';
import type { P2 } from '../model/types';
import { STRIP, TAB, artBase, artBottom, artLeft, bookMode, bookOrientation, hasStep, opening, points, posed, remaining, supportHeight, type Art, type ArtCorner, type Book, type Layer, type Support } from './model';
import { layerStep, mechanismsFor, stepPose, stepRise, vFoldPattern, vFoldPose, type Mechanism, type Point3, type VFold } from './mechanisms';
import { projection, svgMatrix, type Camera } from './camera';
import { DEFAULT_SPREAD } from './sizes';
import { sampleImage, sampleKind } from './sample';
import { vslotClosedFootprint, vslotFold, vslotFrame, vslotGeometry, vslotMount, vslotRemaining, type VSlotGeometry } from './vslot';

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
  const holes = layer.surface === 'stand' ? (layer.holes ?? []) : [];
  const engraves = layer.surface === 'stand' ? (layer.engraves ?? []) : [];
  const maskAttr = holes.length ? `url(#${id}-mask)` : undefined;
  return (
    <>
      <defs>
        <clipPath id={id}><polygon points={poly} /></clipPath>
        {holes.length > 0 && (
          <mask id={`${id}-mask`}>
            <rect x="0" y="0" width={layer.w} height={layer.h} fill="white" />
            {holes.map((h, i) => <polygon key={i} points={polygon(h.map((p) => ({ x: p.x * layer.w, y: (1 - p.y) * layer.h })))} fill="black" />)}
          </mask>
        )}
      </defs>
      {layer.surface === 'stand' && <polygon points={poly} fill={face ? '#f5ebd7' : '#e8d9bd'} stroke="#9f8d74" strokeWidth=".35" mask={maskAttr} />}
      {face && (
        <g clipPath={`url(#${id})`} mask={maskAttr}>
          <ArtImage layer={layer} />
          {engraves.map((s, i) => (
            <polyline key={i} points={polygon(s.map((p) => ({ x: p.x * layer.w, y: (1 - p.y) * layer.h })))} fill="none" stroke="#4a3728" strokeWidth=".35" strokeLinecap="round" strokeLinejoin="round" opacity=".75" pointerEvents="none" />
          ))}
        </g>
      )}
    </>
  );
}

type Props = {
  book: Book; angle: number; camera: Camera; selected?: Layer; supports: Map<string, Support>;
  vslotGeoms?: Map<string, VSlotGeometry>; vslotConflicts?: ReadonlySet<string>;
  mechanismId?: string; blockedMechanisms: ReadonlyMap<string, string>;
  lesson: boolean; closing: boolean; sceneRef: RefObject<SVGSVGElement | null>; label: string;
  outsideLabel: (n: number) => string; depthLabel: (n: number) => string;
  onSelect: (e: ReactPointerEvent<SVGGElement>, layer: Layer) => void;
  resizeLabel: (corner: ArtCorner) => string;
  onResize: (e: ReactPointerEvent<SVGGElement>, layer: Layer, corner: ArtCorner) => void;
  onResizeKey: (layer: Layer, corner: ArtCorner, delta: number) => void;
  onMechanism: (e: ReactPointerEvent<SVGGElement>, m: Mechanism) => void;
  activeWheel?: string; wheelAngles?: Record<string, number>;
  onWheel?: (e: ReactPointerEvent<SVGGElement>, wheel: Wheel) => void;
  activePullTab?: string; pullAmounts?: Record<string, number>;
  onPullTab?: (e: ReactPointerEvent<SVGGElement>, tab: PullTab) => void;
  drop?: { x: number; y: number; surface: 'stand' | 'back' | 'vslot' };
};

export function BookScene({ book, angle, camera, selected, mechanismId, blockedMechanisms, supports, vslotGeoms, vslotConflicts, lesson, closing, sceneRef, label, outsideLabel, depthLabel, onSelect, onMechanism, onResize, onResizeKey, resizeLabel, drop, activeWheel, wheelAngles, onWheel, activePullTab, pullAmounts, onPullTab }: Props) {
  const id = useId();
  const mode = bookMode(book);
  const orientation = bookOrientation(book);
  const view = projection(angle, camera, book.size, orientation), { at } = view;
  const pose = opening(angle);
  const flat = Math.max(0, -pose.cos);
  const allMechanisms = mechanismsFor(book);
  const floor = polygon(view.floorPoints);
  const back = polygon(view.backPoints);
  const ink = book.layers.some((l) => l.art.id === 'sample:sun') ? '#a5c6ce' : '#efe5cf';
  const stand = book.layers.filter((l) => l.surface === 'stand');
  const vslots = book.layers.filter((l) => l.surface === 'vslot');
  const selectedSupport = selected && supports.get(selected.id);
  const cutaway = angle < 26;
  const backLast = cutaway || (!view.front && angle <= 95);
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
  const pageWheels = (face: PageFace) => wheelsFor(book).filter((w) => w.host.face === face).map((wheel, i) => {
    const { centre, radius, bore } = wheelGeometry(wheel, book.size.depth);
    const atLocal = (x: number, y: number) => view.project(wheelPoint(wheel, x, y, angle));
    const origin = atLocal(centre.x, centre.y), x = atLocal(centre.x + 1, centre.y);
    const y = atLocal(centre.x, centre.y + (face === 'floor' ? 1 : -1));
    const clip = `${id}-${face}-wheel-${i}`;
    const fit = fitSize([wheel.art.w, wheel.art.h], 0, radius * 2, radius * 2, 'cover');
    const turn = wheel.rest + (wheelAngles?.[wheel.id] ?? 0);
    return <g key={wheel.id} data-wheel={wheel.id} className={closing ? undefined : 'popup-placed'} onPointerDown={(e) => onWheel?.(e, wheel)}
      transform={svgMatrix({ x: x.x - origin.x, y: x.y - origin.y }, { x: y.x - origin.x, y: y.y - origin.y }, origin)}>
      <defs><clipPath id={clip}><circle r={radius} /></clipPath></defs>
      <circle r={radius} fill="#faf1da" stroke={activeWheel === wheel.id ? '#157f75' : '#9f8d74'} strokeWidth=".6" />
      <g clipPath={`url(#${clip})`} transform={`rotate(${-turn})`}>
        <ArtworkImage art={wheel.art} x={-fit.w / 2} y={-fit.h / 2} w={fit.w} h={fit.h} />
        <path d={`M${radius - 3},0h2`} stroke="#543b24" strokeWidth=".6" />
      </g>
      <circle r={bore.host / 2 + .45} fill="#b6a175" stroke="#62543e" strokeWidth=".35" pointerEvents="none" />
    </g>;
  });
  const pagePullTabs = (face: PageFace) => pullTabsFor(book).filter((pt) => pt.host.face === face).map((pt, i) => {
    const atLocal = (x: number, y: number) => view.project(face === 'floor' ? posed(x, y, 0, pose) : posed(x, 0, y, pose));
    const origin = atLocal(pt.x, pt.y), xAxis = atLocal(pt.x + 1, pt.y);
    const yAxis = atLocal(pt.x, pt.y + (face === 'floor' ? 1 : -1));
    const clip = `${id}-${face}-pt-${i}`;
    const fit = fitSize([pt.art.w, pt.art.h], 0, pt.windowW, pt.windowH, 'contain');
    const amount = Math.max(0, Math.min(1, (pullAmounts?.[pt.id] ?? 100) / 100));
    const sign = pt.direction === 'right' ? 1 : -1;
    const shiftX = (amount - 1) * pt.travel * sign;
    const handleX = sign > 0 ? pt.windowW / 2 + amount * pt.travel : -pt.windowW / 2 - PULLTAB_HANDLE_LEN + (1 - amount) * pt.travel;
    return <g key={pt.id} data-pulltab={pt.id} className={closing ? undefined : 'popup-placed'} onPointerDown={(e) => onPullTab?.(e, pt)}
      transform={svgMatrix({ x: xAxis.x - origin.x, y: xAxis.y - origin.y }, { x: yAxis.x - origin.x, y: yAxis.y - origin.y }, origin)}>
      <defs><clipPath id={clip}><rect x={-pt.windowW / 2} y={-pt.windowH / 2} width={pt.windowW} height={pt.windowH} /></clipPath></defs>
      <rect x={handleX} y={-pt.windowH * 0.36} width={PULLTAB_HANDLE_LEN} height={pt.windowH * 0.72} rx="2"
        fill="#f0dfc0" stroke={activePullTab === pt.id ? '#157f75' : '#8d733d'} strokeWidth=".8" />
      <rect x={-pt.windowW / 2} y={-pt.windowH / 2} width={pt.windowW} height={pt.windowH} fill="#e8dcc1"
        stroke={activePullTab === pt.id ? '#157f75' : '#9f8d74'} strokeWidth={activePullTab === pt.id ? '1.3' : '.7'} />
      <g clipPath={`url(#${clip})`} transform={`translate(${shiftX} 0)`}>
        <ArtworkImage art={pt.art} x={-fit.w / 2} y={-fit.h / 2} w={fit.w} h={fit.h} />
      </g>
    </g>;
  });
  const cover = (transparent: boolean) => (
    <g opacity={transparent ? 0.46 : 1} pointerEvents={transparent ? 'none' : undefined} clipPath={`url(#${id}-back)`}>
      <polygon points={back} fill={ink} stroke={transparent ? '#739caa' : '#e5eeea'} strokeWidth="2" />
      <polygon points={back} filter={`url(#${id}-grain)`} />
      {(view.front || transparent) && book.layers.filter((l) => l.surface === 'back').map((l) => sceneLayer(l, true))}
      {(view.front || transparent) && pageWheels('back')}
      {(view.front || transparent) && pagePullTabs('back')}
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
  const over = mode === 'vslot'
    ? [...vslots].sort((a, b) => remaining(a, book.size) - remaining(b, book.size))[0]
    : [...stand].sort((a, b) => remaining(a, book.size) - remaining(b, book.size))[0];
  const excess = over ? Math.max(0, -remaining(over, book.size)) : 0;
  const showOverflow = angle <= 18 && (closing || lesson) && excess > 0;
  const outside = (() => {
    if (!showOverflow || !over) return null;
    if (over.surface === 'vslot') return view.project(vslotRemaining(over, book.size).worstPoint);
    const apex = points(over).reduce((a, p) => p.y > a.y ? p : a);
    return supportHeight(over) > artBottom(over) + apex.y
      ? at(supports.get(over.id)?.x ?? over.x + over.w / 2, over.depth, supportHeight(over))
      : at(artLeft(over) + apex.x, over.depth, artBottom(over) + apex.y);
  })();
  const end = outside && { x: Math.max(25, Math.min(610, outside.x + 54)), y: Math.min(568, outside.y + 37) };
  const handles = selected && selected.surface !== 'vslot' && !lesson && !closing && (view.front || selected.surface === 'floor') && view.artFrame(selected);
  const corners: ArtCorner[] = [{ right: false, bottom: false }, { right: true, bottom: false }, { right: true, bottom: true }, { right: false, bottom: true }];
  const dot = drop && (drop.surface === 'back' ? at(drop.x, 0, drop.y) : drop.surface === 'vslot' ? at(drop.x, 0) : at(drop.x, drop.y));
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
      {flat > 0.15 && <polygon points={back} fill="#263934" opacity={0.29 * flat} transform="translate(5 23)" filter={`url(#${id}-shadow)`} pointerEvents="none" />}
      {view.floorPoints.map((a, i) => {
        const b = view.floorPoints[(i + 1) % 4];
        return <polygon key={i} points={polygon([a, b, { ...b, y: b.y + 5 }, { ...a, y: a.y + 5 }])} fill={i % 2 ? '#b3a082' : '#cbb999'} pointerEvents="none" />;
      })}
      {flat > 0.15 && view.backPoints.map((a, i) => {
        const b = view.backPoints[(i + 1) % 4];
        return <polygon key={`b${i}`} points={polygon([a, b, { ...b, y: b.y + 5 * flat }, { ...a, y: a.y + 5 * flat }])} fill={i % 2 ? '#98aaae' : '#b7c7cb'} opacity={flat} pointerEvents="none" />;
      })}
      <g clipPath={`url(#${id}-floor)`}>
        <polygon points={floor} fill={`url(#${id}-paper)`} stroke="#fff6e5" strokeWidth="1.5" />
        <polygon points={floor} filter={`url(#${id}-grain)`} pointerEvents="none" />
        {book.layers.filter((l) => l.surface === 'floor').map((l) => sceneLayer(l, true))}
        {pageWheels('floor')}
        {pagePullTabs('floor')}
      </g>
      {!backLast && cover(false)}
      {spineSegments.slice(0, -1).map((line, i) => {
        const next = spineSegments[i + 1];
        if (next.x <= line.end) return null;
        return <polyline key={i} points={polygon([at(line.end, 0), at(next.x, 0)])} fill="none" stroke="#8e8066" strokeOpacity=".68" strokeWidth="1.2" pointerEvents="none" />;
      })}
      {vslots.map((l) => {
        const geom = vslotGeoms?.get(l.id) ?? vslotGeometry(l);
        const active = l.id === selected?.id && !closing;
        const bad = vslotConflicts?.has(l.id);
        const stroke = bad ? '#b95938' : active ? '#157f75' : '#655640';
        const mount = vslotMount(l);
        return <g key={`mount-${l.id}`} pointerEvents="none">
          {mount === 'slot' && geom.floorSlot && <polyline points={polygon(geom.floorSlot.map((p) => at(p.x, p.y)))} fill="none" stroke={stroke} strokeWidth={active ? 2.2 : 1.7} strokeLinecap="round" />}
          {mount === 'slot' && geom.backSlot && <polyline points={polygon(geom.backSlot.map((p) => at(p.x, 0, p.y)))} fill="none" stroke={stroke} strokeWidth={active ? 2.2 : 1.7} strokeLinecap="round" />}
          {mount === 'tab' && geom.floorTabPoly && <polygon points={polygon(geom.floorTabPoly.map((p) => at(p.x, p.y)))} fill="none" stroke={stroke} strokeWidth="1" strokeDasharray="3 2.5" opacity=".75" />}
          {mount === 'tab' && geom.backTabPoly && <polygon points={polygon(geom.backTabPoly.map((p) => at(p.x, 0, p.y)))} fill="none" stroke={stroke} strokeWidth="1" strokeDasharray="3 2.5" opacity=".75" />}
        </g>;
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
      }), ...vslots.map((l) => {
        const geom = vslotGeoms?.get(l.id) ?? vslotGeometry(l);
        const frame = vslotFrame(l, angle);
        const fold = vslotFold(l);
        const uLeft = -fold * l.w, uRight = (1 - fold) * l.w;
        const center = {
          x: (frame.mapFloor(uRight / 2, l.h / 2).x + frame.mapBack(uLeft / 2, l.h / 2).x) / 2,
          y: (frame.mapFloor(uRight / 2, l.h / 2).y + frame.mapBack(uLeft / 2, l.h / 2).y) / 2,
          z: (frame.mapFloor(uRight / 2, l.h / 2).z + frame.mapBack(uLeft / 2, l.h / 2).z) / 2,
        };
        const active = l.id === selected?.id && !closing;
        const bad = !!vslotConflicts?.has(l.id);
        return {
          depth: view.depth(center),
          element: <VSlotCutout key={l.id} layer={l} geom={geom} frame={frame} view={view} active={active} bad={bad} closing={closing} onSelect={onSelect} />,
        };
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
      {selected && selected.surface === 'vslot' && !lesson && !closing && (() => {
        const frame = vslotFrame(selected, angle);
        const fold = vslotFold(selected);
        const uLeft = -fold * selected.w, uRight = (1 - fold) * selected.w;
        const tl = atPt(frame.mapBack(uLeft, selected.h));
        const tc = atPt(frame.mapFloor(0, selected.h));
        const tr = atPt(frame.mapFloor(uRight, selected.h));
        const br = atPt(frame.mapFloor(uRight, 0));
        const bc = atPt(frame.mapFloor(0, 0));
        const bl = atPt(frame.mapBack(uLeft, 0));
        function atPt(pt: Point3) { return view.project(pt); }
        const cornerPt = (c: ArtCorner) => c.bottom ? (c.right ? br : bl) : (c.right ? tr : tl);
        return <g data-testid="popup-transform-box">
          <polygon points={polygon([bl, tl, tc, tr, br, bc])}
            fill="none" stroke="#157f75" strokeWidth="1.45" strokeDasharray="5 4" pointerEvents="none" />
          <line x1={bc.x} y1={bc.y} x2={tc.x} y2={tc.y} stroke="#157f75" strokeWidth="1.1" strokeDasharray="4 3" opacity=".65" pointerEvents="none" />
          {corners.map((c, i) => {
            const p = cornerPt(c);
            return <g key={i} className="popup-resize-handle" data-corner={i} role="button" tabIndex={0} aria-label={resizeLabel(c)}
              onPointerDown={(e) => onResize(e, selected, c)} onKeyDown={(e) => {
                const delta = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0;
                if (delta) { e.preventDefault(); onResizeKey(selected, c, delta * (e.shiftKey ? 5 : 1)); }
              }}>
              <circle cx={p.x} cy={p.y} r="19" fill="transparent" />
              <circle className="popup-resize-dot" cx={p.x} cy={p.y} r="4.7" fill="#fffdf3" stroke="#166f66" strokeWidth="1.65" pointerEvents="none" />
            </g>;
          })}
        </g>;
      })()}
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

export function ClosedFootprintView({ book, selected, label }: { book: Book; selected?: Layer; label: string }) {
  const { width, depth } = book.size;
  const vertical = bookOrientation(book) === 'vertical';
  const pageW = vertical ? depth : width;
  const pageH = vertical ? width : depth;
  const scale = Math.min(188 / pageW, 98 / pageH);
  const ox = (220 - pageW * scale) / 2;
  const oy = (123 - pageH * scale) / 2;
  const mapPt = (p: P2): P2 => vertical
    ? { x: ox + p.y * scale, y: oy + (width - p.x) * scale }
    : { x: ox + p.x * scale, y: oy + p.y * scale };
  const vslots = book.layers.filter((l) => l.surface === 'vslot');
  const spineEnd = vertical ? { x: ox, y: oy + pageH * scale } : { x: ox + pageW * scale, y: oy };
  return (
    <svg viewBox="0 0 220 123" role="img" aria-label={label} className="popup-side-svg">
      <rect x={ox} y={oy} width={pageW * scale} height={pageH * scale} rx="2" fill="#f6edd9" stroke="#aa9c83" strokeWidth="2" />
      <line x1={ox} y1={oy} x2={spineEnd.x} y2={spineEnd.y} stroke="#5d4d39" strokeWidth="3.5" strokeLinecap="round" />
      {vslots.map((l) => {
        const fp = vslotClosedFootprint(l);
        const over = vslotRemaining(l, book.size).remaining < 5;
        const active = l.id === selected?.id;
        const fill = over ? '#e8926f' : active ? '#1a8a7d' : '#a99170';
        const stroke = over ? '#9e482d' : active ? '#0d625c' : '#6f5f45';
        return <g key={l.id} opacity={active || over ? 0.85 : 0.45}>
          {fp.polygons.map((poly, i) => <polygon key={i} points={polygon(poly.map(mapPt))} fill={fill} fillOpacity=".55" stroke={stroke} strokeWidth={active ? 1.5 : 0.9} />)}
        </g>;
      })}
    </svg>
  );
}

function VSlotCutout({ layer, geom, frame, view, active, bad, closing, onSelect }: {
  layer: Layer;
  geom: VSlotGeometry;
  frame: ReturnType<typeof vslotFrame>;
  view: ReturnType<typeof projection>;
  active: boolean;
  bad: boolean;
  closing: boolean;
  onSelect: (e: ReactPointerEvent<SVGGElement>, layer: Layer) => void;
}) {
  const id = useId();
  const pOrigin = view.project(frame.origin);
  const pRidge = view.project({ x: frame.origin.x + frame.ridge.x, y: frame.origin.y + frame.ridge.y, z: frame.origin.z + frame.ridge.z });
  const pV = { x: pRidge.x - pOrigin.x, y: pRidge.y - pOrigin.y };
  const basisY = { x: -pV.x, y: -pV.y };

  const fold = vslotFold(layer);
  const uLeft = -fold * layer.w, uRight = (1 - fold) * layer.w;

  const makeWing = (side: 'floor' | 'back') => {
    const isFloor = side === 'floor';
    const wingPoly = isFloor ? geom.rightWing : geom.leftWing;
    const skirtPoly = isFloor ? geom.rightSkirt : geom.leftSkirt;
    const mapPt = isFloor ? frame.mapFloor : frame.mapBack;
    const pW = view.project(isFloor
      ? { x: frame.origin.x + frame.wF.x, y: frame.origin.y + frame.wF.y, z: frame.origin.z + frame.wF.z }
      : { x: frame.origin.x - frame.wB.x, y: frame.origin.y - frame.wB.y, z: frame.origin.z - frame.wB.z });
    const basisX = { x: pW.x - pOrigin.x, y: pW.y - pOrigin.y };
    const artOrigin = view.project(mapPt(uLeft, layer.h));
    const det = basisX.x * basisY.y - basisX.y * basisY.x;
    const frontFace = det > 0.02;
    const artPoly = polygon(wingPoly.map(({ x: u, y: v }) => ({ x: u + fold * layer.w, y: layer.h - v })));
    const worldWing = polygon(wingPoly.map((p) => view.project(mapPt(p.x, p.y))));
    const worldSkirt = skirtPoly && skirtPoly.length >= 3 ? polygon(skirtPoly.map((p) => view.project(mapPt(p.x, p.y)))) : null;
    const centroid = mapPt(isFloor ? uRight / 2 : uLeft / 2, layer.h / 2);
    const stroke = bad ? '#b95938' : active ? '#157f75' : '#9f8d74';
    const paperFill = frontFace ? (isFloor ? '#f5ebd7' : '#efe1c4') : '#e5d4b4';
    const holes = layer.holes ?? [];
    const engraves = layer.engraves ?? [];
    const wingMaskId = holes.length ? `${id}-${side}-mask` : undefined;
    return {
      depth: view.depth(centroid),
      element: <g key={side}>
        {worldSkirt && <polygon points={worldSkirt} fill={paperFill} stroke={stroke} strokeWidth={active ? 1.5 : 0.45} />}
        {wingPoly.length >= 3 && Math.abs(det) >= 0.02 ? (
          <g transform={svgMatrix(basisX, basisY, artOrigin)} pointerEvents="none">
            <defs>
              <clipPath id={`${id}-${side}`}><polygon points={artPoly} /></clipPath>
              {holes.length > 0 && (
                <mask id={wingMaskId}>
                  <rect x="0" y="0" width={layer.w} height={layer.h} fill="white" />
                  {holes.map((h, i) => <polygon key={i} points={polygon(h.map((p) => ({ x: p.x * layer.w, y: (1 - p.y) * layer.h })))} fill="black" />)}
                </mask>
              )}
            </defs>
            <g clipPath={`url(#${id}-${side})`} mask={wingMaskId ? `url(#${wingMaskId})` : undefined}>
              <rect x="0" y="0" width={layer.w} height={layer.h} fill={paperFill} />
              {frontFace && <ArtImage layer={layer} />}
              {frontFace && engraves.map((s, i) => (
                <polyline key={i} points={polygon(s.map((p) => ({ x: p.x * layer.w, y: (1 - p.y) * layer.h })))} fill="none" stroke="#4a3728" strokeWidth=".35" strokeLinecap="round" strokeLinejoin="round" opacity=".75" />
              ))}
            </g>
          </g>
        ) : (
          <polygon points={worldWing} fill={paperFill} />
        )}
        <polygon points={worldWing} fill="transparent" stroke={stroke} strokeWidth={active ? 1.8 : 0.55} />
        {!isFloor && frontFace && <polygon points={worldWing} fill="#2d2010" opacity=".06" pointerEvents="none" />}
      </g>,
    };
  };

  const wings = [makeWing('floor'), makeWing('back')].sort((a, b) => a.depth - b.depth);
  const ridgeA = view.project(frame.mapFloor(geom.ridgeCrease[0].x, geom.ridgeCrease[0].y));
  const ridgeB = view.project(frame.mapFloor(geom.ridgeCrease[1].x, geom.ridgeCrease[1].y));

  return (
    <g className={closing ? undefined : 'popup-placed'} data-layer={layer.id} onPointerDown={(e) => onSelect(e, layer)}>
      {wings.map((w) => w.element)}
      <line x1={ridgeA.x} y1={ridgeA.y} x2={ridgeB.x} y2={ridgeB.y} stroke={active ? '#157f75' : '#7f694c'} strokeWidth={active ? 1.6 : 0.9} strokeDasharray="3 2" pointerEvents="none" />
    </g>
  );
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
