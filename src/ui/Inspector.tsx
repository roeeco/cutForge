// Contextual card: shows only what belongs to the current selection. Nothing
// selected → the design's settings (template sizes, joints, material and fit,
// snapping); an edge selected → the grow card on the stage takes over.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { boxesFirst, boxSelected, useStore, useT } from '../store/store';
import { NumField, Segmented, Stepper } from './NumField';
import { canMatch, convertToPoints, copyOutlineFrom, curveBlocked, deleteDetail, deletePanel, findDetail, leaderOf, matchWall, normDeg, ownOutline, panelYaw, parentConnection, pointCurve, setCornerRadius, setPanelSize, setPanelYaw, setPointCurve, setPointRound, setRoundShape, setTrayHeight, updateDetail } from '../model/ops';
import { followersOf } from '../model/match';
import { pieceKeyOf, pieceRoot, placementPiece } from '../model/pieces';
import { matOf } from '../model/materials';
import { CardModes } from './CardModes';
import { materialName } from './materialName';
import { ovalRadii } from '../model/round';
import { quantityRoot } from '../model/pack';
import { layoutOf, rotateCopy } from '../model/layout';
import { DesignSettings } from './DesignSettings';
import { Section, ActionTile } from './Section';
import { shapeOf } from './Toolbar';
import { CutCard } from '../easy/CutCard';
import { ArraySection, MultiSelection, TextFields } from './Selection';
import { ClearSizes, HingeSupport, JointsAdvanced, needsSupport, PanelHinge } from './Connections';
import { BendSection } from './BendUI';
import { CutChoice } from './SplitUI';
import { ClosureSection } from './ClosureUI';
import { LidSection } from './LidUI';
import { roundedMin } from '../easy/recipes';
import type { Design, DetailOp } from '../model/types';
import { fmtNum } from '../i18n';
import { edgeLabel, isAutoName, panelLabel } from '../model/names';
import { isHoleRef, refsOf } from '../make/faces';
import { makeNow } from '../make/run';
import { liesLevel, openBases } from '../model/place';
import { sketchFillets, sketchMaxRadius } from '../model/edges';
import { KEEP_STRAIGHT } from '../geom/fillet';
import { Icon } from './icons';
import { LinesSection } from './LinesUI';
import { PrintsSection } from './PrintsUI';
import { CellGridSection } from './CellGridUI';
import { EdgeBar } from './EdgeBar';
import { BoardMaterial } from './BoardMaterial';
import { MultiPanel } from './MultiPanel';
import { copyWhy, duplicateSelectedBoards } from './boardCopy';
import { DrawToolCard, OpChips } from './DrawToolCard';
import { DividerSection, PlacedSection, placedWhere, TurnFields } from './PlacedUI';
import { panelsCutBy } from '../model/through';
import { cutsText, ThroughBoards } from './ThroughBoards';
import { ExtrudeSection, FlatNote, FoldOverSection, TraySection, TrayWallNote } from './TrayUI';
import { GrowEntry } from './GrowEntry';
import { ActiveTool, editSketch, PartTools } from './PartTools';
import { canReopen, reopenSketch } from '../sketch/boardSketch';
import { growableEdges } from '../views/ghost';
import { EndingsSection } from './EndingsUI';
import { Gate } from '../easy/Gate';
import { InsideSection } from '../easy/InsideUI';
import { featureState, ModeOverride, shown, useFeature, useMode } from '../easy/features';
import { setMode, workshopOnly } from '../easy/mode';
import { LazySculptCard } from '../sculpt/ui/lazy';
import { boxOfBase, SizeAsSwitch, statedField } from './BoxSizeUI';
import { baseRoleOf, trayOf } from '../model/trays';
import { boxHome, boxRoots, deleteBox, setBoxYaw } from '../easy/wholeBox';
import { boxLid, lidParts } from '../easy/lid';
import { boardEndings } from '../model/endings';
import { hingeOf } from '../model/hinge';
import { BoxCrumb, boxName, SpacesSection } from './BoxCard';
import { mainTray } from '../templates/structures/box';
import { recogniseFreehandBox } from '../model/freehandBox';
import { DielineOffer } from './DielineOffer';
import { OptimiseButton } from './Optimise';
import { PartFields, partTitle } from './PartUI';
import { MateBoardSection, MatePickCard } from './MateUI';
import { useMatePick } from '../store/matePick';
import { MotionSection } from './MotionUI';
import { CLOSED_STOP, hasStageLid, snapFoldSlider } from '../views/foldPhase';
import { shapeViewHosts } from '../sculpt/ops';

const OP_ICONS = { add: 'opAdd', cut: 'opCut', engrave: 'opEngrave', score: 'opScore' } as const;

export function Inspector() {
  const t = useT();
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.design);
  const quick = useMode() === 'quick';
  // More… shows a card's Workshop version until the selection changes (milestone 37)
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [sel]);
  // a sculpture's card (milestone 120): the shape stage, and stage 2 until boards are selected on it (an assembly
  // step's own pick keeps it, ONE_FRAME_PLAN.md U4: the steps were gone after their first press)
  const sculptCard = useStore((s) => s.design.kind === 'waffle' && (shapeViewHosts(s.design, s.sculpt.stage) || s.selection?.kind === 'shape' || !s.selection) && s.view !== '2d' && s.view !== 'solo');
  const view = useStore((s) => s.view);
  const sketching = useStore((s) => s.view === 'sketch' && !!s.sketch);
  if (sculptCard) return view === 'sketch' ? null : <LazySculptCard />;
  // the sketch view has its own card (a sketch on a board's face, too)
  if (sketching) return null;
  if (!quick || !sel || sel.kind === 'edge' || sel.kind === 'shape') return <InspectorBody />;
  const multi = (sel.kind === 'detail' && sel.ids.length > 1) || (sel.kind === 'panel' && (sel.ids?.length ?? 0) > 1);
  const panelId = sel.kind === 'panel' ? sel.id : findDetail(d, sel.id)?.panel.id;
  const why = !multi && panelId ? workshopOnly(d, panelId) : null;
  if (why) return <ReadOnlyCard panelId={panelId!} detail={sel.kind === 'detail'} why={why} />;
  const toggle = multi ? null : (
    <div className="more-row">
      <button className="link" aria-expanded={more} onClick={() => setMore(!more)} data-testid="quick-more">
        {t(more ? 'quick.less' : 'quick.more')}
      </button>
    </div>
  );
  return (
    <ModeOverride.Provider value={more ? 'workshop' : null}>
      <InspectorBody footer={toggle} />
    </ModeOverride.Provider>
  );
}

/** Quick build: a part made with Workshop tools is shown but not changed (milestone 37). */
function ReadOnlyCard({ panelId, detail, why }: { panelId: string; detail: boolean; why: NonNullable<ReturnType<typeof workshopOnly>> }) {
  const t = useT();
  const d = useStore((s) => s.design);
  return (
    <div className="card-dock">
      <aside className="card inspector" aria-label={t('insp.title')} data-testid="inspector-readonly">
        <p className="kicker">{detail ? t('insp.shapeOn', { panel: panelLabel(d, panelId, t) }) : t('insp.part')}</p>
        <div className="card-head">
          <h3 dir="auto">{panelLabel(d, panelId, t)}</h3>
        </div>
        <p className="note readonly-note" data-testid="readonly-why">
          {t('quick.madeInWorkshop', { why: t(`quick.why.${why}`) })}
        </p>
        <button className="primary" onClick={() => setMode('workshop')} data-testid="quick-open-workshop">
          {t('quick.openWorkshop')}
        </button>
      </aside>
    </div>
  );
}

/** Is this board (part of) a box's lid? */
const ownLidPart = (d: Design, id: string) => Object.values(d.trays ?? {}).some((x) => !x.lidOf && x.baseId !== id && lidParts(d, boxLid(d, x.id)).includes(id));

function InspectorBody({ footer }: { footer?: ReactElement | null }) {
  const t = useT();
  const sel = useStore((s) => s.selection);
  const d = useStore((s) => s.design);
  const pick = useMatePick((s) => s.pick);
  const picking = !!pick && pick.design === d.id;
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useMatePick.getState().cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking]);
  const apply = useStore((s) => s.apply);
  const view = useStore((s) => s.view);
  const step = useStore((s) => s.step);
  const netsStored = useStore((s) => s.viewPrefs.planMode === 'nets');
  const netsShown = shown(useFeature('plan.nets'));
  const planNets = netsStored && netsShown;
  const editOutline = useStore((s) => s.editOutline);
  // Workshop: the box as a whole, or null (CASCADING_WORKSHOP_PLAN.md §4)
  const wholeBox = useStore(boxSelected);
  const crumbs = useStore(boxesFirst);
  const keepRatio = useStore((s) => !!s.viewPrefs.keepRatio);
  const edgesOpen = useStore((s) => s.viewPrefs.edgesOpen);
  const partMore = useStore((s) => s.viewPrefs.partMore);
  const drawTool = useStore((s) => s.tool);
  const polyMode = useStore((s) => s.polyMode);
  const shapeBoard = useStore((s) => s.shapeBoard);
  const railShown = shown(useFeature('rail.tools'));
  const partActionsShown = shown(useFeature('part.actions'));
  // the Workshop rail itself is on the page (not Quick build's More…): a tool's options, and a selected shape's
  // operation, are beside it (WORKSHOP_CONTROLS_PLAN.md), and this card keeps the selection
  const byRail = shown(featureState('rail.tools'));
  const drawActive = railShown && (!!shapeOf(drawTool, polyMode, shapeBoard) || drawTool === 'text');
  // Workshop folds a part's rarer rows under disclosures; Quick build shows its few inline (it has its own More…)
  const foldRare = useMode() === 'workshop';
  const opsAll = shown(useFeature('op.scoreAdd'));
  const freehandOk = shown(useFeature('dieline.freehand'));
  // Quick build's words (LIDS_LINES_PROJECTS_PLAN.md §10.7): a footprint is Width · Depth, a box's walls rise to its Height
  const quickWords = useMode() === 'quick';
  // Scroll restoration keyed to (selection, task) (EDITOR_CLARITY_PLAN.md §4):
  // Entering a new tool/task starts at scrollTop 0; returning restores the previous scrollTop.
  const scroller = useRef<HTMLElement>(null);
  const scrollMap = useRef<Map<string, number>>(new Map());
  const selKey = JSON.stringify(sel ?? null);
  const activeTool = useStore((s) => s.tool);
  const taskKey = `${step}::${view}::${drawActive && !byRail ? activeTool : ''}`;
  const compositeKey = `${selKey}::${taskKey}`;
  const prevKeyRef = useRef(compositeKey);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const prevKey = prevKeyRef.current;
    if (prevKey !== compositeKey) {
      scrollMap.current.set(prevKey, el.scrollTop);
      el.scrollTop = scrollMap.current.get(compositeKey) ?? 0;
      prevKeyRef.current = compositeKey;
    }
  }, [compositeKey]);
  const mm = t('unit.mm');
  const inCut = step === 'cut' && view === '2d';
  const drawCard = drawActive && !byRail && !picking ? <DrawToolCard hasDetailSel={sel?.kind === 'detail'} /> : null;
  // milestone 113: also in the cut plan's Nets, where edges are picked in the flat
  if (sel?.kind === 'edge' && !picking) return view === '3d' || (view === '2d' && planNets) ? <EdgeBar panelId={sel.panelId} edge={sel.edge} /> : null;

  let body: ReactElement | null = null;
  if (picking && pick!.purpose === 'connect') {
    body = <MatePickCard d={d} />;
  } else if (sel?.kind === 'detail' && sel.ids.length > 1) {
    body = (
      <>
        {inCut && <CutCard />}
        {drawCard}
        <MultiSelection ids={sel.ids} />
      </>
    );
  } else if (sel?.kind === 'detail') {
    const f = findDetail(d, sel.id);
    if (f) {
      const { panel, detail: dt } = f;
      const isCircle = dt.shape === 'circle';
      const selDetailName = dt.part ? t(partTitle(dt.part)) : t(`shape.${dt.shape}`);
      body = (
        <>
        {inCut && <CutCard />}
        {drawCard}
        <section data-testid="inspector-detail">
          <div className="card-pin" data-testid="card-pin">
          <p className="kicker">{t('insp.shapeOn', { panel: panelLabel(d, panel.id, t) })}</p>
          <div className="card-head">
            <h3>{drawActive ? t('draw.selectedShape', { shape: selDetailName }) : selDetailName}</h3>
            <button className="ghost icon-btn danger" onClick={() => apply((x) => deleteDetail(x, dt.id))} aria-label={t('insp.delete')} title={t('insp.delete')}>
              <Icon name="trash" />
            </button>
          </div>
          {/* a shape just drawn is selected: the tool's own options have its Done */}
          <ActiveTool suppressed={drawActive} />
          </div>
          {railShown && partActionsShown && canReopen(dt) && (
            <div className="action-row">
              <ActionTile icon="skBezier" label={t('sketch.edit')} onClick={() => editSketch({ kind: 'detail', id: dt.id }, panel.id)} testId="detail-edit-sketch" />
            </div>
          )}
          {/* a drawn shape's type is one of its features, here with the rest of them (the owner, 22 December 2026); what
              the next shape will be is chosen in the tool's own menu */}
          {opsAll ? (
            <div className="card-op" data-testid="card-op">
              <OpChips
                head={t('tool.thisIs')}
                op={dt.op}
                through={dt.op === 'cut' ? !!dt.through : undefined}
                onOp={(op) => apply((x) => updateDetail(x, dt.id, { op }))}
                onThrough={(through) => apply((x) => updateDetail(x, dt.id, { through }))}
                testId="detail-op"
                narrow={false}
              />
            </div>
          ) : (
            // Quick build: a hole is cut out or engraved
            <Segmented
              label={t('insp.op')}
              value={dt.op === 'engrave' ? 'engrave' : 'cut'}
              options={[
                { value: 'cut', label: t('quick.cutOut'), testId: 'detail-op-cut' },
                { value: 'engrave', label: t('quick.engrave'), testId: 'detail-op-engrave' },
              ]}
              onChange={(o) => apply((x) => updateDetail(x, dt.id, { op: o as DetailOp, through: false }))}
            />
          )}
          {opsAll && (
            <p className="note op-caption" data-testid="detail-op-caption">
              {t(`op.desc.${dt.op}`)}
              {dt.op === 'cut' && dt.through && <> · <span data-testid="detail-through-count">{cutsText(t, panelsCutBy(d, dt.id).length)}</span></>}
            </p>
          )}
          <ThroughBoards id={dt.id} />
          {dt.part ? (
            // milestone 183: a part's sizes draw it, in place of its box's
            <PartFields id={dt.id} part={dt.part} />
          ) : dt.shape === 'text' && dt.text ? (
            <TextFields id={dt.id} text={dt.text} />
          ) : isCircle ? (
            <NumField label={t('insp.diameter')} value={dt.w} unit={mm} min={0.5} onCommit={(v) => apply((x) => updateDetail(x, dt.id, { w: v }))} testId="detail-diameter" />
          ) : (
            <>
              {/* with Keep proportions the other size follows (milestone 103; shared with the 2D frame and the 3D gizmo) */}
              <NumField label={t('insp.width')} value={dt.w} unit={mm} min={0.5} onCommit={(v) => apply((x) => updateDetail(x, dt.id, keepRatio ? { w: v, h: dt.h * (v / dt.w) } : { w: v }))} testId="detail-w" />
              <NumField label={t('insp.height')} value={dt.h} unit={mm} min={0.5} onCommit={(v) => apply((x) => updateDetail(x, dt.id, keepRatio ? { h: v, w: dt.w * (v / dt.h) } : { h: v }))} testId="detail-h" />
              <Gate f="transform.sides">
                <label className="check" title={t('frame.pillHelp')}>
                  <input type="checkbox" checked={keepRatio} onChange={(e) => useStore.getState().setPrefs({ keepRatio: e.target.checked })} data-testid="keep-ratio" />
                  {t('frame.keepRatio')}
                </label>
              </Gate>
            </>
          )}
          {!isCircle && dt.shape === 'roundrect' && <NumField label={t('insp.radius')} value={dt.r ?? 0} unit={mm} min={0} onCommit={(v) => apply((x) => updateDetail(x, dt.id, { r: v }))} />}
          <Section
            id="workshop.detail.position"
            title={t('insp.position')}
            summary={`${fmtNum(dt.cx, 1)}, ${fmtNum(dt.cy, 1)}${!isCircle && dt.rot ? ` · ${fmtNum(dt.rot, 0)}°` : ''}`}
            testId="detail-position-section"
            headTestId="detail-position-head"
          >
            {!isCircle && (
              <NumField label={t('insp.rotation')} value={dt.rot ?? 0} unit={t('unit.deg')} min={-360} max={360} onCommit={(v) => apply((x) => updateDetail(x, dt.id, { rot: normDeg(v) || undefined }))} testId="detail-rot" />
            )}
            <NumField label={t('insp.x')} value={dt.cx} unit={mm} onCommit={(v) => apply((x) => updateDetail(x, dt.id, { cx: v }))} testId="detail-x" />
            <NumField label={t('insp.y')} value={dt.cy} unit={mm} onCommit={(v) => apply((x) => updateDetail(x, dt.id, { cy: v }))} testId="detail-y" />
            <p className="note">{t('insp.coordsNote')}</p>
          </Section>
          <Gate f="arrays">
            <ArraySection dt={dt} />
          </Gate>
        </section>
        </>
      );
    }
  } else if (sel?.kind === 'panel' && (sel.ids?.length ?? 0) > 1) {
    body = (
      <>
        {inCut && <CutCard />}
        {drawCard}
        <MultiPanel ids={sel.ids!} />
      </>
    );
  } else if (sel?.kind === 'panel') {
    const id = sel.id;
    const p = d.panels[id];
    if (p) {
      if (inCut) {
        body = (
          <>
            <CutCard />
            {drawCard}
            <section className="cut-sheet-sel" data-testid="inspector-panel" key={id}>
              <div className="card-pin" data-testid="card-pin">
                <p className="kicker">{t('cut.sheetSel')}</p>
                <div className="card-head">
                  <PartTitle panelId={id} />
                  <button className="ghost icon-btn" onClick={() => useStore.getState().select(null)} aria-label={t('pin.done')} title={t('pin.done')} data-testid="cut-deselect">
                    <Icon name="close" size={16} />
                  </button>
                </div>
              </div>
              <SheetPlacementControls panelId={id} />
              <Gate f="copies">
                <Stepper
                  label={t('insp.quantity')}
                  value={d.pieces[quantityRoot(d, pieceKeyOf(d, id))]?.quantity ?? 1}
                  min={1}
                  max={500}
                  slider={false}
                  onCommit={(v) => apply((x) => void (x.pieces[quantityRoot(x, pieceKeyOf(x, id))] = { quantity: Math.round(v) }))}
                  testId="panel-qty"
                />
              </Gate>
            </section>
            <DesignSettings inCut hasSelection />
          </>
        );
      } else {
      const pc = parentConnection(d, id);
      const parent = pc ? d.panels[pc.a.panelId] : undefined;
      const guides = openBases(d);
      const guideBase = guides.has(id);
      // the whole box's card; in Workshop a base by itself, or an open box's first wall, is a board like the others
      const whole = foldRare && wholeBox === id;
      const role = foldRare ? null : baseRoleOf(d, id);
      const cardBase = role ?? id;
      const boxTray = !foldRare || whole ? boxOfBase(d, cardBase) : null;
      const topTray = boxTray ? d.trays?.[boxTray] : undefined;
      const ownLid = foldRare && Object.values(d.trays ?? {}).some((x) => x.lidOf && x.baseId === id);
      const isBase = boxTray !== null || (role !== null && !p.divider);
      const hasTopHeight = isBase && !!topTray && topTray.baseId === cardBase && !topTray.lidOf;
      const roleTr = trayOf(d, id);
      const roleKey = p.divider ? 'divider' : whole ? 'box' : isBase || (foldRare && boxHome(d, id) === id) ? 'base' : p.lidOf ? 'lid' : roleTr && roleTr.baseId !== id && !roleTr.lidOf ? 'wall' : 'board';
      const secPrefix = `${foldRare ? 'workshop' : 'quick'}.${roleKey}`;
      const soloOr2d = view === 'solo' || view === '2d';
      const growable = guideBase ? [] : growableEdges(d, id).map((key) => ({ key }));
      const wField = boxTray ? statedField(d, boxTray, 'w') : null;
      const dField = boxTray ? statedField(d, boxTray, 'd') : null;
      const hField = boxTray && !topTray?.lidOf ? statedField(d, boxTray, 'h') : null;
      const wallOf = (() => {
        const tr = trayOf(d, id);
        return !!tr && tr.baseId !== id && !p.divider && !tr.lidOf;
      })();
      const depthLbl = !parent && !p.divider && (quickWords ? p.place?.pose !== 'standing' : liesLevel(d, p)) ? 'insp.depth' : wallOf ? 'insp.boardHeight' : 'insp.height';
      const connectCount =
        Object.values(d.connections).filter((c) => c.a.panelId === id || c.b.panelId === id).length +
        (p.mate && !p.mate.motionId ? 1 : 0);
      const connectSummary = connectCount > 0 ? t('base.connectCount', { n: connectCount }) : t('base.none');
      const surfaceCount = (p.lines?.length ?? 0) + (p.cellGrid ? 1 : 0);
      const surfaceSummary = surfaceCount > 0 ? t('base.surfaceSummary', { n: surfaceCount }) : t('base.none');
      const faceSrc = p.src?.face;
      const holeFace = !!faceSrc && refsOf(faceSrc).every(isHoleRef);
      const showMadeOpen = !!faceSrc && !!d.make && partActionsShown;
      const showEditSketch = railShown && !guideBase && partActionsShown && !!p.drawn && !!reopenSketch(d, { kind: 'panel', id });
      const bm = matOf(d, cardBase);
      const growCount = growable.length;

      const sizeFields = (
        <div className={hasTopHeight ? 'dim-grid' : 'dim-grid two'}>
          {p.divider ? (
            <NumField label={t('insp.width')} value={p.w} unit={mm} min={5} disabled onCommit={() => undefined} testId="panel-w" />
          ) : wField ? (
            <NumField label={t(wField.label ?? 'insp.width')} value={wField.value} unit={mm} min={5} onCommit={(v) => apply((x) => wField.commit(x, v))} testId="panel-w" />
          ) : (
            <NumField label={t('insp.width')} value={p.w} unit={mm} min={5} onCommit={(v) => apply((x) => setPanelSize(x, id, v, undefined))} testId="panel-w" />
          )}
          {dField ? (
            <NumField label={t(dField.label ?? depthLbl)} value={dField.value} unit={mm} min={5} onCommit={(v) => apply((x) => dField.commit(x, v))} testId="panel-h" />
          ) : (
            <NumField label={t(depthLbl)} value={p.h} unit={mm} min={5} onCommit={(v) => apply((x) => setPanelSize(x, id, undefined, v))} testId="panel-h" />
          )}
          {hasTopHeight && topTray && (
            hField && hField.label ? (
              <NumField label={t(hField.label)} value={hField.value} unit={mm} min={5} max={1000} onCommit={(v) => apply((x) => hField.commit(x, v))} testId="tray-height" />
            ) : (
              <NumField label={t('tray.height')} value={topTray.height} unit={mm} min={5 + bm.thickness} max={1000} onCommit={(v) => apply((x) => setTrayHeight(x, topTray.id, v))} testId="tray-height" />
            )
          )}
        </div>
      );

      // *Sketch on a face* is the rail's and *Outlines* is under the card: the card keeps only what no other place has
      const coreActions = (showEditSketch || showMadeOpen) && (
        <div className="action-row" role="group" aria-label={t('part.tools')} data-testid="part-tools">
          {showEditSketch && <ActionTile icon="pencil" label={t('sketch.edit')} onClick={() => editSketch({ kind: 'panel', id }, id)} testId="part-edit-sketch" />}
          {showMadeOpen && d.make && faceSrc && (
            <ActionTile
              icon="box"
              label={t('face.open')}
              disabled={holeFace}
              title={holeFace ? t('face.hole') : undefined}
              onClick={() => void makeNow(d.make!.as, { open: [...(d.make!.open ?? []), faceSrc] }, { play: false })}
              testId="made-leave-open"
            />
          )}
        </div>
      );

      const crumb = crumbs && !whole ? boxHome(d, id) : null;

      const dieline = (() => {
        const tr = trayOf(d, cardBase);
        if (tr && tr.baseId === cardBase && !tr.lidOf && (!foldRare || whole) && mainTray(d) === tr.id) return { offer: <DielineOffer trayId={tr.id} />, optimise: true };
        // a box raised wall by wall: its known styles are the Workshop's, *Optimise* is for every level that has it
        const fb = recogniseFreehandBox(d);
        if (fb && fb.panelIds.includes(id)) return { offer: freehandOk ? <DielineOffer trayId={fb.baseId} freehand /> : null, optimise: true };
        return null;
      })();

      // Workshop: two layers, never three (CASCADING_WORKSHOP_PLAN.md §2). What is needed at once is open on the card;
      // everything else is a closed section, named with what is in it now, holding no closed section of its own.
      const hinged = !!pc && !guides.has(pc.a.panelId);
      const angles = !whole && !ownLid && (hinged || (shown(featureState('endings')) && boardEndings(d, id).length > 0));
      const onLid = !whole && ownLidPart(d, id);
      const rotation = !parent && !p.divider && <NumField label={t('insp.rotation')} value={panelYaw(p)} unit={t('unit.deg')} min={-360} max={360} onCommit={(v) => apply((x) => (whole ? setBoxYaw(x as Design, boxRoots(d, id), v) : setPanelYaw(x, id, v)))} testId="panel-yaw" />;
      const workshopRows = foldRare && (
        <>
          <TrayWallNote panelId={id} />
          <DividerSection panelId={id} />
          {!whole && coreActions}
          <GrowEntry panelId={id} />
          <ExtrudeSection panelId={id} />
          <RoundSection panelId={id} />
          {editOutline === id && (
            <Gate f="curves">
              <PointCurve panelId={id} />
            </Gate>
          )}
          {!soloOr2d && (whole || onLid) && <LidSection panelId={id} />}
          {whole ? (
            <>
              <SpacesSection baseId={id} />
              <InsideSection panelId={id} asSection />
              <TraySection panelId={id} omitHeight={hasTopHeight} />
            </>
          ) : (
            <>
              {ownLid && !soloOr2d && <TraySection panelId={id} />}
              <Gate f="joints">
                <JointsAdvanced panelId={id} />
              </Gate>
              {angles && (
                <Section
                  id={`${secPrefix}.angles`}
                  testId="angles-section"
                  headTestId="angles-head"
                  icon="turn"
                  title={t('card.angles')}
                  summary={hinged ? `${fmtNum(hingeOf(pc!.angle, pc!.dir), 1)}°` : undefined}
                  warning={hinged && needsSupport(d, id) ? <HingeSupport panelId={id} /> : undefined}
                >
                  <>
                    {hinged && (
                      <Gate f="hinge">
                        <PanelHinge panelId={id} apart />
                        {pc!.kind === 'fold' && <BendSection c={pc!} />}
                        <CutChoice c={pc!} />
                      </Gate>
                    )}
                    <EndingsSection panelId={id} inline />
                  </>
                </Section>
              )}
              <ClosureSection panelId={id} />
            </>
          )}
          {/* (a box standing alone has nothing outside it to move on) */}
          {!soloOr2d && !(whole && d.order.every((x) => boxHome(d, x) === id)) && <MotionSection panelId={id} sectionId={`${secPrefix}.move`} closed={whole} />}
          <Section
            id={`${secPrefix}.connect`}
            testId="base-connect-section"
            headTestId="base-connect-head"
            icon="connect"
            title={t('base.connect')}
            summary={whole ? (panelYaw(p) ? `${fmtNum(panelYaw(p), 1)}°` : undefined) : connectSummary}
          >
            <>
              {rotation}
              {!parent && !p.divider && p.place && <TurnFields panelId={id} />}
              {!soloOr2d && <MateBoardSection panelId={id} />}
              <ClearSizes panelId={id} />
            </>
          </Section>
          {whole ? (
            <p className="note box-pieces" data-testid="box-pieces">{t('box.pieces')}</p>
          ) : (
            <>
              <PrintsSection panelId={id} sectionId={`${secPrefix}.pictures`} />
              <Section id={`${secPrefix}.surface`} revealKey="surface" testId="base-surface-section" headTestId="base-surface-head" icon="surface" title={t('base.surface')} summary={surfaceSummary}>
                <>
                  <LinesSection panelId={id} />
                  <Gate f="cellGrid">
                    <CellGridSection panelId={id} inline />
                  </Gate>
                </>
              </Section>
              <Section
                id={`${secPrefix}.settings`}
                className="subsection part-more"
                testId="part-more"
                headTestId="part-more-toggle"
                icon="sliders"
                title={t('base.settings')}
                summary={materialName(t, matOf(d, id))}
                legacy={partMore}
              >
                <>
                  <Gate f="copies">
                    <Stepper
                      label={t('insp.quantity')}
                      value={d.pieces[quantityRoot(d, pieceKeyOf(d, id))]?.quantity ?? 1}
                      min={1}
                      max={500}
                      slider={false}
                      onCommit={(v) => apply((x) => void (x.pieces[quantityRoot(x, pieceKeyOf(x, id))] = { quantity: Math.round(v) }))}
                      testId="panel-qty"
                    />
                  </Gate>
                  <Gate f="boardMaterial">
                    <BoardMaterial ids={[id]} />
                  </Gate>
                  <Gate f="construction">
                    <PlacedSection panelId={id} />
                  </Gate>
                  <Gate f="match">
                    <MatchSection panelId={id} />
                  </Gate>
                  <Gate f="foldover">
                    <FoldOverSection panelId={id} />
                  </Gate>
                  <SheetPlacementControls panelId={id} />
                  {growCount > 0 && (
                    <div className="subsection" data-testid="edges-section">
                      <h4>{t('insp.edges')}</h4>
                      <div className="edge-buttons">
                        {growable.map(({ key: e }) => (
                          <button
                            key={e}
                            onClick={() => {
                              useStore.getState().select({ kind: 'edge', panelId: id, edge: e });
                              useStore.getState().setView('3d');
                            }}
                            data-testid={`grow-from-${e.replace(/^e(\d+)$/, '$1')}`}
                          >
                            {t('insp.growFrom', { edge: edgeLabel(d, id, e, t) })}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              </Section>
            </>
          )}
        </>
      );

      body = (
        <section data-testid="inspector-panel" data-whole={whole || undefined} key={whole ? `box ${id}` : id}>
          <div className="card-pin" data-testid="card-pin">
          {crumb ? <BoxCrumb panelId={id} /> : <p className="kicker" data-testid="panel-kicker">{whole ? t('box.whole') : guideBase ? t('box.kicker') : (placedWhere(d, id, t) ?? t('insp.part'))}</p>}
          <div className="card-head">
            {whole ? <h3 dir="auto" data-testid="box-title">{boxName(d, id, t)}</h3> : <PartTitle panelId={id} />}
            {!guideBase && !whole && <button className="ghost icon-btn" onClick={() => useStore.getState().openSolo(id)} aria-label={t('solo.open')} title={t('solo.open')} data-testid="open-solo">
              <Icon name="solo" />
            </button>}
            {(whole || !guideBase) && shown(featureState('keys.clipboard')) && (() => {
              const why = copyWhy(d, [id], t);
              return (
                <button className="ghost icon-btn" disabled={!!why} onClick={() => duplicateSelectedBoards()} aria-label={t('multi.duplicate')} title={why ?? t('board.copy.tip')} data-testid="duplicate-panel">
                  <Icon name="copy" />
                </button>
              );
            })()}
            <button className="ghost icon-btn danger" onClick={() => apply((x) => (whole ? deleteBox(x as Design, id) : deletePanel(x, id)))} aria-label={t(whole ? 'box.delete' : 'insp.delete')} title={t(whole ? 'box.delete' : 'insp.delete')} data-testid="delete-panel">
              <Icon name="trash" />
            </button>
          </div>
          <ActiveTool suppressed={drawActive} />
          </div>
          {drawCard ? drawCard : (
          <>
          {isBase ? <div className="compare-slot">{dieline?.offer}</div> : dieline?.offer}
          {dieline?.optimise && <OptimiseButton className="optimise-here" />}
          {boxTray && <SizeAsSwitch trayId={boxTray} />}
          {sizeFields}
          {parent && !role && <p className="note">{guides.has(parent.id) ? t('insp.widthOwnedBox') : t('insp.widthOwned', { panel: panelLabel(d, parent.id, t) })}</p>}
          {hasTopHeight && topTray && <FlatNote baseId={cardBase} height={topTray.height} tray={topTray} />}
          {foldRare ? (
            workshopRows
          ) : (
          <>
          <TrayWallNote panelId={id} />
          <DividerSection panelId={id} />
          {!isBase && !(parent && guides.has(parent.id)) && (
            <Gate f="hinge">
              <PanelHinge panelId={id} />
            </Gate>
          )}
          <GrowEntry panelId={id} />
          <PartTools panelId={id} />
          <ExtrudeSection panelId={id} />
          <RoundSection panelId={id} />
          {editOutline === id && (
            <Gate f="curves">
              <PointCurve panelId={id} />
            </Gate>
          )}
          {/* its joints, on the card itself (25 December 2026): they were in Part settings, a fold inside a fold */}
          <Gate f="joints">
            <JointsAdvanced panelId={id} />
          </Gate>
          {!isBase && (
            <>
              <EndingsSection panelId={id} />
              <Gate f="hinge">
                {pc?.kind === 'fold' && !guides.has(pc.a.panelId) && <BendSection c={pc} />}
                {pc && !guides.has(pc.a.panelId) && <CutChoice c={pc} />}
              </Gate>
              <ClosureSection panelId={id} />
            </>
          )}
          {!soloOr2d && <TraySection panelId={cardBase} omitHeight={hasTopHeight} />}
          {!soloOr2d && <LidSection panelId={id} />}
          {!soloOr2d && !guideBase && <MotionSection panelId={id} sectionId={`${secPrefix}.move`} />}
          {!guideBase && (
            <Section
              id={`${secPrefix}.connect`}
              testId="base-connect-section"
              headTestId="base-connect-head"
              icon="connect"
              title={t('base.connect')}
              summary={connectSummary}
            >
              <>
                {!parent && !p.divider && (
                  <NumField label={t('insp.rotation')} value={panelYaw(p)} unit={t('unit.deg')} min={-360} max={360} onCommit={(v) => apply((x) => setPanelYaw(x, id, v))} testId="panel-yaw" />
                )}
                {role && <NumField label={t('insp.rotation')} value={panelYaw(d.panels[role])} unit={t('unit.deg')} min={-360} max={360} onCommit={(v) => apply((x) => setPanelYaw(x, role, v))} testId="panel-yaw" />}
                {!parent && !p.divider && p.place && <TurnFields panelId={id} />}
                {isBase && (
                  <>
                    {!(parent && guides.has(parent.id)) && (
                      <Gate f="hinge">
                        <PanelHinge panelId={id} />
                      </Gate>
                    )}
                    <EndingsSection panelId={id} />
                    <Gate f="hinge">
                      {pc?.kind === 'fold' && !guides.has(pc.a.panelId) && <BendSection c={pc} />}
                      {pc && !guides.has(pc.a.panelId) && <CutChoice c={pc} />}
                    </Gate>
                    <ClosureSection panelId={id} />
                  </>
                )}
                {!soloOr2d && <MateBoardSection panelId={id} />}
                <InsideSection panelId={id} />
                <ClearSizes panelId={id} />
              </>
            </Section>
          )}
          {!guideBase && <PrintsSection panelId={id} sectionId={`${secPrefix}.pictures`} />}
          {!guideBase && (
            <Section
              id={`${secPrefix}.surface`}
              revealKey="surface"
              testId="base-surface-section"
              headTestId="base-surface-head"
              icon="surface"
              title={t('base.surface')}
              summary={surfaceSummary}
            >
              <>
                <LinesSection panelId={id} />
                <Gate f="cellGrid">
                  <CellGridSection panelId={id} />
                </Gate>
              </>
            </Section>
          )}
          {!guideBase && <Section
            id="quick.base.settings"
            className="subsection part-more"
            testId="part-more"
            headTestId="part-more-toggle"
            icon="sliders"
            title={t('base.settings')}
            summary={materialName(t, matOf(d, id))}
          >
              <>
                <Gate f="copies">
                <Stepper
                  label={t('insp.quantity')}
                  value={d.pieces[quantityRoot(d, pieceKeyOf(d, id))]?.quantity ?? 1}
                  min={1}
                  max={500}
                  slider={false}
                  onCommit={(v) => apply((x) => void (x.pieces[quantityRoot(x, pieceKeyOf(x, id))] = { quantity: Math.round(v) }))}
                  testId="panel-qty"
                />
                </Gate>
                <Gate f="boardMaterial">
                  <BoardMaterial ids={[id]} />
                </Gate>
                <Gate f="construction">
                  <PlacedSection panelId={id} />
                </Gate>
                <Gate f="match">
                  <MatchSection panelId={id} />
                </Gate>
                <Gate f="foldover">
                  <FoldOverSection panelId={id} />
                </Gate>
                <SheetPlacementControls panelId={id} />
              </>
          </Section>}
          </>
          )}
          {!foldRare && growCount > 0 && (
            <div className="subsection" data-testid="edges-section">
              <button className="sub-toggle" aria-expanded={!!edgesOpen} onClick={() => useStore.getState().setPrefs({ edgesOpen: !edgesOpen })} data-testid="edges-toggle">
                <Icon name={edgesOpen ? 'chevDown' : 'chevRight'} size={14} /> {t('insp.edges')} <span className="count">{growCount}</span>
              </button>
              {edgesOpen && <div className="edge-buttons">
                {growable.map(({ key: e }) => (
                  <button
                    key={e}
                    onClick={() => {
                      useStore.getState().select({ kind: 'edge', panelId: id, edge: e });
                      useStore.getState().setView('3d');
                    }}
                    data-testid={`grow-from-${e.replace(/^e(\d+)$/, '$1')}`}
                  >
                    {t('insp.growFrom', { edge: edgeLabel(d, id, e, t) })}
                  </button>
                ))}
              </div>}
            </div>
          )}
          </>
          )}
        </section>
      );
      }
    }
  } else if (!sel) {
    // the Cut step: whether it is ready to cut, first (ONE_FRAME_PLAN.md U10)
    body = inCut ? (
        <>
          <CutCard />
          {drawCard}
          <DesignSettings inCut />
        </>
      ) : (
        <>
          {drawCard}
          <DesignSettings />
        </>
      );
  }

  if (!body) return null;
  return (
    <div className="card-dock">
      <aside className="card inspector" aria-label={t('insp.title')} ref={scroller}>
        {body}
        {footer}
      </aside>
      <CardModes />
    </div>
  );
}

/** While editing an outline: the selected point as a corner or a smooth (auto) curve. */
/**
 * The part's name as its card's title: click it to rename (Enter or leaving keeps it, Esc puts it back). It replaced
 * the *Name* field under the title, which repeated it (the editor review, 21 November). An empty name goes back to
 * the part's role name.
 */
function PartTitle({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const p = d.panels[panelId];
  const [edit, setEdit] = useState<string | null>(null);
  const label = panelLabel(d, panelId, t);
  const done = (keep: boolean) => {
    if (edit === null) return;
    const v = edit;
    setEdit(null);
    if (!keep) return;
    const name = v.trim() === label ? p.name : v.trim();
    if (name !== p.name) useStore.getState().apply((x) => void (x.panels[panelId].name = name));
  };
  if (edit !== null)
    return (
      <input
        className="part-title-input"
        autoFocus
        dir="auto"
        value={edit}
        placeholder={label}
        aria-label={t('insp.rename')}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setEdit(e.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') done(true);
          else if (e.key === 'Escape') done(false);
        }}
        data-testid="panel-name"
      />
    );
  return (
    <h3 dir="auto">
      <button className="part-title" title={t('insp.rename')} onClick={() => setEdit(isAutoName(p.name) ? label : p.name)} data-testid="panel-title">
        {label}
        <Icon name="pencil" size={14} />
      </button>
    </h3>
  );
}

function PointCurve({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selVertex);
  if (sel === null || sel === 'bl' || sel === 'br') return <p className="note">{t('outline.pickPoint')}</p>;
  const p = d.panels[panelId];
  // a base's point may also be a rounded corner (milestone 62)
  const vertex = p?.sketch.kind === 'poly' && typeof sel === 'number' && !parentConnection(d, panelId) ? p.sketch.pts[sel] : undefined;
  const kind = vertex?.curve === 'round' ? 'round' : pointCurve(d, panelId, sel) ? 'auto' : 'corner';
  const blocked = kind !== 'auto' && curveBlocked(d, panelId, sel);
  const apply = useStore.getState().apply;
  // a box's corner rounds no tighter than its walls bend (milestone 138: it started at 10 mm, too tight for plywood)
  const tray = Object.values(d.trays ?? {}).find((x) => x.baseId === panelId);
  const startR = tray ? Math.max(10, roundedMin(matOf(d, panelId), tray.height)) : 10;
  const choose = (v: string) => {
    if (v === 'auto' && blocked) return;
    if (v === 'round' && typeof sel === 'number') apply((x) => void setPointRound(x, panelId, sel, vertex?.r ?? startR));
    else if (v === 'auto') apply((x) => void setPointCurve(x, panelId, sel, true));
    else apply((x) => void (kind === 'round' && typeof sel === 'number' ? setPointRound(x, panelId, sel, null) : setPointCurve(x, panelId, sel, false)));
  };
  return (
    <div className="subsection" data-testid="point-curve">
      <Segmented
        label={t('outline.point')}
        value={kind}
        options={[
          { value: 'corner', label: t('outline.corner'), testId: 'point-corner' },
          { value: 'auto', label: <><Icon name="curve" size={14} /> {t('outline.curve')}</>, testId: 'point-curve-auto', disabled: !!blocked, title: blocked === 'joined' ? t('outline.curveJoined') : undefined },
          ...(vertex ? [{ value: 'round', label: t('outline.round'), testId: 'point-round' }] : []),
        ]}
        onChange={choose}
      />
      {kind === 'round' && typeof sel === 'number' && (
        <NumField label={t('outline.radius')} value={vertex?.r ?? 0} unit={t('unit.mm')} min={0.5} onCommit={(v) => apply((x) => void setPointRound(x, panelId, sel, v))} testId="point-radius" />
      )}
      {kind === 'round' && typeof sel === 'number' && p.sketch.kind === 'poly' && !p.sketch.round && (vertex?.r ?? 0) > sketchMaxRadius(p.sketch, sel) + 1e-6 && (
        <p className="note" data-testid="point-radius-max">
          {t('round.largest', { r: Math.floor(sketchMaxRadius(p.sketch, sel) * 10) / 10, keep: KEEP_STRAIGHT })}
        </p>
      )}
      {blocked === 'joined' && <p className="note" data-testid="point-curve-blocked">{t('outline.curveJoined')}</p>}
    </div>
  );
}

/** Fold/unfold a folded net in the 3D view (view only). */
export function FoldSlider() {
  const t = useT();
  const foldT = useStore((s) => s.foldT);
  const design = useStore((s) => s.design);
  const hasLid = useMemo(() => hasStageLid(design), [design]);
  const rafRef = useRef<number>(0);

  const cancelAnim = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  };
  useEffect(() => cancelAnim, []);

  const runSegments = (segs: { from: number; to: number; ms: number }[]) => {
    cancelAnim();
    let idx = 0;
    let t0 = performance.now();
    const step = (now: number) => {
      while (idx < segs.length && now - t0 >= segs[idx].ms) {
        useStore.getState().set({ foldT: segs[idx].to });
        t0 += segs[idx].ms;
        idx++;
      }
      if (idx >= segs.length) {
        rafRef.current = 0;
        return;
      }
      const seg = segs[idx];
      const k = seg.ms > 0 ? Math.min(1, (now - t0) / seg.ms) : 1;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      useStore.getState().set({ foldT: seg.from + (seg.to - seg.from) * e });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  const animateTo = (target: number, duration = 450) => {
    const from = useStore.getState().foldT;
    if (Math.abs(from - target) < 1e-4) {
      cancelAnim();
      useStore.getState().set({ foldT: target });
      return;
    }
    runSegments([{ from, to: target, ms: duration }]);
  };

  const play = () => {
    const from = useStore.getState().foldT;
    if (!hasLid) {
      runSegments([{ from, to: from > 0.5 ? 0 : 1, ms: 600 }]);
      return;
    }
    if (from > CLOSED_STOP + 0.05) {
      runSegments([
        { from, to: CLOSED_STOP, ms: 380 },
        { from: CLOSED_STOP, to: CLOSED_STOP, ms: 180 },
        { from: CLOSED_STOP, to: 0, ms: 650 },
      ]);
    } else if (from < CLOSED_STOP - 0.05) {
      runSegments([
        { from, to: CLOSED_STOP, ms: 700 },
        { from: CLOSED_STOP, to: CLOSED_STOP, ms: 220 },
        { from: CLOSED_STOP, to: 1, ms: 420 },
      ]);
    } else {
      runSegments([{ from, to: 1, ms: 420 }]);
    }
  };

  const playLabel = hasLid
    ? foldT > CLOSED_STOP + 0.05
      ? t('fold.unfold')
      : foldT < CLOSED_STOP - 0.05
        ? t('fold.fold')
        : t('fold.open')
    : foldT > 0.5
      ? t('fold.unfold')
      : t('fold.fold');

  return (
    <div className="field" data-testid="fold-slider">
      <label htmlFor="fold-t">{t('fold.label')}</label>
      <span className="row" dir="ltr">
        <button className="ghost icon-btn" onClick={play} aria-label={playLabel} title={playLabel} data-testid="fold-play">
          <Icon name="play" />
        </button>
        <div className={hasLid ? 'fold-track has-lid' : 'fold-track'}>
          <div className="fold-range-wrap">
            <input
              id="fold-t"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={foldT}
              onChange={(e) => {
                cancelAnim();
                useStore.getState().set({ foldT: snapFoldSlider(useStore.getState().design, Number(e.target.value)) });
              }}
              data-testid="fold-range"
            />
            {hasLid && <span className="fold-tick" style={{ left: `${CLOSED_STOP * 100}%` }} aria-hidden="true" />}
          </div>
          {hasLid && (
            <div className="fold-stops">
              <button type="button" className={`fold-stop fold-stop-start${foldT <= 0.02 ? ' on' : ''}`} onClick={() => animateTo(0)} data-testid="fold-stop-flat">
                {t('fold.flat')}
              </button>
              <button
                type="button"
                className={`fold-stop fold-stop-mid${Math.abs(foldT - CLOSED_STOP) <= 0.02 ? ' on' : ''}`}
                style={{ left: `${CLOSED_STOP * 100}%` }}
                onClick={() => animateTo(CLOSED_STOP)}
                data-testid="fold-stop-closed"
              >
                {t('fold.closed')}
              </button>
              <button type="button" className={`fold-stop fold-stop-end${foldT >= 0.98 ? ' on' : ''}`} onClick={() => animateTo(1)} data-testid="fold-stop-open">
                {t('fold.open')}
              </button>
            </div>
          )}
        </div>
      </span>
    </div>
  );
}

/** On the cut plan: turn the copy the student clicked 90° (respecting the grain). */
function SheetPlacementControls({ panelId }: { panelId: string }) {
  const t = useT();
  const view = useStore((s) => s.view);
  const key = useStore((s) => s.sheetCopy);
  const d = useStore((s) => s.design);
  if (view !== '2d' || !key || pieceRoot(placementPiece(key)) !== pieceKeyOf(d, panelId)) return null;
  const blocked = matOf(d, panelId).grain !== 'none' && !d.allowRotate;
  return (
    <div className="subsection" data-testid="sheet-placement">
      {d.placements[key]?.manual && !d.placements[key].nested && <p className="note">{t('pack.manual')}</p>}
      <button disabled={blocked} onClick={() => useStore.getState().apply((x) => void rotateCopy(x, key, layoutOf(d)))} data-testid="rotate-copy">
        {t('pack.rotate')}
      </button>
      {blocked && <p className="note">{t('pack.rotateBlocked')}</p>}
    </div>
  );
}

/**
 * A round base's card section (milestone 62): its shape, an oval's end radius
 * (and the side radius it gives), Convert to points; a base with rounded
 * corners: one radius for them all. Width and depth are the panel's own fields.
 */
function RoundSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'poly' || parentConnection(d, panelId)) return null;
  const s = p.sketch;
  const rounded = s.pts.filter((q) => q.curve === 'round');
  if (!s.round && !rounded.length) return null;
  const mm = t('unit.mm');
  const m = matOf(d, panelId);
  // the tightest corner its walls bend round, at their height (milestone 64): the bend patterns' reach plus the wall's thickness
  const tray = Object.values(d.trays ?? {}).find((x) => x.baseId === panelId);
  const lim = roundedMin(m, tray?.height ?? 40);
  // its tightest bend: the smallest radius as built (an oval's ends, a clamped corner)
  const built = sketchFillets(s);
  const tight = Math.min(...built.filter((f): f is NonNullable<typeof f> => !!f).map((f) => f.r));
  // corners made smaller than asked so each wall keeps its straight edge (milestone 62)
  const clamped = !s.round && s.pts.some((q, i) => q.curve === 'round' && built[i] && built[i]!.r < (q.r ?? 0) - 1e-6);
  const clampNote = clamped && (
    <p className="note" data-testid="round-clamped">
      {t('round.clamped', { r: Math.round(Math.min(...built.filter((f): f is NonNullable<typeof f> => !!f).map((f) => f.r)) * 10) / 10, keep: KEEP_STRAIGHT })}
    </p>
  );
  const tightNote = Number.isFinite(tight) && tight < lim - 1e-6 && (
    <p className="note warn" data-testid="round-tight">
      {t('round.tight', { mat: materialName(t, m), min: Math.round(lim * 10) / 10 })}
    </p>
  );
  if (!s.round)
    return (
      <div className="subsection round" data-testid="round-section">
        <NumField label={t('round.corner')} value={rounded[0].r ?? 0} unit={mm} min={0.5} onCommit={(v) => apply((x) => void setCornerRadius(x, panelId, v))} testId="round-corner-all" />
        {clampNote}
        {tightNote}
      </div>
    );
  const shape = s.round.shape;
  const a = Math.max(p.w, p.h) / 2, b = Math.min(p.w, p.h) / 2;
  const radii = shape === 'oval' ? ovalRadii(a, b, s.round.rEnd) : null;
  return (
    <div className="subsection round" data-testid="round-section">
      <h4>{t('round.title')}</h4>
      <Segmented
        label={t('round.shape')}
        value={shape}
        options={(['circle', 'oval', 'stadium'] as const).map((x) => ({ value: x, label: t(`round.${x}`), testId: `round-shape-${x}` }))}
        onChange={(v) => apply((x) => void setRoundShape(x, panelId, { shape: v as 'circle' | 'oval' | 'stadium' }))}
      />
      {shape === 'oval' && radii && (
        <>
          <NumField label={t('round.end')} value={radii.r1} unit={mm} min={0.5} max={b} onCommit={(v) => apply((x) => void setRoundShape(x, panelId, { rEnd: v }))} testId="round-end" />
          <p className="note" data-testid="round-side">
            {Number.isFinite(radii.r2) ? t('round.side', { r: Math.round(radii.r2 * 10) / 10 }) : t('round.isStadium')}
          </p>
        </>
      )}
      {tightNote}
      <button onClick={() => apply((x) => void convertToPoints(x, panelId))} title={t('round.toPointsNote')} data-testid="round-to-points">
        {t('round.toPoints')}
      </button>
    </div>
  );
}

/**
 * Matched walls (milestone 46, CURVED_WALLS.md §7.2): a wall's top outline can
 * follow a parallel wall facing it (a stored link; *Own outline* drops it),
 * or be copied once from any wall.
 */
function MatchSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const p = d.panels[panelId];
  if (!p || p.sketch.kind !== 'wall' || !parentConnection(d, panelId)) return null;
  const leader = leaderOf(d, panelId);
  const follow = followersOf(d, panelId);
  const walls = d.order.filter((x) => x !== panelId && d.panels[x]?.sketch.kind === 'wall' && parentConnection(d, x));
  const cands = walls.filter((x) => canMatch(d, panelId, x));
  return (
    <div className="subsection match" data-testid="match-section">
      {leader ? (
        <>
          <p className="note" data-testid="match-follows">{t('match.follows', { wall: panelLabel(d, leader, t) })}</p>
          <button onClick={() => apply((x) => void ownOutline(x, panelId))} title={t('match.ownNote')} data-testid="match-own">
            {t('match.own')}
          </button>
        </>
      ) : (
        <>
          {follow.length > 0 && <p className="note" data-testid="match-leads">{t('match.leads', { n: follow.length })}</p>}
          {cands.length > 0 && !follow.length && (
            <div className="field">
              <label htmlFor={`match-${panelId}`}>{t('match.with')}</label>
              <select id={`match-${panelId}`} value="" onChange={(e) => e.target.value && apply((x) => void matchWall(x, panelId, e.target.value))} data-testid="match-with">
                <option value="">{t('match.choose')}</option>
                {cands.map((x) => (
                  <option key={x} value={x}>
                    {panelLabel(d, x, t)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {walls.length > 0 && (
            <div className="field">
              <label htmlFor={`copy-${panelId}`}>{t('match.copy')}</label>
              <select id={`copy-${panelId}`} value="" onChange={(e) => e.target.value && apply((x) => void copyOutlineFrom(x, panelId, e.target.value))} data-testid="match-copy">
                <option value="">{t('match.choose')}</option>
                {walls.map((x) => (
                  <option key={x} value={x}>
                    {panelLabel(d, x, t)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </>
      )}
    </div>
  );
}
