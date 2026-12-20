// Shared focused-editor card shell (EDITOR_CLARITY_PLAN.md §1, §6.4):
// Selection summary with a short header + primary controls + 2×3 task tiles;
// pressing a task replaces the summary in place with a pinned Back header,
// one scrollable body, and optional pinned footer.
import type { ReactNode } from 'react';
import { Icon } from './icons';

export type FocusedCardProps = {
  /** Originating object label shown beside the back chevron (e.g. "Base", "2 shapes"). */
  backLabel: ReactNode;
  /** Return to the originating summary without implying Undo. */
  onBack: () => void;
  /** Optional originating icon repeated in the title. */
  icon?: string;
  /** Task title (e.g. "Lid", "Combine"). */
  title: ReactNode;
  /** Optional trailing header action. */
  extra?: ReactNode;
  /** Optional pinned footer (e.g. Done, or Cancel + Apply for preview transactions). */
  footer?: ReactNode;
  testId?: string;
  backTestId?: string;
  className?: string;
  children: ReactNode;
};

export function FocusedCard({
  backLabel,
  onBack,
  icon,
  title,
  extra,
  footer,
  testId,
  backTestId,
  className,
  children,
}: FocusedCardProps) {
  return (
    <section className={['focused-card', className ?? ''].filter(Boolean).join(' ')} data-testid={testId}>
      <div className="focused-head card-pin">
        <button type="button" className="ghost focused-back" onClick={onBack} data-testid={backTestId}>
          <Icon name="back" size={16} />
          <span>{backLabel}</span>
        </button>
        <div className="focused-title">
          {icon && <Icon name={icon} size={16} />}
          <h3>{title}</h3>
        </div>
        {extra && <div className="focused-extra">{extra}</div>}
      </div>
      <div className="focused-body">{children}</div>
      {footer && <div className="focused-foot">{footer}</div>}
    </section>
  );
}

export type TaskTile = {
  key: string;
  icon: string;
  label: ReactNode;
  summary?: ReactNode;
  warn?: boolean;
  onClick: () => void;
  testId?: string;
};

/** Compact grid of task tiles (max 2 rows × 3 columns per EDITOR_CLARITY_PLAN.md §1). */
export function TaskTileGrid({ tiles, testId, cols = 3 }: { tiles: TaskTile[]; testId?: string; cols?: 2 | 3 }) {
  if (!tiles.length) return null;
  return (
    <div className={`task-tile-grid cols-${cols}`} role="group" data-testid={testId}>
      {tiles.slice(0, 6).map((tile) => (
        <button
          key={tile.key}
          type="button"
          className={`task-tile${tile.warn ? ' has-warn' : ''}`}
          onClick={tile.onClick}
          data-testid={tile.testId}
        >
          <span className="task-tile-top">
            <Icon name={tile.icon} size={18} />
            {tile.warn && <span className="task-tile-warn" aria-hidden>!</span>}
          </span>
          <span className="task-tile-label">{tile.label}</span>
          {tile.summary !== undefined && tile.summary !== null && tile.summary !== '' && (
            <span className="task-tile-sum" dir="auto">{tile.summary}</span>
          )}
        </button>
      ))}
    </div>
  );
}
