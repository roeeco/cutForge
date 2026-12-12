import { useRef, useState } from 'react';
import { clamp } from './model';

function NumberField({ label, value, update, min = 0, max }: { label: string; value: number; update: (n: number) => void; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string>();
  return <input className="popup-number" type="number" inputMode="decimal" aria-label={label} value={draft ?? value} step="any" min={min} max={max} dir="ltr"
    onChange={(e) => setDraft(e.target.value)}
    onBlur={() => { if (draft?.trim() && Number.isFinite(Number(draft)) && Number(draft) !== value) update(Number(draft)); setDraft(undefined); }}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setDraft(undefined); }} />;
}

export function DimensionSlider({ label, value, min, max, unit, preview, commit }: {
  label: string; value: number; min: number; max: number; unit: string;
  preview?: (value?: number) => void; commit: (value: number) => void;
}) {
  const dragValue = useRef<number | undefined>(undefined);
  const finish = (save: boolean) => {
    const latest = dragValue.current;
    dragValue.current = undefined;
    if (latest === undefined) return;
    if (save && preview) commit(latest);
    preview?.();
  };
  return <div className="popup-field">
    <span>{label}</span>
    <span className="popup-inline">
      <input type="range" aria-label={label} min={min} max={max} step="any" value={value} dir="ltr"
        onPointerDown={() => { dragValue.current = value; }}
        onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} onLostPointerCapture={() => finish(false)}
        onKeyDown={(e) => {
          const delta = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0;
          if (delta) { e.preventDefault(); commit(clamp(value + delta, min, max)); }
        }}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (dragValue.current !== undefined) { dragValue.current = n; if (preview) preview(n); else commit(n); }
          else commit(n);
        }} />
      <NumberField label={label} value={value} update={commit} min={min} max={max} />
      <small>{unit}</small>
    </span>
  </div>;
}
