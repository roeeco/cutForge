import { describe, expect, it } from 'vitest';
import {
  HOLE_TILE_COLOR,
  SOLID_TILE_COLOR,
  shapeTileColor,
} from '../src/sculpt/ui/tileColors';

describe('Shape tile colour rules', () => {
  it('uses a single monochrome accent colour for solid tiles', () => {
    expect(shapeTileColor(false)).toBe(SOLID_TILE_COLOR);
    expect(shapeTileColor(false)).not.toBe(HOLE_TILE_COLOR);
  });

  it('uses the distinct hole colour for hole mode tiles', () => {
    expect(shapeTileColor(true)).toBe(HOLE_TILE_COLOR);
  });
});
