// A class batch cut as kits (KITS_PLAN.md): the choice beside loose parts, the frames' and tabs' sizes for each board,
// and the sheets as they will be cut.
import { useMemo } from 'react';
import type { MaterialProfile } from '../model/types';
import { boardOf } from '../model/sheets';
import { KIT_LIMITS, kitDefaults, kitSettings, type KitSettings } from '../export/kits';
import type { PreparedSheet } from '../export/prepare';
import { sheetToSvg } from '../export/svg';
import { useStore, useT } from '../store/store';
import { NumField, Segmented } from '../ui/NumField';
import { materialName } from '../ui/materialName';

/** Loose parts on shared sheets, or a frame for each student: with the sheets each takes, once it is known. */
export function KitChoice({ loose, kits }: { loose?: number; kits?: number }) {
  const t = useT();
  const on = useStore((s) => !!s.viewPrefs.kits);
  const name = (key: 'kits.loose' | 'kits.each', n?: number) => (n === undefined ? t(key) : `${t(key)} · ${t('kits.sheets', { n })}`);
  return (
    <>
      <Segmented
        label={t('kits.how')}
        value={on ? 'kits' : 'loose'}
        options={[
          { value: 'loose', label: name('kits.loose', loose), testId: 'batch-loose' },
          { value: 'kits', label: name('kits.each', kits), title: t('kits.help'), testId: 'batch-kits' },
        ]}
        onChange={(v) => useStore.getState().setPrefs({ kits: v === 'kits' || undefined })}
        testId="batch-how"
      />
      {on && <p className="note">{t('kits.help')}</p>}
    </>
  );
}

/** The sizes for each board in the batch, kept in this browser. */
export function KitSizes({ materials }: { materials: MaterialProfile[] }) {
  const t = useT();
  const kept = useStore((s) => s.viewPrefs.kitSizes);
  const boards = [...new Map(materials.map((m) => [boardOf(m), m])).entries()];
  const save = (board: string, x: Partial<KitSettings> | null) => {
    const { [board]: was, ...rest } = kept ?? {};
    const next = x ? { ...rest, [board]: { ...was, ...x } } : rest;
    useStore.getState().setPrefs({ kitSizes: Object.keys(next).length ? next : undefined });
  };
  return boards.map(([board, m]) => {
    const s = kitSettings(m, kept);
    const usual = kitDefaults(m), changed = (Object.keys(usual) as (keyof KitSettings)[]).some((k) => usual[k] !== s[k]);
    return (
      <fieldset key={board} className="kit-sizes" data-testid={`kit-sizes-${board}`}>
        <legend>{materialName(t, m)}</legend>
        <NumField label={t('kits.tab')} value={s.tab} min={KIT_LIMITS.tab[0]} max={KIT_LIMITS.tab[1]} onCommit={(tab) => save(board, { tab })} unit={t('unit.mm')} testId="kit-tab" />
        <NumField label={t('kits.every')} value={s.every} decimals={0} min={KIT_LIMITS.every[0]} max={KIT_LIMITS.every[1]} onCommit={(every) => save(board, { every })} unit={t('unit.mm')} testId="kit-every" />
        <NumField label={t('kits.frame')} value={s.frame} min={KIT_LIMITS.frame[0]} max={KIT_LIMITS.frame[1]} onCommit={(frame) => save(board, { frame })} unit={t('unit.mm')} testId="kit-frame" />
        {changed && (
          <button className="link" onClick={() => save(board, null)} data-testid="kit-reset">
            {t('kits.reset')}
          </button>
        )}
      </fieldset>
    );
  });
}

/** The sheets of a batch, small. */
export function BatchSheets({ sheets }: { sheets: PreparedSheet[] }) {
  const t = useT();
  const pics = useMemo(() => sheets.map((s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheetToSvg(s).replace(/stroke-width="0\.1"/g, 'stroke-width="1"'))), [sheets]);
  return (
    <div className="batch-sheets" data-testid="batch-sheets">
      {pics.map((src, i) => (
        <img key={i} src={src} alt={t('kits.sheet', { n: i + 1 })} title={sheets[i].kits?.map((k) => (k.of > 1 ? `${k.label} ${k.n}/${k.of}` : k.label)).join(', ')} style={{ aspectRatio: `${sheets[i].w} / ${sheets[i].h}` }} />
      ))}
    </div>
  );
}
