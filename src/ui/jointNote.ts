// What a design-wide joint change did, in words (milestone 135): the settings card's joint lists and a divider's
// card (*Joints of every divider*, 5 December 2026) say it the same way.
import type { MsgKey } from '../i18n';
import type { JointChange } from '../model/ops';

type T = (key: MsgKey, vars?: Record<string, string | number>) => string;

export function jointResultText(t: T, r: JointChange): string {
  return [
    r.changed === 1 ? t('settings.changedOne') : t('settings.changed', { n: r.changed }),
    r.dividers === 1 ? t('settings.dividersLeftOne') : r.dividers ? t('settings.dividersLeft', { n: r.dividers }) : '',
    r.kept ? t('settings.keptN', { k: r.kept }) : '',
    r.held ? t('settings.heldN', { h: r.held }) : '',
    r.other ? t('settings.otherN', { o: r.other }) : '',
  ]
    .filter(Boolean)
    .join(' ');
}
