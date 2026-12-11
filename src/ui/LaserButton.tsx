// *Send to laser* (the owner, 11 December 2026): one button that opens into two fields, who made it and what it is,
// then mails the design's cut files to the laser room (src/net/laser.ts). Offered only where the site's server sends;
// the address is never in the app. In Check & send (Guided, the phone) and the download dialog.
import { useEffect, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { MsgKey } from '../i18n';
import { Icon } from './icons';
import { NAME_KEY, remember } from '../net/submit';
import { laserErrKey, laserOn, sendToLaser } from '../net/laser';

type State = { kind: 'idle' } | { kind: 'open' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; key: MsgKey };

export function LaserButton({ ready, big = false }: { ready: boolean; big?: boolean }) {
  const t = useT();
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void laserOn().then((x) => live && setOn(x));
    return () => void (live = false);
  }, []);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [creator, setCreator] = useState(() => remember(NAME_KEY));
  const [project, setProject] = useState('');
  const first = useRef<HTMLInputElement>(null);
  if (!on) return null;
  const open = state.kind !== 'idle';
  const filled = !!creator.trim() && !!project.trim();
  const expand = () => {
    const d = useStore.getState().design;
    if (!project) setProject(d.name ?? '');
    setState({ kind: 'open' });
    requestAnimationFrame(() => first.current?.focus());
  };
  const go = async () => {
    if (!filled) return;
    remember(NAME_KEY, creator.trim());
    setState({ kind: 'sending' });
    const r = await sendToLaser({ creator, project, design: useStore.getState().design, kiss: { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') } });
    setState(r.ok ? { kind: 'sent' } : { kind: 'error', key: laserErrKey(r.error) });
  };
  const stop = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter') void go();
  };
  return (
    <div className={`laser${open ? ' open' : ''}`} data-testid="laser">
      {!open ? (
        <button type="button" className={big ? 'g-big' : ''} disabled={!ready} onClick={expand} data-testid="laser-open">
          <Icon name="send" /> {t('laser.send')}
        </button>
      ) : (
        <form
          className="laser-form"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <h4>
            <Icon name="send" /> {t('laser.send')}
          </h4>
          <label className="field">
            <span>{t('laser.creator')}</span>
            <input ref={first} value={creator} dir="auto" maxLength={40} autoComplete="name" onChange={(e) => setCreator(e.target.value)} onKeyDown={stop} data-testid="laser-creator" />
          </label>
          <label className="field">
            <span>{t('laser.project')}</span>
            <input value={project} dir="auto" maxLength={80} onChange={(e) => setProject(e.target.value)} onKeyDown={stop} data-testid="laser-project" />
          </label>
          {state.kind === 'sent' && (
            <p className="ok-text" role="status" data-testid="laser-sent">
              {t('laser.sent')}
            </p>
          )}
          {state.kind === 'error' && (
            <p className="warn-text" role="alert" data-testid="laser-error">
              {t(state.key)}
            </p>
          )}
          <div className="laser-actions">
            <button type="button" onClick={() => setState({ kind: 'idle' })} data-testid="laser-cancel">
              {t(state.kind === 'sent' ? 'laser.close' : 'laser.cancel')}
            </button>
            {state.kind !== 'sent' && (
              <button type="submit" className="primary" disabled={!ready || !filled || state.kind === 'sending'} data-testid="laser-go">
                {state.kind === 'sending' ? t('laser.sending') : t('laser.go')}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
