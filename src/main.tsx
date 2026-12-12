import { StrictMode } from 'react';
import { profileById } from './model/boards';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { MobileNotice } from './ui/MobileNotice';
import './styles.css';
import { useStore } from './store/store';
import * as ops from './model/ops';
import * as gears from './model/gears';
import { validate } from './model/validate';
import { defaults, generate, templateById } from './templates/registry';
import { loadBundledFonts, onFontsChange } from './text/fonts';

// Fonts load in the background; when they arrive, panels with text are
// re-derived (new objects, same content, no history entry).
onFontsChange(() => {
  const s = useStore.getState();
  const panels = { ...s.design.panels };
  for (const [id, p] of Object.entries(panels)) if (p.details.some((x) => x.shape === 'text')) panels[id] = { ...p };
  useStore.setState({ design: { ...s.design, panels } });
});
void loadBundledFonts();

// Test hook for automated interaction tests (dev server or ?test in the URL).
// `ops` gives scripted tests the model operations (dev only, so production stays lean).
// `issues` gives the export check's message keys for the design as it is.
if (import.meta.env.DEV || location.search.includes('test'))
  (window as unknown as { __cutforge: unknown }).__cutforge = {
    store: useStore,
    ops: import.meta.env.DEV ? ops : undefined,
    // M4: gears on a support, for scripted tests (dev only)
    gears: import.meta.env.DEV ? gears : undefined,
    issues: () => validate(useStore.getState().design).map((i) => i.key),
    // the shape kernel (milestone 120): loaded on demand, so tests can wait for it
    kernel: () => import('./sculpt/kernel').then((m) => m.kernel()),
    // the design's export as SVG (milestone 126's spec counts its pieces)
    svg: () => Promise.all([import('./export/prepare'), import('./export/svg')]).then(([p, s]) => s.sheetsToSvg(p.prepareExport(useStore.getState().design).sheets)),
    // a preset the welcome screen no longer lists (the organiser, milestone 98), started as the old card did
    startTemplate: (id: string, matId: string) => {
      const t = templateById(id), m = profileById(matId);
      if (t && m) useStore.getState().replaceDesign(generate(t, m, defaults(t)), false);
    },
  };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {/* phones are not supported yet: said once a visit, over every route */}
    <MobileNotice />
  </StrictMode>,
);
