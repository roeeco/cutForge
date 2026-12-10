// The phone's stage (PHONE_SENTENCE_PLAN.md §2.5, milestone PS3): the 3D design on top the whole time. One finger
// turns it, two zoom, a double tap goes back to the usual view. While a sheet is about some boards they are lit and
// the rest faded (the word's `affects`). Without WebGL the flat picture is shown, as on the welcome screen.
//
// Two stages: the sentence's (`preview`, the light read-only view) and the wizard's (`live`, Guided's own stage, where
// a tap picks a space or a side, the arrows resize and the grips slide dividers). Both light the same boards.
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { Preview3D } from '../views/Preview3D';
import { View3D } from '../views/View3D';
import { designPicture } from '../views/picture';
import { partRoles } from '../model/names';
import { StageLit } from '../easy/features';
import { requestCamera } from '../tour/stage';
import { GuidedLayer } from '../guided/GuidedLayer';
import { ViewButtons } from '../guided/ViewButtons';
import { guidedCamera } from '../guided/camera';
import { boxSize } from '../model/boxSize';
import { mainTray } from '../templates/structures/box';
import { Icon } from '../ui/icons';

const Plan2D = lazy(() => import('../views/Plan2D').then((m) => ({ default: m.Plan2D })));

/** A word's roles (`affects`) to the boards' roles on the built design. */
const ROLE: Record<string, string[]> = { base: ['base'], walls: ['body'], dividers: ['divider'], lid: ['lid', 'tuck'] };

/** The boards with these roles (`affects`), or null for none (nothing lit). */
export function litBoards(d: Design, affects: string[]): ReadonlySet<string> | null {
  if (!affects.length) return null;
  const want = new Set(affects.flatMap((a) => ROLE[a] ?? [a]));
  const roles = partRoles(d);
  const out = new Set<string>();
  for (const id of d.order) if (want.has(roles.get(id) ?? '')) out.add(id);
  return out.size ? out : null;
}

function FlatPicture({ d }: { d: Design }) {
  const src = useMemo(() => designPicture(d, 360, 260), [d]);
  return src ? <img className="ph-flat" src={src} alt="" /> : null;
}

/** A key that changes when the thing is replaced or changes size: the live stage frames it again. */
function frameKey(d: Design): string {
  const tray = mainTray(d);
  const b = tray ? boxSize(d, tray, 'outside') : null;
  return `${d.id}:${b ? `${Math.round(b.w)}x${Math.round(b.d)}x${Math.round(b.h)}` : d.order.length}`;
}

export function Stage(props: { live?: boolean; affects: string[]; children?: ReactNode; label?: string }) {
  const t = useT();
  const live = useStore((s) => s.design);
  // the sentence's stage draws the design a moment after a change, so a word's sheet stays quick
  const d = useDeferredValue(live);
  const lit = useMemo(() => litBoards(d, props.affects), [d, props.affects]);
  const [home, setHome] = useState(0);
  const view = useStore((s) => s.view);
  const solo = useStore((s) => (s.soloPanel && s.design.panels[s.soloPanel] ? s.soloPanel : null));
  const key = useStore((s) => frameKey(s.design));
  // the live stage's opening view, re-framed when the thing changes size (as Guided's)
  useEffect(() => {
    if (!props.live || view !== '3d') return;
    requestCamera(...guidedCamera(useStore.getState().design));
  }, [props.live, key, view]);
  return (
    <div className={`ph-stage${props.live ? ' live' : ''}`} role="img" aria-label={props.label ?? t('sen.picture')} data-testid="ph-stage">
      <StageLit.Provider value={lit}>
        {props.live ? (
          view === 'solo' && solo ? (
            <div className="ph-plan">
              <Suspense fallback={<div className="loading" aria-busy="true" />}>
                <Plan2D key={solo} soloPanel={solo} />
              </Suspense>
            </div>
          ) : view === '2d' ? (
            <div className="ph-plan">
              <Suspense fallback={<div className="loading" aria-busy="true" />}>
                <Plan2D />
              </Suspense>
            </div>
          ) : (
            <View3D layer={<GuidedLayer />} />
          )
        ) : (
          <Preview3D design={d} zoom dpr={1.5} home={home} fallback={<FlatPicture d={d} />} />
        )}
      </StageLit.Provider>
      {props.live ? (
        view === '3d' && <ViewButtons />
      ) : (
        <div className="ph-stage-tools">
          <button type="button" aria-label={t('ph.stage.reset')} title={t('ph.stage.reset')} onClick={() => setHome((h) => h + 1)} data-testid="ph-stage-reset">
            <Icon name="persp" />
          </button>
        </div>
      )}
      {props.children}
    </div>
  );
}
