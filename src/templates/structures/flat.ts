// Flat pieces (milestone C5, SENTENCE_STYLES_PLAN.md): an envelope (pointed
// flaps or a pocket), a presentation folder and a gift-card holder; and (after
// pacxio's card and header card) a flat card, or one folded over at its top. All card:
// boards folded flat or nearly so, the envelope's flaps 112's shaped flaps
// turned over the board, the folder's pockets grown folded flat onto their
// covers and the holder's second face grown open (a grown board exports clean
// at any angle: D7's first question, answered by this milestone's spike; the
// pockets fold at 0°, where the crease bends round a half circle), slits as
// milestone 83's cut lines.
import type { Design, EdgeFlap, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { Limit, ParamDef, Params, TemplateDef } from '../types';
import { addEdgeFlap, addLine, addRootPanel, growPanel, normalizeSketch, setEdgeFlap, solve } from '../../model/ops';
import { hangHole } from '../../model/cartons';
import { HANGER } from '../../model/cartonRules';
import { findEdge, segLength } from '../../model/edges';
import { toWorld } from '../../model/frame';
import { FLAP_MIN_FAR } from '../../model/edgeFeatures';
import { cleanAll, cleanWith } from './box';
import { sheetLimit } from '../../sentence/resolve';
import { foldsAsCarton } from '../../model/materials';

// card that folds flat (milestone 116: not greyboard)
const cardOnly = (m: MaterialProfile) => m.kind === 'card' && foldsAsCarton(m, 0);

/** The slope (degrees) that leaves a flap's far edge `far` mm wide on an edge `L` long, `len` out. */
function pointTaper(L: number, len: number, far = FLAP_MIN_FAR + 2): number {
  return Math.max(0, Math.min(60, (Math.atan(Math.max(0, L - far) / (2 * Math.max(1, len))) * 180) / Math.PI));
}

/** A shaped flap with its slopes worked out for a pointed (rounded) tip, folded `angle` over the board. */
function pointed(d: Design, id: string, edge: string, shape: EdgeFlap['shape'], len: number, angle: number, r = 5) {
  const e = findEdge(d.panels[id], edge);
  if (!e) return;
  addEdgeFlap(d, id, edge, { shape, len });
  const tp = pointTaper(segLength(e), len);
  setEdgeFlap(d, id, edge, { taper: [tp, tp], r, angle });
}

/** Sizes' ends found by building, as the box's (the largest each way that cuts clean on one sheet). */
function sizeLimits(def: () => TemplateDef, keys: string[]) {
  return (m: MaterialProfile, p: Params): Record<string, Limit> => {
    const out: Record<string, Limit> = {};
    for (const key of keys)
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => {
          const own = def().params.find((x) => x.key === key) as Extract<ParamDef, { max: number }>;
          const ck = JSON.stringify([def().id, m, { ...p, [key]: null }, key]);
          return sheetLimit(ck, own.min, own.max, (x) => cleanWith(def(), m, { ...p, [key]: x }, key, x), own.min, 'sen.why.sheet');
        },
      });
    return out;
  };
}

const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

// ---------------------------------------------------------------------------
// The envelope

function generateEnvelope(d: Design, p: Params, role: (name: string, id: string) => void) {
  // the card inside and 2 mm round it
  const W = Number(p.width) + 4, H = Number(p.height) + 4;
  const b = addRootPanel(d, -W / 2, H / 2, W, H);
  role('base', b);
  if (p.flaps === 'pocket') {
    // a portrait wallet: a pocket folded up over most of it, glued at its sides, and a closing flap with rounded corners
    addEdgeFlap(d, b, 'e0', { shape: 'glue', len: Math.round(H * 0.72) });
    setEdgeFlap(d, b, 'e0', { taper: [6, 6], r: 3, angle: 178 });
    for (const e of ['e1', 'e3']) {
      addEdgeFlap(d, b, e, { shape: 'glue', len: 14 });
      setEdgeFlap(d, b, e, { angle: 179 });
    }
    addEdgeFlap(d, b, 'e2', { shape: 'tuck', len: Math.round(Math.min(H * 0.3, W * 0.45)) });
    setEdgeFlap(d, b, 'e2', { r: 8, inset: [1, 1], angle: 176 });
  } else {
    // pointed flaps with rounded tips (a diamond or wedding envelope): the sides first, the bottom glued over them, the top closes
    pointed(d, b, 'e1', 'dust', Math.round(W * 0.42), 179);
    pointed(d, b, 'e3', 'dust', Math.round(W * 0.42), 179);
    pointed(d, b, 'e0', 'glue', Math.round(H * 0.6), 178);
    pointed(d, b, 'e2', 'tuck', Math.round(H * 0.62), 176, 8);
  }
  solve(d);
}

export const envelope: TemplateDef = {
  id: 'envelope',
  version: 1,
  name: 'sen.envelope',
  description: 'sen.envelope.desc',
  word: 'sen.envelope',
  status: 'stable',
  materials: ['card'],
  canMake: cardOnly,
  fallback: () => 'box',
  params: [
    num('width', 'sen.cardWidth', 40, 300, 150),
    num('height', 'sen.cardHeight', 40, 300, 100),
    {
      key: 'flaps', label: 'sen.flaps', type: 'choice', default: 'pointed',
      options: [{ value: 'pointed', label: 'sen.flaps.pointed' }, { value: 'pocket', label: 'sen.flaps.pocket' }],
      allowed: (v, p, m) => cleanWith(envelope, m, p, 'flaps', v),
      why: () => 'sen.why.engine',
    },
  ],
  generate: generateEnvelope,
  sentence: { main: 'sen.s.envelope' },
};
envelope.limits = sizeLimits(() => envelope, ['width', 'height']);
envelope.accepts = (m, p) => (cleanAll(envelope, m, p) ? null : 'sen.why.engineSize');

// ---------------------------------------------------------------------------
// The presentation folder

/** Two short diagonal cut slits that hold a card's two lower corners, its middle at (cx, cy), the card w × h. */
function cardSlits(d: Design, id: string, cx: number, cy: number, w: number, h: number) {
  const s = 7;
  for (const sx of [-1, 1]) {
    const x = cx + (sx * w) / 2, y = cy - h / 2;
    addLine(d, id, [{ x: x - sx * s, y }, { x, y: y + s }], 'cut');
  }
}

const mid = (e: { a: { x: number; y: number }; b: { x: number; y: number } }) => ({ x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 });
/** How far a board's point (its own coordinates) is from a point in the world. */
function distTo(d: Design, id: string, q: { x: number; y: number }, w: [number, number, number] | number[]): number {
  const p = toWorld(d.panels[id].frame, q.x, q.y);
  return Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]);
}

/** Of a grown board's two sides (e1, e3), the one along the root board's bottom edge (e0). */
function bottomEdge(d: Design, id: string, root: string): string {
  const R = d.panels[root], P = d.panels[id];
  const e0 = findEdge(R, 'e0')!;
  const ref = toWorld(R.frame, (e0.a.x + e0.b.x) / 2, (e0.a.y + e0.b.y) / 2);
  const dist = (k: string) => {
    const e = findEdge(P, k)!;
    const w = toWorld(P.frame, (e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2);
    return Math.hypot(w[0] - ref[0], w[1] - ref[1], w[2] - ref[2]);
  };
  return dist('e1') <= dist('e3') ? 'e1' : 'e3';
}

function generateFolder(d: Design, p: Params, role: (name: string, id: string) => void) {
  const W = Number(p.width), H = Number(p.height), P = Math.min(Number(p.pocket), H * 0.6);
  const left = addRootPanel(d, -W, H / 2, W, H);
  role('cover-left', left);
  // the spine: the right cover folded off the left one's right edge, open a little
  const se = findEdge(d.panels[left], 'e1')!;
  const spine = toWorld(d.panels[left].frame, (se.a.x + se.b.x) / 2, (se.a.y + se.b.y) / 2);
  // (open flat: half open, its right cover would meet the left pocket at the spine)
  const right = growPanel(d, left, 'e1', { height: W, angle: 180, dir: 'up', kind: 'fold' });
  if (right) role('cover-right', right.panelId);
  for (const [name, cover] of [['pocket-left', left], ['pocket-right', right?.panelId]] as const) {
    if (!cover) continue;
    // a pocket folded up onto the cover from its bottom edge (the right cover's bottom is one of its sides), its sides glued to it
    const edge = cover === left ? 'e0' : bottomEdge(d, cover, left);
    // short of the spine (the two pockets would meet there in the flat), glued on their outer side only
    const ce = findEdge(d.panels[cover], edge)!;
    const L = segLength(ce);
    const spineAtEnd = distTo(d, cover, ce.b, spine) < distTo(d, cover, ce.a, spine);
    const gap = 6;
    // folded exactly flat, as a pocket lies on its cover: its crease bends round a half circle (π·t/2 in the net, the
    // score in its middle). Before folds closing past square bent, 3° laid the crease where the two mid-planes meet,
    // about t / tan(angle) past the edge (on card, the score 9.5 mm out and the pocket 79.5 mm tall)
    const g = growPanel(d, cover, edge, { height: P, angle: 0, dir: 'up', kind: 'fold', span: spineAtEnd ? [0, L - gap] : [gap, L] });
    if (!g) continue;
    role(name, g.panelId);
    const pk0 = d.panels[g.panelId];
    const outer = (['e1', 'e3'] as const).map((e) => ({ e, at: findEdge(pk0, e)! })).sort((a, b) => distTo(d, g.panelId, mid(b.at), spine) - distTo(d, g.panelId, mid(a.at), spine))[0].e;
    addEdgeFlap(d, g.panelId, outer, { shape: 'glue', len: 12 });
    // turned under the pocket, onto the cover the pocket lies flat on: a degree short of flat so the 3D view does not
    // draw it in the pocket's own faces, its tip 12 · sin 1° ≈ 0.2 mm into the cover (at 178°, 0.4: through a thinner card)
    setEdgeFlap(d, g.panelId, outer, { angle: 179 });
    // slits for a business card (90 × 50) on the right pocket
    const pk = d.panels[g.panelId];
    if (name === 'pocket-right' && pk.w > 110 && pk.h > 45) cardSlits(d, g.panelId, pk.w / 2, pk.h * 0.55, 90, 50);
  }
  solve(d);
}

export const folder: TemplateDef = {
  id: 'folder',
  version: 1,
  name: 'sen.folder',
  description: 'sen.folder.desc',
  word: 'sen.folder',
  status: 'stable',
  materials: ['card'],
  canMake: cardOnly,
  fallback: () => 'box',
  params: [num('width', 'sen.coverWidth', 80, 240, 140), num('height', 'sen.coverHeight', 100, 300, 200), num('pocket', 'sen.pocket', 30, 150, 70)],
  generate: generateFolder,
  sentence: { main: 'sen.s.folder' },
};
folder.limits = sizeLimits(() => folder, ['width', 'height', 'pocket']);
folder.accepts = (m, p) => (cleanAll(folder, m, p) ? null : 'sen.why.engineSize');

// ---------------------------------------------------------------------------
// The gift-card holder

function generateHolder(d: Design, p: Params, role: (name: string, id: string) => void) {
  // a gift card (86 × 54 by default) and 5 mm round it on each face
  const cw = Number(p.width), ch = Number(p.height);
  const W = cw + 10, H = ch + 10;
  const left = addRootPanel(d, -W, H / 2, W, H);
  role('face-left', left);
  const right = growPanel(d, left, 'e1', { height: W, angle: 110, dir: 'up', kind: 'fold' });
  if (right) {
    role('face-right', right.panelId);
    // four corner slits the card's corners tuck into (the face is grown off the other's side: its x runs along that side, the card's height)
    const s = 8;
    const P = d.panels[right.panelId];
    const x0 = (P.w - ch) / 2, y0 = (P.h - cw) / 2, x1 = x0 + ch, y1 = y0 + cw;
    for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) addLine(d, right.panelId, [{ x: x + dx * s, y }, { x, y: y + dy * s }], 'cut');
  }
  solve(d);
}

export const cardHolder: TemplateDef = {
  id: 'cardHolder',
  version: 1,
  name: 'sen.cardHolder',
  description: 'sen.cardHolder.desc',
  word: 'sen.cardHolder',
  status: 'stable',
  materials: ['card'],
  canMake: cardOnly,
  fallback: () => 'box',
  params: [num('width', 'sen.cardWidth', 40, 200, 86), num('height', 'sen.cardHeight', 30, 200, 54)],
  generate: generateHolder,
  sentence: { main: 'sen.s.cardHolder' },
};
cardHolder.limits = sizeLimits(() => cardHolder, ['width', 'height']);
cardHolder.accepts = (m, p) => (cleanAll(cardHolder, m, p) ? null : 'sen.why.engineSize');

// ---------------------------------------------------------------------------
// The flat card (after pacxio's `card` and `header_card`, PACXIO_PORT_PLAN.md §3.7)

/** pacxio's flat card: at least 20 each way; a header card's fold (its back half grown off the front's top edge, folded flat
 * onto it: at any small angle the halves' mid-planes would meet far off, and the net would lay them that much longer). */
export const FLAT_CARD = { min: 20, foldAngle: 0 } as const;

/** Round some of a board's four corners (0 at its origin, counter-clockwise) to r: true arcs on its outline. */
function roundSome(d: Design, id: string, r: number, which: number[]) {
  const p = d.panels[id];
  if (!p || r <= 0) return;
  const pts = [{ x: 0, y: 0 }, { x: p.w, y: 0 }, { x: p.w, y: p.h }, { x: 0, y: p.h }];
  p.sketch = { kind: 'poly', pts: pts.map((q, i) => (which.includes(i) ? { ...q, curve: 'round' as const, r } : q)), edgeIds: ['e0', 'e1', 'e2', 'e3'] };
  normalizeSketch(p);
}

/** The most a flat card's corners can be rounded: half its smaller side; a header card's half, its outer corners only. */
export function flatCardRadius(w: number, h: number, folded: boolean): number {
  return folded ? Math.min(w / 2, h) : Math.min(w, h) / 2;
}

/**
 * Does a hang hole fit a flat card (pacxio's: the hole and 3 mm round it inside the card)? Its corners taken as all
 * rounded `r` (a header card's half has two: the hole is by the fold, far from them).
 */
export function flatCardHole(w: number, h: number, r: number, hole: 'round' | 'euro'): boolean {
  const P = { id: 'x', name: '', w, h, sketch: { kind: 'wall' as const }, frame: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], side: 1 }, details: [] } as unknown as Design['panels'][string];
  const dt = hangHole(P, hole);
  // (a slot too narrow for its straight part comes back round: no slot)
  if (!dt || (hole === 'euro') !== (dt.shape === 'polygon')) return false;
  const pts =
    dt.shape === 'circle'
      ? Array.from({ length: 24 }, (_, k) => ({ x: dt.cx + (dt.w / 2) * Math.cos((k * Math.PI) / 12), y: dt.cy + (dt.h / 2) * Math.sin((k * Math.PI) / 12) }))
      : (dt.path?.polys[0] ?? []).map((q) => ({ x: dt.cx + q.x * dt.w, y: dt.cy + q.y * dt.h }));
  // how far inside the rounded rectangle a point is
  const inside = (q: { x: number; y: number }) => {
    const ax = Math.abs(q.x - w / 2) - (w / 2 - r), ay = Math.abs(q.y - h / 2) - (h / 2 - r);
    return -(Math.hypot(Math.max(ax, 0), Math.max(ay, 0)) + Math.min(Math.max(ax, ay), 0) - r);
  };
  return pts.every((q) => inside(q) >= HANGER.margin - 1e-6);
}

function generateFlatCard(d: Design, p: Params, role: (name: string, id: string) => void) {
  const W = Number(p.width), H = Number(p.height), folded = p.fold === 'half';
  const r = p.rounded === 'round' ? Math.min(Number(p.cornerR), flatCardRadius(W, H, folded)) : 0;
  const hole = p.hangHole === 'round' || p.hangHole === 'euro' ? p.hangHole : null;
  const front = addRootPanel(d, -W / 2, H / 2, W, H);
  role('front', front);
  // folded over at its top (pacxio's header card): the back half off the front's top edge, folded down over it, the
  // hang hole through both layers by the fold
  const back = folded ? growPanel(d, front, 'e2', { height: H, angle: FLAT_CARD.foldAngle, dir: 'up', kind: 'fold' })?.panelId : undefined;
  if (back) role('back', back);
  roundSome(d, front, r, folded ? [0, 1] : [0, 1, 2, 3]);
  if (back) roundSome(d, back, r, [2, 3]);
  if (hole) {
    const a = hangHole(d.panels[front], hole);
    if (a) d.panels[front].details.push(a);
    const b = back ? hangHole(d.panels[back], hole, true) : null;
    if (b) d.panels[back!].details.push(b);
  }
  solve(d);
}

export const flatCard: TemplateDef = {
  id: 'flatCard',
  version: 1,
  name: 'sen.flatCard',
  description: 'sen.flatCard.desc',
  word: 'sen.flatCard',
  status: 'stable',
  materials: ['card'],
  canMake: cardOnly,
  fallback: () => 'box',
  params: [
    num('width', 'sen.width', FLAT_CARD.min, 300, 90),
    num('height', 'sen.height', FLAT_CARD.min, 300, 55),
    {
      key: 'rounded', label: 'sen.rounded', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.rounded.none' }, { value: 'round', label: 'sen.rounded.round' }],
    },
    { ...num('cornerR', 'sen.cornerRadius', 1, 150, 5), when: (p) => p.rounded === 'round' },
    {
      key: 'hangHole', label: 'sen.hangHole', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.hangHole.none' }, { value: 'round', label: 'sen.hangHole.round' }, { value: 'euro', label: 'sen.hangHole.euro' }],
      allowed: (v, p, m) => {
        if (v === 'none') return true;
        const W = Number(p.width), H = Number(p.height), r = p.rounded === 'round' ? Math.min(Number(p.cornerR), flatCardRadius(W, H, p.fold === 'half')) : 0;
        return flatCardHole(W, H, r, v as 'round' | 'euro') && cleanWith(flatCard, m, p, 'hangHole', v);
      },
      why: () => 'sen.why.hangHole',
    },
    {
      key: 'fold', label: 'sen.fold', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.fold.none' }, { value: 'half', label: 'sen.fold.half' }],
      allowed: (v, p, m) => v === 'none' || cleanWith(flatCard, m, p, 'fold', v),
      why: () => 'sen.why.engine',
    },
  ],
  generate: generateFlatCard,
  sentence: { main: 'sen.s.flatCard' },
};
/** pacxio's limits: corners rounded no more than half the smaller side (a header card's outer corners: its half). */
flatCard.limits = (m, p) => {
  const out = sizeLimits(() => flatCard, ['width', 'height'])(m, p);
  out.cornerR = { max: Math.max(1, Math.floor(flatCardRadius(Number(p.width), Number(p.height), p.fold === 'half') * 2) / 2), why: 'sen.why.cornerHalf' };
  return out;
};
flatCard.accepts = (m, p) => (cleanAll(flatCard, m, p) ? null : 'sen.why.engineSize');
