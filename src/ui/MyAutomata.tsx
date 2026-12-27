// The automata made in this browser, as cards on the welcome screen: newest first, each opened in its mode.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { deleteAutomaton, listAutomata, openAutomaton, SAVED, type SavedAutomaton } from '../automata/recent';
import { Icon } from './icons';

export function MyAutomata() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const [list, setList] = useState<SavedAutomaton[]>([]);
  const [gone, setGone] = useState<SavedAutomaton | null>(null);
  const reload = () => listAutomata().then(setList, () => {});
  useEffect(() => {
    void reload();
    window.addEventListener(SAVED, reload);
    return () => window.removeEventListener(SAVED, reload);
  }, []);
  const date = (ms: number) => new Date(ms).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (!list.length && !gone) return null;
  return (
    <section className="my-automata" aria-labelledby="my-automata" data-testid="my-automata">
      <h2 id="my-automata">{t('automata.mine')}</h2>
      <div className="lib-grid">
        {list.map((a) => {
          const name = a.name || t('top.untitled');
          return (
            <div className="lib-card" key={a.id}>
              <button className="lib-open" aria-label={t('lib.openNamed', { name })} onClick={() => openAutomaton(a)}>
                <span className="art">{a.picture && <img src={a.picture} alt="" />}</span>
                <span className="cap">
                  <strong dir="auto">{name}</strong>
                  <small>{date(a.updatedAt)}</small>
                </span>
              </button>
              <div className="lib-actions">
                <button className="ghost icon-btn" title={t('lib.delete')} aria-label={`${t('lib.delete')}: ${name}`} onClick={() => void deleteAutomaton(a).then(() => (setGone(a), reload()))}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {gone && (
        <p className="note" role="status">
          {t('automata.deleted', { name: gone.name || t('top.untitled') })}{' '}
          <button className="link" onClick={() => void deleteAutomaton(gone, false).then(() => (setGone(null), reload()))}>
            {t('lib.restore')}
          </button>
        </p>
      )}
    </section>
  );
}
