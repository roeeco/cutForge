// Whether the window is at least so wide (a media query kept in step with resizing).
import { useEffect, useState } from 'react';

export function useWide(px: number): boolean {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(`(min-width: ${px}px)`) : null;
  const [w, setW] = useState(q ? q.matches : true);
  useEffect(() => {
    if (!q) return;
    const f = () => setW(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, [q]);
  return w;
}
