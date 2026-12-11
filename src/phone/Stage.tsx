// The phone's stage (PHONE_SENTENCE_PLAN.md §2.5, milestones PS3 and PS9): the 3D design on top the whole time. One
// finger turns it, two zoom, a double tap goes back to the usual view. While a sheet is about some boards they are
// lit and the rest faded (the word's `affects`); while a size is being changed its arrow is drawn across the box.
// Chips at the corner: *Look around*, *From above*, *Watch it go together*, *See through* (on by itself in *Inside*
// and *Decorate*, where what is inside matters). Without WebGL the flat picture is shown.
//
// One stage for both screens, the app's own (View3D): the sentence's is a preview (nothing picked), the wizard's is
// Guided's (a tap picks a space or a side, the grips slide dividers) without its drag handles, too busy on a
// phone: the size rows below resize, and the open size's one arrow shows which. The cut plan is never shown
// here: a phone sees the sheet as a picture in *Check & send* (the stage has no room for the plan's tools).
import { Component, lazy, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useStore, useT } from '../store/store';
import type { Design, V3 } from '../model/types';
import { shownBox } from '../views/pose';
import { View3D } from '../views/View3D';
import { designPicture } from '../views/picture';
import { partRoles } from '../model/names';
import { StageLit, StageSeeThrough } from '../easy/features';
import { SeeThroughButton } from '../ui/SeeThroughButton';
import { requestCamera } from '../tour/stage';
import { GuidedLayer } from '../guided/GuidedLayer';
import { aboveCamera, guidedCamera } from '../guided/camera';
import { playAssembly } from '../easy/assemble';
import { boxSize } from '../model/boxSize';
import { mainTray } from '../templates/structures/box';
import { Icon } from '../ui/icons';
import { SizeArrow } from './SizeArrow';
import { usePhone } from './state';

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

/**
 * The phone's opening view: from in front, `up` degrees above, as close as the thing *as the stage shows it* (a lid
 * that lifts off lies beside its tray) fits a stage of this shape (`aspect`, width over height), with a little room
 * (`fill` of the view) for the chips at its corners.
 */
export function phoneCamera(d: Design, aspect = 1.7, shut: Record<string, boolean> = {}, up = 34, fill = 0.8): [V3, V3] {
  const box = shownBox(d, shut);
  if (box.isEmpty()) return guidedCamera(d, up, 1.02);
  const c = box.getCenter(new THREE.Vector3());
  const a = (up * Math.PI) / 180;
  const back = new THREE.Vector3(0, Math.sin(a), Math.cos(a)); // towards the camera
  const right = new THREE.Vector3(1, 0, 0);
  const upv = new THREE.Vector3().crossVectors(back, right); // the screen's up
  const tanV = Math.tan((45 * Math.PI) / 360) * fill;
  const tanH = tanV * aspect;
  let dist = 0;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const q = new THREE.Vector3(x, y, z).sub(c);
        const toward = q.dot(back);
        dist = Math.max(dist, toward + Math.abs(q.dot(right)) / tanH, toward + Math.abs(q.dot(upv)) / tanV);
      }
  dist = Math.max(dist, 120);
  return [[c.x + back.x * dist, c.y + back.y * dist, c.z + back.z * dist], [c.x, c.y, c.z]];
}

function FlatPicture({ d }: { d: Design }) {
  const src = useMemo(() => designPicture(d, 360, 260), [d]);
  return src ? <img className="ph-flat" src={src} alt="" /> : null;
}

let gl: boolean | null = null;
/** Whether this browser draws WebGL (asked once). */
function hasWebGL(): boolean {
  if (gl === null) {
    try {
      const c = document.createElement('canvas');
      gl = !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      gl = false;
    }
  }
  return gl;
}

/** The flat picture where the 3D view fails to start. */
class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A key that changes when the thing is replaced or changes size: the stage frames it again. */
function frameKey(d: Design): string {
  const tray = mainTray(d);
  const b = tray ? boxSize(d, tray, 'outside') : null;
  return `${d.id}:${d.order.length}:${b ? `${Math.round(b.w)}x${Math.round(b.d)}x${Math.round(b.h)}` : ''}`;
}

/** The stage's shape now (width over height), or a phone's usual one. */
function stageAspect(): number {
  const r = document.querySelector('[data-testid=ph-stage]')?.getBoundingClientRect();
  return r && r.height > 40 ? r.width / r.height : 1.7;
}

const home = () => {
  const st = useStore.getState();
  requestCamera(...phoneCamera(st.design, stageAspect(), st.lidShut));
};

export function Stage(props: { live?: boolean; affects: string[]; children?: ReactNode; label?: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const lit = useMemo(() => litBoards(d, props.affects), [d, props.affects]);
  const view = useStore((s) => s.view);
  const solo = useStore((s) => (s.soloPanel && s.design.panels[s.soloPanel] ? s.soloPanel : null));
  const key = useStore((s) => frameKey(s.design));
  const playing = useStore((s) => s.assemble !== null);
  // see-through by itself where what is inside matters (*Inside*, *Decorate*); elsewhere the toggle on the stage
  const through = usePhone((s) => !!props.live && (s.step === 'inside' || s.step === 'decorate'));
  const shutKey = useStore((s) => JSON.stringify(s.lidShut));
  // the cut plan is not drawn on a phone's stage: back to 3D (a face-on view of one board stays, Decorate's)
  useEffect(() => {
    if (view === '2d' || (view === 'solo' && !props.live)) useStore.getState().setView('3d');
  }, [view, props.live]);
  // the opening view, framed again when the thing changes size or is replaced
  // (again a few frames on: a stage that has just come restores the camera the last one had, two frames after it starts)
  useEffect(() => {
    if (useStore.getState().view !== '3d') return;
    home();
    let n = 0, raf = 0;
    const again = () => {
      if (++n < 4) raf = requestAnimationFrame(again);
      else home();
    };
    raf = requestAnimationFrame(again);
    return () => cancelAnimationFrame(raf);
  }, [key, shutKey, props.live]);
  // a double tap goes back to the opening view
  const last = useRef(0);
  const tap = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const now = performance.now();
    if (now - last.current < 320) home();
    last.current = now;
  };
  const flat = <FlatPicture d={d} />;
  const solid = props.live && view === 'solo' && solo ? solo : null;
  return (
    <div className={`ph-stage${props.live ? ' live' : ''}`} role="img" aria-label={props.label ?? t('sen.picture')} data-testid="ph-stage" onPointerUp={tap}>
      <StageLit.Provider value={lit}>
        <StageSeeThrough.Provider value={through}>
        {solid ? (
          <div className="ph-plan">
            <Suspense fallback={<div className="loading" aria-busy="true" />}>
              <Plan2D key={solid} soloPanel={solid} />
            </Suspense>
          </div>
        ) : !hasWebGL() ? (
          flat
        ) : (
          <Fallback fallback={flat}>
            {props.live ? (
              <View3D
                layer={
                  <>
                    <GuidedLayer arrows={false} grips={false} />
                    <SizeArrow />
                  </>
                }
              />
            ) : (
              <View3D preview layer={<SizeArrow />} />
            )}
          </Fallback>
        )}
        </StageSeeThrough.Provider>
      </StageLit.Provider>
      {!solid && hasWebGL() && (
        <div className="ph-stage-tools" role="group" aria-label={t('g.view.label')}>
          <button type="button" aria-label={t('g.view.around')} title={t('g.view.around')} onClick={home} data-testid="ph-view-around">
            <Icon name="persp" />
          </button>
          <button type="button" aria-label={t('g.view.above')} title={t('g.view.above')} onClick={() => requestCamera(...aboveCamera(useStore.getState().design))} data-testid="ph-view-above">
            <Icon name="above" />
          </button>
          <button
            type="button"
            aria-label={t('g.send.watch')}
            title={t('g.send.watch')}
            aria-pressed={playing}
            onClick={() => {
              const st = useStore.getState();
              st.set({ foldT: 1 });
              home();
              requestAnimationFrame(() => playAssembly());
            }}
            data-testid="ph-view-play"
          >
            <Icon name="play" />
          </button>
          {!through && <SeeThroughButton testId="ph-view-through" />}
        </div>
      )}
      {props.children}
    </div>
  );
}
