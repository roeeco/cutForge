// The waffle design's card (WAFFLE_MODE.md §5): the Shapes tool's tiles, the
// selected shape's numbers, several shapes, or the sculpture as a whole.
import { useEffect, useMemo, useState } from 'react';
import { selectedShapeIds, shapeSel, useStore, useT } from '../../store/store';
import type { Design, Shape3, V3 } from '../../model/types';
import { NumField, Segmented, Stepper } from '../../ui/NumField';
import { Icon } from '../../ui/icons';
import { Pic } from '../../ui/Pictures';
import { ChipRow } from '../../ui/RailStrip';
import { Section } from '../../ui/Section';
import { FocusedCard } from '../../ui/CardShell';
import { shown, useFeature } from '../../easy/features';
import { clampSides } from '../build';
import { kernelNow, onKernel } from '../kernel';
import { PRIMITIVES, freeSpot, moveShapes, parentOf, resetTurn, setHole, setLocked, setShapeRotationEuler, shapeNumber, standTop, updateShape, worldPose, type Primitive } from '../ops';
import { quatToEulerDeg } from '../xform';
import { canStretch } from '../scale';
import { scaleSelection, selectionFrame } from './ScaleFrame';
import { placePrimitive } from './SculptView3D';
import { MakeChooser } from './MakeChooser';
import { lidRefs, openRefs, shapeOfRef } from '../../make/faces';
import { overlapOf, shapeColor, worldBox } from './geom';
import { materialTint } from './colors';
import { popTile, shapeTile } from './tiles';
import { shapeTileColor } from './tileColors';
import {
  activePartner, canGroup, canUngroup, combineSelectedAs, deleteSelected, duplicateSelected, groupSelected, hullSelected,
  intersectSelected, selectAllShapes, startPartner, startPattern, startSplit, stopPartner, toggleAlignFaces,
  toggleAlignMode, toggleCarry, ungroupSelected,
} from './commands';
import { RadiusToolCard, SketchShapeFields, SketchToolCard, stageCamera } from './SketchCard';
import { outcomeOf, outcomeUi } from '../outcomes';
import { alignShapes, distributeGaps, mirrorShapes, turnQuarter } from '../arrange';
import { splitPlaneOf, splitShape, type SplitAxis } from '../split';
import { patternShapes, type PatternSpec } from '../pattern';
import { OpenSidesList } from './FacePick';
import { isShapesMissionId } from '../missionDefs';
import { ShapesMissionPicker, switchToShapesMission } from './ShapesMissionCard';

type T = ReturnType<typeof useT>;
const st = () => useStore.getState();
const edit = (fn: (d: Design) => void) => st().apply((d) => fn(d as Design));

/** "Box 2", "Group 1": a shape's name for the student. */
export function shapeLabel(d: Design, id: string, t: T): string {
  const s = d.sculpt?.shapes[id];
  if (!s) return '';
  if (s.name) return s.name;
  return t('sculpt.named', { kind: t(`sculpt.kind.${s.kind}` as 'sculpt.kind.box'), n: shapeNumber(d.sculpt!, id) });
}

function SolidHole({ hole, onChange, testId }: { hole: boolean; onChange: (h: boolean) => void; testId: string }) {
  const t = useT();
  return (
    <Segmented
      label={t('sculpt.tool.hole')}
      value={hole ? 'hole' : 'solid'}
      options={[
        { value: 'solid', label: t('sculpt.solid'), title: t('sculpt.solidHelp'), testId: `${testId}-solid` },
        { value: 'hole', label: <><Icon name="hole" size={14} /> {t('sculpt.hole')}</>, title: t('sculpt.holeHelp'), testId: `${testId}-hole` },
      ]}
      onChange={(v) => onChange(v === 'hole')}
    />
  );
}

/**
 * Compact 1-row Solid / Hole toggle bar (Layerling-inspired): colour or hatched swatch + concise label,
 * with the full explanation moved into hover tooltips.
 */
function SolidHoleTiles({ hole, mixed, color, onChange, testId }: { hole: boolean; mixed?: boolean; color: string; onChange: (h: boolean) => void; testId: string }) {
  const t = useT();
  const tile = (h: boolean) => {
    const on = !mixed && hole === h;
    const tip = `${t(h ? 'sculpt.holeShort' : 'sculpt.solidShort')} — ${t(h ? 'sculpt.holeHelp' : 'sculpt.solidHelp')}`;
    return (
      <button type="button" className={`sh-bar-btn${on ? ' on' : ''}`} aria-pressed={on} title={tip} onClick={() => onChange(h)} data-testid={`${testId}-${h ? 'hole' : 'solid'}`}>
        <span className={`sh-swatch small ${h ? 'hole' : ''}`} style={h ? undefined : { background: color }} aria-hidden />
        <span>{t(h ? 'sculpt.hole' : 'sculpt.solid')}</span>
      </button>
    );
  };
  return (
    <div className="sh-bar" role="group" aria-label={t('sculpt.tool.hole')} data-testid={`${testId}-solid-hole`}>
      {tile(false)}
      {tile(true)}
    </div>
  );
}

/**
 * Workshop: Solid or Hole for the shapes on the stage, with the rest of their features (the owner, 23 December 2026).
 * What the next shape will be is chosen in the Shapes tool's own menu.
 */
function KindChips({ ids }: { ids: string[] }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const shapes = ids.map((id) => d.sculpt?.shapes[id]).filter((x) => !!x);
  const holes = shapes.filter((x) => x.hole).length;
  const chip = (h: boolean) => ({
    id: h ? 'hole' : 'solid',
    swatch: <span className={h ? 'sh-swatch small hole' : 'sh-swatch small'} style={h ? undefined : { background: colorOf(d, ids[0]) }} aria-hidden />,
    label: t(h ? 'sculpt.hole' : 'sculpt.solid'),
    tip: `${t(h ? 'sculpt.holeShort' : 'sculpt.solidShort')}: ${t(h ? 'sculpt.holeHelp' : 'sculpt.solidHelp')}`,
    on: h ? holes === shapes.length : holes === 0,
    onClick: () => edit((x) => setHole(x, ids, h)),
    testId: h ? 'shape-hole' : 'shape-solid',
  });
  return (
    <div className="card-op" data-testid="card-op">
      <ChipRow label={t('sculpt.tool.hole')} head={t(ids.length > 1 ? 'tool.theseAre' : 'tool.thisIs')} chips={[chip(false), chip(true)]} testId="shape-solid-hole" />
    </div>
  );
}

/** A shape's colour on the stage (its own, or its place's), in the material's look unless *Colours* is on (S4). */
export function colorOf(d: Design, id: string): string {
  const sc = d.sculpt!;
  const i = sc.order.indexOf(id);
  const own = sc.shapes[id]?.color ?? shapeColor(i >= 0 ? i : 0);
  return st().viewPrefs.shapeColours ? own : materialTint(d.material.kind, own);
}

/** Move | Turn | Size: compact 1-row Layerling-style bar controlling which gizmo handles show. */
function XformMode() {
  const t = useT();
  const mode = useStore((s) => s.sculpt.xform);
  const opts = [
    { value: 'move', icon: 'move', label: t('xform.move'), title: t('sculpt.hint.move'), testId: 'xform-move' },
    { value: 'turn', icon: 'turn', label: t('xform.turn'), title: t('sculpt.hint.turn'), testId: 'xform-turn' },
    { value: 'size', icon: 'scale', label: t('xform.size'), title: t('sculpt.hint.size'), testId: 'xform-size' },
  ] as const;
  return (
    <div className="xform-bar" role="group" aria-label={t('xform.label')} data-testid="xform-mode">
      {opts.map((o) => (
        <button
          key={o.value}
          type="button"
          className={mode === o.value ? 'on' : ''}
          aria-pressed={mode === o.value}
          title={o.title}
          onClick={() => st().setSculpt({ xform: o.value })}
          data-testid={o.testId}
        >
          <Icon name={o.icon} size={15} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Compact inline 90° turn row with optional icon-only reset button. */
function QuarterTurns({ ids, onReset }: { ids: string[]; onReset?: () => void }) {
  const t = useT();
  const rotateWorld = useStore((s) => !!s.sculpt.rotateWorld);
  const axes = [
    [0, 'sculpt.quarter.x', '#d4543c', 'X'],
    [1, 'sculpt.quarter.y', '#2e9d63', 'Y'],
    [2, 'sculpt.quarter.z', '#2f6feb', 'Z'],
  ] as const;
  return (
    <div className="quarter-inline" title={t('sculpt.quarterHelp')} data-testid="shape-quarter">
      <span className="quarter-label">90°</span>
      <div className="quarter-btns">
        {axes.map(([ax, key, colour, short]) => (
          <button
            key={ax}
            type="button"
            title={`${t('sculpt.quarter')} · ${t(key)}`}
            aria-label={`${t('sculpt.quarter')} ${t(key)}`}
            onClick={() => edit((x) => turnQuarter(x, ids, ax, 90, { local: !rotateWorld }))}
            data-testid={`shape-quarter-${'xyz'[ax]}`}
          >
            <span className="ring-dot" style={{ background: colour }} aria-hidden />
            <span>{short}</span>
          </button>
        ))}
        {onReset && (
          <button
            type="button"
            className="ghost icon-btn quarter-reset"
            title={t('sculpt.resetTurn')}
            aria-label={t('sculpt.resetTurn')}
            onClick={onReset}
            data-testid="shape-reset-turn"
          >
            <Icon name="resetTurn" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Layerling-inspired rotation panel: Local/World toggle, exact X/Y/Z degree fields, quarter turns & reset. */
function RotationFields({ id }: { id: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const rotateWorld = useStore((s) => !!s.sculpt.rotateWorld);
  const s = d.sculpt?.shapes[id];
  if (!s) return null;
  const pose = worldPose(d.sculpt!, id);
  const euler = quatToEulerDeg(pose.q);
  const turned = Math.abs(s.q[0]) + Math.abs(s.q[1]) + Math.abs(s.q[2]) > 1e-9;
  const box = worldBox(d.sculpt!, id);
  const centre: V3 = box
    ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2]
    : pose.at;
  const degUnit = t('unit.deg');
  const setAxis = (ax: 0 | 1 | 2, v: number) => {
    const next: V3 = [euler[0], euler[1], euler[2]];
    next[ax] = v;
    edit((x) => setShapeRotationEuler(x, id, next, centre));
  };
  return (
    <div className="rot-fields" data-testid="shape-rotation-fields">
      <Segmented
        label={t('sculpt.turnSpace')}
        value={rotateWorld ? 'world' : 'local'}
        options={[
          { value: 'local', label: t('sculpt.spaceLocal'), testId: 'turn-space-local' },
          { value: 'world', label: t('sculpt.spaceWorld'), testId: 'turn-space-world' },
        ]}
        onChange={(v) => st().setSculpt({ rotateWorld: v === 'world' })}
        testId="turn-space"
      />
      <div className="dim-grid">
        <NumField label={t('sculpt.rotX')} value={Math.round(euler[0] * 10) / 10} unit={degUnit} decimals={1} onCommit={(v) => setAxis(0, v)} testId="shape-rot-x" />
        <NumField label={t('sculpt.rotY')} value={Math.round(euler[1] * 10) / 10} unit={degUnit} decimals={1} onCommit={(v) => setAxis(1, v)} testId="shape-rot-y" />
        <NumField label={t('sculpt.rotZ')} value={Math.round(euler[2] * 10) / 10} unit={degUnit} decimals={1} onCommit={(v) => setAxis(2, v)} testId="shape-rot-z" />
      </div>
      <QuarterTurns ids={[id]} onReset={turned ? () => edit((x) => resetTurn(x, [id])) : undefined} />
    </div>
  );
}

/**
 * A tile clicked: its shape is placed near the middle of the view, on a free spot; or, while one shape is selected that
 * another can stand on, in the middle of its top, standing on it (ONE_FRAME_PLAN.md U5).
 */
function clickTile(k: Primitive) {
  const s = st();
  s.setSculpt({ next: k });
  const sc = s.design.sculpt ?? { shapes: {}, order: [] };
  const sel = selectedShapeIds(s.selection);
  const under = sel.length === 1 && !s.sculpt.focus && !s.sculpt.work && parentOf(sc, sel[0]) === null ? sc.shapes[sel[0]] : undefined;
  const top = under ? standTop(under) : null;
  if (top) return placePrimitive(k, top, sel[0]);
  const [tx, , tz] = stageCamera.target;
  const spot = freeSpot(sc, 40, 40, { x: tx, z: tz }, s.viewPrefs.gridStep > 0 ? s.viewPrefs.gridStep : 1);
  placePrimitive(k, [spot.x, 0, spot.z]);
}
/** Pointer down on a tile: up within 4 px is a click; further is a drag onto the stage. */
function tileDown(e: React.PointerEvent, k: Primitive) {
  if (e.button !== 0) return;
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY;
  const tile = e.currentTarget;
  st().setSculpt({ next: k });
  const done = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  };
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) <= 4) return;
    done();
    st().setSculpt({ dragKind: k });
  };
  const up = () => {
    done();
    popTile(tile);
    clickTile(k);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/** The Workshop rail is on the page: the tool's tiles (with the next shape's Solid or Hole) and Move · Turn · Size are beside it (SculptRail.tsx). */
const useByRail = () => shown(useFeature('stage.jobs'));

type TileHover = { kind: Primitive; top: number; left?: number; right?: number };

/** The Shapes tool's tiles: beside the Workshop rail (SculptRail.tsx), or on the card where there is no such flyout (`fly` false). */
export function ShapesToolCard({ fly }: { fly?: boolean }) {
  const t = useT();
  const next = useStore((s) => s.sculpt.next);
  const nextHole = useStore((s) => s.sculpt.nextHole);
  const dragKind = useStore((s) => s.sculpt.dragKind);
  const [, bump] = useState(0);
  const [hover, setHover] = useState<TileHover | null>(null);

  useEffect(() => onKernel(() => bump((n) => n + 1)), []);
  useEffect(() => {
    if (dragKind) setHover(null);
  }, [dragKind]);
  useEffect(() => {
    const clear = () => setHover(null);
    window.addEventListener('scroll', clear, true);
    return () => window.removeEventListener('scroll', clear, true);
  }, []);

  const openHover = (kind: Primitive, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const card = el.closest('.card')?.getBoundingClientRect() ?? r;
    // on the stage's side of the card: the flyout by the rail and the card stand at opposite sides
    const rtl = (document.documentElement.dir === 'rtl') !== !!fly;
    const top = Math.min(Math.max(12, r.top + r.height / 2), window.innerHeight - 60);
    if (rtl) {
      setHover({ kind, top, left: card.right + 10 });
    } else {
      setHover({ kind, top, right: window.innerWidth - card.left + 10 });
    }
  };

  const tileColor = shapeTileColor(nextHole);

  return (
    <section className={nextHole ? 'shapes-card hole-mode' : 'shapes-card'} data-testid="shapes-card" data-hole={nextHole ? 'true' : 'false'}>
      <div className="card-head">
        <h3>{t('sculpt.shapesCard')}</h3>
        {fly && (
          <button type="button" className="link" onClick={() => st().setTool('select')} data-testid="shapes-tool-done">
            {t('pin.done')}
          </button>
        )}
      </div>
      <div className="shape-tiles" role="group" aria-label={t('sculpt.shapesCard')}>
        {PRIMITIVES.map((k) => {
          const src = shapeTile(k, tileColor);
          const active = next === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={active}
              aria-label={t(`sculpt.kind.${k}`)}
              className={`shape-tile${active ? ' on' : ''}${nextHole ? ' hole' : ''}${dragKind === k ? ' held' : ''}`}
              onPointerDown={(e) => {
                setHover(null);
                tileDown(e, k);
              }}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), popTile(e.currentTarget), clickTile(k))}
              onPointerEnter={(e) => openHover(k, e.currentTarget)}
              onPointerLeave={() => setHover(null)}
              onFocus={(e) => openHover(k, e.currentTarget)}
              onBlur={() => setHover(null)}
              data-testid={`shape-tile-${k}`}
            >
              {src ? <img src={src} alt="" draggable={false} /> : <Icon name="box" />}
            </button>
          );
        })}
      </div>
      <p className="note">{t('sculpt.tile.hint')}</p>
      <p className={fly ? 'strip-head' : 'step-label'}>{t('sculpt.nextAs')}</p>
      <SolidHole hole={nextHole} onChange={(h) => st().setSculpt({ nextHole: h })} testId="next" />

      {hover && (
        <div
          className="shape-tile-tip"
          role="tooltip"
          data-testid="shape-tile-tooltip"
          style={{
            top: hover.top,
            ...(hover.left !== undefined ? { left: hover.left } : { right: hover.right }),
          }}
        >
          <strong data-testid="shape-tip-name">{t(`sculpt.kind.${hover.kind}`)}</strong>
          <span className="tip-drag" data-testid="shape-tip-drag">
            <Icon name="move" size={20} />
            {t('sculpt.tile.drag')}
          </span>
          <small>{t('sculpt.tile.click')}</small>
        </div>
      )}
    </section>
  );
}

/** Keep proportions: the switch shared by the scale frame, these fields and the sketch's frame. */
function KeepRatio() {
  const t = useT();
  const on = useStore((s) => !!s.viewPrefs.keepRatio);
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={(e) => st().setPrefs({ keepRatio: e.target.checked })} data-testid="keep-ratio" /> {t('scale.keepRatio')}
    </label>
  );
}

/** Width, depth and height of one shape (its own box) or several (their box), typed through the scale frame's maths. */
function ScaleFields({ ids, torus }: { ids: string[]; torus?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const keep = useStore((s) => !!s.viewPrefs.keepRatio);
  const smartGroup = useStore((s) => !!s.viewPrefs.smartGroupResize);
  const fr = selectionFrame(d, ids);
  if (!fr) return null;
  const b = fr.box;
  const L = (i: number) => Math.round((b.max[i] - b.min[i]) * 100) / 100;
  const stretchable = !!fr.one || canStretch(d.sculpt!, ids);
  const singleGroup = fr.one ? d.sculpt!.shapes[fr.one] : undefined;
  const showSmart = !!(singleGroup && singleGroup.kind === 'group' && !singleGroup.hull);
  const set = (i: number, v: number) => {
    const old = b.max[i] - b.min[i];
    if (!(old > 0)) return;
    const k = Math.max(1, v) / old;
    // a ball typed to a size stays a ball (S0: the snowman's balls came out as ovals); an oval stretches as before
    const ball = !!fr.one && d.sculpt!.shapes[fr.one]?.kind === 'sphere' && Math.abs(L(0) - L(1)) < 0.05 && Math.abs(L(0) - L(2)) < 0.05;
    const f: V3 = keep || ball || !stretchable ? [k, k, k] : i === 0 ? [k, 1, 1] : i === 1 ? [1, k, 1] : [1, 1, k];
    edit((x) => void scaleSelection(x, fr, ids, f, [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2], { smartGroup }));
  };
  const mm = t('unit.mm');
  return (
    <>
      <div className="dim-grid">
        <NumField label={t('sculpt.width')} value={L(0)} unit={mm} min={1} onCommit={(v) => set(0, v)} testId="shape-w" />
        <NumField label={t('sculpt.depth')} value={L(2)} unit={mm} min={1} onCommit={(v) => set(2, v)} testId="shape-d" />
        <NumField label={t(torus ? 'sculpt.tube' : 'sculpt.height')} value={L(1)} unit={mm} min={1} onCommit={(v) => set(1, v)} testId={torus ? 'shape-tube' : 'shape-h'} />
      </div>
      <KeepRatio />
      {showSmart && (
        <label className="check">
          <input type="checkbox" checked={smartGroup} onChange={(e) => st().setPrefs({ smartGroupResize: e.target.checked })} data-testid="smart-group-resize" /> {t('scale.smartGroup')}
        </label>
      )}
      {!stretchable && <p className="note">{t('scale.groupFirst')}</p>}
    </>
  );
}

function CornerFields({ s, t }: { s: Shape3; t: T }) {
  const n = s.kind === 'box' ? 4 : clampSides(s.n);
  const radii = Array.from({ length: n }, (_, i) => s.corners?.[i] ?? 0);
  const set = (i: number, v: number) =>
    edit((d) => {
      const r = Array.from({ length: n }, (_, j) => d.sculpt!.shapes[s.id].corners?.[j] ?? 0);
      r[i] = Math.max(0, v);
      updateShape(d, s.id, { corners: r });
    });
  return (
    <details className="subsection" open={radii.some((r) => r > 0)}>
      <summary>{t('sculpt.corners')}</summary>
      <div className="field-grid">
        {radii.map((r, i) => (
          <NumField key={i} label={t('sculpt.corner', { n: i + 1 })} value={r} unit={t('unit.mm')} min={0} onCommit={(v) => set(i, v)} testId={`shape-corner-${i}`} />
        ))}
      </div>
      <button onClick={() => edit((d) => updateShape(d, s.id, { corners: radii.map(() => st().sculptRadius ?? 5) }))} data-testid="shape-round-all">
        {t('sculpt.roundAll')}
      </button>
    </details>
  );
}

/** A box's or prism's top as a share of its base (milestone 121): a frustum. */
function TaperFields({ s }: { s: Shape3 }) {
  const t = useT();
  const [tx, tz] = s.taper ?? [1, 1];
  const set = (i: 0 | 1, v: number) =>
    edit((d) => {
      const cur = d.sculpt!.shapes[s.id].taper ?? [1, 1];
      const next: [number, number] = [cur[0], cur[1]];
      next[i] = Math.max(0, Math.min(4, v / 100));
      updateShape(d, s.id, { taper: Math.abs(next[0] - 1) < 1e-9 && Math.abs(next[1] - 1) < 1e-9 ? undefined : next });
    });
  return (
    <div className="field-grid" data-testid="shape-taper">
      <NumField label={t('sculpt.topWidth')} value={Math.round(tx * 100)} unit="%" min={0} max={400} decimals={0} onCommit={(v) => set(0, v)} testId="shape-taper-w" />
      <NumField label={t('sculpt.topDepth')} value={Math.round(tz * 100)} unit="%" min={0} max={400} decimals={0} onCommit={(v) => set(1, v)} testId="shape-taper-d" />
    </div>
  );
}

/** A loft's two outlines (milestone 132): base sides, top sides, top size. */
function LoftFields({ s }: { s: Shape3 }) {
  const t = useT();
  return (
    <div className="field-grid" data-testid="shape-loft">
      <Stepper label={t('sculpt.sides')} value={s.n ?? 4} min={3} max={32} onCommit={(v) => edit((x) => updateShape(x, s.id, { n: v }))} testId="shape-sides" />
      <Stepper label={t('sculpt.topSides')} value={s.n2 ?? 8} min={3} max={32} onCommit={(v) => edit((x) => updateShape(x, s.id, { n2: v }))} testId="shape-top-sides" />
      <NumField label={t('sculpt.topSize')} value={Math.round((s.top ?? 1) * 100)} unit="%" min={5} max={400} decimals={0} onCommit={(v) => edit((x) => updateShape(x, s.id, { top: v / 100 }))} testId="shape-top-size" />
    </div>
  );
}

/** Chamfered edges (milestone 132): the top edges, the upright ones or the bottom ones, d mm along each face. */
function ChamferFields({ s }: { s: Shape3 }) {
  const t = useT();
  const sides = s.kind === 'box' ? ['+z', '+x', '-z', '-x'] : Array.from({ length: clampSides(s.n) }, (_, i) => `side${i}`);
  const groups = {
    top: sides.map((r) => ({ a: 'top', b: r })),
    up: sides.map((r, i) => ({ a: r, b: sides[(i + 1) % sides.length] })),
    bottom: sides.map((r) => ({ a: 'bottom', b: r })),
  } as const;
  const has = (g: keyof typeof groups) => groups[g].every((p) => s.chamfers?.some((c) => c.a === p.a && c.b === p.b));
  const d = s.chamfers?.[0]?.d ?? 5;
  const set = (g: keyof typeof groups, on: boolean, dd = d) =>
    edit((x) => {
      const cur = (x.sculpt!.shapes[s.id].chamfers ?? []).filter((c) => !groups[g].some((p) => p.a === c.a && p.b === c.b));
      const next = on ? [...cur, ...groups[g].map((p) => ({ ...p, d: dd }))] : cur;
      updateShape(x, s.id, { chamfers: next.length ? next.map((c) => ({ ...c, d: dd })) : undefined });
    });
  return (
    <details className="subsection" open={!!s.chamfers?.length} data-testid="shape-chamfer">
      <summary>{t('sculpt.chamfer')}</summary>
      {(['top', 'up', 'bottom'] as const).map((g) => (
        <label key={g} className="check">
          <input type="checkbox" checked={has(g)} onChange={(e) => set(g, e.target.checked)} data-testid={`shape-chamfer-${g}`} /> {t(g === 'top' ? 'sculpt.chamferTop' : g === 'up' ? 'sculpt.chamferSides' : 'sculpt.chamferBottom')}
        </label>
      ))}
      {!!s.chamfers?.length && <NumField label={t('sculpt.chamfer')} value={d} unit={t('unit.mm')} min={0.5} onCommit={(v) => edit((x) => updateShape(x, s.id, { chamfers: (x.sculpt!.shapes[s.id].chamfers ?? []).map((c) => ({ ...c, d: v })) }))} testId="shape-chamfer-d" />}
    </details>
  );
}

/** A diamond's sides, crown and table (milestone 121). */
function GemFields({ s }: { s: Shape3 }) {
  const t = useT();
  const h = s.size?.[1] ?? 40;
  return (
    <div className="field-grid" data-testid="shape-gem">
      <Stepper label={t('sculpt.sides')} value={clampSides(s.n ?? 8)} min={5} max={12} onCommit={(v) => edit((x) => updateShape(x, s.id, { n: v }))} testId="shape-sides" />
      <NumField label={t('sculpt.crown')} value={Math.round((s.crown ?? h * 0.27) * 10) / 10} unit={t('unit.mm')} min={0.5} max={Math.max(1, h - 0.5)} onCommit={(v) => edit((x) => updateShape(x, s.id, { crown: v }))} testId="shape-crown" />
      <NumField label={t('sculpt.table')} value={Math.round((s.table ?? 0.55) * 100)} unit="%" min={10} max={95} decimals={0} onCommit={(v) => edit((x) => updateShape(x, s.id, { table: v / 100 }))} testId="shape-table" />
    </div>
  );
}

function ShapeCard({ id }: { id: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const partner = useStore((x) => activePartner(x));
  const carrying = useStore((x) => !!x.sculpt.carrying);
  const aligningFaces = useStore((x) => !!x.sculpt.alignFaces);
  const xform = useStore((x) => x.sculpt.xform);
  const byRail = useByRail();
  const s = d.sculpt!.shapes[id];
  if (!s) return null;
  const pose = worldPose(d.sculpt!, id);
  const turned = Math.abs(s.q[0]) + Math.abs(s.q[1]) + Math.abs(s.q[2]) > 1e-9;
  const hasOtherShapes = d.sculpt!.order.length > 1;
  const canPickFace = !s.hole && s.kind !== 'group';
  const canPickPartner = !s.hole && d.sculpt!.order.length + (parentOf(d.sculpt!, id) ? 1 : 0) > 1;
  const openCount = canPickFace ? openRefs(d).filter((r) => shapeOfRef(r) === id).length + lidRefs(d).filter((r) => shapeOfRef(r) === id).length : 0;
  const cornersRelevant = s.kind === 'prism' || s.kind === 'pyramid' || s.kind === 'cone' || s.kind === 'box' || s.kind === 'gem' || s.kind === 'loft' || s.kind === 'extrude' || s.kind === 'revolve';
  const emptyGroupWarn = s.kind === 'group' && kernelNow() && !worldBox(d.sculpt!, id);
  return (
    <section data-testid="shape-card">
      <p className="kicker" dir="auto">{d.name.trim() || t('top.untitled')}</p>
      <div className="card-head">
        <h3 dir="auto">{shapeLabel(d, id, t)}</h3>
        <button className={`ghost icon-btn${s.locked ? ' on' : ''}`} aria-pressed={!!s.locked} onClick={() => edit((x) => setLocked(x, [id]))} aria-label={t(s.locked ? 'outliner.unlock' : 'outliner.lock')} title={t(s.locked ? 'outliner.unlock' : 'outliner.lock')} data-testid="shape-lock">
          <Icon name={s.locked ? 'padlock' : 'unlock'} />
        </button>
        <button className="ghost icon-btn" onClick={duplicateSelected} aria-label={t('sculpt.duplicate')} title={t('sculpt.duplicateTip')} data-testid="shape-duplicate">
          <Icon name="copy" />
        </button>
        <button className="ghost icon-btn danger" onClick={deleteSelected} aria-label={t('insp.delete')} title={t('insp.delete')} data-testid="shape-delete">
          <Icon name="trash" />
        </button>
      </div>
      {s.locked && <p className="note" data-testid="shape-locked-note">{t('outliner.lockedNote')}</p>}
      {byRail ? <KindChips ids={[id]} /> : <SolidHoleTiles hole={!!s.hole} color={colorOf(d, id)} onChange={(h) => edit((x) => setHole(x, [id], h))} testId="shape" />}
      {s.hole && !parentOf(d.sculpt!, id) && d.sculpt!.order.length > 1 ? (
        <div className="combine-box" data-testid="hole-alone">
          <p className="note">{t('sculpt.holeAloneHelp')}</p>
          <button className={partner?.mode === 'cut' ? 'on' : 'primary'} aria-pressed={partner?.mode === 'cut'} onClick={() => (partner?.mode === 'cut' ? stopPartner() : startPartner('cut'))} data-testid="hole-pick-target">
            <Icon name="hole" /> {t(partner?.mode === 'cut' ? 'sculpt.pickCancel' : 'sculpt.pickCut')}
          </button>
        </div>
      ) : (
        s.hole && !parentOf(d.sculpt!, id) && <p className="note warn" data-testid="hole-alone">{t('sculpt.holeAlone')}</p>
      )}
      {!byRail && <XformMode />}
      {xform === 'turn' ? <RotationFields id={id} /> : <ScaleFields ids={[id]} torus={s.kind === 'torus'} />}
      <div className="sculpt-icon-bar" role="toolbar" aria-label={t('sculpt.toolsSec')} data-testid="sculpt-combine-section">
        {canPickPartner && (
          <button
            type="button"
            className={partner?.mode === 'select' ? 'on' : ''}
            aria-pressed={partner?.mode === 'select'}
            title={t(partner?.mode === 'select' ? 'sculpt.pickCancel' : 'sculpt.pickPartner')}
            aria-label={t(partner?.mode === 'select' ? 'sculpt.pickCancel' : 'sculpt.pickPartner')}
            onClick={() => (partner?.mode === 'select' ? stopPartner() : startPartner('select'))}
            data-testid="shape-partner"
          >
            <Icon name="group" size={16} />
          </button>
        )}
        {s.kind === 'group' && (
          <>
            <button
              type="button"
              title={t('sculpt.enterGroup')}
              aria-label={t('sculpt.enterGroup')}
              onClick={() => (st().setSculpt({ focus: id }), st().select(null))}
              data-testid="group-enter"
            >
              <Icon name="enterGroup" size={16} />
            </button>
            <button
              type="button"
              title={t('sculpt.ungroupBtn')}
              aria-label={t('sculpt.ungroupBtn')}
              onClick={ungroupSelected}
              data-testid="group-ungroup"
            >
              <Icon name="ungroup" size={16} />
            </button>
          </>
        )}
        <button
          type="button"
          className={carrying ? 'on' : ''}
          aria-pressed={carrying}
          title={`${t('sculpt.carry')} (C)`}
          aria-label={t('sculpt.carry')}
          onClick={toggleCarry}
          data-testid="shape-carry"
        >
          <Icon name="carry" size={16} />
        </button>
        {hasOtherShapes && (
          <button
            type="button"
            className={aligningFaces ? 'on' : ''}
            aria-pressed={aligningFaces}
            title={t('sculpt.alignFaces')}
            aria-label={t('sculpt.alignFaces')}
            onClick={toggleAlignFaces}
            data-testid="shape-align-faces"
          >
            <Icon name="alignFaces" size={16} />
          </button>
        )}
        <button
          type="button"
          disabled={!!s.locked}
          title={`${t('sculpt.split')} — ${t('sculpt.splitHelp')}`}
          aria-label={t('sculpt.split')}
          onClick={() => startSplit(id)}
          data-testid="shape-split"
        >
          <Icon name="split" size={16} />
        </button>
        <button
          type="button"
          title={`${t('sculpt.pattern')} — ${t('sculpt.patternHelp')}`}
          aria-label={t('sculpt.pattern')}
          onClick={() => startPattern([id])}
          data-testid="shape-pattern"
        >
          <Icon name="pattern" size={16} />
        </button>
        <button
          type="button"
          title={`${t('sculpt.mirror')}: ${t('sculpt.mirrorX')}`}
          aria-label={`${t('sculpt.mirror')} ${t('sculpt.mirrorX')}`}
          onClick={() => edit((x) => mirrorShapes(x, [id], 0))}
          data-testid="shape-mirror-x"
        >
          <Icon name="mirrorX" size={16} />
        </button>
        <button
          type="button"
          title={`${t('sculpt.mirror')}: ${t('sculpt.mirrorZ')}`}
          aria-label={`${t('sculpt.mirror')} ${t('sculpt.mirrorZ')}`}
          onClick={() => edit((x) => mirrorShapes(x, [id], 2))}
          data-testid="shape-mirror-z"
        >
          <Icon name="mirrorZ" size={16} />
        </button>
      </div>
      {emptyGroupWarn && (
        <p className="note warn" data-testid="group-empty">
          {t('sculpt.groupEmpty')}
        </p>
      )}
      <Section
        id="sculpt.shape.transform"
        testId="shape-transform-section"
        headTestId="shape-transform-head"
        icon="move"
        title={t('sculpt.transformSec')}
        summary={`${Math.round(pose.at[0])}, ${Math.round(-pose.at[2])}, ${Math.round(pose.at[1])} ${t('unit.mm')}`}
      >
        <div className="section-body">
          <div className="dim-grid">
            <NumField label={t('sculpt.posX')} value={Math.round(pose.at[0] * 10) / 10} unit={t('unit.mm')} onCommit={(v) => edit((x) => moveShapes(x, [id], [v - pose.at[0], 0, 0]))} testId="shape-x-field" />
            <NumField label={t('sculpt.posZ')} value={Math.round(-pose.at[2] * 10) / 10} unit={t('unit.mm')} onCommit={(v) => edit((x) => moveShapes(x, [id], [0, 0, -v - pose.at[2]]))} testId="shape-z-field" />
            <NumField label={t('sculpt.lift')} value={Math.round(pose.at[1] * 10) / 10} unit={t('unit.mm')} onCommit={(v) => edit((x) => moveShapes(x, [id], [0, v - pose.at[1], 0]))} testId="shape-lift-field" />
          </div>
          {xform !== 'turn' && <QuarterTurns ids={[id]} onReset={turned ? () => edit((x) => resetTurn(x, [id])) : undefined} />}
        </div>
      </Section>
      {cornersRelevant && (
        <Section
          id="sculpt.shape.corners"
          testId="shape-corners-section"
          headTestId="shape-corners-head"
          icon="curve"
          title={t('sculpt.cornersSec')}
          summary={openCount > 0 ? t('sculpt.openSidesCount', { n: openCount }) : undefined}
        >
          <div className="section-body">
            {(s.kind === 'prism' || s.kind === 'pyramid') && <Stepper label={t('sculpt.sides')} value={clampSides(s.n)} min={3} max={12} onCommit={(v) => edit((x) => updateShape(x, id, { n: v }))} testId="shape-sides" />}
            {(s.kind === 'cone' || s.kind === 'pyramid') && <NumField label={t('sculpt.top')} value={Math.round((s.top ?? 0) * 100)} unit="%" min={0} max={100} decimals={0} onCommit={(v) => edit((x) => updateShape(x, id, { top: Math.max(0, Math.min(1, v / 100)) }))} testId="shape-top" />}
            {(s.kind === 'box' || s.kind === 'prism') && <TaperFields s={s} />}
            {s.kind === 'gem' && <GemFields s={s} />}
            {s.kind === 'loft' && <LoftFields s={s} />}
            {(s.kind === 'box' || s.kind === 'prism') && !s.taper && <ChamferFields s={s} />}
            {(s.kind === 'box' || s.kind === 'prism') && <CornerFields s={s} t={t} />}
            <SketchShapeFields s={s} />
            {canPickFace && <OpenSidesList id={id} />}
          </div>
        </Section>
      )}
      {/* a cylinder or a ball has no corners to set, and its opened sides are listed all the same */}
      {!cornersRelevant && openCount > 0 && <OpenSidesList id={id} />}
    </section>
  );
}

/** Line up (min, middle, max on each axis, to the last shape clicked) and mirror (milestone 132). */
function AlignMirror({ ids, anchor }: { ids: string[]; anchor: string }) {
  const t = useT();
  const alignMode = useStore((s) => !!s.sculpt.alignMode);
  const canGap = ids.length >= 3;
  const axes = [['x', 0], ['y', 1], ['z', 2]] as const;
  return (
    <Section id="sculpt.multi.align" testId="shapes-align" headTestId="shapes-align-head" icon="align-hcenter" title={t('sculpt.alignArrange')}>
      <div className="section-body">
        <div className="card-head">
          <h4 title={t('sculpt.alignHelp')}>{t('sculpt.align')}</h4>
          <button className={alignMode ? 'on' : 'ghost'} aria-pressed={alignMode} onClick={toggleAlignMode} title={`${t('sculpt.align3d')} (L)`} data-testid="toggle-align-3d">
            {t('sculpt.align3d')}
          </button>
        </div>
        {axes.map(([name, ax]) => (
          <div key={name} className="row-buttons">
            <b dir="ltr">{name.toUpperCase()}</b>
            {(['min', 'mid', 'max'] as const).map((at) => (
              <button key={at} className="ghost" onClick={() => edit((x) => alignShapes(x, ids, anchor, ax, at))} data-testid={`align-${name}-${at}`}>
                {at === 'min' ? '⇤' : at === 'mid' ? '↔' : '⇥'}
              </button>
            ))}
            {canGap && (
              <button className="ghost" onClick={() => edit((x) => distributeGaps(x, ids, ax))} title={t('sculpt.equalGaps')} data-testid={`align-gap-${name}`}>
                ⇄
              </button>
            )}
            <button className="ghost" onClick={() => edit((x) => mirrorShapes(x, ids, ax))} title={`${t('sculpt.mirror')} ${name.toUpperCase()}`} aria-label={`${t('sculpt.mirror')} ${name.toUpperCase()}`} data-testid={`mirror-${name}`}>
              ⇋
            </button>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** The selected shapes listed (SHAPES_STUDIO_PLAN.md P3): colour, name, its own Solid/Hole switch, and a button to leave it out of the selection. */
function SelectionList({ ids }: { ids: string[] }) {
  const t = useT();
  const d = useStore((s) => s.design);
  return (
    <ul className="sel-list" data-testid="sel-list">
      {ids.map((id, i) => {
        const hole = !!d.sculpt?.shapes[id]?.hole;
        const name = shapeLabel(d, id, t);
        return (
          <li key={id} data-testid={`sel-item-${i}`}>
            <span className={`sh-swatch small ${hole ? 'hole' : ''}`} style={hole ? undefined : { background: colorOf(d, id) }} aria-hidden />
            <span className="sel-name" dir="auto">{name}</span>
            <button type="button" className={`sel-sh ${hole ? 'hole' : ''}`} aria-pressed={hole} title={t(hole ? 'sculpt.makeSolid' : 'sculpt.makeHole', { name })} onClick={() => edit((x) => setHole(x, [id], !hole))} data-testid={`sel-hole-${i}`}>
              {hole && <Icon name="hole" size={12} />} {t(hole ? 'sculpt.hole' : 'sculpt.solid')}
            </button>
            <button type="button" className="ghost icon-btn" aria-label={t('sculpt.leaveOut', { name })} title={t('sculpt.leaveOut', { name })} onClick={() => st().select(shapeSel(ids.filter((x) => x !== id)))} data-testid={`sel-drop-${i}`}>
              <Icon name="close" size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Two shapes: focused Combine choices with memoized overlap check, miniature diagrams,
 * reversible preview on selection/keyboard/touch (no hover required), and explicit Apply.
 */
type TwoOp = 'join' | 'overlap' | 'cut0' | 'cut1';
function TwoShapeChoices({ ids, meet, onDone }: { ids: [string, string]; meet: boolean | null; onDone?: () => void }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const [a, b] = ids;
  const [chosen, setChosen] = useState<TwoOp>('cut0');
  const [previewOn, setPreviewOn] = useState(true);
  const name = (id: string) => shapeLabel(d, id, t);
  const setPreview = (hole: string[] | null) => st().setSculpt({ previewHole: hole });
  useEffect(() => {
    if (!previewOn) setPreview(null);
    else if (chosen === 'cut0') setPreview([b]);
    else if (chosen === 'cut1') setPreview([a]);
    else setPreview(null);
    return () => setPreview(null);
  }, [chosen, previewOn, a, b]);
  const sw = (id: string, hole = false) => <span className={`sh-swatch small ${hole ? 'hole' : ''}`} style={hole ? undefined : { background: colorOf(d, id) }} aria-hidden />;
  const applyOp = (op: TwoOp) => {
    setPreview(null);
    if (op === 'join') combineSelectedAs([a, b], []);
    else if (op === 'cut0') combineSelectedAs([a], [b]);
    else if (op === 'cut1') combineSelectedAs([b], [a]);
    else intersectSelected();
    onDone?.();
  };
  const instruction =
    chosen === 'join'
      ? t('sculpt.joinThem')
      : chosen === 'overlap'
        ? t('sculpt.intersectThem')
        : chosen === 'cut0'
          ? t('sculpt.cutOutOf', { cutter: name(b), from: name(a) })
          : t('sculpt.cutOutOf', { cutter: name(a), from: name(b) });
  return (
    <div className="combine-box" data-testid="combine-box">
      {meet !== null && (
        <p className={`note overlap-note ${meet ? '' : 'none'}`} data-testid="overlap-note">
          {meet && <span className="sh-swatch small overlap" aria-hidden />} {t(meet ? 'sculpt.overlapNote' : 'sculpt.noOverlap')}
        </p>
      )}
      <div className="combine-grid">
        <button type="button" className={`combine-choice${chosen === 'join' ? ' on' : ''}`} aria-pressed={chosen === 'join'} onClick={() => setChosen('join')} onDoubleClick={() => applyOp('join')} data-testid="multi-join">
          <span className="cc-icons"><Pic name="combJoin" size={28} />{sw(a)}{sw(b)}</span>
          <span dir="auto">{t('sculpt.joinThem')}</span>
        </button>
        <button type="button" className={`combine-choice${chosen === 'overlap' ? ' on' : ''}`} aria-pressed={chosen === 'overlap'} disabled={meet === false} onClick={() => setChosen('overlap')} onDoubleClick={() => meet !== false && applyOp('overlap')} data-testid="multi-intersect">
          <span className="cc-icons"><Pic name="combIntersect" size={28} /><span className="sh-swatch small overlap" aria-hidden /></span>
          <span dir="auto">{t('sculpt.intersectThem')}</span>
        </button>
        <button type="button" className={`combine-choice${chosen === 'cut0' ? ' on' : ''}`} aria-pressed={chosen === 'cut0'} disabled={meet === false} onClick={() => setChosen('cut0')} onDoubleClick={() => meet !== false && applyOp('cut0')} data-testid="multi-cut-0">
          <span className="cc-icons"><Pic name="combCutA" size={28} />{sw(a)}{sw(b, true)}</span>
          <span dir="auto">{t('sculpt.cutOutOf', { cutter: name(b), from: name(a) })}</span>
        </button>
        <button type="button" className={`combine-choice${chosen === 'cut1' ? ' on' : ''}`} aria-pressed={chosen === 'cut1'} disabled={meet === false} onClick={() => setChosen('cut1')} onDoubleClick={() => meet !== false && applyOp('cut1')} data-testid="multi-cut-1">
          <span className="cc-icons"><Pic name="combCutB" size={28} />{sw(b)}{sw(a, true)}</span>
          <span dir="auto">{t('sculpt.cutOutOf', { cutter: name(a), from: name(b) })}</span>
        </button>
      </div>
      <p className="note" dir="auto" data-testid="combine-instruction">{instruction}</p>
      <div className="row-buttons">
        <button type="button" className={previewOn ? 'on' : ''} aria-pressed={previewOn} onClick={() => setPreviewOn((v) => !v)} data-testid="combine-preview">
          {t('sculpt.preview')}
        </button>
        <button
          type="button"
          className="primary"
          disabled={meet === false && chosen !== 'join'}
          onClick={() => applyOp(chosen)}
          data-testid="combine-apply"
        >
          {t('sculpt.apply')}
        </button>
      </div>
    </div>
  );
}

function MultiCard({ ids }: { ids: string[] }) {
  const t = useT();
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.design);
  const [task, setTask] = useState<null | 'combine' | 'align' | 'transform'>(null);
  const byRail = useByRail();
  const [showAll, setShowAll] = useState(false);
  const holes = ids.every((id) => d.sculpt?.shapes[id]?.hole);
  const anyHole = ids.some((id) => d.sculpt?.shapes[id]?.hole);
  const twoSolids = ids.length === 2 && canGroup(d, ids) && !anyHole;
  const carrying = useStore((x) => !!x.sculpt.carrying);
  const aligningFaces = useStore((x) => !!x.sculpt.alignFaces);
  const k = kernelNow();
  const sculpt = d.sculpt;
  const pairKey = twoSolids ? `${ids[0]}:${ids[1]}` : '';
  const meet = useMemo(() => {
    if (!twoSolids || !k || !sculpt) return null;
    return !!overlapOf(k, sculpt, ids[0], ids[1]);
  }, [twoSolids, k, sculpt, pairKey]);

  const idsKey = ids.join(',');
  useEffect(() => {
    setTask(null);
    setShowAll(false);
  }, [idsKey]);

  const title = t('sculpt.selected', { n: ids.length });
  if (task === 'combine') {
    return (
      <FocusedCard backLabel={title} onBack={() => setTask(null)} icon="group" title={t('sculpt.combineTask')} testId="shapes-combine-card" backTestId="multi-task-back">
        {twoSolids ? (
          <TwoShapeChoices ids={ids as [string, string]} meet={meet} onDone={() => setTask(null)} />
        ) : (
          <div className="combine-box" data-testid="combine-box">
            {canGroup(d, ids) && (
              <>
                <p className="note">{t(anyHole && !holes ? 'sculpt.combineCut' : 'sculpt.combineJoin')}</p>
                <button className="primary" onClick={groupSelected} title={`${t('sculpt.tool.group')} (Ctrl+G)`} data-testid="multi-group">
                  <Icon name="group" /> {t(anyHole && !holes ? 'sculpt.combineCutBtn' : 'sculpt.combineBtn')}
                </button>
              </>
            )}
            {canGroup(d, ids) && !anyHole && (
              <div className="row-buttons">
                <button onClick={hullSelected} title={t('sculpt.hullHelp')} data-testid="multi-hull">
                  <Icon name="hull" size={15} /> {t('sculpt.hull')}
                </button>
                <button onClick={intersectSelected} title={t('sculpt.intersectHelp')} data-testid="multi-intersect">
                  <Icon name="intersect" size={15} /> {t('sculpt.intersect')}
                </button>
              </div>
            )}
          </div>
        )}
      </FocusedCard>
    );
  }
  if (task === 'align') {
    return (
      <FocusedCard backLabel={title} onBack={() => setTask(null)} icon="align-hcenter" title={t('sculpt.alignTask')} testId="shapes-align-card" backTestId="multi-task-back">
        <button className={`sculpt-inline-btn${aligningFaces ? ' on' : ''}`} aria-pressed={aligningFaces} onClick={toggleAlignFaces} title={t('sculpt.alignFaces')} data-testid="shape-align-faces">
          <Icon name="alignFaces" size={15} /> {t('sculpt.alignFaces')}
        </button>
        <AlignMirror ids={ids} anchor={sel?.kind === 'shape' ? sel.id : ids[ids.length - 1]} />
      </FocusedCard>
    );
  }
  if (task === 'transform') {
    return (
      <FocusedCard backLabel={title} onBack={() => setTask(null)} icon="move" title={t('sculpt.transformSec')} testId="shapes-transform-card" backTestId="multi-task-back">
        {!byRail && <XformMode />}
        <QuarterTurns ids={ids} />
        <button className={`sculpt-inline-btn${carrying ? ' on' : ''}`} aria-pressed={carrying} onClick={toggleCarry} title={`${t('sculpt.carry')} (C)`} data-testid="shape-carry">
          <Icon name="carry" size={15} /> {t('sculpt.carry')}
        </button>
        <ScaleFields ids={ids} />
      </FocusedCard>
    );
  }

  const visibleIds = showAll || ids.length <= 2 ? ids : ids.slice(0, 2);
  const tiles = [
    ...(canGroup(d, ids)
      ? [{ key: 'combine', icon: 'group', label: t('sculpt.combineTask'), tip: t('sculpt.combineTask'), onClick: () => setTask('combine'), testId: 'multi-open-combine' }]
      : []),
    { key: 'align', icon: 'align-hcenter', label: t('sculpt.alignTask'), tip: t('sculpt.alignArrange'), onClick: () => setTask('align'), testId: 'multi-open-align' },
    { key: 'transform', icon: 'move', label: t('sculpt.transformSec'), tip: t('sculpt.transformSec'), onClick: () => setTask('transform'), testId: 'multi-open-transform' },
    { key: 'pattern', icon: 'pattern', label: t('sculpt.pattern'), tip: t('sculpt.patternHelp'), onClick: () => startPattern(ids), testId: 'multi-pattern' },
  ];

  return (
    <section data-testid="shapes-multi">
      <div className="card-head">
        <h3>{title}</h3>
        <button className="ghost icon-btn" onClick={duplicateSelected} aria-label={t('sculpt.duplicate')} title={t('sculpt.duplicateTip')}>
          <Icon name="copy" />
        </button>
        <button className="ghost icon-btn danger" onClick={deleteSelected} aria-label={t('insp.delete')} title={t('insp.delete')}>
          <Icon name="trash" />
        </button>
      </div>
      {byRail && <KindChips ids={ids} />}
      <SelectionList ids={visibleIds} />
      {ids.length > 2 && !showAll && (
        <button type="button" className="link" onClick={() => setShowAll(true)} data-testid="multi-view-all">
          {t('sculpt.viewAll', { n: ids.length })}
        </button>
      )}
      {twoSolids && meet === false && (
        <div className="overlap-alert" data-testid="overlap-note">
          <p className="note">{t('sculpt.noOverlap')}</p>
          <button type="button" className="pill" onClick={() => st().setSculpt({ xform: 'move' })} data-testid="multi-move-closer">
            {t('sculpt.moveCloser')}
          </button>
        </div>
      )}
      <div className="sculpt-multi-bar" role="toolbar" data-testid="multi-task-tiles">
        {tiles.map((tl) => (
          <button key={tl.key} type="button" title={tl.tip} aria-label={tl.tip} onClick={tl.onClick} data-testid={tl.testId}>
            <Icon name={tl.icon} size={17} />
            <span>{tl.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Overview() {
  const t = useT();
  const n = useStore((s) => s.design.sculpt?.order.length ?? 0);
  const name = useStore((s) => s.design.name.trim());
  const inMission = useStore((s) => isShapesMissionId(s.design.mission?.id));
  const [missionsOpen, setMissionsOpen] = useState(false);
  const many = n > 1;
  return (
    <section data-testid="sculpt-overview">
      <div className="card-head">
        <h3 dir="auto" data-testid="sculpt-overview-title">{name || t('top.untitled')}</h3>
      </div>
      <p className="note">{n > 0 ? t('sculpt.members', { n }) : t('sculpt.emptyNote')}</p>
      {many && (
        <button onClick={selectAllShapes} title={t('sculpt.selectAllHelp')} data-testid="select-all">
          {t('sculpt.selectAll')}
        </button>
      )}
      {!inMission && (
        <div className="sm-card-entry">
          <button
            type="button"
            className="link"
            onClick={() => setMissionsOpen((v) => !v)}
            aria-expanded={missionsOpen}
            data-testid="sculpt-card-missions"
          >
            <Icon name="ruler" size={14} /> {t('sm.tryMission')}
          </button>
          {missionsOpen && (
            <ShapesMissionPicker
              compact
              onPick={(id) => {
                setMissionsOpen(false);
                void switchToShapesMission(id);
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function SplitToolCard({ split }: { split: { id: string; axis: SplitAxis; offset: number; gap: number } }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const work = useStore((s) => s.sculpt.work);
  const mm = t('unit.mm');
  const set = (p: Partial<typeof split>) => st().setSculpt({ split: { ...split, ...p } });
  const close = () => st().setSculpt({ split: null });
  const apply = () => {
    const plane = splitPlaneOf(d, split.id, split.axis, split.offset, work);
    if (!plane) return close();
    let res: [string, string] | null = null;
    edit((x) => void (res = splitShape(x, split.id, plane, split.gap)));
    close();
    if (res) st().select(shapeSel(res));
  };
  const axisOpts = [
    { value: 'x', label: 'X', testId: 'split-axis-x' },
    { value: 'y', label: 'Y', testId: 'split-axis-y' },
    { value: 'z', label: 'Z', testId: 'split-axis-z' },
    ...(work ? [{ value: 'work', label: t('sculpt.workplaneShort'), testId: 'split-axis-work' }] : []),
  ];
  return (
    <section data-testid="split-card">
      <div className="card-head">
        <h3>{t('sculpt.split')}</h3>
      </div>
      <p className="note" dir="auto">{shapeLabel(d, split.id, t)}</p>
      <Segmented label={t('sculpt.splitAxis')} value={split.axis} options={axisOpts} onChange={(v) => set({ axis: v as SplitAxis })} />
      <div className="field-grid">
        <NumField label={t('sculpt.splitOffset')} value={split.offset} unit={mm} onCommit={(v) => set({ offset: v })} testId="split-offset" />
        <NumField label={t('sculpt.splitGap')} value={split.gap} unit={mm} min={0} onCommit={(v) => set({ gap: Math.max(0, v) })} testId="split-gap" />
      </div>
      <div className="row-buttons">
        <button type="button" onClick={close} data-testid="split-cancel">{t('ghost.cancel')}</button>
        <button type="button" className="primary" onClick={apply} data-testid="split-apply">{t('common.apply')}</button>
      </div>
    </section>
  );
}

function PatternToolCard({ pattern }: { pattern: { ids: string[]; spec: PatternSpec } }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const mm = t('unit.mm');
  const spec = pattern.spec;
  const setSpec = (next: PatternSpec) => st().setSculpt({ pattern: { ...pattern, spec: next } });
  const close = () => st().setSculpt({ pattern: null });
  const setMode = (kind: PatternSpec['kind']) => {
    if (kind === spec.kind) return;
    if (kind === 'linear') setSpec({ kind: 'linear', count: 3, axis: 0, spacing: 50 });
    else if (kind === 'grid') setSpec({ kind: 'grid', nx: 3, nz: 2, dx: 50, dz: 50 });
    else setSpec({ kind: 'circle', count: 6, radius: 50, axis: 1, rotateCopies: true });
  };
  const apply = () => {
    let created: string[] = [];
    edit((x) => void (created = patternShapes(x, pattern.ids, spec)));
    close();
    if (created.length) st().select(shapeSel([...pattern.ids, ...created]));
  };
  const axes = [
    { value: '0', label: 'X', testId: 'pattern-axis-x' },
    { value: '1', label: 'Y', testId: 'pattern-axis-y' },
    { value: '2', label: 'Z', testId: 'pattern-axis-z' },
  ];
  return (
    <section data-testid="pattern-card">
      <div className="card-head">
        <h3>{t('sculpt.pattern')}</h3>
      </div>
      <p className="note">{t('sculpt.selected', { n: pattern.ids.length })}</p>
      <Segmented
        label={t('sculpt.patternKind')}
        value={spec.kind}
        options={[
          { value: 'linear', label: t('sculpt.patternLinear'), testId: 'pattern-kind-linear' },
          { value: 'grid', label: t('sculpt.patternGrid'), testId: 'pattern-kind-grid' },
          { value: 'circle', label: t('sculpt.patternCircle'), testId: 'pattern-kind-circle' },
        ]}
        onChange={(v) => setMode(v as PatternSpec['kind'])}
      />
      {spec.kind === 'linear' && (
        <>
          <Segmented label={t('sculpt.splitAxis')} value={String(spec.axis)} options={axes} onChange={(v) => setSpec({ ...spec, axis: Number(v) as 0 | 1 | 2 })} />
          <div className="field-grid">
            <Stepper label={t('sculpt.patternCount')} value={spec.count} min={2} max={32} onCommit={(v) => setSpec({ ...spec, count: v })} testId="pattern-count" />
            <NumField label={t('sculpt.patternSpacing')} value={spec.spacing} unit={mm} onCommit={(v) => setSpec({ ...spec, spacing: v })} testId="pattern-spacing" />
          </div>
        </>
      )}
      {spec.kind === 'grid' && (
        <div className="field-grid">
          <Stepper label={t('sculpt.patternCols')} value={spec.nx} min={1} max={12} onCommit={(v) => setSpec({ ...spec, nx: v })} testId="pattern-nx" />
          <Stepper label={t('sculpt.patternRows')} value={spec.nz} min={1} max={12} onCommit={(v) => setSpec({ ...spec, nz: v })} testId="pattern-nz" />
          <NumField label={t('sculpt.patternSpacingX')} value={spec.dx} unit={mm} onCommit={(v) => setSpec({ ...spec, dx: v })} testId="pattern-dx" />
          <NumField label={t('sculpt.patternSpacingZ')} value={spec.dz} unit={mm} onCommit={(v) => setSpec({ ...spec, dz: v })} testId="pattern-dz" />
        </div>
      )}
      {spec.kind === 'circle' && (
        <>
          <Segmented label={t('sculpt.splitAxis')} value={String(spec.axis)} options={axes} onChange={(v) => setSpec({ ...spec, axis: Number(v) as 0 | 1 | 2 })} />
          <div className="field-grid">
            <Stepper label={t('sculpt.patternCount')} value={spec.count} min={2} max={32} onCommit={(v) => setSpec({ ...spec, count: v })} testId="pattern-count" />
            <NumField label={t('sculpt.patternRadius')} value={spec.radius} unit={mm} min={0} onCommit={(v) => setSpec({ ...spec, radius: Math.max(0, v) })} testId="pattern-radius" />
          </div>
          <label className="check">
            <input type="checkbox" checked={spec.rotateCopies} onChange={(e) => setSpec({ ...spec, rotateCopies: e.target.checked })} data-testid="pattern-rotate" /> {t('sculpt.patternRotate')}
          </label>
        </>
      )}
      <div className="row-buttons">
        <button type="button" onClick={close} data-testid="pattern-cancel">{t('ghost.cancel')}</button>
        <button type="button" className="primary" onClick={apply} disabled={!d.sculpt} data-testid="pattern-apply">{t('common.apply')}</button>
      </div>
    </section>
  );
}

/** Stage 2's card: the design's outcome's own card (the stage bar chooses the outcome, milestone 126). */
function OutcomeCard() {
  const id = useStore((s) => outcomeOf(s.design));
  const C = id ? outcomeUi(id)?.Card : undefined;
  return C ? <C /> : null;
}

/** Editing mode row underneath the Shapes card, mirroring Workshop's `CardModes` (Joints / Outlines). */
function SculptCardModes() {
  const t = useT();
  const faceMode = useStore((s) => !!s.sculpt.faceMode);
  const stage = useStore((s) => s.sculpt.stage);
  const shapeCount = useStore((s) => s.design.sculpt?.order.length ?? 0);
  if (stage !== 'shape' || shapeCount === 0) return null;
  return (
    <div className="card card-modes" role="group" aria-label={t('view.modes')} data-testid="sculpt-card-modes">
      <button
        type="button"
        className={faceMode ? 'on' : ''}
        aria-pressed={faceMode}
        onClick={() => {
          const next = !faceMode;
          if (next && st().tool !== 'select') st().setTool('select');
          st().setSculpt({ faceMode: next, facePick: null });
        }}
        title={t('face.editModeHelp')}
        data-testid="toggle-faces"
      >
        <Icon name="pickFace" /> {t(faceMode ? 'outline.done' : 'face.editMode')}
      </button>
    </div>
  );
}

export function SculptCard() {
  const t = useT();
  // the swatches follow the stage's *Colours* (S4)
  useStore((s) => !!s.viewPrefs.shapeColours);
  const tool = useStore((s) => s.tool);
  const stage = useStore((s) => s.sculpt.stage);
  const makeChooserOpen = useStore((s) => !!s.sculpt.makeChooserOpen);
  const split = useStore((s) => s.sculpt.split);
  const pattern = useStore((s) => s.sculpt.pattern);
  const shapes = useStore((s) => s.design.sculpt?.shapes);
  const sel = useStore((s) => s.selection);
  const ghost = useStore((s) => s.pending?.kind === 'sculpt');
  const ids = selectedShapeIds(sel);
  const shapeCount = useStore((s) => s.design.sculpt?.order.length ?? 0);
  const byRail = useByRail();
  let body: React.ReactElement | null;
  if (stage === 'make') body = <OutcomeCard />;
  else if (makeChooserOpen && shapeCount > 0) body = <MakeChooser />;
  else if (split && shapes?.[split.id]) body = <SplitToolCard split={split} />;
  else if (pattern && pattern.ids.some((id) => shapes?.[id])) body = <PatternToolCard pattern={pattern} />;
  else if (ghost && ids.length === 1) body = <ShapeCard id={ids[0]} />;
  // beside the Workshop rail the tiles open out of the Shapes tool; the card keeps the selection
  else if (tool === 'shapes' && !byRail) body = <ShapesToolCard />;
  else if (tool === 'sketch') body = <SketchToolCard />;
  else if (tool === 'radius') body = <RadiusToolCard />;
  else if (ids.length === 1) body = <ShapeCard id={ids[0]} />;
  else if (ids.length > 1) body = <MultiCard ids={ids} />;
  else body = <Overview />;
  if (!body) return null;
  return (
    <div className="card-dock">
      <aside className="card inspector" aria-label={t('insp.title')} data-testid="sculpt-card">
        {body}
      </aside>
      <SculptCardModes />
    </div>
  );
}
