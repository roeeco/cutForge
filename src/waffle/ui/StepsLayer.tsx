// The assembly steps view on the stage (WAFFLE_MODE.md §6.7): parts appear
// step by step; a B slice is shown above the sculpture with a down arrow,
// then dropped into place in a short animation. View only.
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore, useT } from '../../store/store';
import type { WaffleModel } from '../derive';
import type { CutPart } from '../finish';
import { slicePoint } from '../derive';
import { waffleParts } from '../pieces';
import { assemblySteps, stepLine, type Step } from '../steps';
import { PlateView, Slab } from './WaffleLayer';
import { Icon } from '../../ui/icons';

const DROP_MS = 900;

export function StepsLayer({ model, parts }: { model: WaffleModel; parts: CutPart[] }) {
  const d = useStore((s) => s.design);
  const step = useStore((s) => s.steps) ?? 0;
  const steps = assemblySteps(model, waffleParts(d));
  const { invalidate } = useThree();
  const [lift, setLift] = useState(0);
  const t0 = useRef(0);
  const cur = steps[Math.min(step, steps.length - 1)];
  const rise = model.y1 - model.y0 + 40;
  // the slice that moves into place this step: B coming down, or A coming up from below
  const moving = (cur?.kind === 'b' && !cur.stand) || (cur?.kind === 'a' && !!cur.up);
  const sign = cur?.kind === 'a' ? -1 : 1;
  useEffect(() => {
    t0.current = performance.now();
    setLift(moving ? rise : 0);
    invalidate();
  }, [step]);
  useFrame(() => {
    if (!moving) return;
    // shown above first, then dropped
    const e = performance.now() - t0.current - 500;
    const k = Math.max(0, Math.min(1, e / DROP_MS));
    const v = rise * (1 - k * k);
    if (Math.abs(v - lift) > 0.01) setLift(v);
    if (k < 1) invalidate();
  });
  const shown = (_s: Step, i: number) => step - i >= 0;
  const of = (s: Step, p: CutPart) => (s.kind === p.fam || (s.kind === 'glue' && s.fam === p.fam)) && 'sliceId' in s && s.sliceId === p.sliceId;
  const placed = steps.filter((s, i) => shown(s, i));
  const slabs = parts.filter((p) => placed.some((s) => of(s, p)));
  const curSl = moving && cur && 'sliceId' in cur ? model.slices.find((x) => x.fam === (cur.kind === 'a' ? 'a' : 'b') && x.id === cur.sliceId) : undefined;
  const arrowAt = curSl
    ? (slicePoint(curSl.frame, { x: 0, y: (sign > 0 ? model.y1 + 18 : model.y0 - 18) - curSl.frame.o[1] }).map((v, i) => (i === 1 ? v + sign * lift : v)) as [number, number, number])
    : null;
  return (
    <>
      {steps[0]?.kind === 'plate' && <PlateView arrow={false} />}
      {slabs.map((p) => (
        <Slab key={p.key} p={p} t={model.t} selected={!!cur && of(cur, p)} dim={false} offset={moving && cur && cur.kind === p.fam && of(cur, p) ? sign * lift : 0} />
      ))}
      {arrowAt && lift > 0.5 && (
        <mesh position={arrowAt} rotation={[sign > 0 ? Math.PI : 0, 0, 0]} raycast={() => null}>
          <coneGeometry args={[6, 14, 16]} />
          <meshBasicMaterial color="#1fb8ac" />
        </mesh>
      )}
    </>
  );
}

/** The step slider: ‹ Step n of N › and the step's line. */
export function StepsBar() {
  const t = useT();
  const d = useStore((s) => s.design);
  const step = useStore((s) => s.steps);
  if (step === null || d.kind !== 'waffle') return null;
  const f = waffleParts(d);
  const k = useStore.getState().sculpt.ready ? f : null;
  if (!k) return null;
  // the model is the one the parts came from
  const steps = assemblySteps(modelFor(d), f);
  if (!steps.length) return null;
  const n = Math.min(step, steps.length - 1);
  const s = steps[n];
  const line = stepLine(s, !!f.plate, t as never);
  const go = (i: number) => useStore.setState({ steps: Math.max(0, Math.min(steps.length - 1, i)) });
  return (
    <div className="steps-bar" role="group" aria-label={t('steps.open')} data-testid="steps-bar" dir="auto">
      <button className="ghost icon-btn flip" onClick={() => go(n - 1)} disabled={n === 0} aria-label={t('steps.prev')} title={t('steps.prev')} data-testid="steps-prev">
        <Icon name="chevRight" />
      </button>
      <span data-testid="steps-count">{t('steps.of', { n: n + 1, total: steps.length })}</span>
      <strong data-testid="steps-line">{line}</strong>
      <button className="ghost icon-btn" onClick={() => go(n + 1)} disabled={n >= steps.length - 1} aria-label={t('steps.next')} title={t('steps.next')} data-testid="steps-next">
        <Icon name="chevRight" />
      </button>
      <button onClick={() => useStore.setState({ steps: null })} data-testid="steps-close">
        {t('steps.close')}
      </button>
    </div>
  );
}

import { modelOf } from './model';
const modelFor = (d: Parameters<typeof modelOf>[0]) => modelOf(d)!;
