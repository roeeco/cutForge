// Which joint, chosen from pictures (the owner, 25 December 2026: "instead of drop down menu of text description of
// joint types we'll have a collapsible buttons menu of screenshots of how each connection type looks like, its name,
// and whats its benefits and disadvantages on mouse hover"). Folded it is one button with the joint as it is now; open,
// a tile for every kind the joint can take. Resting on a tile (or reaching it with Tab) tells what it is good for and
// what it costs; a touch screen, which has no resting, tells it of the kind that is chosen, under the tiles. A kind
// that cannot be made here is greyed and says why.
// The pictures are the editor's own (`src/dev/jointDesigns.ts`), one set for each kind of board: `public/joints`.
import { useEffect, useId, useRef, useState, type FocusEvent } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../store/store';
import type { ConnectionKind, MaterialKind } from '../model/types';
import type { KindWhy } from '../easy/jointWhy';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { kindWhyText } from './useKindWhys';
import { setSectionOpen, useSectionOpen } from './Section';

/** The kinds that have a picture on each kind of board (`tests/jointMenu.test.ts` holds this to the files). */
export const JOINT_SHOTS: Record<MaterialKind, readonly ConnectionKind[]> = {
  card: ['butt', 'fold', 'glue', 'gusset', 'halflap', 'laminate', 'lock', 'slide', 'tabslot'],
  corrugated: ['butt', 'fold', 'glue', 'gusset', 'halflap', 'laminate', 'lean', 'lock', 'slide', 'tabslot'],
  plywood: ['butt', 'finger', 'fold', 'halflap', 'laminate', 'lean', 'pins', 'slide', 'tabslot'],
};

/** A joint's picture on that board, or null for a kind that has none (it shows its icon). */
export function jointShot(board: MaterialKind, kind: ConnectionKind): string | null {
  return JOINT_SHOTS[board].includes(kind) ? `joints/${board}/${kind}.webp` : null;
}

/** What a kind is good for and what it costs; plywood's fold is a living hinge, another thing altogether. Null for one nobody chooses (a closure). */
export function jointWords(board: MaterialKind, kind: ConnectionKind): { pro: MsgKey; con: MsgKey } | null {
  if (kind === 'closure') return null;
  const k = kind === 'fold' && board === 'plywood' ? 'living' : kind;
  return { pro: `joint.pro.${k}` as MsgKey, con: `joint.con.${k}` as MsgKey };
}

function Shot({ board, kind, size }: { board: MaterialKind; kind: ConnectionKind; size: number }) {
  const src = jointShot(board, kind);
  return src ? <img className="joint-shot" src={`${import.meta.env.BASE_URL}${src}`} alt="" draggable={false} /> : <Icon name={kind} size={size} />;
}

function Words({ board, kind }: { board: MaterialKind; kind: ConnectionKind }) {
  const t = useT();
  const w = jointWords(board, kind);
  if (!w) return null;
  return (
    <dl className="joint-words">
      <div className="pro">
        <dt>{t('joint.pros')}</dt>
        <dd>{t(w.pro)}</dd>
      </div>
      <div className="con">
        <dt>{t('joint.cons')}</dt>
        <dd>{t(w.con)}</dd>
      </div>
    </dl>
  );
}

type Whys = Partial<Record<ConnectionKind, KindWhy | null>>;
/** How wide the explanation is, and its gap from the tiles (px). */
const TIP_W = 248, TIP_GAP = 10;

/** What is said of a kind while its tile is rested on, beside the card they are on (never over it). */
function JointTip({ board, kind, name, why, tile, id }: { board: MaterialKind; kind: ConnectionKind; name: string; why?: KindWhy | null; tile: HTMLElement; id: string }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  const grid = (tile.closest('.card, .joint-menu, .joint-tiles') ?? tile).getBoundingClientRect();
  const left = grid.left - TIP_W - TIP_GAP >= 8 ? grid.left - TIP_W - TIP_GAP : Math.min(window.innerWidth - TIP_W - 8, grid.right + TIP_GAP);
  useEffect(() => {
    const r = tile.getBoundingClientRect(), h = ref.current?.offsetHeight ?? 0;
    setTop(Math.max(8, Math.min(window.innerHeight - h - 8, r.top + r.height / 2 - h / 2)));
  }, [tile, kind, why]);
  return createPortal(
    <div ref={ref} id={id} role="tooltip" className="joint-tip" dir={document.documentElement.dir || undefined} style={{ left, top: top ?? 0, width: TIP_W, visibility: top === null ? 'hidden' : undefined }} data-testid="joint-tip" data-kind={kind}>
      <Shot board={board} kind={kind} size={40} />
      <strong>{name}</strong>
      <Words board={board} kind={kind} />
      {why && <p className="joint-tip-why">{kindWhyText(t, why)}</p>}
    </div>,
    document.body,
  );
}

/** The tiles alone (the menu on a joint's label in the 3D view). */
export function JointTiles({ board, value, kinds, name, whys = {}, label, onChange, again, tileId, testId }: {
  board: MaterialKind;
  value: ConnectionKind | null;
  kinds: readonly ConnectionKind[];
  name: (k: ConnectionKind) => string;
  whys?: Whys;
  label: string;
  onChange: (k: ConnectionKind) => void;
  /** Choosing the kind it already has counts too: it makes the app's own choice the student's. */
  again?: boolean;
  /** Each tile's test id is this and its kind. */
  tileId: string;
  testId?: string;
}) {
  const [at, setAt] = useState<{ kind: ConnectionKind; tile: HTMLElement } | null>(null);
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
  const focus = (k: ConnectionKind) => (e: FocusEvent<HTMLButtonElement>) => {
    if (e.currentTarget.matches(':focus-visible')) setAt({ kind: k, tile: e.currentTarget });
  };
  return (
    <>
      <div className="joint-tiles" role="radiogroup" aria-label={label} data-testid={testId}>
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === value}
            aria-disabled={!!whys[k] || undefined}
            aria-describedby={at?.kind === k ? tipId : undefined}
            className={[k === value ? 'on' : '', whys[k] ? 'off' : ''].join(' ').trim()}
            // (a finger's touch is a press, not a rest)
            onPointerEnter={(e) => e.pointerType !== 'touch' && setAt({ kind: k, tile: e.currentTarget })}
            onPointerLeave={() => setAt(null)}
            onFocus={focus(k)}
            onBlur={() => setAt(null)}
            onClick={() => !whys[k] && (again || k !== value) && onChange(k)}
            data-testid={`${tileId}-${k}`}
          >
            <Shot board={board} kind={k} size={28} />
            <span className="joint-name">{name(k)}</span>
          </button>
        ))}
      </div>
      {at && kinds.includes(at.kind) && <JointTip board={board} kind={at.kind} name={name(at.kind)} why={whys[at.kind]} tile={at.tile} id={tipId} />}
      {value && kinds.includes(value) && (
        <div className="joint-chosen">
          <Words board={board} kind={value} />
        </div>
      )}
    </>
  );
}

/**
 * The whole menu: the joint as it is now, which opens and folds the tiles. `keep`: where its being open is kept, for
 * the cards that show one joint after another; without it, it starts folded each time.
 */
export function JointMenu({ board, value, kinds, name, whys, label, mixed, onChange, again, keep, defaultOpen = false, testId }: {
  board: MaterialKind;
  /** Null: the joints it stands for are not all of one kind (`mixed` says which they are). */
  value: ConnectionKind | null;
  kinds: readonly ConnectionKind[];
  name: (k: ConnectionKind) => string;
  whys?: Whys;
  label: string;
  mixed?: string;
  onChange: (k: ConnectionKind) => void;
  again?: boolean;
  keep?: string;
  defaultOpen?: boolean;
  /** The button's; the tiles' are this and their kind. */
  testId: string;
}) {
  const kept = useSectionOpen(keep ?? '', defaultOpen);
  const [local, setLocal] = useState(defaultOpen);
  const open = keep ? kept : local;
  const id = useId();
  return (
    <div className="joint-pick">
      <button type="button" className="joint-now" aria-expanded={open} aria-controls={id} onClick={() => (keep ? setSectionOpen(keep, !open) : setLocal(!open))} data-testid={testId} data-value={value ?? ''} data-mixed={value === null || undefined}>
        {value && <Shot board={board} kind={value} size={24} />}
        <span className="joint-now-text">
          <span className="label">{label}</span>
          <span className="joint-now-name">{value ? name(value) : mixed}</span>
        </span>
        <span className="chev">
          <Icon name="chevRight" size={14} />
        </span>
      </button>
      {open && (
        <div id={id}>
          <JointTiles board={board} value={value} kinds={kinds} name={name} whys={whys} label={label} onChange={onChange} again={again} tileId={testId} testId={`${testId}-tiles`} />
        </div>
      )}
    </div>
  );
}
