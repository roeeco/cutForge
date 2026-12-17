// Where a made model's problem is (SHAPES_STUDIO_PLAN.md S6): the boards it is about, from the faces and edges of
// the shapes' face graph it names (a made board keeps the face it was made from, `Panel.src.face`), and the shapes
// those boards came from, by the names the student gave them or their kind and number ("Cylinder 1").
import type { Design } from '../model/types';
import type { MakeIssue } from '../model/reassemble';
import { keyParts } from '../model/polyhedron';
import { panelLabel, shapeName } from '../model/names';
import type { MsgKey } from '../i18n';

type T = (key: MsgKey, vars?: Record<string, string | number>) => string;

/** A face key without a lid's or a lip's prefix and a split board's `*n`, as the face graph has it. */
const bare = (face: string) => face.replace(/^(lid|lip)\//, '').replace(/\*\d+$/, '');

/** The two faces an edge key joins (`A|B`, with `#n` when they share more than one edge). */
export const edgeFaces = (edge: string): string[] => edge.replace(/#\d+$/, '').split('|').filter(Boolean);

/** The faces of the face graph a Make problem names; none for one about the whole model. */
export function issueFaces(i: MakeIssue): string[] {
  switch (i.kind) {
    case 'corner':
      return edgeFaces(i.edge);
    case 'overlap':
      return [...new Set(i.edges.flatMap(edgeFaces))];
    case 'lidFace':
      return [i.face];
    case 'unfold': {
      const u = i.issue;
      if (u.kind === 'faceTooBig') return [u.face];
      if (u.kind === 'flapDropped' || u.kind === 'fixedFoldRefused') return edgeFaces(u.edge);
      return [];
    }
    case 'poly':
      return i.issue.face ? [i.issue.face] : i.issue.edge ? edgeFaces(i.issue.edge) : [];
    default:
      return [];
  }
}

/** The made boards cut from these faces (a face merged from several shapes' is one face; a split board, each piece). */
export function boardsOfFaces(d: Design, faces: string[]): string[] {
  if (!faces.length) return [];
  const want = new Set(faces.map(bare));
  return d.order.filter((id) => {
    const f = d.panels[id]?.src?.face;
    return !!f && !f.startsWith('lip/') && want.has(bare(f));
  });
}

/** The shapes these boards were made from, each once, in the shapes' order; a hole's too. */
export function shapesOfBoards(d: Design, ids: string[]): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const f = d.panels[id]?.src?.face;
    if (!f) continue;
    for (const part of keyParts(bare(f))) {
      const r = part.startsWith('hole:') ? part.slice(5) : part;
      const sid = r.slice(0, r.indexOf(':'));
      if (d.sculpt?.shapes[sid]) out.add(sid);
    }
  }
  const order = Object.keys(d.sculpt?.shapes ?? {});
  return [...out].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/** "a, b and c" in the language's own way: at most three, then *and n more*. */
function list(t: T, names: string[]): string {
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  if (more > 0) return more === 1 ? t('where.listMore1', { list: shown.join(', ') }) : t('where.listMore', { list: shown.join(', '), n: more });
  if (shown.length <= 1) return shown[0] ?? '';
  return t('where.listAnd', { list: shown.slice(0, -1).join(', '), last: shown[shown.length - 1] });
}

/**
 * Where a problem is, in words: the shapes its boards came from, then the boards (*On Cylinder 1 and Cone 1: Side 3 of
 * 16 and Base*). '' when it names no board.
 */
export function whereWords(d: Design, boards: string[], t: T): string {
  if (!boards.length) return '';
  const shapes = shapesOfBoards(d, boards).map((id) => shapeName(d, id, t)).filter(Boolean);
  const parts = [...new Set(boards.map((id) => panelLabel(d, id, t)))];
  return shapes.length ? t('where.onShapes', { shapes: list(t, shapes), parts: list(t, parts) }) : t('where.on', { parts: list(t, parts) });
}
