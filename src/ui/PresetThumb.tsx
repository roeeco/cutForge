import { useRef } from 'react';
import { hasCutPlan, useCutPlan } from '../views/presetArt';

/**
 * Renders a preset preview image at rest and cross-fades to its pre-baked
 * all-green vector cut plan on desktop hover (when available).
 */
export function PresetThumb(props: {
  src: string | null;
  matId?: string;
  cutPlanKey?: string | null;
  width?: number;
  height?: number;
}) {
  const at = useRef<HTMLSpanElement>(null);
  const plan = useCutPlan(props.matId, props.cutPlanKey, at);
  if (!props.src && !hasCutPlan(props.matId, props.cutPlanKey)) return null;
  return (
    <span ref={at} className={`preset-thumb${plan ? ' has-plan' : ''}`}>
      {props.src && (
        <img
          src={props.src}
          alt=""
          width={props.width}
          height={props.height}
          loading="lazy"
          decoding="async"
          className="preset-img"
        />
      )}
      {plan && (
        <svg className="preset-plan" viewBox={plan.vb} aria-hidden="true">
          {plan.f && <path d={plan.f} fill="#e6f4ef" fillOpacity="0.95" stroke="none" />}
          {plan.e && <path d={plan.e} fill="none" stroke="#0d4a46" strokeWidth="1.1" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
          {plan.s && <path d={plan.s} fill="none" stroke="#28a99e" strokeWidth="1.2" strokeDasharray="3.2 2.4" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
          {plan.ci && <path d={plan.ci} fill="none" stroke="#2f7d4f" strokeWidth="0.65" strokeOpacity="0.72" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
          {plan.co && <path d={plan.co} fill="none" stroke="#15706b" strokeWidth="1.45" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      )}
    </span>
  );
}
