// The automata mode (#/automata): moving mechanical toys on a laser-cut pegboard. The workspace is plain DOM code
// (ui.js) over its own engine (engine.js); this puts it in the app, in the app's language and with its logo, and opens
// the app's own sketcher over it for a part of one's own.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore, useT } from '../store/store';
import { downloadText } from '../ui/download';
import { AppDialog } from '../ui/AppDialog';
import { Logo } from '../ui/icons';
import { SketchTopBar } from '../ui/SketchTopBar';
import { LazySketchView, preloadSketchView } from '../sculpt/ui/lazy';
import { drawnFrom, sketchOf } from './drawn';
import { createEngine } from './engine';
import { mountAutomata } from './ui';
import { listAutomata, session, storeAutomaton } from './recent';
import { words } from './words';
import './automata.css';

export function AutomataApp() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const drawing = useStore((s) => !!s.sketch?.own);
  const root = useRef<HTMLDivElement>(null);
  const [brand, setBrand] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    // (set by App too, but only after this: the workspace is measured as it opens)
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    const tx = words(lang);
    const leave = mountAutomata(el, createEngine(tx), {
      tx,
      kept: session.kept,
      onLang: () => useStore.getState().setLang(lang === 'he' ? 'en' : 'he'),
      onDraw: (part, r, done) => useStore.getState().openOwnSketch(part && sketchOf(part.sk, part.scale), r, (sk) => done(drawnFrom(sk))),
      download: downloadText,
      recent: { list: listAutomata, put: storeAutomaton },
    });
    el.querySelector('#lang')!.textContent = t('lang.toggle');
    const home = el.querySelector<HTMLElement>('#brand')!;
    home.onclick = () => useStore.setState({ needsMaterial: true }); // to the welcome screen, as the logo does elsewhere
    setBrand(home);
    return () => void (session.kept = leave());
  }, [lang]);
  // the sketcher is fetched ahead, so the first drawing opens at once; one still open when the mode is left goes with it
  useEffect(() => {
    preloadSketchView().catch(() => {});
    return () => {
      if (useStore.getState().sketch?.own) useStore.getState().cancelSketch();
    };
  }, []);
  return (
    <>
      <div className="automata" ref={root} inert={drawing || undefined} data-testid="automata-app" />
      {brand && createPortal(<><Logo /><span>{t('app.name')}</span></>, brand)}
      {drawing && (
        <div className="au-sketch" data-testid="automata-sketch">
          <header className="au-sketch-bar">
            <SketchTopBar />
          </header>
          <main className="viewport">
            <LazySketchView />
          </main>
        </div>
      )}
      <AppDialog lang={lang} />
    </>
  );
}
