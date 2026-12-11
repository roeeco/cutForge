// *See through* (the owner, 11 December 2026): the stage's boards faded, so dividers and what is inside show through
// the walls. A viewer's preference, kept (`viewPrefs.seeThrough`); the phone's *Inside* and *Decorate* turn it on by
// themselves (StageSeeThrough). On the Workshop's view buttons, Guided's and the phone's stage.
import { useStore, useT } from '../store/store';
import { Icon } from './icons';

export function SeeThroughButton({ className = '', testId = 'toggle-see-through' }: { className?: string; testId?: string }) {
  const t = useT();
  const on = useStore((s) => !!s.viewPrefs.seeThrough);
  return (
    <button type="button" className={`${className}${on ? ' on' : ''}`.trim()} aria-pressed={on} onClick={() => useStore.getState().setPrefs({ seeThrough: !on })} title={t('view.seeThrough')} aria-label={t('view.seeThrough')} data-testid={testId}>
      <Icon name="seeThrough" />
    </button>
  );
}
