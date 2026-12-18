export type AddBarLayoutInput = {
  /** Stage / .main container width in px. */
  stageW: number;
  /** Natural (unclamped) or current width of the add bar in px. */
  barW: number;
  /** Current rendered height of the add bar in px. */
  barH: number;
  /** Width occupied from the inline-start edge by corner widgets (e.g. outliner / parts nav). */
  startOcc: number;
  /** Width occupied from the inline-end edge by the view dock. */
  endOcc: number;
  /** Minimum gap (px) between the add bar and flanking docks. */
  gutter?: number;
  /** Whether document direction is RTL. */
  rtl?: boolean;
};

export type AddBarLayout = {
  /** Maximum width (px) the bar may occupy without overlapping flanking docks. */
  maxWidth: number;
  /** Horizontal shift (px, physical X) from exact 50% centering so both docks stay clear. */
  shiftX: number;
  /** Whether the natural bar width exceeds the free span and needs wrapping. */
  wraps: boolean;
  /** Bottom offset (px) for hints / fold bar / section bar above the add bar. */
  hintBottom: number;
};

/**
 * Compute horizontal bounds, centering shift, wrap flag, and vertical clearance
 * for the centered bottom add bar between the inline-start corner dock and
 * inline-end view dock, handling both LTR and RTL symmetrically.
 */
export function computeAddBarLayout({
  stageW,
  barW,
  barH,
  startOcc,
  endOcc,
  gutter = 12,
  rtl = false,
}: AddBarLayoutInput): AddBarLayout {
  const leftOcc = rtl ? endOcc : startOcc;
  const rightOcc = rtl ? startOcc : endOcc;
  const minX = Math.max(0, leftOcc) + (leftOcc > 0 ? gutter : 16);
  const maxX = stageW - Math.max(0, rightOcc) - (rightOcc > 0 ? gutter : 16);
  const freeW = Math.max(0, maxX - minX);
  const maxWidth = Math.max(180, Math.floor(freeW));
  const wraps = barW > maxWidth + 0.5;
  const effW = Math.min(barW, maxWidth);
  const centerLeft = stageW / 2 - effW / 2;
  const clampedLeft =
    effW <= freeW ? Math.min(Math.max(centerLeft, minX), maxX - effW) : minX + (freeW - effW) / 2;
  const shiftX = Math.round((clampedLeft - centerLeft) * 10) / 10;
  const hintBottom = Math.max(76, Math.ceil(barH) + 24);
  return { maxWidth, shiftX, wraps, hintBottom };
}
