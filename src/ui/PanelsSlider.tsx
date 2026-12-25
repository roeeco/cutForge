// The panels slider: a model built from boards (*Build from shapes*) goes together board by board as it is dragged, where
// a folded net has its Fold slider. It stands at the end while the model is whole; anywhere else the stage only shows.
import { useEffect, useMemo } from 'react';
import { assembleAt, boardSequence, panelsAt, stopAssembly, toggleAssembly, useAssembling } from '../easy/assemble';
import { panelLabel } from '../model/names';
import { useStore, useT } from '../store/store';
import { Icon } from './icons';

/** How near a whole number of boards the slider catches on it. */
const SNAP = 0.12;

export function PanelsSlider() {
  const t = useT();
  const d = useStore((s) => s.design);
  const assemble = useStore((s) => s.assemble);
  const playing = useAssembling((s) => s.on);
  const seq = useMemo(() => boardSequence(d), [d]);
  // no longer a model of boards (detached, made another way): it is shown whole
  useEffect(
    () => () => {
      const st = useStore.getState();
      if (st.assemble === null || boardSequence(st.design)) return;
      stopAssembly();
      st.set({ assemble: null });
    },
    [],
  );
  if (!seq) return null;
  const n = seq.length;
  const v = assemble === null ? n : panelsAt(assemble, n);
  const k = Math.min(n, Math.max(1, Math.ceil(v - 1e-6)));
  const now = t('panels.at', { n: k, total: n, part: panelLabel(d, seq[k - 1][0], t) });
  const playLabel = t(playing ? 'motion.pause' : 'panels.play');
  const go = (x: number) => {
    stopAssembly();
    const near = Math.round(x);
    const to = Math.max(1, Math.min(n, Math.abs(x - near) <= SNAP ? near : x));
    useStore.getState().set({ foldT: 1, assemble: to >= n ? null : assembleAt(to, n) });
  };
  return (
    <div className="field" data-testid="panels-slider">
      <label htmlFor="panels-t">{t('panels.label')}</label>
      <span className="row" dir="ltr">
        <button className="ghost icon-btn" onClick={toggleAssembly} aria-label={playLabel} title={playLabel} data-testid="panels-play">
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <div className="fold-track">
          <input
            id="panels-t"
            type="range"
            min={1}
            max={n}
            step={0.01}
            value={v}
            aria-valuetext={now}
            onChange={(e) => go(Number(e.target.value))}
            onKeyDown={(e) => {
              // the arrow keys go a board at a time
              const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
              if (!by) return;
              e.preventDefault();
              e.stopPropagation();
              go(by > 0 ? Math.floor(v + 1e-6) + 1 : Math.ceil(v - 1e-6) - 1);
            }}
            data-testid="panels-range"
          />
        </div>
      </span>
      <span className="panels-now" data-testid="panels-now">{now}</span>
    </div>
  );
}
