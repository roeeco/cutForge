// A drawing tool's options: what the next shape becomes, with what belongs to that choice under it. Beside the
// Workshop rail it opens out of the tool's button (Toolbar.tsx, WORKSHOP_CONTROLS_PLAN.md); without a rail (Quick
// build's More…) it is on the card.
import { Fragment, useRef, type ReactNode } from 'react';
import { boardSel, detailSel, useStore, useT, type ShapeFoot, type Tool } from '../store/store';
import type { P2 } from '../model/types';
import { importSvg } from '../io/svgImport';
import { addLine, addPathShape, addPolygonPanel, findDetail, updateDetail } from '../model/ops';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { LINE_TYPES } from '../model/lines';
import { tellUser } from './AppDialog';
import { PARTS, type PartKind } from '../model/parts';
import { NumField } from './NumField';
import { PolygonToolFields } from './PolygonToolFields';
import { shapeOf } from './Toolbar';
import { ChipRow } from './RailStrip';

export const OP_ICON = { add: 'opAdd', cut: 'opCut', engrave: 'opEngrave', score: 'opScore' } as const;

const FOOT_KEY: Record<ShapeFoot, MsgKey> = {
  rect: 'tool.rect',
  rounded: 'tool.roundrect',
  circle: 'tool.circle',
  polygon: 'tool.polygon',
  regular: 'tool.regular',
  line: 'tool.line',
  part: 'tool.part',
  svg: 'tool.import',
};

/** The panel an imported shape goes on: the solo panel, the selected panel, or the selected shape's panel. */
function targetPanel(): string | null {
  const s = useStore.getState();
  if (s.view === 'solo' && s.soloPanel) return s.soloPanel;
  const sel = s.selection;
  if (sel?.kind === 'panel') return sel.id;
  if (sel?.kind === 'edge') return sel.panelId;
  if (sel?.kind === 'detail') return findDetail(s.design, sel.id)?.panel.id ?? null;
  return null;
}

export function DrawToolCard({ hasDetailSel, fly }: { hasDetailSel?: boolean; fly?: boolean }) {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const view = useStore((s) => s.view);
  // a shape just drawn waits for its ✓: beside the rail this one choice is about it, and about the ones after it
  const drawn = useStore((s) => (fly && s.tool !== 'svg' && s.pending?.kind === 'shape' && s.pending.ids.length === 1 ? findDetail(s.design, s.pending.ids[0])?.detail : undefined));
  const nextOp = useStore((s) => s.shapeOp);
  const nextThrough = useStore((s) => s.shapeThrough);
  const op = drawn?.op ?? nextOp;
  const through = drawn ? !!drawn.through : nextThrough;
  const setTool = useStore((s) => s.setTool);
  const setOp = useStore((s) => s.setShapeOp);
  const polyMode = useStore((s) => s.polyMode);
  const shapeBoard = useStore((s) => s.shapeBoard);
  const shapeNote = useStore((s) => s.shapeNote);
  const lastFoot = useStore((s) => s.shapeFoot);
  const lineType = useStore((s) => s.lineType);
  const partKind = useStore((s) => s.partKind);
  const compact = useStore((s) => !!s.viewPrefs.railCompact);
  const fileRef = useRef<HTMLInputElement>(null);

  const cur = shapeOf(tool, polyMode, shapeBoard);
  const inShapes = !!cur;
  if (!inShapes && tool !== 'text') return null;

  const foot = cur?.foot ?? lastFoot;
  // (a board is made on the 3D stage only: over the sheets a file, too, is put on a board)
  const isBoard = view === '3d' && (cur ? cur.board : shapeBoard);
  const headText = tool === 'text' ? t('tool.text') : t(FOOT_KEY[foot]);

  type Op = 'board' | keyof typeof OP_ICON;
  const ops: Op[] = [...(inShapes && view === '3d' ? (['board'] as const) : []), ...(foot === 'part' && inShapes && partKind === 'puzzle' ? [] : (['cut', 'engrave', 'score', 'add'] as const))];
  const pick = (o: Op) => {
    if (o === 'board') return useStore.getState().chooseShape(foot, true);
    setOp(o);
    if (drawn && drawn.op !== o) useStore.getState().apply((d) => updateDetail(d, drawn.id, { op: o }));
    if (inShapes && isBoard) useStore.getState().chooseShape(foot, false);
  };

  const setThrough = (on: boolean) => {
    useStore.getState().set({ shapeThrough: on });
    if (drawn) useStore.getState().apply((d) => updateDetail(d, drawn.id, { through: on }));
  };
  const heading = t(drawn && !isBoard ? 'tool.thisAndNew' : 'tool.op');

  const onFile = async (f: File) => {
    const s = useStore.getState();
    const onBoard = s.view === '3d' && ((shapeOf(s.tool, s.polyMode, s.shapeBoard)?.board ?? false) || (s.shapeBoard && !targetPanel()));
    const r = importSvg(await f.text(), undefined, { keepOpen: !onBoard && (s.shapeOp === 'score' || s.shapeOp === 'engrave') });
    if ('error' in r) return void tellUser(t('import.failed', { reason: t(`import.${r.error}` as MsgKey) }));
    if (onBoard) {
      const area = (q: P2[]) => Math.abs(q.reduce((a, p, i) => a + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0)) / 2;
      const ring = [...r.polys].sort((a, b) => area(b) - area(a))[0];
      if (!ring) return void tellUser(t('import.failed', { reason: t('import.noClosed') }));
      let id: string | null = null;
      s.cancelPending();
      s.apply((d) => void (id = addPolygonPanel(d, 0, 0, ring.map((q) => ({ x: q.x, y: r.h - q.y })))));
      if (id) {
        s.select({ kind: 'panel', id });
        s.beginPending({ kind: 'panel', ids: [id], panelId: id });
      } else void tellUser(t('import.failed', { reason: t('import.badBoard') }));
      return;
    }
    const panelId = targetPanel();
    if (!panelId) return void tellUser(t('import.needPanel'));
    const p = s.design.panels[panelId];
    const k = (Math.min(p.w, p.h) * 0.4) / Math.max(r.w, r.h);
    let detailId: string | null = null;
    const lineIds: string[] = [];
    s.cancelPending();
    s.apply((d) => {
      if (r.polys.length) detailId = addPathShape(d, panelId, r.polys, p.w / 2, p.h / 2, r.w * k, r.h * k, s.shapeOp);
      if ((s.shapeOp === 'score' || s.shapeOp === 'engrave') && r.openPaths?.length) {
        const lt = s.shapeOp === 'engrave' ? 'engrave' : 'crease';
        for (const pl of r.openPaths) {
          const pts = pl.map((q) => ({ x: p.w / 2 + q.x * r.w * k, y: p.h / 2 + q.y * r.h * k }));
          const lid = addLine(d, panelId, pts, lt, detailId ?? undefined);
          if (lid) lineIds.push(lid);
        }
      }
    });
    const pendingIds = [...(detailId ? [detailId] : []), ...lineIds];
    if (detailId) s.select(detailSel([detailId]));
    else if (lineIds.length) s.select(boardSel(panelId));
    if (pendingIds.length) s.beginPending({ kind: 'shape', ids: pendingIds, panelId });
    const notes = r.problems.filter((x) => x === 'openDropped' || x === 'simplified');
    if (notes.length) void tellUser(t('import.notes', { notes: notes.map((n) => t(`import.${n}` as MsgKey)).join('; ') }));
  };

  // on the cut plan and face-on the sheet starts right beside the rail: the choices are one short column. So they are on
  // the 3D stage with the compact rail, but for what needs its list or its file
  if (fly && (view !== '3d' || compact) && !(inShapes && (foot === 'svg' || foot === 'part' || foot === 'line')))
    return (
      <div className="flat-options" data-testid="shape-card">
        {inShapes && tool === 'polygon' && polyMode !== 'click' && (
          <div className="tool-own" data-testid="poly-card" data-mode={polyMode}>
            <PolygonToolFields />
          </div>
        )}
        <OpChips head={heading} op={op} through={!isBoard && op === 'cut' ? through : undefined} onOp={pick} onThrough={setThrough} testId="op" board={ops.includes('board') ? { on: isBoard, onPick: () => pick('board'), own: foot === 'rect' && <BoardPose foot={foot} icons /> } : undefined} />
        {view === '3d' && inShapes && !isBoard && shapeNote === 'onBoard' && <p className="hint warn-text" data-testid="shape-onboard">{t('tool.shapeOnBoardNote')}</p>}
        <button type="button" className="link" onClick={() => setTool('select')} data-testid="draw-tool-done">
          {t('pin.done')}
        </button>
      </div>
    );

  return (
    <div className={fly ? 'draw-options' : 'shape-card inline-shape-card'} aria-label={t('tool.op')} data-testid="shape-card">
      <div className="draw-tool-head">
        <strong>{hasDetailSel && !drawn ? t('draw.nextShape', { shape: headText }) : headText}</strong>
        <button type="button" className="link" onClick={() => setTool('select')} data-testid="draw-tool-done">
          {t('pin.done')}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        data-testid="import-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onFile(f);
          e.target.value = '';
        }}
      />
      {fly && tool === 'polygon' && foot !== 'line' && (
        <div className="tool-own" data-testid="poly-card" data-mode={polyMode}>
          <PolygonToolFields />
        </div>
      )}
      {foot === 'part' && inShapes && <PartList board={isBoard} />}
      {foot === 'line' && inShapes ? (
        <>
          <h4>{t('line.type')}</h4>
          <div className="op-list" role="radiogroup" aria-label={t('line.type')}>
            {LINE_TYPES.map((lt) => (
              <button key={lt} role="radio" aria-checked={lineType === lt} className={lineType === lt ? 'on' : ''} data-op={lt} onClick={() => useStore.getState().set({ lineType: lt })} data-testid={`line-${lt}`}>
                <Icon name={`line-${lt}`} size={20} />
                <span className="op-text">
                  <strong>{t(`line.name.${lt}`)}</strong>
                  <small>{t(`line.desc.${lt}`)}</small>
                </span>
              </button>
            ))}
          </div>
          <p className="hint">{t('tool.shapeOnBoard')}</p>
        </>
      ) : (
        <>
          <h4>{heading}</h4>
          {/* one row for each: the chosen one says what it does, and what belongs to it opens under it */}
          <div className="op-rows" role="radiogroup" aria-label={heading}>
            {ops.map((o) => {
              const on = o === 'board' ? isBoard : !isBoard && op === o;
              return (
                <Fragment key={o}>
                  <button role="radio" aria-checked={on} className={on ? 'on' : ''} data-op={o} onClick={() => pick(o)} data-testid={`op-${o}`}>
                    <Icon name={o === 'board' ? 'panel' : OP_ICON[o]} size={18} />
                    <span>{t(`op.name.${o}`)}</span>
                  </button>
                  {on && (
                    <div className="op-nest">
                      <p className="note op-caption" data-testid="draw-op-caption">
                        {t(`op.desc.${o}`)}
                      </p>
                      {o === 'board' && inShapes && foot !== 'svg' && <BoardPose foot={foot} />}
                      {o === 'cut' && (
                        <label className="check through-check">
                          <input type="checkbox" checked={through} onChange={(e) => setThrough(e.target.checked)} data-testid="op-through" />
                          <Icon name="through" size={16} /> {t('tool.op.through')}
                        </label>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          {inShapes && foot === 'svg' && (
            <>
              <button className="primary full" onClick={() => fileRef.current?.click()} data-testid="import-svg">
                <Icon name="import" size={16} /> {t('import.chooseFile')}
              </button>
              <p className="hint" data-testid="svg-import-hint">{t(isBoard ? 'import.svgBoardHint' : 'import.svgPanelHint')}</p>
            </>
          )}
          {/* beside the rail the stage's own hint says where to draw: only the warning is repeated here */}
          {inShapes && !isBoard && foot !== 'svg' && (!fly || shapeNote === 'onBoard') && <p className={shapeNote === 'onBoard' ? 'hint warn-text' : 'hint'} data-testid="shape-onboard">{t(shapeNote === 'onBoard' ? 'tool.shapeOnBoardNote' : 'tool.shapeOnBoard')}</p>}
        </>
      )}
    </div>
  );
}

type DetailOpId = keyof typeof OP_ICON;

/** What a shape does to its board, as chips, with *Cut through* where it is a cut: a selected shape's, or the next one's. */
export function OpChips({ head, op, through, onOp, onThrough, testId, narrow = true, board }: { head: string; op: DetailOpId; through?: boolean; onOp: (o: DetailOpId) => void; onThrough: (on: boolean) => void; testId: string; narrow?: boolean; board?: { on: boolean; onPick: () => void; own: ReactNode } }) {
  const t = useT();
  return (
    <>
      <ChipRow
        label={head}
        head={head}
        chips={[
          ...(board ? [{ id: 'board', icon: 'panel', label: t('op.name.board'), tip: `${t('op.name.board')}: ${t('op.desc.board')}`, on: board.on, onClick: board.onPick, testId: `${testId}-board`, under: board.on && board.own }] : []),
          ...(['cut', 'engrave', 'score', 'add'] as const).map((o) => ({ id: o, icon: OP_ICON[o], tint: o, label: t(`op.short.${o}`), tip: `${t(`op.name.${o}`)}: ${t(`op.desc.${o}`)}`, on: !board?.on && op === o, onClick: () => onOp(o), testId: `${testId}-${o}` })),
        ]}
        testId={testId === 'op' ? 'op-chips' : testId}
      />
      {through !== undefined && (
        <label className="check strip-check" title={`${t('tool.op.through')}: ${t('through.help')}`}>
          <input type="checkbox" checked={through} onChange={(e) => onThrough(e.target.checked)} data-testid={`${testId === 'op' ? 'op' : 'detail'}-through`} />
          {narrow ? t('op.short.through') : <><Icon name="through" size={16} /> {t('tool.op.through')}</>}
        </label>
      )}
    </>
  );
}

/** How a drawn board stands: flat on what it is drawn on, or up from it (a rectangle only). */
function BoardPose({ foot, icons }: { foot: ShapeFoot; icons?: boolean }) {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const pose = useStore((s) => s.panelPose);
  return (
    <div className="field" data-testid="board-pose">
      {!icons && <span>{t('tool.pose')}</span>}
      <div className="seg" role="radiogroup" aria-label={t('tool.pose')}>
        {(['flat', 'standing'] as const).map((p) => {
          const ok = p === 'flat' || foot === 'rect';
          const name = t(p === 'flat' ? 'tool.pose.flat' : 'tool.pose.standing');
          const on = foot === 'rect' ? tool === 'panel' && pose === p : p === 'flat';
          return (
            <button key={p} role="radio" aria-checked={on} className={on ? 'on' : ''} aria-disabled={!ok} title={ok ? (icons ? name : undefined) : t('tool.pose.rectOnly')} aria-label={name} onClick={() => ok && (useStore.getState().setBoardPose(p), useStore.getState().chooseShape('rect', true))} data-testid={`pose-${p}`}>
              {icons ? <Icon name={p === 'flat' ? 'panel' : 'panelStanding'} size={18} /> : name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PartList({ board }: { board: boolean }) {
  const t = useT();
  const kind = useStore((s) => s.partKind);
  const piece = useStore((s) => s.puzzlePiece);
  const items: { id: PartKind | 'puzzle'; key: MsgKey }[] = [...PARTS.map((p) => ({ id: p.kind, key: p.key })), { id: 'puzzle', key: 'part.puzzle' }];
  return (
    <>
      <h4>{t('tool.part')}</h4>
      <div className="part-grid" role="radiogroup" aria-label={t('tool.part')} data-testid="part-list">
        {items.map((p) => (
          <button key={p.id} role="radio" aria-checked={kind === p.id} className={kind === p.id ? 'on' : ''} title={t(`part.desc.${p.id}` as MsgKey)} onClick={() => useStore.getState().set({ partKind: p.id })} data-testid={`part-${p.id}`}>
            {t(p.key)}
          </button>
        ))}
      </div>
      <p className="note" data-testid="part-desc">{t(`part.desc.${kind}` as MsgKey)}</p>
      {kind === 'puzzle' && <NumField label={t('tool.partSize')} value={piece} unit={t('unit.mm')} min={15} max={200} onCommit={(v) => useStore.getState().set({ puzzlePiece: v })} testId="puzzle-piece" />}
      {!board && <p className="hint" data-testid="part-help">{t('tool.shapeOnBoard')}</p>}
    </>
  );
}
