import { openFromLibrary } from './ui/Library';
import { saveLocal } from './store/persist';
import { lazy, Suspense, useEffect, useState } from 'react';
import { preloadable } from './ui/preloadable';
import { designToSave, useStore, useT } from './store/store';
import { useAutosave, useKeyboard } from './store/hooks';
import { StepAddBar } from './ui/StepAddBar';
import { TopBar } from './ui/TopBar';
import { DielineMark, useOptimisedView } from './ui/Optimise';
import { Toolbar } from './ui/Toolbar';
import { Inspector } from './ui/Inspector';
import { PartsNav } from './ui/PartsNav';
import { StartScreen } from './ui/StartScreen';
import { MaterialDrawer } from './ui/MaterialDrawer';
import { TourNudge } from './tour/TourNudge';
import { GrowTourStart, TourOverlay } from './tour/TourOverlay';
import { Gate } from './easy/Gate';
import { MissionPanel } from './easy/InsideUI';
import { MISSIONS_OFFERED } from './easy/offered';
import { joinClassFromLink } from './easy/mode';
import { shown, useFeature, useMode } from './easy/features';
import { View3D } from './views/View3D';
import { LazySculptView, LazyShapesMissionCard, LazyShapesOutliner, LazySketchView, LazySolidStatsBar, preloadSketchView } from './sculpt/ui/lazy';
import { isSculpture, shapeViewHosts } from './sculpt/ops';
import { isShapesMissionId } from './sculpt/missionDefs';
import { loadShapes, registerOutcomeLoader } from './sculpt/load';
import { wantsPhone } from './phone/route';

// Fold it and Build from boards (milestones 126, 127): their code loads with the shape kernel
registerOutcomeLoader(() => import('./make/register'));
// Slice it (SHAPES_STUDIO_PLAN.md W0): the waffle's pieces and stage-2 editor, likewise
registerOutcomeLoader(() => import('./waffle/load').then((m) => m.loadWaffle()));

// Loaded when first used (code splitting, 20 November): the cut plan and face-on view with the 2D editing, the
// download dialog with the export and print code, the teacher's view, and the sentence's development page.
const Plan2D = preloadable(() => import('./views/Plan2D').then((m) => m.Plan2D));
// milestone 113: the Net view (the cut plan's nets with a folded preview)
const OptimisedPlan = preloadable(() => import('./views/OptimisedPlan').then((m) => m.OptimisedPlan));
const OptimiseDialog = preloadable(() => import('./ui/OptimiseDialog').then((m) => m.OptimiseDialog));
const NetView = preloadable(() => import('./views/NetView').then((m) => m.NetView));
const ExportDialog = preloadable(() => import('./ui/ExportDialog').then((m) => m.ExportDialog));
const TeacherApp = lazy(() => import('./teacher/TeacherApp').then((m) => ({ default: m.TeacherApp })));
// Guided's shell (milestone 105): its own chunk
const GuidedApp = preloadable(() => import('./guided/GuidedApp').then((m) => m.GuidedApp));
// the phone mode (PHONE_SENTENCE_PLAN.md): its own chunk, at #/phone and on a phone
const PhoneApp = preloadable(() => import('./phone/PhoneApp').then((m) => m.PhoneApp));
const PopupApp = preloadable(() => import('./popup/PopupApp').then((m) => m.PopupApp));
const AutomataApp = preloadable(() => import('./automata/AutomataApp').then((m) => m.AutomataApp));
const SentenceDev = lazy(() => import('./sentence/SentenceDev').then((m) => ({ default: m.SentenceDev })));
const IllustrateDev = lazy(() => import('./dev/IllustrateDev').then((m) => ({ default: m.IllustrateDev })));
const PresetsDev = lazy(() => import('./dev/PresetsDev').then((m) => ({ default: m.PresetsDev })));
const PresetShots = lazy(() => import('./dev/PresetShots').then((m) => ({ default: m.PresetShots })));
const StandardsDev = lazy(() => import('./dev/StandardsDev').then((m) => ({ default: m.StandardsDev })));
/** What shows while a part loads: the same quiet placeholder as the app's own first load, a spinner if it takes long. */
const Loading = () => <div className="loading" aria-busy="true" />;
import { EditorBoundary } from './ui/ErrorBoundary';
import { AppDialog } from './ui/AppDialog';

export function App() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const lang = useStore((s) => s.lang);
  const view = useStore((s) => s.view);
  const soloPanel = useStore((s) => s.soloPanel);
  const soloExists = useStore((s) => !!(s.soloPanel && s.design.panels[s.soloPanel]));
  useEffect(() => {
    if (view === 'solo' && !soloExists) useStore.getState().closeSolo();
  }, [view, soloExists]);
  const needsMaterial = useStore((s) => s.needsMaterial);
  const exportOpen = useStore((s) => s.exportOpen);
  const optimiseOpen = useStore((s) => s.optimiseOpen);
  const optimisedView = useOptimisedView();
  const drawerOpen = useStore((s) => s.drawerOpen);
  useEffect(() => void joinClassFromLink(), []);
  const [route, setRoute] = useState(() => location.hash);
  // the phone mode left for the full app (*Open the full app*), at the same address
  const [, setRouteTick] = useState(0);
  useEffect(() => {
    const h = () => setRoute(location.hash);
    const r = () => setRouteTick((n) => n + 1);
    window.addEventListener('hashchange', h);
    window.addEventListener('cutforge:route', r);
    return () => {
      window.removeEventListener('hashchange', h);
      window.removeEventListener('cutforge:route', r);
    };
  }, []);
  // (wantsPhone also reads the visit's choice of the full app: the tick above renders again when it is made)
  const phone = wantsPhone(route);
  const teacher = route.startsWith('#/teacher');
  const classLocked = useStore((s) => !!s.viewPrefs.modeLocked);
  const popup = route === '#/popup' && !classLocked;
  const automata = route === '#/automata' && !classLocked;
  // a mode with a design and keys of its own, in place of the editor
  const ownMode = popup || automata;
  const otherTab = useStore((s) => s.otherTab);
  const guided = useMode() === 'guided';
  // milestone 113: the cut plan as nets (never in a level that hides them: a stored choice falls back to the sheets)
  const netsShown = shown(useFeature('plan.nets'));
  const planNets = useStore((s) => s.viewPrefs.planMode === 'nets') && netsShown;
  useAutosave(() => setLoaded(true));
  // a sculpture design loads the shape kernel (milestone 120); box designs never do
  const sculpture = useStore((s) => isSculpture(s.design));
  const shapesMission = useStore((s) => isShapesMissionId(s.design.mission?.id));
  const sketching = useStore((s) => !!s.sketch);
  // a made sculpture's stage 2 is the Workshop's own 3D view of its boards (a waffle's is the shape view's, W0)
  const shapeStage = useStore((s) => shapeViewHosts(s.design, s.sculpt.stage));
  useEffect(() => {
    if (!sculpture || useStore.getState().sculpt.ready) return;
    loadShapes().then(
      () => useStore.getState().setSculpt({ ready: true, failed: false }),
      () => useStore.getState().setSculpt({ failed: true }),
    );
  }, [sculpture]);
  // (a part drawn in the automata mode is drawn in the app's sketcher, with its keys)
  useKeyboard(!ownMode || sketching);
  // the parts loaded when first used are fetched once the editor is up, so they are there offline too
  useEffect(() => {
    // (a phone fetches none of the editor's parts: the phone mode loads what it uses when it uses it)
    if (!loaded || phone || ownMode) return;
    const h = setTimeout(() => {
      // (fetched through the parts themselves, so the first switch to each renders at once, not a blank screen)
      for (const part of [Plan2D, NetView, OptimisedPlan, OptimiseDialog, ExportDialog, GuidedApp]) part.preload().catch(() => {});
      preloadSketchView().catch(() => {});
    }, 0);
    return () => clearTimeout(h);
  }, [loaded, phone, ownMode]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    document.title = t('app.name');
  }, [lang]);
  if (teacher)
    return (
      <Suspense fallback={<Loading />}>
        <TeacherApp />
        <AppDialog lang={lang} />
      </Suspense>
    );
  // the sentence on its own, in development (milestone 97)
  if (import.meta.env.DEV && location.search.includes('sentence'))
    return (
      <Suspense fallback={<Loading />}>
        <SentenceDev />
      </Suspense>
    );
  // the SVG illustration prototype beside today's thumbnails, in development
  if (import.meta.env.DEV && location.search.includes('illustrate'))
    return (
      <Suspense fallback={<Loading />}>
        <IllustrateDev />
      </Suspense>
    );
  // the library's coverage of pacxio's codes (STANDARD_LIBRARY_PLAN.md L2), in development: `?standards`
  if (import.meta.env.DEV && location.search.includes('standards'))
    return (
      <Suspense fallback={<Loading />}>
        <StandardsDev />
      </Suspense>
    );
  // one preset at a time in the welcome screen's 3D look, for its picture (tools/render-presets.mjs): `?presetshots`
  if (import.meta.env.DEV && location.search.includes('presetshots'))
    return (
      <Suspense fallback={<Loading />}>
        <PresetShots />
      </Suspense>
    );
  // the presets' contact sheet (milestone 146), in development: `?presets&mat=<id>`
  if (import.meta.env.DEV && location.search.includes('presets'))
    return (
      <Suspense fallback={<Loading />}>
        <PresetsDev />
      </Suspense>
    );
  if (!loaded) return <div className="loading" aria-busy="true" />;
  if (popup) return <Suspense fallback={<Loading />}><PopupApp /></Suspense>;
  if (automata) return <Suspense fallback={<Loading />}><AutomataApp /></Suspense>;
  if (phone)
    return (
      <div className="app phone-app">
        <Suspense fallback={<Loading />}>
          <PhoneApp />
        </Suspense>
        <AppDialog lang={lang} />
      </div>
    );
  return (
    <div className={guided ? 'app guided' : 'app'}>
      {guided ? (
        <Suspense fallback={<Loading />}>
          <GuidedApp />
        </Suspense>
      ) : (
        <>
      <TopBar />
      {/* behind the welcome screen the editor is inert: not read out or tabbed into (milestone 144) */}
      <div className="main" inert={needsMaterial || undefined}>
        <EditorBoundary>
          <main className="viewport">
            {view === 'sketch' && sketching ? (
              <LazySketchView />
            ) : view === '3d' && sculpture && shapeStage ? (
              <LazySculptView />
            ) : view === '3d' ? (
              <View3D />
            ) : (
              <Suspense fallback={<Loading />}>{view === 'solo' && soloPanel && soloExists ? <Plan2D key={soloPanel} soloPanel={soloPanel} /> : view === '2d' && optimisedView ? <OptimisedPlan /> : view === '2d' && planNets ? <NetView /> : <Plan2D />}</Suspense>
            )}
          </main>
          <Toolbar />
          {sculpture && view !== 'sketch' && view !== '2d' && <LazySolidStatsBar />}
          <StepAddBar />
          <Inspector />
          {/* the stage's bottom corner: a mission's card, and the parts list (Workshop M4) in the views that show the boards */}
          {view === '3d' && <DielineMark />}
          <div className="stage-corner">
            {sculpture && shapesMission && view !== 'sketch' ? <LazyShapesMissionCard /> : MISSIONS_OFFERED && view === '3d' && <MissionPanel />}
            {view === '3d' && sculpture && shapeStage && <LazyShapesOutliner />}
            {(view === '2d' || (view === '3d' && !(sculpture && shapeStage))) && (
              <Gate f="parts.nav">
                <PartsNav />
              </Gate>
            )}
          </div>
        </EditorBoundary>
        {!needsMaterial && (
          // a first-time student who chose Start: one note offering the tour (milestone 43)
          <Gate f="hints">
            <TourNudge />
          </Gate>
        )}
      </div>
        </>
      )}
      {needsMaterial && !guided && <StartScreen />}
      {/* the app's own dialogs (milestone 143) */}
      <AppDialog lang={lang} />
      {otherTab && (
        // milestone 86: two tabs on one design
        <div className="other-tab" role="alert" data-testid="other-tab">
          <span>{t('lib.otherTab')}</span>
          <button
            className="primary"
            onClick={async () => {
              const id = useStore.getState().design.id;
              useStore.setState({ otherTab: false });
              await openFromLibrary(id);
            }}
            data-testid="other-tab-reload"
          >
            {t('lib.reload')}
          </button>
          <button
            onClick={() => {
              useStore.setState({ otherTab: false });
              // save mine now: it becomes the saved version
              useStore.getState().set({ saveState: 'saving' });
              void saveLocal(designToSave(useStore.getState())).then(() => useStore.getState().set({ saveState: 'saved' }));
            }}
            data-testid="other-tab-keep"
          >
            {t('lib.keepMine')}
          </button>
        </div>
      )}
      {drawerOpen && <MaterialDrawer />}
      {optimiseOpen && (
        <Suspense fallback={null}>
          <OptimiseDialog />
        </Suspense>
      )}
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportDialog />
        </Suspense>
      )}
      {/* the first-use tour over everything, while it runs (milestone 43) */}
      <TourOverlay />
      {!guided && <GrowTourStart />}
    </div>
  );
}
