// Drawing tool operation chooser, mounted inside the right Inspector card so it never floats over the plan thumbnail
// or 3D stage corner (EDITOR_CLARITY_PLAN.md §3). Keeps all existing shape, line, part and SVG handlers.
import { useRef } from 'react';
import { detailSel, useStore, useT, type ShapeFoot, type Tool } from '../store/store';
import type { P2 } from '../model/types';
import { importSvg } from '../io/svgImport';
import { addLine, addPathShape, addPolygonPanel, findDetail } from '../model/ops';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { LINE_TYPES } from '../model/lines';
import { tellUser } from './AppDialog';
import { PARTS, type PartKind } from '../model/parts';
import { NumField } from './NumField';
import { shapeOf } from './Toolbar';

const OP_ICON = { add: 'opAdd', cut: 'opCut', engrave: 'opEngrave', score: 'opScore' } as const;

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

export function DrawToolCard({ hasDetailSel }: { hasDetailSel?: boolean }) {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const view = useStore((s) => s.view);
  const op = useStore((s) => s.shapeOp);
  const through = useStore((s) => s.shapeThrough);
  const pose = useStore((s) => s.panelPose);
  const setTool = useStore((s) => s.setTool);
  const setOp = useStore((s) => s.setShapeOp);
  const polyMode = useStore((s) => s.polyMode);
  const shapeBoard = useStore((s) => s.shapeBoard);
  const shapeNote = useStore((s) => s.shapeNote);
  const lastFoot = useStore((s) => s.shapeFoot);
  const lineType = useStore((s) => s.lineType);
  const partKind = useStore((s) => s.partKind);
  const fileRef = useRef<HTMLInputElement>(null);

  const cur = shapeOf(tool, polyMode, shapeBoard);
  const inShapes = !!cur;
  if (!inShapes && tool !== 'text') return null;

  const foot = cur?.foot ?? lastFoot;
  const isBoard = cur ? cur.board : shapeBoard && view === '3d';
  const headText = tool === 'text' ? t('tool.text') : t(FOOT_KEY[foot]);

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
    else if (lineIds.length) s.select({ kind: 'panel', id: panelId });
    if (pendingIds.length) s.beginPending({ kind: 'shape', ids: pendingIds, panelId });
    const notes = r.problems.filter((x) => x === 'openDropped' || x === 'simplified');
    if (notes.length) void tellUser(t('import.notes', { notes: notes.map((n) => t(`import.${n}` as MsgKey)).join('; ') }));
  };

  return (
    <div className="shape-card inline-shape-card" aria-label={t('tool.op')} data-testid="shape-card">
      <div className="draw-tool-head">
        <strong>{hasDetailSel ? t('draw.nextShape', { shape: headText }) : headText}</strong>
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
          <h4>{t('tool.op')}</h4>
          <div className="op-grid" role="radiogroup" aria-label={t('tool.op')}>
            {inShapes && view === '3d' && (
              <button role="radio" aria-checked={isBoard} className={isBoard ? 'on' : ''} data-op="board" onClick={() => useStore.getState().chooseShape(foot, true)} data-testid="op-board">
                <Icon name="panel" size={18} />
                <span>{t('op.name.board')}</span>
              </button>
            )}
            {(foot === 'part' && inShapes && partKind === 'puzzle' ? [] : (['cut', 'engrave', 'score', 'add'] as const)).map((o) => {
              const on = !isBoard && op === o;
              const pick = () => {
                setOp(o);
                if (inShapes && isBoard) useStore.getState().chooseShape(foot, false);
              };
              return (
                <button key={o} role="radio" aria-checked={on} className={on ? 'on' : ''} data-op={o} onClick={pick} data-testid={`op-${o}`}>
                  <Icon name={OP_ICON[o]} size={18} />
                  <span>{t(`op.name.${o}`)}</span>
                </button>
              );
            })}
          </div>
          <p className="note op-caption" data-testid="draw-op-caption">
            {t(isBoard ? 'op.desc.board' : `op.desc.${op}`)}
          </p>
          {inShapes && isBoard && foot !== 'svg' && (
            <div className="field" data-testid="board-pose">
              <span>{t('tool.pose')}</span>
              <div className="seg" role="radiogroup">
                {(['flat', 'standing'] as const).map((p) => {
                  const ok = p === 'flat' || foot === 'rect';
                  const on = foot === 'rect' ? tool === 'panel' && pose === p : p === 'flat';
                  return (
                    <button key={p} role="radio" aria-checked={on} className={on ? 'on' : ''} aria-disabled={!ok} title={ok ? undefined : t('tool.pose.rectOnly')} onClick={() => ok && (useStore.getState().setBoardPose(p), useStore.getState().chooseShape('rect', true))} data-testid={`pose-${p}`}>
                      {t(p === 'flat' ? 'tool.pose.flat' : 'tool.pose.standing')}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {inShapes && foot === 'svg' && (
            <>
              <button className="primary full" onClick={() => fileRef.current?.click()} data-testid="import-svg">
                <Icon name="import" size={16} /> {t('import.chooseFile')}
              </button>
              <p className="hint" data-testid="svg-import-hint">{t(isBoard ? 'import.svgBoardHint' : 'import.svgPanelHint')}</p>
            </>
          )}
          {inShapes && !isBoard && foot !== 'svg' && <p className="hint" data-testid="shape-onboard">{t(shapeNote === 'onBoard' ? 'tool.shapeOnBoardNote' : 'tool.shapeOnBoard')}</p>}
          {!isBoard && op === 'cut' && (
            <label className="check through-check">
              <input type="checkbox" checked={through} onChange={() => useStore.getState().set({ shapeThrough: !through })} data-testid="op-through" />
              <Icon name="through" size={16} /> {t('tool.op.through')}
            </label>
          )}
        </>
      )}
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
