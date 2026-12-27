// The interface's words are not text to select: dragging over them does nothing (styles.css), and Ctrl+A (Cmd+A) is
// for objects. A field that is typed in keeps both.

const NOT_TYPED = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image']);

/** Is this a field whose own text Ctrl+A selects (not a tick box, a slider or a menu)? */
export function isTextField(el: EventTarget | null): boolean {
  const n = el as HTMLInputElement | null;
  if (!n?.tagName) return false;
  if (n.tagName === 'INPUT') return !NOT_TYPED.has(n.type);
  return n.tagName === 'TEXTAREA' || n.isContentEditable === true;
}

export const isSelectAll = (e: KeyboardEvent): boolean => !!(e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a';

/** On every page: Ctrl+A outside a text field never selects the page. What it selects is each mode's own to say. */
export function keepTextUnselected() {
  window.addEventListener('keydown', (e) => isSelectAll(e) && !isTextField(e.target) && e.preventDefault(), true);
}
