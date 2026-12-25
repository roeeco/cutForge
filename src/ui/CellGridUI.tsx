// Parametric cellular grid controls for an individual panel in Workshop mode.
import { useStore, useT } from '../store/store';
import { NumField, Segmented, Stepper } from './NumField';
import { Section } from './Section';
import { Icon } from './icons';
import { CELL_CLIPS, CELL_OPS, CELL_SHAPES, defaultCellGrid, panelCellGrid } from '../model/cellGrid';
import { setPanelCellGrid, updatePanelCellGrid } from '../model/ops';
import { isConstruction } from '../model/place';
import { minWeb } from '../model/validate';
import type { CellGridClip, CellGridOp, CellGridShape, PanelCellGrid } from '../model/types';

export function CellGridSection({ panelId, inline = false }: { panelId: string; inline?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const p = d.panels[panelId];
  if (!p || isConstruction(d, panelId)) return null;

  const g = p.cellGrid;
  const res = g ? panelCellGrid(d, p) : null;
  const mm = t('unit.mm');
  const minW = minWeb(d, panelId);

  const summary = g ? `${t(`cellGrid.shape.${g.shape}`)} · ${t(`cellGrid.op.${g.op}`)}` : undefined;
  const set = (patch: Partial<PanelCellGrid>) => apply((x) => updatePanelCellGrid(x, panelId, patch));

  const warnNode = g && (res?.tooDense || (res && !res.tooDense && (res.emptyFrame || res.count === 0)) || (g.op === 'cut' && g.web < minW - 1e-6)) ? (
    <>
      {res?.tooDense && (
        <p className="note warn-text" data-testid="cell-grid-dense">
          {t('cellGrid.tooDense')}
        </p>
      )}
      {res && !res.tooDense && (res.emptyFrame || res.count === 0) && (
        <p className="note warn-text" data-testid="cell-grid-empty">
          {t('cellGrid.empty')}
        </p>
      )}
      {g.op === 'cut' && g.web < minW - 1e-6 && (
        <p className="note warn-text" data-testid="cell-grid-thin">
          {t('cellGrid.thinWeb', { min: minW })}
        </p>
      )}
    </>
  ) : undefined;

  return (
    <Section
      id="cellGrid"
      // in Workshop's *Surface* section: its head as a title, its rows shown (no section in a section)
      fixed={inline}
      testId="cell-grid-section"
      headTestId="cell-grid-toggle"
      title={t('cellGrid.title')}
      summary={summary}
      count={res && res.count > 0 ? res.count : undefined}
      warning={warnNode}
      defaultOpen={!!g}
    >
      {inline && <h4>{t('cellGrid.title')}</h4>}
      {!g ? (
        <div>
          <p className="note">{t('cellGrid.help')}</p>
          <div className="part-actions">
            <button onClick={() => apply((x) => setPanelCellGrid(x, panelId, defaultCellGrid(x, panelId)))} data-testid="cell-grid-add">
              <Icon name="cellGrid" size={16} /> {t('cellGrid.add')}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <Segmented
            label={t('cellGrid.op')}
            value={g.op}
            options={CELL_OPS.map((op) => ({
              value: op,
              label: t(`cellGrid.op.${op}`),
              testId: `cell-grid-op-${op}`,
            }))}
            onChange={(op) => set({ op: op as CellGridOp })}
          />
          <div className="field">
            <label htmlFor={`cell-grid-shape-${panelId}`}>{t('cellGrid.shape')}</label>
            <select
              id={`cell-grid-shape-${panelId}`}
              value={g.shape}
              onChange={(e) => set({ shape: e.target.value as CellGridShape })}
              data-testid="cell-grid-shape"
            >
              {CELL_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {t(`cellGrid.shape.${s}`)}
                </option>
              ))}
            </select>
          </div>
          {g.shape === 'polygon' && (
            <Stepper
              label={t('cellGrid.sides')}
              value={g.sides ?? 8}
              min={3}
              max={12}
              onCommit={(sides) => set({ sides })}
              testId="cell-grid-sides"
            />
          )}
          <NumField
            label={t('cellGrid.size')}
            value={g.size}
            unit={mm}
            min={1.5}
            max={200}
            onCommit={(size) => set({ size })}
            testId="cell-grid-size"
          />
          <NumField
            label={t('cellGrid.web')}
            value={g.web}
            unit={mm}
            min={0.3}
            max={100}
            onCommit={(web) => set({ web })}
            testId="cell-grid-web"
          />
          <NumField
            label={t('cellGrid.border')}
            value={g.border}
            unit={mm}
            min={0}
            max={200}
            onCommit={(border) => set({ border })}
            testId="cell-grid-border"
          />
          <NumField
            label={t('cellGrid.angle')}
            value={g.angle}
            unit={t('unit.deg')}
            min={-180}
            max={180}
            decimals={0}
            onCommit={(angle) => set({ angle })}
            testId="cell-grid-angle"
          />
          <Segmented
            label={t('cellGrid.clip')}
            value={g.clip}
            options={CELL_CLIPS.map((c) => ({
              value: c,
              label: t(`cellGrid.clip.${c}`),
              testId: `cell-grid-clip-${c}`,
            }))}
            onChange={(clip) => set({ clip: clip as CellGridClip })}
          />
          {g.shape === 'voronoi' && (
            <>
              <NumField
                label={t('cellGrid.irregularity')}
                value={Math.round((g.irregularity ?? 0.5) * 100)}
                unit={t('unit.pct')}
                min={0}
                max={100}
                decimals={0}
                onCommit={(pct) => set({ irregularity: pct / 100 })}
                testId="cell-grid-irregularity"
              />
              <div className="cell-grid-seed-row">
                <Stepper
                  label={t('cellGrid.seed')}
                  value={g.seed ?? 1}
                  min={1}
                  max={999}
                  slider={false}
                  onCommit={(seed) => set({ seed })}
                  testId="cell-grid-seed"
                />
                <button
                  type="button"
                  className="ghost icon-btn"
                  onClick={() => set({ seed: Math.floor(Math.random() * 999) + 1 })}
                  aria-label={t('cellGrid.shuffle')}
                  title={t('cellGrid.shuffle')}
                  data-testid="cell-grid-seed-random"
                >
                  <Icon name="shuffle" size={14} />
                </button>
              </div>
            </>
          )}
          <NumField
            label={t('cellGrid.offsetX')}
            value={g.anchor?.x ?? 0}
            unit={mm}
            min={-500}
            max={500}
            onCommit={(x) => set({ anchor: { x, y: g.anchor?.y ?? 0 } })}
            testId="cell-grid-offset-x"
          />
          <NumField
            label={t('cellGrid.offsetY')}
            value={g.anchor?.y ?? 0}
            unit={mm}
            min={-500}
            max={500}
            onCommit={(y) => set({ anchor: { x: g.anchor?.x ?? 0, y } })}
            testId="cell-grid-offset-y"
          />
          <div className="card-actions">
            <button
              className="ghost danger"
              onClick={() => apply((x) => setPanelCellGrid(x, panelId, undefined))}
              data-testid="cell-grid-remove"
            >
              <Icon name="trash" size={14} /> {t('cellGrid.remove')}
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}
