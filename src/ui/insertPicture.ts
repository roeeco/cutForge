// Putting a picture on the design (cut and print): from the rail's *Picture*, a board's card, or a file dropped on the
// stage or a plan. It is printed on the outside of a box unless it is dropped on the inside of it in 3D. With a board selected it goes on that board; with none, over the whole of the largest dieline, as one
// print that folds with it.
import { boxSelected, selectPrint, useStore, type useT } from '../store/store';
import { copiesOf } from '../model/layout';
import { addPrint, fitPrint, newPrintAt, outerFace } from '../model/prints';
import { IMAGE_TYPES, isImageFile, putImage, retryMissing } from '../io/images';
import type { Design, P2 } from '../model/types';
import { tellUser } from './AppDialog';

type T = ReturnType<typeof useT>;
/** Where a picture goes: a board, at a point on it, on one face of the sheet, kept to that board or not. */
export type PictureTarget = { panelId: string; at?: P2; face?: 'front' | 'back'; only?: boolean };

/** The board a selection is on, if it is one board. */
export function selectedBoard(d: Design, sel: ReturnType<typeof useStore.getState>['selection']): string | null {
  const s = sel as { kind: string; id?: string; ids?: string[]; panelId?: string } | null;
  if (!s) return null;
  if (s.kind === 'panel') return s.id && (s.ids?.length ?? 0) < 2 && d.panels[s.id] ? s.id : null;
  if (s.kind === 'detail') return d.order.find((id) => d.panels[id]?.details.some((x) => x.id === s.ids?.[0])) ?? null;
  return s.panelId && d.panels[s.panelId] ? s.panelId : null;
}

/** The first board of the largest dieline: what a picture over the whole of it is kept on. */
export function mainBoard(d: Design): string | null {
  const nets = copiesOf(d).filter((c) => c.copy === 0 && c.panels.some((n) => d.panels[n.panelId]));
  if (!nets.length) return null;
  const most = nets.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  return most.panels.find((n) => d.panels[n.panelId])!.panelId;
}

/** Keep the file in this browser and print it at `to`; without one, over the whole of the largest dieline. */
export async function insertPicture(file: File, t: T, to?: PictureTarget): Promise<string | null> {
  const bad = () => void tellUser(t('print.badFile', { name: file.name }));
  if (!isImageFile(file)) return bad(), null;
  let img: Awaited<ReturnType<typeof putImage>>;
  try {
    img = await putImage(file);
  } catch {
    return bad(), null;
  }
  retryMissing();
  let id: string | null = null;
  useStore.getState().apply((d) => {
    const panelId = to?.panelId ?? mainBoard(d as Design);
    if (!panelId || !d.panels[panelId]) return;
    id = addPrint(d as Design, panelId, { ...newPrintAt(d as Design, panelId, img, to?.at, to?.face ?? outerFace(d as Design, panelId) ?? 'front'), ...(to?.only ? { only: true } : {}) });
    if (id && !to) fitPrint(d as Design, id, 'piece');
  });
  if (id) {
    // what was added is seen, whatever was switched off before
    const st = useStore.getState(), p = st.viewPrefs;
    if (p.printsPlan === false || p.prints3d === false) st.setPrefs({ printsPlan: undefined, prints3d: undefined });
    selectPrint(id);
  }
  return id;
}

/** Ask for a picture's file, then put it on the selected board, or over the whole dieline with none selected. */
export function choosePicture(t: T) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = IMAGE_TYPES.join(',');
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    const { design, selection } = useStore.getState();
    // the whole box selected: over its dieline, as with nothing selected
    const board = boxSelected(useStore.getState()) ? null : selectedBoard(design, selection);
    void insertPicture(f, t, board ? { panelId: board } : undefined);
  };
  input.click();
}
