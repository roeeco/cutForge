import { useStore, useT } from '../store/store';
import { NumField, Segmented } from './NumField';

/** The polygon tool's own settings: a regular polygon's sides, a round board's shape, a rounded one's corners. */
export function PolygonToolFields() {
  const t = useT();
  const mode = useStore((s) => s.polyMode);
  const sides = useStore((s) => s.ngonSides);
  const roundShape = useStore((s) => s.roundShape);
  const roundCorner = useStore((s) => s.roundCorner);
  const set = useStore.getState().set;
  return (
    <>
      {mode === 'ngon' && (
        <div className="field stepper-row">
          <span className="label">{t('poly.sides')}</span>
          <button className="ghost" onClick={() => set({ ngonSides: Math.max(3, sides - 1) })} aria-label="−" data-testid="ngon-minus" disabled={sides <= 3}>
            −
          </button>
          <output data-testid="ngon-sides">{sides}</output>
          <button className="ghost" onClick={() => set({ ngonSides: Math.min(12, sides + 1) })} aria-label="+" data-testid="ngon-plus" disabled={sides >= 12}>
            +
          </button>
        </div>
      )}
      {mode === 'round' && (
        // milestone 62: a circle, a four-centre oval or a stadium filling the dragged box
        <Segmented
          label={t('round.shape')}
          value={roundShape}
          options={(['circle', 'oval', 'stadium'] as const).map((x) => ({ value: x, label: t(`round.${x}`), testId: `round-${x}` }))}
          onChange={(v) => set({ roundShape: v as 'circle' | 'oval' | 'stadium' })}
        />
      )}
      {mode === 'rounded' && <NumField label={t('round.corner')} value={roundCorner} unit={t('unit.mm')} min={0.5} max={500} onCommit={(v) => set({ roundCorner: v })} testId="round-corner" />}
      {/* how to draw is the stage's hint at the bottom; here, what the hint does not say */}
      {mode === 'click' && <p className="note">{t('poly.help.click')}</p>}
    </>
  );
}
