// The size of the sheets: two numbers, the sizes in one click under them, and the present one kept as a preset. The bar
// over the cut plan and the material drawer share it.
import { useState } from 'react';
import { useStore, useT } from '../store/store';
import { NAME_MOST, removePreset, savePreset, useSheetPresets } from '../store/sheetPresets';
import { PLY_SHEETS } from '../model/boards';
import { materialsInUse } from '../model/materials';
import { setSheetSize, SHEET_SIDE } from '../model/sheetSize';
import { useFeature } from '../easy/features';
import { fmtNum } from '../i18n';
import { materialName } from './materialName';
import { NumField } from './NumField';
import { Icon } from './icons';
import { usePop } from './usePop';

const sizeText = (s: { w: number; h: number }) => `${fmtNum(s.w, 0)} × ${fmtNum(s.h, 0)}`;

export function SheetSize({ disabled = false }: { disabled?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const own = useSheetPresets();
  const [matId, setMatId] = useState<string | null>(null);
  // the name being typed for a new preset; null: not saving one
  const [name, setName] = useState<string | null>(null);
  // each material has sheets of its own: with several, whose size this is
  const all = materialsInUse(d), used = all.filter((m) => m.count > 0);
  const mats = used.length ? used : all;
  const mat = mats.find((m) => m.id === matId) ?? mats[0];
  const size = { w: mat.profile.sheetW, h: mat.profile.sheetH };
  const is = (s: { w: number; h: number }) => s.w === size.w && s.h === size.h;
  const set = (s: { w: number; h: number }) => {
    setName(null);
    if (!disabled && !is(s)) apply((x) => setSheetSize(x, mat.id, s));
  };
  const mine = own.filter((s) => !PLY_SHEETS.some((p) => p.w === s.w && p.h === s.h));
  const known = PLY_SHEETS.some(is) || mine.some(is);
  const save = () => {
    savePreset(size, name ?? '');
    setName(null);
  };
  return (
    <div className="sheet-size" data-testid="sheet-size" data-size={`${size.w}x${size.h}`}>
      {mats.length > 1 && (
        <select value={mat.id} aria-label={t('top.material')} onChange={(e) => (setMatId(e.target.value), setName(null))} data-testid="sheet-material">
          {mats.map((m) => (
            <option key={m.id} value={m.id}>
              {materialName(t, m.profile)}
            </option>
          ))}
        </select>
      )}
      <div className="sheet-dims" dir="ltr">
        <NumField label={t('mat.sheetW')} value={size.w} decimals={0} {...SHEET_SIDE} disabled={disabled} onCommit={(w) => set({ ...size, w: Math.round(w) })} testId="sheet-w" />
        <span aria-hidden="true">×</span>
        <NumField label={t('mat.sheetH')} value={size.h} decimals={0} {...SHEET_SIDE} disabled={disabled} onCommit={(h) => set({ ...size, h: Math.round(h) })} testId="sheet-h" />
        <span className="unit">{t('unit.mm')}</span>
      </div>
      <div className="sheet-presets" role="group" aria-label={t('sheet.presets')}>
        {PLY_SHEETS.map((s) => (
          <button key={`${s.w}x${s.h}`} type="button" className={`chip ${is(s) ? 'on' : ''}`} aria-pressed={is(s)} disabled={disabled} onClick={() => set(s)} data-testid={`sheet-${s.w}x${s.h}`}>
            <bdi dir="ltr">{sizeText(s)}</bdi>
          </button>
        ))}
        {mine.map((s) => {
          const label = s.name ? `${s.name} · ${sizeText(s)}` : sizeText(s);
          return (
            <span key={s.id} className={`chip sheet-own ${is(s) ? 'on' : ''}`} data-testid="sheet-own" data-size={`${s.w}x${s.h}`}>
              <button type="button" aria-pressed={is(s)} disabled={disabled} title={label} onClick={() => set(s)} data-testid="sheet-own-use">
                {s.name && <bdi className="sheet-name">{s.name}</bdi>}
                <bdi dir="ltr">{sizeText(s)}</bdi>
              </button>
              <button type="button" className="sheet-remove" aria-label={t('sheet.remove', { name: label })} title={t('sheet.remove', { name: label })} onClick={() => removePreset(s.id)} data-testid="sheet-own-remove">
                <Icon name="close" size={12} />
              </button>
            </span>
          );
        })}
        {!known && !disabled && name === null && (
          <button type="button" className="chip sheet-save" onClick={() => setName('')} data-testid="sheet-save">
            <Icon name="plus" size={12} /> {t('sheet.save')}
          </button>
        )}
      </div>
      {!known && name !== null && (
        <form
          className="sheet-new"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            autoFocus
            dir="auto"
            value={name}
            maxLength={NAME_MOST}
            placeholder={t('sheet.name')}
            aria-label={t('sheet.name')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setName(null);
            }}
            data-testid="sheet-name"
          />
          <button type="submit" className="primary" data-testid="sheet-save-go">
            {t('sheet.saveGo')}
          </button>
        </form>
      )}
    </div>
  );
}

/** In the bar over the sheets: their size, and the control in a panel under it. */
export function SheetButton() {
  const t = useT();
  const d = useStore((s) => s.design);
  const [open, setOpen] = useState(false);
  const box = usePop<HTMLSpanElement>(open, () => setOpen(false));
  if (useFeature('drawer') !== 'show') return null;
  const used = materialsInUse(d).filter((m) => m.count > 0);
  // (several materials, several sizes: the panel has them)
  const { sheetW: w, sheetH: h } = (used[0]?.profile ?? d.material);
  const one = used.every((m) => m.profile.sheetW === w && m.profile.sheetH === h);
  return (
    <span className="sheet-wrap" ref={box}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} title={t('drawer.sheetSize')} data-testid="sheet-button">
        {one ? <>{t('drawer.sheet')} <bdi dir="ltr">{sizeText({ w, h })}</bdi></> : t('drawer.sheetSize')}
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <div className="save-pop sheet-pop card" role="dialog" aria-label={t('drawer.sheetSize')} data-testid="sheet-pop">
          <SheetSize />
        </div>
      )}
    </span>
  );
}
