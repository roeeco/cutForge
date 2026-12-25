// Where every piece lies on its sheets (NESTING_PLAN.md N3): one answer for the cut plan, the sheet counts and the
// files, nested by true shape without asking.
//
// The layout is worked out from the design, never saved as an edit. Only what a student places by hand is saved: the
// piece where they put it, and the others where they then lay (`keepLayout`), so nothing else moves. Pieces that change
// after that are laid in the room that is left.
//
// `layoutOf` always has the answer, and works it out if it must. A page that shows it live asks through `useLayout`
// (src/ui/useLayout.ts), which leaves long ones to a worker and shows `meanwhile` until they are ready: the same
// function on the same job, so what is shown and what is cut are one layout.
import type { Design, SheetPlacement } from './types';
import type { TaggedContour } from '../geom/types';
import { flattenContour } from '../geom/vec';
import { memo } from './derived';
import { profileOf } from './materials';
import { nest, tooNear } from './nest';
import { nestHolds, nestSize, pack, pieceCopies, placedRect, type PieceCopy } from './pack';

export type Placements = Record<string, SheetPlacement>;
export type Laid = { copies: PieceCopy[]; placements: Placements; /** Is this the layout that will be cut, not one shown until it is ready? */ ready: boolean };

/** What the nester needs of a design, plain data that can go to a worker. */
export type NestJob = { key: string; d: Design; copies: PieceCopy[]; /** Pieces to be laid (the others are held where they are). */ free: number };

/** A design's piece copies, once for each design. */
export const copiesOf = (d: Design): PieceCopy[] => memo(d, 'copies', () => pieceCopies(d));

const drawn = new WeakMap<TaggedContour[], string>();
/** A piece's outlines as text, to the hundredth of a millimetre. */
function outlineText(contours: TaggedContour[]): string {
  let s = drawn.get(contours);
  if (s === undefined) {
    s = contours
      .filter((t) => t.role === 'outer')
      .map((t) => flattenContour(t.contour, 0.1).map((q) => `${Math.round(q.x * 100)},${Math.round(q.y * 100)}`).join(' '))
      .join('|');
    drawn.set(contours, s);
  }
  return s;
}

/** The sheets and spacing a layout is made for. */
function frameOf(d: Design, copies: PieceCopy[]): string {
  const mats = [...new Set([d.material.id, ...copies.map((c) => c.mat)])].map((id) => {
    const m = profileOf(d, id);
    return `${id}:${m.sheetW}x${m.sheetH}:${m.grain}`;
  });
  return `${mats.join(',')}/${d.sheetMargin}/${d.sheetSpacing}/${d.allowRotate ? 1 : 0}${(d.leftovers ?? []).map((l) => `/${l.board}:${l.w}x${l.h}`).join('')}`;
}

/** A design's nesting job; its key names everything the layout depends on, so equal keys have equal layouts. */
export function nestJob(d: Design): NestJob {
  return memo(d, 'nestJob', () => {
    const copies = copiesOf(d);
    const held: Placements = {};
    for (const c of copies) {
      const p = d.placements[c.key];
      if (p?.manual && (p.mat ?? d.material.id) === c.mat && nestHolds(p, c)) held[c.key] = p;
    }
    const seen = new Map<string, number>();
    const pieces = copies.map((c) => {
      const text = `${c.mirror ? 'm' : ''}${c.w.toFixed(3)}x${c.h.toFixed(3)}:${outlineText(c.contours)}`;
      if (!seen.has(text)) seen.set(text, seen.size);
      const p = held[c.key];
      return `${c.key}@${c.mat}#${seen.get(text)}${p ? `=${p.sheet},${p.x},${p.y},${p.rot}` : ''}`;
    });
    return {
      key: [frameOf(d, copies), pieces.join(';'), ...seen.keys()].join('\n'),
      d: { material: d.material, materials: d.materials, placements: held, sheetMargin: d.sheetMargin, sheetSpacing: d.sheetSpacing, allowRotate: d.allowRotate, leftovers: d.leftovers } as Design,
      copies,
      free: copies.length - Object.keys(held).length,
    };
  });
}

/** The job without what a worker has no use for (scores, engraving, the boards of each piece). */
export function lightJob(j: NestJob): NestJob {
  const outers = new Map<TaggedContour[], TaggedContour[]>();
  const of = (c: TaggedContour[]) => {
    let o = outers.get(c);
    if (!o) outers.set(c, (o = c.filter((t) => t.role === 'outer')));
    return o;
  };
  return { ...j, copies: j.copies.map((c) => ({ ...c, contours: of(c.contours), panels: [] })) };
}

/** Work a job out. */
export const layJob = (j: NestJob): Placements => nest(j.d, j.copies);

// the last few layouts, by their job: an edit that changes no outline (a name, a colour, a fold's angle) and an undo find
// theirs again
const KEEP = 24;
const known = new Map<string, Placements>();
export function putLayout(key: string, p: Placements) {
  known.delete(key);
  known.set(key, p);
  if (known.size > KEEP) known.delete(known.keys().next().value!);
}

/** The design's layout if it is worked out already. */
export function layoutNow(d: Design): Laid | null {
  const j = nestJob(d);
  const p = known.get(j.key);
  return p ? laid(j, p) : null;
}
const made = new WeakMap<PieceCopy[], Laid>();
function laid(j: NestJob, placements: Placements): Laid {
  const m = made.get(j.copies);
  if (m && m.placements === placements) return m;
  const l = { copies: j.copies, placements, ready: true };
  made.set(j.copies, l);
  return l;
}

/** The design's layout: where each piece will be cut. */
export function layoutOf(d: Design): Laid {
  const now = layoutNow(d);
  if (now) return now;
  const j = nestJob(d);
  const p = layJob(j);
  putLayout(j.key, p);
  return laid(j, p);
}

// the layout last shown, and the sheets it was made for: until a new one is ready, pieces that did not change stay in it
let last: { id: string; frame: string; from: Laid; held: Placements } | null = null;
/** Note a layout as the one shown. */
export function shownLayout(d: Design, l: Laid) {
  if (!l.ready || last?.from === l) return;
  const held = Object.fromEntries(l.copies.filter((c) => l.placements[c.key]).map((c) => [c.key, { ...l.placements[c.key], manual: true, nested: nestSize(c) }]));
  last = { id: d.id, frame: frameOf(d, l.copies), from: l, held };
}

/** A layout to show until the nested one is ready: the pieces that did not change where they were, the others beside them. */
export function meanwhile(d: Design): Laid {
  const { d: job, copies } = nestJob(d);
  const was = last && last.id === d.id && last.frame === frameOf(d, copies) && !Object.keys(job.placements).length ? last.held : {};
  // (the packer holds a placement only while the piece keeps its material, size and outline)
  return { copies, placements: pack({ ...job, placements: was }, copies), ready: false };
}

/** A layout as it is saved: the pieces placed by hand, and every other where it lies, held while it keeps its outline. */
export function keepLayout(d: Design, l: Pick<Laid, 'copies' | 'placements'>): Placements {
  const out: Placements = {};
  for (const c of l.copies) {
    const p = l.placements[c.key], own = d.placements[c.key];
    if (!p) continue;
    out[c.key] = own?.manual && !own.nested && (own.mat ?? d.material.id) === c.mat ? own : { ...p, manual: true, nested: nestSize(c) };
  }
  return out;
}

/**
 * Place one copy by hand. Every other piece stays where `l` has it, but for those nearer to it than the part spacing:
 * they make way, and are laid again in the room that is left (`final`; while it is still dragged they only wait).
 */
export function placeByHand(d: Design, l: Pick<Laid, 'copies' | 'placements'>, key: string, at: Pick<SheetPlacement, 'sheet' | 'x' | 'y' | 'rot'>, final = true) {
  const c = l.copies.find((x) => x.key === key);
  if (!c) return;
  const all = keepLayout(d, l);
  all[key] = { sheet: at.sheet, x: at.x, y: at.y, rot: at.rot, manual: true, ...(c.mat === d.material.id ? {} : { mat: c.mat }) };
  if (final) for (const k of tooNear(d, l.copies, all, key)) if (all[k].nested) delete all[k];
  d.placements = all;
}

/**
 * Turn one copy 90° on its sheet, keeping its top-left corner in place. The copy becomes a manual placement. Returns
 * false when the grain forbids it.
 */
export function rotateCopy(d: Design, key: string, l: Pick<Laid, 'copies' | 'placements'> = layoutOf(d)): boolean {
  const c = l.copies.find((x) => x.key === key), p = l.placements[key];
  if (!c || !p) return false;
  if (profileOf(d, c.mat).grain !== 'none' && !d.allowRotate) return false;
  const r0 = placedRect(p, c.w, c.h);
  const rot: 0 | 90 = p.rot === 90 || p.rot === 270 ? 0 : 90;
  const r1 = placedRect({ ...p, rot }, c.w, c.h);
  placeByHand(d, l, key, { sheet: p.sheet, x: p.x, y: r0.y1 - (r1.y1 - r1.y0), rot });
  return true;
}
