// The waffle editor's components, loaded only when a waffle design opens (milestone 49):
// box designs download neither the kernel nor this code.
import { lazy, Suspense } from 'react';
import { preloadable } from '../../ui/preloadable';

const View = lazy(() => import('./SculptView3D').then((m) => ({ default: m.SculptView3D })));
const Rail = lazy(() => import('./SculptRail').then((m) => ({ default: m.SculptRail })));
// (Workshop's boards use it too: App fetches it once the editor is up, so it is there offline and across a release)
const Sketch = preloadable(() => import('./SketchView2D').then((m) => m.SketchView2D));
export const preloadSketchView = Sketch.preload;
const Card = lazy(() => import('./SculptCard').then((m) => ({ default: m.SculptCard })));
const Outliner = lazy(() => import('./ShapesOutliner').then((m) => ({ default: m.ShapesOutliner })));
const StatsBar = lazy(() => import('./SolidStatsBar').then((m) => ({ default: m.SolidStatsBar })));
const MissionCard = lazy(() => import('./ShapesMissionCard').then((m) => ({ default: m.ShapesMissionCard })));

export const LazySculptView = () => (
  <Suspense fallback={null}>
    <View />
  </Suspense>
);
export const LazySculptRail = () => (
  <Suspense fallback={null}>
    <Rail />
  </Suspense>
);
export const LazySculptCard = () => (
  <Suspense fallback={null}>
    <Card />
  </Suspense>
);
export const LazySketchView = () => (
  <Suspense fallback={null}>
    <Sketch />
  </Suspense>
);
export const LazyShapesOutliner = () => (
  <Suspense fallback={null}>
    <Outliner />
  </Suspense>
);
export const LazySolidStatsBar = () => (
  <Suspense fallback={null}>
    <StatsBar />
  </Suspense>
);
export const LazyShapesMissionCard = () => (
  <Suspense fallback={null}>
    <MissionCard />
  </Suspense>
);
