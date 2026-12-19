// Pure colour helpers for the Build-from-shapes primitive tiles.

/** Single accent colour shared by all primitive tiles while placing solids (matches --accent). */
export const SOLID_TILE_COLOR = '#15706b';
/** Neutral grey base used for primitive tiles while placing holes. */
export const HOLE_TILE_COLOR = '#9aa3ad';

/** Tile thumbnail colour in the shapes picker: monochrome accent for solid mode, hole grey for hole mode. */
export const shapeTileColor = (nextHole: boolean): string =>
  nextHole ? HOLE_TILE_COLOR : SOLID_TILE_COLOR;
