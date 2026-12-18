// The laser kerf (owner, 18 December 2026): the material's default, or a custom width on a slider of ten stops,
// 0.05 to 0.50 mm. The download takes the kerf off in the file (compensated), so this number is what tightens a fit.
import { useEffect, useId, useState } from 'react';
import { useT } from '../store/store';
import { fmtNum } from '../i18n';
import { Segmented } from './NumField';
import { KERF_STOPS } from '../model/boards';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** The stop nearest a kerf (a calibrated 0.137 shows at 0.15 until moved). */
const nearest = (k: number) => KERF_STOPS.reduce((best, s) => (Math.abs(s - k) < Math.abs(best - k) ? s : best), KERF_STOPS[0]);

export function KerfField(props: { value: number; base: number; onCommit: (v: number) => void; disabled?: boolean; testId?: string }) {
  const t = useT();
  const id = useId();
  const mm = t('unit.mm');
  const isDefault = same(props.value, props.base);
  // Custom stays open after it is chosen, even before the slider moves off the default
  const [open, setOpen] = useState(!isDefault);
  useEffect(() => {
    if (!isDefault) setOpen(true);
  }, [isDefault]);
  // the slider's position while it is dragged; committed when it is let go (one undo step, one rebuild)
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? (open && !KERF_STOPS.some((s) => same(s, props.value)) ? nearest(props.value) : props.value);
  const commit = () => {
    if (drag !== null && !same(drag, props.value)) props.onCommit(drag);
    setDrag(null);
  };
  const tid = props.testId ?? 'kerf';
  return (
    <div className="field kerf-field" data-testid={tid}>
      <span className="label">{t('mat.kerf')}</span>
      <Segmented
        value={open ? 'custom' : 'default'}
        onChange={(v) => {
          if (props.disabled) return;
          if (v === 'default') {
            setOpen(false);
            if (!isDefault) props.onCommit(props.base);
          } else setOpen(true);
        }}
        options={[
          { value: 'default', label: t('kerf.default', { k: fmtNum(props.base, 2) }), disabled: props.disabled, testId: `${tid}-default` },
          { value: 'custom', label: t('kerf.custom'), disabled: props.disabled, testId: `${tid}-custom` },
        ]}
      />
      {open && (
        <div className="kerf-slider">
          <input
            id={id}
            type="range"
            min={KERF_STOPS[0]}
            max={KERF_STOPS[KERF_STOPS.length - 1]}
            step={0.05}
            list={`${id}-stops`}
            value={shown}
            disabled={props.disabled}
            dir="ltr"
            aria-label={t('mat.kerf')}
            aria-valuetext={`${fmtNum(shown, 2)} ${mm}`}
            onChange={(e) => setDrag(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
            data-testid={`${tid}-slider`}
          />
          <datalist id={`${id}-stops`}>
            {KERF_STOPS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <output htmlFor={id} dir="ltr" data-testid={`${tid}-value`}>
            {fmtNum(drag ?? props.value, 2)} {mm}
          </output>
        </div>
      )}
    </div>
  );
}
