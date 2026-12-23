// A part of the app that could not be fetched (a tab open across a release) is not a design that cannot be drawn.
import { describe, expect, it } from 'vitest';
import { isLoadFailure } from '../src/ui/loadFailure';

describe('a part that did not load', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/SketchView2D-DqKEUEOb.js',
    'error loading dynamically imported module: https://x/assets/SketchView2D-DqKEUEOb.js',
    'Importing a module script failed.',
    "'text/html' is not a valid JavaScript MIME type.",
    'Unable to preload CSS for /assets/Plan2D-abc.css',
  ])('knows the browser saying: %s', (m) => expect(isLoadFailure(new TypeError(m))).toBe(true));

  it('leaves an error in drawing a design as one', () => {
    expect(isLoadFailure(new TypeError("Cannot read properties of null (reading 'o')"))).toBe(false);
    expect(isLoadFailure(undefined)).toBe(false);
  });
});
