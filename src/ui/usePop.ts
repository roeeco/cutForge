// A panel opened by a button in a bar: Escape or a press anywhere else puts it away.
import { useEffect, useRef } from 'react';

/** For the element that holds the button and its panel. */
export function usePop<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && shut.current();
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && shut.current();
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', away);
    };
  }, [open]);
  return box;
}
