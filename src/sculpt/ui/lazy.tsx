// The waffle editor's components, loaded only when a waffle design opens (milestone 49):
// box designs download neither the kernel nor this code.
import { lazy, Suspense } from 'react';

const View = lazy(() => import('./SculptView3D').then((m) => ({ default: m.SculptView3D })));
const Rail = lazy(() => import('./SculptRail').then((m) => ({ default: m.SculptRail })));
const ShapesSidebar = lazy(() => import('./ShapesSidebar').then((m) => ({ default: m.ShapesSidebar })));
const Sketch = lazy(() => import('./SketchView2D').then((m) => ({ default: m.SketchView2D })));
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
export const LazyShapesSidebar = () => (
  <Suspense fallback={null}>
    <ShapesSidebar />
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
