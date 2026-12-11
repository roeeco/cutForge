// A number on the phone (PHONE_SENTENCE_PLAN.md §2.3, milestone PS1): its name, − and + (holding repeats, faster and
// faster), the value large (a tap opens the number keypad), and a ruler dragged under a needle, snapping to 1 mm, to
// 5 mm when moved fast. The range now is under it with why it stops there. A typed number outside it is refused with
// the reason; nothing is corrected silently. The design is made again when the ruler pauses or is let go, not on
// every millimetre.
import { useEffect, useRef, useState } from 'react';
import { useStore, useT } from '../../store/store';
import { fmtNum, type MsgKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { holdDelay, rulerValue, snapOf, stepBy, ticks, typed, RULER_PX, type NumRange } from '../number';

export function NumberRow(props: {
  name: string;
  value: number;
  int?: boolean;
  unit?: string;
  /** The range now (the engine's, worked out when the sheet opened). */
  range: NumRange;
  /** Take a value: null when taken, else the range and why it was refused. */
  onCommit: (v: number) => NumRange | null;
  /** The row being changed (the stage shows its dimension). */
  active?: boolean;
  onActive?: () => void;
  /** A swatch beside the name (the Size sheet's colour for each dimension). */
  swatch?: string;
  /** Not the active row: only its name and − value +; a tap on it makes it the active one (the Size sheet's rows). */
  collapse?: boolean;
  testId: string;
}) {
  const t = useT();
  const rtl = useStore((s) => s.lang === 'he');
  const [live, setLive] = useState<number | null>(null);
  const [refused, setRefused] = useState<NumRange | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [rw, setRw] = useState(300);
  const drag = useRef<{ x: number; v: number; lastX: number; lastT: number; step: number } | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const r = props.range;
  const v = live ?? props.value;
  const fmt = (n: number) => fmtNum(n, props.int ? 0 : 1);

  useEffect(() => setRefused(null), [props.value]);
  useEffect(() => {
    const el = ruler.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRw(el.clientWidth));
    ro.observe(el);
    setRw(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => (clearTimeout(pause.current), clearTimeout(hold.current)), []);

  const commit = (n: number) => {
    if (n === props.value) return;
    const why = props.onCommit(n);
    setRefused(why);
  };

  // − and +: one step on a tap, repeating while held; the value is committed when the finger lifts
  const pressed = useRef<number | null>(null);
  const startHold = (by: number) => {
    let n = stepBy(props.value, by, r, props.int);
    pressed.current = n;
    setLive(n);
    let i = 0;
    const tick = () => {
      hold.current = setTimeout(() => {
        n = stepBy(n, by, r, props.int);
        pressed.current = n;
        setLive(n);
        i++;
        tick();
      }, holdDelay(i));
    };
    tick();
  };
  // (the row opens when the finger lifts, not when it lands: opening moves the rows, and the tap would end elsewhere)
  const endHold = () => {
    clearTimeout(hold.current);
    if (pressed.current === null) return;
    const n = pressed.current;
    pressed.current = null;
    setLive(null);
    commit(n);
    props.onActive?.();
  };

  const onDown = (e: React.PointerEvent) => {
    props.onActive?.();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, v: props.value, lastX: e.clientX, lastT: performance.now(), step: 1 };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const now = performance.now();
    const speed = ((e.clientX - g.lastX) / RULER_PX / Math.max(1, now - g.lastT)) * 1000;
    g.lastX = e.clientX;
    g.lastT = now;
    g.step = snapOf(speed, props.int);
    const n = rulerValue(g.v, e.clientX - g.x, g.step, r, rtl ? -1 : 1);
    setLive(n);
    // made again when the ruler pauses
    clearTimeout(pause.current);
    pause.current = setTimeout(() => commit(n), 350);
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    clearTimeout(pause.current);
    if (live !== null) {
      const n = live;
      setLive(null);
      commit(n);
    }
  };

  const typedDone = (raw: string) => {
    setTyping(null);
    const x = typed(raw, r, props.int, props.value);
    if (!x) return;
    if ('refused' in x) return setRefused(x.refused);
    commit(x.value);
  };

  const why = refused ?? (r.why ? r : null);
  const unit = props.unit ?? (props.int ? '' : t('unit.mm'));
  const shut = !!props.collapse && !props.active && !refused;
  return (
    <div className={`ph-num${props.active ? ' active' : ''}${shut ? ' shut' : ''}`} onClick={() => !props.active && props.onActive?.()} data-testid={props.testId}>
      <div className="ph-num-head">
        <span className="lab">
          {props.swatch && <i style={{ background: props.swatch }} aria-hidden />}
          {props.name}
        </span>
        <button type="button" className="ph-step" aria-label={t('sen.dec')} disabled={props.value <= r.min} onPointerDown={() => startHold(props.int ? -1 : -1)} onPointerUp={endHold} onPointerLeave={endHold} onPointerCancel={endHold} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), commit(stepBy(props.value, -1, r, props.int)))} data-testid={`${props.testId}-dec`}>
          <Icon name="minus" />
        </button>
        {typing !== null ? (
          <input
            className="ph-val"
            autoFocus
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={typing}
            aria-label={props.name}
            onChange={(e) => setTyping(e.target.value)}
            onBlur={(e) => typedDone(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') setTyping(null);
            }}
            onFocus={(e) => e.currentTarget.select()}
            data-testid={`${props.testId}-input`}
          />
        ) : (
          <button type="button" className="ph-val" aria-label={t('ph.num.type', { name: props.name, value: fmt(v) })} onClick={() => (props.onActive?.(), setTyping(fmt(props.value)))} data-testid={`${props.testId}-value`}>
            <bdi dir="ltr">{fmt(v)}</bdi>
          </button>
        )}
        <span className="ph-unit">{unit}</span>
        <button type="button" className="ph-step" aria-label={t('sen.inc')} disabled={props.value >= r.max} onPointerDown={() => startHold(1)} onPointerUp={endHold} onPointerLeave={endHold} onPointerCancel={endHold} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), commit(stepBy(props.value, 1, r, props.int)))} data-testid={`${props.testId}-inc`}>
          <Icon name="plus" />
        </button>
      </div>
      {!props.int && !shut && (
        <div
          ref={ruler}
          className="ph-ruler"
          role="slider"
          tabIndex={0}
          aria-label={props.name}
          aria-valuemin={r.min}
          aria-valuemax={r.max}
          aria-valuenow={v}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
            if (by) (e.preventDefault(), commit(stepBy(props.value, by * (e.shiftKey ? 5 : 1), r)));
          }}
          data-testid={`${props.testId}-ruler`}
        >
          <div className="ph-ticks" style={{ transform: `translateX(${rw / 2}px) scaleX(${rtl ? -1 : 1})` }}>
            {ticks(v, rw / 2, r).map((k) => (
              <span key={k.mm} className={`mm ${k.kind}${k.out ? ' out' : ''}`} style={{ left: k.x }}>
                {k.kind === 'ten' && !k.out && Math.abs(k.x) > 14 && <b style={{ transform: `translateX(-50%) scaleX(${rtl ? -1 : 1})` }}>{k.mm}</b>}
              </span>
            ))}
          </div>
          <div className="ph-needle" aria-hidden />
        </div>
      )}
      {!shut && <p className="ph-range">
        <bdi dir="ltr">
          {fmtNum(r.min, 1)}–{fmtNum(r.max, 1)} {unit}
        </bdi>
        {why?.why && !refused && <span> · {t(why.why as MsgKey)}</span>}
      </p>}
      {refused && (
        <p className="ph-refused" role="alert" data-testid={`${props.testId}-refused`}>
          {refused.why
            ? t(props.int ? 'sen.refusedCount' : 'sen.refused', { min: fmtNum(refused.min, 1), max: fmtNum(refused.max, 1), why: t(refused.why) })
            : t(props.int ? 'sen.refusedCountBare' : 'sen.refusedBare', { min: fmtNum(refused.min, 1), max: fmtNum(refused.max, 1) })}
        </p>
      )}
    </div>
  );
}
