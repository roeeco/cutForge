// A choice word's options (PHONE_SENTENCE_PLAN.md §2.3): picture cards in two columns, the current one ticked, only
// the options allowed now (hidden, never greyed). Options with no pictures (*inside / outside*) are a segmented
// control. The list and its pictures are worked out after the screen has painted, a picture at a time: each can take a
// build. A list that is slow to find (the first word's) may come a few options at a time: `options` then answers with
// a promise and tells `some` the options found so far.
//
// `ChoiceGrid` is the options alone (the wizard shows a step's main choice in place, as the mockup's *Lid* step);
// `ChoiceSheet` is the same in a sheet, which closes on a pick.
import { useEffect, useState } from 'react';
import { useT } from '../../store/store';
import type { Value } from '../../sentence/resolve';
import { Sheet } from './Sheet';

/** The options now, or a promise of them that tells `some` what it has found so far. */
type Found = Promise<Value[] | null>;
type Options = (some: (found: Value[]) => void, live: () => boolean) => Value[] | Found;

type GridProps = {
  title: string;
  value: Value;
  options: Options;
  text: (v: Value) => string;
  picture?: (v: Value) => string | null;
  group?: (v: Value) => string | null;
  detail?: (v: Value) => string | null;
  onPick: (v: Value) => void;
  testId: string;
};

export function ChoiceGrid(props: GridProps) {
  const t = useT();
  const [opts, setOpts] = useState<Value[] | null>(null);
  const [pics, setPics] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let live = true;
    const h = setTimeout(async () => {
      const o = await props.options((found) => live && setOpts(found), () => live);
      if (!live || !o) return;
      setOpts(o);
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
      setTimeout(next, 30);
    }, 30);
    return () => {
      live = false;
      clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const seg = !props.picture && !props.detail && !!opts && opts.length <= 3;
  if (!opts)
    return (
      <p className="ph-loading" aria-busy="true">
        {t('sen.loading')}
      </p>
    );
  if (seg)
    return (
      <div className="ph-seg" role="radiogroup" aria-label={props.title}>
        {opts.map((v) => (
          <button key={String(v)} type="button" role="radio" aria-checked={v === props.value} onClick={() => props.onPick(v)} data-testid={`${props.testId}-opt-${v}`}>
            {props.text(v)}
          </button>
        ))}
      </div>
    );
  return (
    <div className="ph-opts" role="radiogroup" aria-label={props.title}>
      {opts.map((v, i) => {
        const g = props.group?.(v) ?? null;
        const head = g && (i === 0 || props.group!(opts[i - 1]) !== g);
        return [
          head ? (
            <h5 key={`g:${String(v)}`} className="ph-group" role="presentation">
              {g}
            </h5>
          ) : null,
          <button key={String(v)} type="button" role="radio" aria-checked={v === props.value} className={`ph-opt${props.picture ? '' : ' plain'}`} onClick={() => props.onPick(v)} data-testid={`${props.testId}-opt-${v}`}>
            {props.picture && <span className="pic">{pics[String(v)] ? <img src={pics[String(v)]!} alt="" /> : null}</span>}
            <span className="name">{props.text(v)}</span>
            {props.detail?.(v) && <small>{props.detail(v)}</small>}
          </button>,
        ];
      })}
    </div>
  );
}

export function ChoiceSheet(props: GridProps & { onClose: () => void; tall?: boolean }) {
  const pick = (v: Value) => {
    if (v !== props.value) props.onPick(v);
    props.onClose();
  };
  return (
    <Sheet title={props.title} onClose={props.onClose} tall={props.tall} testId={props.testId}>
      <ChoiceGrid {...props} onPick={pick} />
    </Sheet>
  );
}
