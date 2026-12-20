// One folding section for every card (ONE_FRAME_PLAN.md U7; EDITOR_CLARITY_PLAN.md §2): a header with chevron,
// optional leading pictogram, sentence-case title, summary or count, and the body under it while open.
// Standalone `<Disclosure>` works with local/controlled state (e.g. Pop-up); `<Section>` persists open state in
// `viewPrefs.sections` and supports transient `revealKey` requests without mutating saved preferences.
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useStore } from '../store/store';
import { Icon } from './icons';

export type DisclosureProps = {
  title: ReactNode;
  icon?: string;
  /** A word or two on what is set inside (a summary), or how many there are (a count). */
  summary?: ReactNode;
  count?: number;
  /** Warning or blocker always rendered visible even when the disclosure body is closed. */
  warning?: ReactNode;
  /** Open before the viewer opens or closes it (uncontrolled). */
  defaultOpen?: boolean;
  /** Controlled open state and handler. */
  open?: boolean;
  onToggle?: () => void;
  /** The header only, no folding (the body always shows): a section a level keeps open. */
  fixed?: boolean;
  className?: string;
  testId?: string;
  headTestId?: string;
  sumTestId?: string;
  help?: string;
  dataAttrs?: Record<string, string | undefined>;
  rootRef?: (el: HTMLDivElement | null) => void;
  bodyRef?: (el: HTMLDivElement | null) => void;
  children?: ReactNode;
};

export type SectionProps = Omit<DisclosureProps, 'defaultOpen'> & {
  /** Where its open state is kept in `viewPrefs.sections`. */
  id: string;
  /** Open before the viewer opens or closes it. */
  defaultOpen?: boolean;
  /** An older view setting that kept this section's state (read until the section is opened or closed here). */
  legacy?: boolean;
  /** Transient reveal key: opens this section temporarily without mutating `viewPrefs.sections`. */
  revealKey?: string;
};

/** Whether a section kept by id is open (for a card that also needs to know, as Workshop's *More for this part*). */
export function useSectionOpen(id: string, defaultOpen = false, legacy?: boolean): boolean {
  return useStore((s) => s.viewPrefs.sections?.[id] ?? legacy ?? defaultOpen);
}

export function setSectionOpen(id: string, open: boolean) {
  const st = useStore.getState();
  st.setPrefs({ sections: { ...st.viewPrefs.sections, [id]: open } });
}

export function Disclosure({
  title,
  icon,
  summary,
  count,
  warning,
  defaultOpen = false,
  open: ctrl,
  onToggle,
  fixed,
  className = 'subsection',
  testId,
  headTestId,
  sumTestId,
  help,
  dataAttrs,
  rootRef,
  bodyRef,
  children,
}: DisclosureProps) {
  const panelId = useId();
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = fixed || (ctrl ?? localOpen);
  const headEl = useRef<HTMLButtonElement>(null);
  const panelEl = useRef<HTMLDivElement | null>(null);
  const hadFocusInside = useRef(false);

  const toggle = () => {
    hadFocusInside.current = !!(open && panelEl.current?.contains(document.activeElement));
    if (onToggle) onToggle();
    else setLocalOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open && hadFocusInside.current) {
      hadFocusInside.current = false;
      headEl.current?.focus();
    }
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={className}
      data-testid={testId}
      data-open={open}
      {...dataAttrs}
    >
      {!fixed && (
        <button
          ref={headEl}
          type="button"
          className="collapse-head section-head"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          title={help}
          data-testid={headTestId}
        >
          {icon && (
            <span className="head-ico" aria-hidden>
              <Icon name={icon} size={18} />
            </span>
          )}
          <span className="head-title">{title}</span>
          {summary !== undefined && summary !== null && summary !== '' && (
            <span className="head-sum" dir="auto" data-testid={sumTestId}>
              {summary}
            </span>
          )}
          {count !== undefined && count > 0 && <span className="head-count">{count}</span>}
          <span className="chev">
            <Icon name="chevRight" size={14} />
          </span>
        </button>
      )}
      {warning && <div className="section-warn">{warning}</div>}
      {open && (
        <div
          id={panelId}
          ref={(el) => {
            panelEl.current = el;
            bodyRef?.(el);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const FOCUSABLE_SEL = 'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function Section({
  id,
  defaultOpen = false,
  legacy,
  open: ctrl,
  onToggle,
  revealKey,
  fixed,
  ...rest
}: SectionProps) {
  const kept = useSectionOpen(id, defaultOpen, legacy);
  const reveal = useStore((s) => s.revealSection);
  const selection = useStore((s) => s.selection);
  const selKey = JSON.stringify(selection ?? null);
  const [revealed, setRevealed] = useState(false);
  const rootEl = useRef<HTMLDivElement | null>(null);
  const bodyEl = useRef<HTMLDivElement | null>(null);
  const pendingFocus = useRef(false);

  useEffect(() => {
    setRevealed(false);
  }, [selKey]);

  useEffect(() => {
    if (!revealKey || !reveal || reveal.key !== revealKey) return;
    setRevealed(true);
    pendingFocus.current = true;
    const nonce = reveal.nonce;
    const raf = requestAnimationFrame(() => {
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      rootEl.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      if (pendingFocus.current) {
        const first = bodyEl.current?.querySelector(FOCUSABLE_SEL) as HTMLElement | null;
        first?.focus();
        pendingFocus.current = false;
      }
      useStore.getState().clearRevealSection(nonce);
    });
    return () => cancelAnimationFrame(raf);
  }, [reveal, revealKey]);

  const open = fixed || ((ctrl ?? kept) || revealed);
  const handleToggle = () => {
    if (revealed && open) {
      setRevealed(false);
      if (ctrl === undefined) {
        if (kept) setSectionOpen(id, false);
        return;
      }
      if (onToggle && ctrl) onToggle();
      return;
    }
    if (onToggle) onToggle();
    else setSectionOpen(id, !open);
  };

  return (
    <Disclosure
      {...rest}
      fixed={fixed}
      open={open}
      onToggle={handleToggle}
      rootRef={(el) => {
        rootEl.current = el;
      }}
      bodyRef={(el) => {
        bodyEl.current = el;
      }}
    />
  );
}

export type ActionTileProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: string;
  label: ReactNode;
  pressed?: boolean;
  testId?: string;
};

/** Diagram/icon + short label button meeting desktop (36px) and coarse-pointer (44px) targets. */
export function ActionTile({ icon, label, pressed, className, testId, type = 'button', ...rest }: ActionTileProps) {
  return (
    <button
      type={type}
      className={['action-tile', pressed ? 'on' : '', className ?? ''].filter(Boolean).join(' ')}
      aria-pressed={pressed}
      data-testid={testId}
      {...rest}
    >
      <Icon name={icon} size={18} />
      <span className="action-tile-label">{label}</span>
    </button>
  );
}

export type ChoiceCardProps = {
  media?: ReactNode;
  title: ReactNode;
  caption?: ReactNode;
  badge?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  why?: string;
  onClick: () => void;
  testId?: string;
  className?: string;
};

/** Illustrated choice card with title, caption, optional badge, and accessible pressed/disabled semantics. */
export function ChoiceCard({ media, title, caption, badge, active, disabled, why, onClick, testId, className }: ChoiceCardProps) {
  return (
    <button
      type="button"
      className={['choice-card', active ? 'on' : '', disabled ? 'off' : '', className ?? ''].filter(Boolean).join(' ')}
      aria-pressed={active}
      disabled={disabled}
      title={why ?? (typeof title === 'string' ? title : undefined)}
      onClick={onClick}
      data-testid={testId}
    >
      {media && <span className="choice-media" aria-hidden>{media}</span>}
      <span className="choice-text">
        <span className="choice-title">{title}</span>
        {caption && <span className="choice-caption">{caption}</span>}
        {badge && <span className="choice-badge">{badge}</span>}
      </span>
    </button>
  );
}
