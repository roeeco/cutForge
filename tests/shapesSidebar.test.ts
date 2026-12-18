import { describe, expect, it } from 'vitest';
import { shapeColor } from '../src/sculpt/ui/colors';
import {
  HOLE_TILE_COLOR,
  SOLID_TILE_COLOR,
  hoverPreviewColor,
  sidebarTileColor,
} from '../src/sculpt/ui/ShapesSidebar';

describe('ShapesSidebar colour rules', () => {
  it('uses a single monochrome accent colour for solid sidebar tiles', () => {
    expect(sidebarTileColor(false)).toBe(SOLID_TILE_COLOR);
    expect(sidebarTileColor(false)).not.toBe(HOLE_TILE_COLOR);
  });

  it('uses the distinct hole colour for hole mode sidebar tiles', () => {
    expect(sidebarTileColor(true)).toBe(HOLE_TILE_COLOR);
  });

  it('shows each shape placement colour in solid hover tooltips and hole colour in hole mode', () => {
    for (let i = 0; i < 12; i++) {
      expect(hoverPreviewColor(i, false)).toBe(shapeColor(i));
      expect(hoverPreviewColor(i, true)).toBe(HOLE_TILE_COLOR);
    }
    const uniqueSolid = new Set(Array.from({ length: 8 }, (_, i) => hoverPreviewColor(i, false)));
    expect(uniqueSolid.size).toBeGreaterThan(1);
  });
});
