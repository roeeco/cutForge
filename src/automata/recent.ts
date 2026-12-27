// The automata made in this browser: each design with a small picture of it, in an IndexedDB database of its own. The
// welcome screen and the design menu list them. Failures never reach the workspace: the design open now is also in
// localStorage (ui.js).
import type { AutomataDesign } from './engine';
import type { Kept } from './ui';

export interface SavedAutomaton { id: string; name: string; updatedAt: number; picture: string | null; design: AutomataDesign; deletedAt?: number }
/** Where ui.js keeps the design open now. */
export const OPEN_NOW = 'cutforge.automata.v1';
/** The undo history of the last visit, until the page is closed. */
export const session: { kept: Kept | null } = { kept: null };

const STORE = 'designs', KEEP_DELETED = 30 * 24 * 3600 * 1000; // as long as the app's other designs
function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('cutforge-automata', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result, t = db.transaction(STORE, mode), r = fn(t.objectStore(STORE));
      t.oncomplete = () => (db.close(), resolve(r.result));
      t.onerror = t.onabort = () => (db.close(), reject(t.error));
    };
  });
}

/** Newest first; those deleted over 30 days ago go for good. */
export async function listAutomata(): Promise<SavedAutomaton[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<SavedAutomaton[]>);
  for (const a of all) if (a.deletedAt && Date.now() - a.deletedAt > KEEP_DELETED) await run('readwrite', (s) => s.delete(a.id));
  return all.filter((a) => !a.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Heard on `window` when a design has been saved: the last one is saved just after its mode is left. */
export const SAVED = 'cutforge-automaton-saved';
export async function storeAutomaton(design: AutomataDesign, picture: string | null) {
  await run('readwrite', (s) => s.put({ id: design.id!, name: design.name, updatedAt: Date.now(), picture, design }));
  window.dispatchEvent(new Event(SAVED));
}

const openNow = (): string | undefined => {
  try {
    return JSON.parse(localStorage.getItem(OPEN_NOW)!)?.id;
  } catch {
    return undefined;
  }
};

/** Make a saved design the one the mode opens with; the last visit's undo goes when it is another design. */
export function openAutomaton(a: SavedAutomaton) {
  if (openNow() !== a.id) {
    session.kept = null;
    localStorage.setItem(OPEN_NOW, JSON.stringify(a.design));
  }
  location.hash = '#/automata';
}

/** Take it off the list (`gone`), or bring it back. */
export async function deleteAutomaton(a: SavedAutomaton, gone = true) {
  const { deletedAt: _, ...kept } = a;
  await run('readwrite', (s) => s.put(gone ? { ...kept, deletedAt: Date.now() } : kept));
  if (!gone || openNow() !== a.id) return;
  session.kept = null;
  localStorage.removeItem(OPEN_NOW);
}
