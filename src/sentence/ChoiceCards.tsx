// A word's options as picture cards, opened in place under its row (DESKTOP_SPEC_PLAN.md §3.5): three across, the
// short names, the current one ticked, the groups' headings (the first word's). A listbox, as the old word's list was:
// it takes the focus when its options are found; the arrows (and Home, End, type-ahead) move, Enter or Space picks,
// Esc closes. The options and their pictures are worked out after it has painted, a picture at a time: each can take a
// build. A list that is slow to find (the first word's) may come a few options at a time.
//
// Options with no pictures and at most three of them (*by count / by size*) are a segmented control instead.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '../store/store';
import type { Value } from './resolve';
import { PresetThumb } from '../ui/PresetThumb';

type Found = Promise<Value[] | null>;
export type Options = (some: (found: Value[]) => void, live: () => boolean) => Value[] | Found;

export function ChoiceCards(props: {
  name: string;
  value: Value;
  options: Options;
  text: (v: Value) => string;
  picture?: (v: Value) => string | null;
  matId?: string;
  cutPlanKey?: (v: Value) => string | null;
  /** The option the pointer is over (null when it leaves the list). */
  onHover?: (v: Value | null) => void;
  /** An icon per option (the add-ons' tiles). */
  icon?: (v: Value) => ReactNode;
  group?: (v: Value) => string | null;
  detail?: (v: Value) => string | null;
  onPick: (v: Value) => void;
  /** Esc: the row closes. */
  onClose?: () => void;
  /** Take the focus when the options are found (the row was opened from the keyboard or by a click). */
  focus?: boolean;
  testId: string;
}) {
  const t = useT();
  const id = useId();
  const [opts, setOpts] = useState<Value[] | null>(null);
  const [pics, setPics] = useState<Record<string, string | null>>({});
  const [active, setActive] = useState(0);
  const hover = useRef(props.onHover);
  hover.current = props.onHover;
  // a list that closes under the pointer leaves no option hovered
  useEffect(() => () => hover.current?.(null), []);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ s: '', at: 0 });
  // the arrows moved: options found later do not take the active one back to the current
  const moved = useRef(false);
  useEffect(() => {
    let live = true;
    const h = setTimeout(async () => {
      const o = await props.options((found) => live && setOpts(found), () => live);
      if (!live || !o) return;
      setOpts(o);
      if (!moved.current) setActive(Math.max(0, o.indexOf(props.value)));
      if (!props.picture) return;
      // the current option's picture first, then the rest in order
      const order = [...o].sort((a, b) => (a === props.value ? -1 : b === props.value ? 1 : 0));
      let k = 0;
      const next = () => {
        if (!live || k >= order.length) return;
        const v = order[k++];
        const src = props.picture!(v);
        setPics((p) => ({ ...p, [String(v)]: src }));
        setTimeout(next, 0);
      };
      setTimeout(next, 20);
    }, 20);
    return () => {
      live = false;
      clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ready = !!opts;
  useEffect(() => {
    if (ready && props.focus) list.current?.focus({ preventScroll: true });
    if (ready) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    document.getElementById(`${id}-o${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, id]);

  const pick = (v: Value) => {
    if (v !== props.value) props.onPick(v);
    else props.onClose?.();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!opts) return;
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') moved.current = true;
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const fwd = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === 'ArrowDown' || e.key === fwd) (e.preventDefault(), setActive((a) => Math.min(opts.length - 1, a + 1)));
    else if (e.key === 'ArrowUp' || e.key === back) (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
    else if (e.key === 'Home') (e.preventDefault(), setActive(0));
    else if (e.key === 'End') (e.preventDefault(), setActive(opts.length - 1));
    else if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), pick(opts[active]));
    else if (e.key === 'Escape' && props.onClose) (e.preventDefault(), e.stopPropagation(), props.onClose());
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now();
      typed.current = { s: (now - typed.current.at < 700 ? typed.current.s : '') + e.key.toLowerCase(), at: now };
      const i = opts.findIndex((v) => props.text(v).toLowerCase().replace(/^(a|an|the) /, '').startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    }
  };

  if (!opts)
    return (
      <p className="spec-loading" aria-busy="true" data-testid={`${props.testId}-list`}>
        {t('sen.loading')}
      </p>
    );
  const seg = !props.picture && !props.icon && !props.detail && !props.group && opts.length <= 3;
  return (
    <div
      ref={list}
      className={seg ? 'spec-seg' : `spec-cards${props.picture ? '' : props.icon ? ' tiles' : ' plain'}`}
      role="listbox"
      tabIndex={0}
      aria-label={props.name}
      aria-activedescendant={`${id}-o${active}`}
      onKeyDown={onKey}
      data-testid={`${props.testId}-list`}
    >
      {opts.map((v, i) => {
        const g = props.group?.(v) ?? null;
        const head = g && (i === 0 || props.group!(opts[i - 1]) !== g);
        const detail = props.detail?.(v);
        return [
          head ? (
            <h5 key={`g:${String(v)}`} className="spec-group" role="presentation" data-testid={`${props.testId}-group`}>
              {g}
            </h5>
          ) : null,
          <div
            key={String(v)}
            id={`${id}-o${i}`}
            role="option"
            aria-selected={v === props.value}
            className={`spec-card-opt${i === active ? ' active' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (setActive(i), pick(v))}
            onMouseEnter={props.onHover && (() => props.onHover!(v))}
            onMouseLeave={props.onHover && (() => props.onHover!(null))}
            data-testid={`${props.testId}-opt-${v}`}
          >
            {props.icon && <span className="tile-ic">{props.icon(v)}</span>}
            {props.picture && (
              <span className="pic">
                <PresetThumb src={pics[String(v)] ?? null} matId={props.matId} cutPlanKey={props.cutPlanKey?.(v)} />
              </span>
            )}
            <span className="name">{props.text(v)}</span>
            {detail && <small>{detail}</small>}
          </div>,
        ];
      })}
    </div>
  );
}
