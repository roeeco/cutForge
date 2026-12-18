import { usePreview } from '../io/images';
import type { Mechanism } from './mechanisms';
import { sampleKind } from './sample';
import type { Art } from './model';

export function BookIcon({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5.5C9 3.2 5.4 3.1 2.5 4.5v14.6c3-1.6 6.3-1.5 9.5.8 3.2-2.3 6.5-2.4 9.5-.8V4.5C18.6 3.1 15 3.2 12 5.5Zm0 0v14.4" />
  </svg>;
}

export function MechanismIcon({ kind, size = 23 }: { kind: Mechanism['kind'] | 'orbit'; size?: number }) {
  const paths = {
    step: 'M3 18h6v-5h6V8h6M3 14h4v-4h6V5h8',
    vfold: 'M3 18 12 5l9 13-9-3-9 3Zm9-13v10',
    orbit: 'M20 12c0 3-3.6 5-8 5s-8-2-8-5 3.6-5 8-5 8 2 8 5Zm-3-3 3 3 1-4M10 20c-2.2-1.5-2.4-5.6-1-9.9 1.5-4.3 4.2-7.3 6.4-6.5',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]} /></svg>;
}

export function useArtworkMissing(art?: Art) {
  return usePreview(art && !sampleKind(art.id) ? art.id : undefined) === 'missing';
}
