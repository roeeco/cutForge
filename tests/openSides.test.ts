// ONE_FRAME_PLAN.md U2: a side left open is the design's own (`Design.faces`), chosen on the shape before Make or on a
// board after it; Make reads it for either kind, a merged face is open when any part is, and an older file's
// `make.open` is read into it.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { MATERIALS } from '../src/model/materials';
import { useStore } from '../src/store/store';
import { makeNow } from '../src/make/run';
import { facesChanged, isOpenKey, migrateFaces, refsOf, setFacesOpen } from '../src/make/faces';
import { shapesChanged } from '../src/make/can';
import { faceAt, refOf, stagePoly } from '../src/sculpt/ui/FacePick';
import { parseProject, serializeProject } from '../src/model/serialize';
import type { Design } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

const st = () => useStore.getState();
function start(m = MATERIALS[0], two = false): string {
  const d = createWaffleDesign(m);
  const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
  if (two) addShape(d, primitiveShape('box', { x: 60, z: 0, w: 60, d: 60 }, 60));
  st().replaceDesign(d);
  return id;
}
const made = () => st().design;

describe('a side opened on the shape, before Make', () => {
  it('is left open by Fold it, and by Build from boards after it', async () => {
    const id = start(MATERIALS[2]);
    st().apply((d) => void setFacesOpen(d as Design, [`${id}:top`], true));
    expect(await makeNow('fold', {}, { play: false })).toBe(true);
    expect(made().make!.open).toEqual([`${id}:top`]);
    expect(made().panels[`f:${id}:top`]).toBeUndefined();
    expect(made().order).toHaveLength(5);
    expect(await makeNow('boards', {}, { play: false })).toBe(true);
    expect(made().make!.as).toBe('boards');
    expect(made().make!.open).toEqual([`${id}:top`]);
    expect(made().order).toHaveLength(5);
  });

  it('closed on the shape, the next Make closes it; the Make button knows the sides changed', async () => {
    const id = start();
    st().apply((d) => void setFacesOpen(d as Design, [`${id}:top`], true));
    await makeNow('fold', {}, { play: false });
    expect(shapesChanged(made())).toBe(false);
    st().apply((d) => void setFacesOpen(d as Design, [`${id}:top`], false));
    expect(facesChanged(made())).toBe(true);
    expect(shapesChanged(made())).toBe(true);
    await makeNow('fold', {}, { play: false });
    expect(made().make!.open).toBeUndefined();
    expect(made().order).toHaveLength(6);
  });

  it('a hole’s side cannot be opened', () => {
    start();
    st().apply((d) => void setFacesOpen(d as Design, ['hole:s1:top'], true));
    expect(made().faces).toBeUndefined();
  });
});

describe('a side left open on a board, after Make', () => {
  it('is written to the design’s faces, and its own Close closes it', async () => {
    const id = start();
    await makeNow('fold', {}, { play: false });
    // *Leave this face open* on the front wall's card
    await makeNow('fold', { open: [...(made().make!.open ?? []), `${id}:+z`] }, { play: false });
    expect(made().faces).toEqual({ [`${id}:+z`]: { state: 'open' } });
    expect(made().order).toHaveLength(5);
    // the Make card's Close for that side
    await makeNow('fold', { open: made().make!.open!.filter((k) => k !== `${id}:+z`) }, { play: false });
    expect(made().faces).toBeUndefined();
    expect(made().order).toHaveLength(6);
  });
});

describe('merged faces', () => {
  it('two boxes side by side: opening one box’s top opens the merged top; closing it clears both parts', async () => {
    const id = start(MATERIALS[3], true);
    st().apply((d) => void setFacesOpen(d as Design, [`${id}:top`], true));
    await makeNow('boards', {}, { play: false });
    const top = made().make!.open![0];
    expect(top.split('+')).toHaveLength(2);
    expect(isOpenKey(made(), top)).toBe(true);
    // Make wrote both parts; closing the merged side clears both
    expect(Object.keys(made().faces!)).toHaveLength(2);
    st().apply((d) => void setFacesOpen(d as Design, refsOf(top), false));
    expect(made().faces).toBeUndefined();
  });
});

describe('picking a side on the stage', () => {
  it('a hit on the box’s top and on its front gives those faces, by the box’s own reference', () => {
    const id = start();
    const P = stagePoly(made())!;
    const top = faceAt(P, [5, 60, 5], [0, 1, 0])!;
    expect(refOf(top, id)).toBe(`${id}:top`);
    const front = faceAt(P, [0, 30, 30], [0, 0, 1])!;
    expect(refOf(front, id)).toBe(`${id}:+z`);
    // a point off the face: nothing
    expect(faceAt(P, [500, 60, 5], [0, 1, 0])).toBeNull();
  });
});

describe('files', () => {
  it('an older file’s make.open is read into faces; faces are saved and read back', async () => {
    const id = start();
    st().apply((d) => void setFacesOpen(d as Design, [`${id}:top`], true));
    await makeNow('fold', {}, { play: false });
    const back = parseProject(serializeProject(made()));
    expect(back.faces).toEqual({ [`${id}:top`]: { state: 'open' } });
    // the same file from before U2: no faces, only make.open
    const old = JSON.parse(serializeProject(made()));
    delete old.faces;
    const d = parseProject(JSON.stringify(old));
    expect(d.faces).toEqual({ [`${id}:top`]: { state: 'open' } });
    const x = { make: { as: 'fold', open: ['cut', 'lid/cut'] } } as unknown as Design;
    migrateFaces(x);
    expect(x.faces).toBeUndefined();
  });
});
