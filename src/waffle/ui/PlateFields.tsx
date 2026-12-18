// The base plate on the waffle card (WAFFLE_MODE.md §6.5): on or off, its shape, margin and where the sculpture is cut flat.
import type { MsgKey } from '../../i18n';
import { useStore, useT } from '../../store/store';
import type { Design } from '../../model/types';
import { NumField, Segmented } from '../../ui/NumField';
import { Section } from '../../ui/Section';
import { setBase } from '../ops';
import { baseModel } from './model';

const edit = (base: Parameters<typeof setBase>[2]) => {
  const m = baseModel();
  if (m) useStore.getState().apply((d) => setBase(d as Design, m, base));
};

export function PlateFields() {
  const t = useT();
  const base = useStore((s) => s.design.waffle?.base);
  const rimNote = (base?.rim ?? 0) > 0;
  return (
    <Section
      id="waffle.plate"
      icon="tray"
      title={t('waffle.plateTitle')}
      summary={base ? t(`base.${base.shape}` as MsgKey) : undefined}
      testId="plate-fields"
    >
      <label className="check">
        <input type="checkbox" checked={!!base} onChange={(e) => edit(e.target.checked ? {} : null)} data-testid="plate-on" /> {t('base.on')}
      </label>
      {base && (
        <>
          <Segmented
            label={t('base.shape')}
            value={base.shape}
            options={(['rect', 'round', 'outline'] as const).map((k) => ({ value: k, label: t(`base.${k}`), testId: `plate-${k}` }))}
            onChange={(v) => edit({ shape: v as 'rect' | 'round' | 'outline' })}
          />
          <NumField label={t('base.margin')} value={base.margin} unit={t('unit.mm')} min={0} onCommit={(v) => edit({ margin: Math.max(0, v) })} testId="plate-margin" />
          <NumField label={t('base.flat')} value={base.flat} unit={t('unit.mm')} min={0} onCommit={(v) => edit({ flat: Math.max(0, v) })} testId="plate-flat" />
          <NumField label={t('base.rim')} value={base.rim ?? 0} unit={t('unit.mm')} min={0} onCommit={(v) => edit({ rim: Math.max(0, v) || undefined })} testId="plate-rim" />
          {rimNote && <p className="note" data-testid="plate-rim-note">{t('base.rimHelp', { mm: Math.max(0, base.margin - 1) })}</p>}
          <p className="note">{t('base.help')}</p>
        </>
      )}
    </Section>
  );
}
