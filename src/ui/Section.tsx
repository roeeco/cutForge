// One folding section for every card (ONE_FRAME_PLAN.md U7): a header with its chevron, title and a short summary or
// count, and the body under it while open. Whether it is open is kept per viewer in `viewPrefs.sections`, by the
// section's id, unless the card that holds it decides (`open` and `onToggle`: the design's settings, which start open
// or closed by the stage's height; a part's joints, which a joint's pill opens).
import type { ReactNode } from 'react';
import { useStore } from '../store/store';
import { Icon } from './icons';

export type SectionProps = {
  /** Where its open state is kept in `viewPrefs.sections`. */
  id: string;
  title: ReactNode;
  /** A word or two on what is set inside (a summary), or how many there are (a count). */
  summary?: ReactNode;
  count?: number;
  /** Open before the viewer opens or closes it. */
  defaultOpen?: boolean;
  /** An older view setting that kept this section's state (read until the section is opened or closed here). */
  legacy?: boolean;
  /** The card decides: its own open state and what a press does. */
  open?: boolean;
  onToggle?: () => void;
  /** The header only, no folding (the body always shows): a section a level keeps open. */
  fixed?: boolean;
  className?: string;
  testId?: string;
  headTestId?: string;
  sumTestId?: string;
  help?: string;
  children?: ReactNode;
};

/** Whether a section kept by id is open (for a card that also needs to know, as Workshop's *More for this part*). */
export function useSectionOpen(id: string, defaultOpen = false, legacy?: boolean): boolean {
  return useStore((s) => s.viewPrefs.sections?.[id] ?? legacy ?? defaultOpen);
}

export function setSectionOpen(id: string, open: boolean) {
  const st = useStore.getState();
  st.setPrefs({ sections: { ...st.viewPrefs.sections, [id]: open } });
}

export function Section({ id, title, summary, count, defaultOpen = false, legacy, open: ctrl, onToggle, fixed, className = 'subsection', testId, headTestId, sumTestId, help, children }: SectionProps) {
  const kept = useSectionOpen(id, defaultOpen, legacy);
  const open = fixed || (ctrl ?? kept);
  const toggle = onToggle ?? (() => setSectionOpen(id, !open));
  return (
    <div className={className} data-testid={testId} data-open={open}>
      {!fixed && (
        <button className="collapse-head section-head" aria-expanded={open} onClick={toggle} title={help} data-testid={headTestId}>
          <span className="chev">
            <Icon name="chevRight" size={14} />
          </span>
          <span className="head-title">{title}</span>
          {summary !== undefined && summary !== null && summary !== '' && (
            <span className="head-sum" dir="auto" data-testid={sumTestId}>
              {summary}
            </span>
          )}
          {count !== undefined && count > 0 && <span className="head-count">{count}</span>}
        </button>
      )}
      {open && children}
    </div>
  );
}
