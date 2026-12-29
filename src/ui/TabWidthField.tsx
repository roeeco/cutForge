// How wide a box's (or one joint's) tabs are (the owner, 29 December 2026: Cuttle's hinge box asks for a tab width): a
// width in mm, as near as fits, or shared out along each edge, as they are when none is asked for.
import { useT } from '../store/store';
import { NumField } from './NumField';

export function TabWidthField({ value, start, label, onChange, testId }: {
  /** The width asked for; undefined: shared out. */
  value: number | undefined;
  /** The width shown while none is asked for (mm): what they are about now. */
  start: number;
  label?: string;
  onChange: (v: number | null) => void;
  testId: string;
}) {
  const t = useT();
  return (
    <>
      <NumField label={label ?? t('conn.tabWidth')} value={value ?? start} unit={t('unit.mm')} min={4} max={200} onCommit={(v) => onChange(v)} testId={testId} />
      {value !== undefined && (
        <button type="button" className="link" onClick={() => onChange(null)} data-testid={`${testId}-auto`}>
          {t('conn.tabWidthAuto')}
        </button>
      )}
    </>
  );
}
