// A choice made from pictures: a tile for each kind, and beside the card what the one rested on is good for and what it
// costs. Made for the joint menu (JointMenu.tsx) and shared with *Make it move* (MotionUI.tsx).
// Resting on a tile, or reaching it with Tab, tells of it; a touch screen, which has no resting, tells of the kind that
// is chosen, under the tiles. A kind that cannot be had here is greyed and says why.
import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../store/store';

export type Tile<K extends string> = {
  kind: K;
  name: string;
  /** The picture on the tile, and the larger one beside the card. */
  shot: ReactNode;
  big: ReactNode;
  words: { pro: string; con: string } | null;
  /** Why it cannot be had here. */
  why?: string | null;
};

function Words({ words }: { words: Tile<string>['words'] }) {
  const t = useT();
  if (!words) return null;
  return (
    <dl className="joint-words">
      <div className="pro">
        <dt>{t('joint.pros')}</dt>
        <dd>{words.pro}</dd>
      </div>
      <div className="con">
        <dt>{t('joint.cons')}</dt>
        <dd>{words.con}</dd>
      </div>
    </dl>
  );
}

/** How wide the explanation is, and its gap from the tiles (px). */
const TIP_W = 248, TIP_GAP = 10;

/** What is said of a kind while its tile is rested on, beside the card they are on (never over it). */
function Tip({ of, tile, id }: { of: Tile<string>; tile: HTMLElement; id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  const grid = (tile.closest('.card, .joint-menu, .joint-tiles') ?? tile).getBoundingClientRect();
  const left = grid.left - TIP_W - TIP_GAP >= 8 ? grid.left - TIP_W - TIP_GAP : Math.min(window.innerWidth - TIP_W - 8, grid.right + TIP_GAP);
  useEffect(() => {
    const r = tile.getBoundingClientRect(), h = ref.current?.offsetHeight ?? 0;
    setTop(Math.max(8, Math.min(window.innerHeight - h - 8, r.top + r.height / 2 - h / 2)));
  }, [tile, of.kind, of.why]);
  return createPortal(
    <div ref={ref} id={id} role="tooltip" className="joint-tip" dir={document.documentElement.dir || undefined} style={{ left, top: top ?? 0, width: TIP_W, visibility: top === null ? 'hidden' : undefined }} data-testid="joint-tip" data-kind={of.kind}>
      {of.big}
      <strong>{of.name}</strong>
      <Words words={of.words} />
      {of.why && <p className="joint-tip-why">{of.why}</p>}
    </div>,
    document.body,
  );
}

export function PictureTiles<K extends string>({ tiles, value, label, onChange, again, tileId, testId }: {
  tiles: readonly Tile<K>[];
  value: K | null;
  label: string;
  onChange: (k: K) => void;
  /** Choosing the kind it already has counts too. */
  again?: boolean;
  /** Each tile's test id is this and its kind. */
  tileId: string;
  testId?: string;
}) {
  const [at, setAt] = useState<{ kind: K; tile: HTMLElement } | null>(null);
  const tipId = useId();
  // anything that moves the tiles away from under it puts the explanation away
  useEffect(() => {
    if (!at) return;
    const off = () => setAt(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && off();
    window.addEventListener('scroll', off, true);
    window.addEventListener('resize', off);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', off, true);
      window.removeEventListener('resize', off);
      window.removeEventListener('keydown', key);
    };
  }, [at]);
  const focus = (k: K) => (e: FocusEvent<HTMLButtonElement>) => {
    if (e.currentTarget.matches(':focus-visible')) setAt({ kind: k, tile: e.currentTarget });
  };
  const rested = at && tiles.find((x) => x.kind === at.kind);
  const chosen = tiles.find((x) => x.kind === value);
  return (
    <>
      <div className="joint-tiles" role="radiogroup" aria-label={label} data-testid={testId}>
        {tiles.map((x) => (
          <button
            key={x.kind}
            type="button"
            role="radio"
            aria-checked={x.kind === value}
            aria-disabled={!!x.why || undefined}
            aria-describedby={at?.kind === x.kind ? tipId : undefined}
            className={[x.kind === value ? 'on' : '', x.why ? 'off' : ''].join(' ').trim()}
            // (a finger's touch is a press, not a rest)
            onPointerEnter={(e) => e.pointerType !== 'touch' && setAt({ kind: x.kind, tile: e.currentTarget })}
            onPointerLeave={() => setAt(null)}
            onFocus={focus(x.kind)}
            onBlur={() => setAt(null)}
            onClick={() => !x.why && (again || x.kind !== value) && onChange(x.kind)}
            data-testid={`${tileId}-${x.kind}`}
          >
            {x.shot}
            <span className="joint-name">{x.name}</span>
          </button>
        ))}
      </div>
      {at && rested && <Tip of={rested} tile={at.tile} id={tipId} />}
      {chosen && (
        <div className="joint-chosen">
          <Words words={chosen.words} />
        </div>
      )}
    </>
  );
}
