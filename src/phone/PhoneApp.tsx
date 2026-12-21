// The phone mode (PHONE_SENTENCE_PLAN.md, milestones PS1–PS8): the sentence on a phone and *Make it yours*. A front
// end of its own over the same engine and the same store: the start (material and gallery), the sentence (stage,
// pills, sheets) and the wizard. Loaded as its own chunk, like Guided's; it never loads the editor's tools, the shape
// kernel or its WebAssembly. It works at Guided's level (its guarded changes), and the level the student had is put
// back when they leave for the full app.
import { lazy, Suspense, useEffect } from 'react';
import { useStore } from '../store/store';
import { ModeOverride } from '../easy/features';
import { offeredLevel, setMode } from '../easy/mode';
import type { Mode } from '../easy/features';
import { usePhone } from './state';
import { PhoneStart } from './PhoneStart';
import { PhoneSentence } from './PhoneSentence';
import { Wizard } from './Wizard';
import { PhoneSheets } from './sheets/PhoneSheets';
import { enterGuided, followSizesNow } from './actions';
import './phone.css';

const ExportDialog = lazy(() => import('../ui/ExportDialog').then((m) => ({ default: m.ExportDialog })));

const PREV = 'cutforge.phonePrevMode';

export function PhoneApp() {
  const lang = useStore((s) => s.lang);
  const screen = usePhone((s) => s.screen);
  const exportOpen = useStore((s) => s.exportOpen);
  useEffect(() => {
    // a design open already (kept in this browser): its sentence; else the gallery
    const st = useStore.getState();
    const has = st.design.order.length > 0;
    usePhone.getState().set({ screen: has ? 'sentence' : 'start', sheet: null, notes: [], flash: [], refused: null });
    const prev = st.viewPrefs.mode ?? 'workshop';
    if (prev !== 'guided') {
      try {
        sessionStorage.setItem(PREV, prev);
      } catch {
        /* private mode: Guided stays */
      }
    }
    if (has) enterGuided();
    else useStore.setState({ needsMaterial: false });
    // the size words follow the box when Guided changes its size by hand
    const unsub = useStore.subscribe((s, p) => {
      if (s.design !== p.design) followSizesNow(p.design);
    });
    return () => {
      unsub();
      // back to the level the student had (leaving for the full app)
      let was: string | null = null;
      try {
        was = sessionStorage.getItem(PREV);
        sessionStorage.removeItem(PREV);
      } catch {
        was = null;
      }
      // the phone works at Guided's level; the full app opens at a level it offers (Workshop while the others are hidden)
      setMode(offeredLevel(was as Mode | null));
    };
  }, []);
  return (
    <ModeOverride.Provider value="guided">
      <div className="ph" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang} data-testid="phone">
        {screen === 'start' ? <PhoneStart /> : screen === 'wizard' ? <Wizard /> : <PhoneSentence />}
        <PhoneSheets />
        {exportOpen && (
          <Suspense fallback={null}>
            <ExportDialog />
          </Suspense>
        )}
      </div>
    </ModeOverride.Provider>
  );
}
