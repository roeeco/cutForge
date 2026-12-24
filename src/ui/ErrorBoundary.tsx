// The editor's safety net (BUGFIX_PLAN B4): a design that makes the stage or
// the inspector throw shows a recovery card instead of a blank app. Undo goes
// back one step; "Reload the last good version" restores the last design that
// was drawn and saved. The boundary clears itself as soon as the design changes.
// A part of the app that could not be fetched (a tab open across a release) is not the design's fault: its card
// saves the design and loads the page again.
import { Component, useState, type ReactNode } from 'react';
import { designToSave, useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { lastGoodDesign, markBad } from '../store/goodDesign';
import { saveLocal } from '../store/persist';
import { isLoadFailure } from './loadFailure';

type Props = { children: ReactNode };
type State = { failed: Design | null; /** A part of the app did not load: the design is fine. */ load: boolean };

export class EditorBoundary extends Component<Props, State> {
  state: State = { failed: null, load: false };
  private unsub = () => {};
  static getDerivedStateFromError(e: unknown): Partial<State> {
    return { failed: useStore.getState().design, load: isLoadFailure(e) };
  }
  componentDidMount() {
    // the design changed (undo, reload, a new design): try drawing again
    this.unsub = useStore.subscribe((s) => {
      if (this.state.failed && s.design !== this.state.failed) this.setState({ failed: null });
    });
  }
  componentWillUnmount() {
    this.unsub();
  }
  componentDidCatch(e: unknown) {
    if (isLoadFailure(e)) return console.error('CutForge: a part of the app did not load', e);
    markBad(useStore.getState().design);
    console.error('CutForge: the editor could not draw this design', e);
  }
  render() {
    return this.state.failed ? this.state.load ? <LoadAgain /> : <Recovery /> : this.props.children;
  }
}

/** A part of the app did not load: save the design, then load the page again. */
function LoadAgain() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    const s = useStore.getState();
    // (a design another tab changed waits for the student's choice, as in autosave)
    if (!s.otherTab) await saveLocal(designToSave(s)).catch(() => {});
    location.reload();
  };
  return (
    <div className="crash card" role="alert" data-testid="crash-load">
      <h2>{t('crash.load.title')}</h2>
      <p>{t('crash.load.body')}</p>
      <div className="crash-actions">
        <button className="primary" disabled={busy} onClick={() => void again()} data-testid="crash-load-again">
          {t('crash.load.again')}
        </button>
      </div>
    </div>
  );
}

function Recovery() {
  const t = useT();
  const canUndo = useStore((s) => s.past.length > 0);
  const good = lastGoodDesign();
  return (
    <div className="crash card" role="alert" data-testid="crash">
      <h2>{t('crash.title')}</h2>
      <p>{t('crash.body')}</p>
      <div className="crash-actions">
        <button className="primary" disabled={!canUndo} onClick={() => useStore.getState().undo()} data-testid="crash-undo">
          {t('crash.undo')}
        </button>
        <button disabled={!good} onClick={() => good && useStore.getState().replaceDesign(structuredClone(good), false)} data-testid="crash-reload">
          {t('crash.reload')}
        </button>
      </div>
    </div>
  );
}
