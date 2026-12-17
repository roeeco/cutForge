// Colours of solid shapes, by their place among the top-level shapes (no three.js here).
const COLORS = ['#e8a33d', '#4f9fd9', '#d9655b', '#5bb07a', '#a77bd1', '#e0c040', '#4fbdb5', '#d57ba8'];
export const shapeColor = (i: number) => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];

/**
 * The working material's look on the shape stage (SHAPES_STUDIO_PLAN.md S4): a solid is drawn in the colour of what it
 * will be made of, paper white, kraft or birch. A quarter of its own colour stays in it, so two shapes are still told
 * apart (P1). The stage's *Colours* button puts back the plain colours.
 */
const LOOK: Record<string, string> = { card: '#f3eee4', corrugated: '#c79f66', plywood: '#dfbf8f' };
const mix = (a: string, b: string, k: number) => {
  const p = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(p(a, i) * (1 - k) + p(b, i) * k).toString(16).padStart(2, '0')).join('')}`;
};
/** A solid's colour in the material's look: the material's own, with `k` of the shape's colour in it. */
export const materialTint = (kind: string, colour: string, k = 0.25): string => (LOOK[kind] ? mix(LOOK[kind], colour, k) : colour);
/** How rough each material's surface looks. */
export const materialRoughness = (kind: string): number => (kind === 'card' ? 0.9 : kind === 'corrugated' ? 0.95 : 0.7);
