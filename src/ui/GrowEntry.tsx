// Adding boards from a board's edges, for the selected board's card (the Workshop brief, 5 December 2026, milestone 2):
// *Add from an edge* and *Add walls all around* beside the part's title and sizes, and the edge chooser that the first
// opens: the board's free edges named in a list (arrows or Tab, Enter) and lit on the stage, either way opening the
// Grow preview on the edge chosen. Esc goes back to the board. The grow card's summary says what ✓ will make: where it
// grows from, what it is and how big, how it is joined and, when it closes a box, how; with the same ✓ as the stage.
import { useEffect, useRef } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { edgeLabel } from '../model/names';
import { panelEdges, segLength, isCurveKey } from '../model/edges';
import { MIN_PANEL } from '../model/ops';
import { canExtrude } from './TrayUI';
import { Icon } from './icons';
import { growableEdges } from '../views/ghost';

/** Where focus goes once the chooser's list has handed over to the grow card (a keyboard choice) or back (Esc). */
let focusAfter: 'height' | 'addFromEdge' | null = null;
export const takeFocusAfter = () => {
  const f = focusAfter;
  focusAfter = null;
  return f;
};

/** Open the Grow preview on an edge of the chooser (or the stage): one way for the list, the stage and the tour. */
export function chooseEdge(panelId: string, edge: string, keyboard = false) {
  const st = useStore.getState();
  if (st.view !== '3d') st.setView('3d');
  if (keyboard) focusAfter = 'height';
  st.select({ kind: 'edge', panelId, edge });
}

/** Open the edge chooser on a board's edges (on the 3D stage, where they can be clicked). */
export function openChooser(panelId: string) {
  const st = useStore.getState();
  if (st.view !== '3d') st.setView('3d');
  st.set({ edgePick: { panelId, focus: null }, extrude: null });
}

/** The actions near a board's title: *Add from an edge* and *Add walls all around* (or the chooser, while it is open). */
export function GrowEntry({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const pick = useStore((s) => s.edgePick);
  const ex = useStore((s) => s.extrude);
  const btn = useRef<HTMLButtonElement>(null);
  const edges = growableEdges(d, panelId);
  // while its card is open the button stays where it is, pressed (6 December 2026: it vanished on the first click of a
  // double click, and the second landed on *Cut a hole* moving up under the pointer)
  const opened = !!ex && ex.baseId === panelId;
  const walls = canExtrude(d, panelId) || opened;
  useEffect(() => {
    if (!pick && focusAfter === 'addFromEdge') {
      focusAfter = null;
      btn.current?.focus();
    }
  }, [pick]);
  if (pick?.panelId === panelId && edges.length) return <EdgeChooser d={d} panelId={panelId} edges={edges} />;
  if (!edges.length && !walls) return null;
  return (
    <div className="part-actions grow-actions" data-testid="part-actions">
      {edges.length > 0 && (
        <button ref={btn} onClick={() => openChooser(panelId)} data-testid="add-from-edge">
          <Icon name="grow" size={16} /> {t('grow.addFromEdge')}
        </button>
      )}
      {walls && (
        <button onClick={() => !opened && useStore.getState().set({ extrude: { baseId: panelId, height: useStore.getState().grow.height }, edgePick: null })} aria-pressed={opened} disabled={opened} data-testid="extrude">
          <Icon name="box" size={16} /> {t('tray.addAround')}
        </button>
      )}
    </div>
  );
}

function EdgeChooser({ d, panelId, edges }: { d: Design; panelId: string; edges: string[] }) {
  const t = useT();
  const list = useRef<HTMLDivElement>(null);
  const focus = useStore((s) => s.edgePick?.focus ?? null);
  // the list takes focus when it opens, on its first row
  useEffect(() => {
    (list.current?.querySelector('button') as HTMLButtonElement | null)?.focus();
  }, []);
  const setFocus = (e: string | null) => useStore.getState().set({ edgePick: { panelId, focus: e } });
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'Home' && ev.key !== 'End') return;
    const rows = [...(list.current?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? rows.length - 1 : (i + (ev.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    rows[j]?.focus();
    ev.preventDefault();
  };
  const cancel = () => useStore.getState().set({ edgePick: null });
  // back to the board (Cancel, Esc): focus returns to *Add from an edge*
  useEffect(
    () => () => {
      const s = useStore.getState();
      if (s.selection?.kind === 'panel' && s.selection.id === panelId) focusAfter = 'addFromEdge';
    },
    [panelId],
  );
  // the straight edges that already have a board: said, so a missing one is not a mystery
  const P = d.panels[panelId];
  const used = P ? panelEdges(P).filter((e) => segLength(e) >= MIN_PANEL && !isCurveKey(e.key) && !edges.includes(e.key)).map((e) => edgeLabel(d, panelId, e.key, t)) : [];
  return (
    <div className="subsection edge-chooser" data-testid="edge-chooser">
      <p className="chooser-ask" id="edge-chooser-ask">
        {t('grow.chooseEdge')}
      </p>
      <p className="note">{t('grow.chooseEdgeHelp')}</p>
      <div className="edge-list" role="group" aria-labelledby="edge-chooser-ask" ref={list} onKeyDown={onKey} onMouseLeave={() => setFocus(null)}>
        {edges.map((e) => (
          <button
            key={e}
            className={focus === e ? 'lit' : ''}
            onMouseEnter={() => setFocus(e)}
            onFocus={() => setFocus(e)}
            onClick={(ev) => chooseEdge(panelId, e, ev.detail === 0)}
            data-testid={`edge-choice-${e}`}
          >
            {t('grow.edgeRow', { edge: edgeLabel(d, panelId, e, t) })}
          </button>
        ))}
      </div>
      {used.length > 0 && (
        <p className="note" data-testid="edge-chooser-used">
          {t('grow.usedEdges', { edges: used.join(', ') })}
        </p>
      )}
      <button className="link" onClick={cancel} data-testid="edge-chooser-cancel">
        {t('first.cancel')}
      </button>
    </div>
  );
}
