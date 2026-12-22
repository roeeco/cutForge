// Pure colour helpers for the Build-from-shapes primitive tiles.

/** Single colour shared by all primitive tiles while placing solids: the rail's teal, light enough for its shaded faces to read. */
export const SOLID_TILE_COLOR = '#189086';
/** Neutral grey base used for primitive tiles while placing holes. */
export const HOLE_TILE_COLOR = '#7c8794';

/** Tile thumbnail colour in the shapes picker: monochrome accent for solid mode, hole grey for hole mode. */
export const shapeTileColor = (nextHole: boolean): string =>
  nextHole ? HOLE_TILE_COLOR : SOLID_TILE_COLOR;
