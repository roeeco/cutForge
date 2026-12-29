// Which joint, chosen from pictures (the owner, 25 December 2026: "instead of drop down menu of text description of
// joint types we'll have a collapsible buttons menu of screenshots of how each connection type looks like, its name,
// and whats its benefits and disadvantages on mouse hover"). Folded it is one button with the joint as it is now; open,
// a tile for every kind the joint can take (PictureTiles.tsx: what each is good for and what it costs).
// The pictures are the editor's own (`src/dev/jointDesigns.ts`), one set for each kind of board: `public/joints`.
import { useId, useState } from 'react';
import { useT } from '../store/store';
import type { ConnectionKind, MaterialKind } from '../model/types';
import type { KindWhy } from '../easy/jointWhy';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { PictureTiles } from './PictureTiles';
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
export function jointWords(board: MaterialKind, kind: ConnectionKind, corner = false): { pro: MsgKey; con: MsgKey } | null {
  if (kind === 'closure') return null;
  const k = kind === 'fold' && board === 'plywood' ? 'living' : kind === 'halflap' && corner ? 'slitslot' : kind;
  return { pro: `joint.pro.${k}` as MsgKey, con: `joint.con.${k}` as MsgKey };
}

function Shot({ board, kind, size }: { board: MaterialKind; kind: ConnectionKind; size: number }) {
  const src = jointShot(board, kind);
  return src ? <img className="joint-shot" src={`${import.meta.env.BASE_URL}${src}`} alt="" draggable={false} /> : <Icon name={kind} size={size} />;
}

type Whys = Partial<Record<ConnectionKind, KindWhy | null>>;
/** The tiles alone (the menu on a joint's label in the 3D view). */
export function JointTiles({ board, value, kinds, name, whys = {}, label, onChange, again, corner, tileId, testId }: {
  board: MaterialKind;
  /** A box's corner: its half-lap is slit slots. */
  corner?: boolean;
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
  const t = useT();
  const tiles = kinds.map((k) => {
    const w = jointWords(board, k, corner), why = whys[k];
    const shot = (size: number) => <Shot board={board} kind={k} size={size} />;
    return { kind: k, name: name(k), shot: shot(28), big: shot(40), words: w && { pro: t(w.pro), con: t(w.con) }, why: why && kindWhyText(t, why) };
  });
  return <PictureTiles tiles={tiles} value={value} label={label} onChange={onChange} again={again} tileId={tileId} testId={testId} />;
}

/**
 * The whole menu: the joint as it is now, which opens and folds the tiles. `keep`: where its being open is kept, for
 * the cards that show one joint after another; without it, it starts folded each time.
 */
export function JointMenu({ board, value, kinds, name, whys, label, mixed, onChange, again, corner, keep, defaultOpen = false, testId }: {
  board: MaterialKind;
  corner?: boolean;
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
          <JointTiles board={board} value={value} kinds={kinds} name={name} whys={whys} label={label} onChange={onChange} again={again} corner={corner} tileId={testId} testId={`${testId}-tiles`} />
        </div>
      )}
    </div>
  );
}
