// The add bar (milestone 105; ONE_FRAME_PLAN.md U6 at every level): large buttons, each an icon over a word, bottom
// centre. Guided's steps fill it with their own; Quick build and Workshop with the step's tools (StepAddBar).
import type { ReactNode } from 'react';
import { useT } from '../store/store';

export function AddBar({ children, testId = 'g-addbar', className }: { children?: ReactNode; testId?: string; className?: string }) {
  const t = useT();
  if (!children) return null;
  return (
    <div className={className ? `g-addbar card ${className}` : 'g-addbar card'} role="toolbar" aria-label={t('g.addbar')} data-testid={testId}>
      {children}
    </div>
  );
}
