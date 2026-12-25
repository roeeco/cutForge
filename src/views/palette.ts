// 3D and cut-plan colours for parts. Each material has a face colour and a
// darker cut-edge colour; each part gets a small, deterministic shift in
// lightness and hue (by creation order) so neighbouring parts never merge
// into one shape, and the cut plan uses the same tint for the same part.
import * as THREE from 'three';
import type { Design, MaterialKind, MaterialProfile } from '../model/types';
import { matOf } from '../model/materials';

export const MATERIAL_COLORS: Record<MaterialKind, { face: string; edge: string; sheet: string }> = {
  plywood: { face: '#e2c9a0', edge: '#b98f58', sheet: '#f4e8d3' },
  corrugated: { face: '#cfa875', edge: '#a17646', sheet: '#ecdcc1' },
  // milestone 151: card whiter (it read as grey under the stage's light: the welcome review's W10), its cut edge a warm grey
  card: { face: '#f8f4ec', edge: '#cdbfa6', sheet: '#f7f3ec' },
};

// the stage after pacxio's 3D preview: a warm paper-white floor, its grid a shade darker, outlines soft
export const STAGE = { bg: '#f5f5f3', gridMinor: '#e7e6e2', gridMajor: '#d9d7d1', outline: '#3a3530', outlineOpacity: 0.4, selected: '#1fb8ac', hover: '#5fd3c9', ghost: '#13897f', ghostEdge: '#0b4f4a', ghostOpacity: 0.5, blocked: '#f0a020', motion: '#d97a06' };

function jitter(index: number): { dl: number; dh: number } {
  // golden-ratio sequence: consecutive parts land far apart
  const a = (index * 0.6180339887) % 1;
  const b = (index * 0.7548776662 + 0.3) % 1;
  return { dl: (a * 2 - 1) * 0.06, dh: (b * 2 - 1) * 0.011 };
}

function shift(hex: string, index: number, extraL = 0, k = 1): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const { dl, dh } = jitter(index);
  return new THREE.Color().setHSL((hsl.h + dh * k + 1) % 1, hsl.s, Math.min(0.97, Math.max(0.05, hsl.l + dl * k + extraL)));
}

export function partColors(kind: MaterialKind, index: number, lift = 0, jitterScale = 1): { face: THREE.Color; edge: THREE.Color } {
  const m = MATERIAL_COLORS[kind];
  return { face: shift(m.face, index, lift, jitterScale), edge: shift(m.edge, index, lift * 0.6, jitterScale) };
}

/** CSS colour of a part's tint (cut plan). */
export function partTintCss(kind: MaterialKind, index: number): string {
  return '#' + partColors(kind, index).face.getHexString();
}

/**
 * Whether this panel belongs to a folded continuous sheet (card or corrugated connected by a `fold` joint).
 * Folded sheet panels share a seamless base colour across curved fillets instead of jumping per panel index.
 */
export function isFoldedPanel(d: Design, panelId: string): boolean {
  if (matOf(d, panelId).kind === 'plywood') return false;
  for (const c of Object.values(d.connections ?? {})) {
    if (!c.broken && c.kind === 'fold' && (c.a.panelId === panelId || c.b.panelId === panelId)) return true;
  }
  return false;
}

/**
 * A board's colours in its own material (milestone 36): its material kind's
 * look, a shade darker for each further thickness of that kind in the design,
 * so two plywoods can be told apart.
 */
export function boardColors(d: Design, panelId: string, index: number, lift = 0): { face: THREE.Color; edge: THREE.Color } {
  const m = matOf(d, panelId);
  const k = isFoldedPanel(d, panelId) ? 0 : 1;
  return partColors(m.kind, index, lift - 0.06 * thicknessRank(d, m), k);
}

/**
 * What a card board is in its box, for its colour on the stage (after pacxio's 3D preview, `ROLE_RGB`): the base a
 * soft green, a lid a soft blue, a divider mint, the walls and the rest the card's own white. Its flaps: a tuck or a
 * lid's lip peach, a dust flap pale yellow, a glue flap lavender.
 */
export type StageRole = 'body' | 'base' | 'lid' | 'divider' | 'tuck' | 'dust' | 'glue';
export const ROLE_TINT: Record<StageRole, string> = {
  body: '#f6f2ea',
  base: '#d8e8cc',
  lid: '#cedeee',
  divider: '#d0e6e0',
  tuck: '#f2d6be',
  dust: '#f4eabe',
  glue: '#e2d0ec',
};

/**
 * A board's colours on the 3D stage: card by its role in the box (seamless across folded nets, a smaller shift per
 * loose piece so independent dividers stay distinct), corrugated and plywood in their material's own colours (`boardColors`).
 */
export function stageColors(d: Design, panelId: string, index: number, role: StageRole, lift = 0): { face: THREE.Color; edge: THREE.Color } {
  const m = matOf(d, panelId);
  if (m.kind !== 'card') return boardColors(d, panelId, index, lift);
  const l = lift - 0.06 * thicknessRank(d, m);
  const k = isFoldedPanel(d, panelId) ? 0 : 0.5;
  const face = shift(ROLE_TINT[role], index, l, k);
  // a cut edge is the card a shade darker (pacxio: × 0.78)
  return { face, edge: face.clone().multiplyScalar(0.8) };
}

/** CSS tint of a board (cut plan), in its own material. */
export function boardTintCss(d: Design, panelId: string, index: number): string {
  return '#' + boardColors(d, panelId, index).face.getHexString();
}

/** The rank of a material's thickness among the design's materials of its kind (0: the thinnest). */
export function thicknessRank(d: Design, m: MaterialProfile): number {
  if (!d.materials) return 0;
  const ts = [...new Set([d.material, ...Object.values(d.materials)].filter((x) => x.kind === m.kind).map((x) => x.thickness))].sort((a, b) => a - b);
  return Math.max(0, ts.indexOf(m.thickness));
}
