// ONE_FRAME_PLAN.md U5: the workbench in Quick build, shapes standing on shapes, and the two ways to make the form
// shown before anything is made.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, moveShapes, primitiveShape, restack, standBase, standTop, updateShape } from '../src/sculpt/ops';
import { checkSculpt } from '../src/sculpt/check';
import { MATERIALS } from '../src/model/materials';
import { useStore } from '../src/store/store';
import { featureState } from '../src/easy/features';
import { dryMake, previewKey } from '../src/make/preview';
import { makeNow } from '../src/make/run';
import { buildPieces } from '../src/model/pieces';
import { parseProject, serializeProject } from '../src/model/serialize';
import type { Design } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

const st = () => useStore.getState();
const card = MATERIALS.find((m) => m.id === 'card-0.5')!;
const ply = MATERIALS.find((m) => m.id === 'ply-3')!;

/** A box 60 tall, and a cylinder standing on its top. */
function tower(): { d: Design; base: string; top: string } {
  const d = createWaffleDesign(card);
  const base = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
  const top = addShape(d, { ...primitiveShape('cylinder', { x: 0, z: 0, w: 30, d: 30, y: 60 }, 20), on: base });
  return { d, base, top };
}

describe('Quick build has the workbench, with Select and Shapes', () => {
  it('Build from shapes is offered in Quick build; Sketch, Radius and the protractor stay Workshop’s', () => {
    expect(featureState('start.shapes', 'quick')).toBe('show');
    expect(featureState('start.shapes', 'workshop')).toBe('show');
    // Guided keeps its two ready shapes (the plan's question 4)
    expect(featureState('start.shapes', 'guided')).toBe('hide');
    expect(featureState('sculpt.tools', 'quick')).toBe('hide');
    expect(featureState('sculpt.tools', 'guided')).toBe('hide');
    expect(featureState('sculpt.tools', 'workshop')).toBe('show');
  });
});

describe('a shape standing on a shape', () => {
  it('stands in the middle of a primitive’s top; a turned shape, a group or an extrusion has none', () => {
    const { d, base } = tower();
    expect(standTop(d.sculpt!.shapes[base])).toEqual([0, 60, 0]);
    const s = d.sculpt!.shapes[base];
    expect(standTop({ ...s, stretch: [1, 1.5, 1] })).toEqual([0, 90, 0]);
    expect(standTop({ ...s, q: [0, 0, Math.SQRT1_2, Math.SQRT1_2] })).toBeNull();
    expect(standTop({ ...s, kind: 'extrude', size: undefined })).toBeNull();
    expect(standBase(d.sculpt!, base, 60)).toBe(base);
    // a click lower down on the side is not its top
    expect(standBase(d.sculpt!, base, 30)).toBeNull();
  });

  it('follows its base when the base is made taller or shorter, in the same undo step', () => {
    const { d, base, top } = tower();
    st().replaceDesign(d);
    const past = st().past.length;
    st().apply((x) => updateShape(x as Design, base, { size: [60, 90, 60] }));
    expect(st().design.sculpt!.shapes[top].at).toEqual([0, 90, 0]);
    expect(st().design.sculpt!.shapes[top].on).toBe(base);
    expect(st().past.length).toBe(past + 1);
    // a preview (a height handle dragged) carries it too, and the undo puts both back
    st().preview((x) => updateShape(x as Design, base, { size: [60, 40, 60] }));
    expect(st().design.sculpt!.shapes[top].at[1]).toBe(40);
    st().commit();
    st().undo();
    expect(st().design.sculpt!.shapes[top].at[1]).toBe(90);
    st().undo();
    expect(st().design.sculpt!.shapes[top].at[1]).toBe(60);
  });

  it('a stack of three follows from the bottom up', () => {
    const { d, base, top } = tower();
    const third = addShape(d, { ...primitiveShape('box', { x: 0, z: 0, w: 10, d: 10, y: 80 }, 10), on: top });
    st().replaceDesign(d);
    st().apply((x) => updateShape(x as Design, base, { size: [60, 70, 60] }));
    expect(st().design.sculpt!.shapes[top].at[1]).toBe(70);
    expect(st().design.sculpt!.shapes[third].at[1]).toBe(90);
  });

  it('dragged off the top, lifted, or its base deleted: it stands on nothing from then on', () => {
    const { d, base, top } = tower();
    st().replaceDesign(d);
    // moved about on the top, it stays on it
    st().apply((x) => moveShapes(x as Design, [top], [20, 0, -20]));
    expect(st().design.sculpt!.shapes[top].on).toBe(base);
    // off the footprint
    st().apply((x) => moveShapes(x as Design, [top], [40, 0, 0]));
    expect(st().design.sculpt!.shapes[top].on).toBeUndefined();
    st().apply((x) => updateShape(x as Design, base, { size: [60, 90, 60] }));
    expect(st().design.sculpt!.shapes[top].at[1]).toBe(60);
    // lifted
    const t2 = tower();
    st().replaceDesign(t2.d);
    st().apply((x) => moveShapes(x as Design, [t2.top], [0, 15, 0]));
    expect(st().design.sculpt!.shapes[t2.top]).toMatchObject({ at: [0, 75, 0] });
    expect(st().design.sculpt!.shapes[t2.top].on).toBeUndefined();
    // its base deleted
    const t4 = tower();
    st().replaceDesign(t4.d);
    st().apply((x) => void delete (x as Design).sculpt!.shapes[t4.base]);
    expect(st().design.sculpt!.shapes[t4.top].on).toBeUndefined();
    expect(st().design.sculpt!.shapes[t4.top].at[1]).toBe(60);
    // the base lifted with it: still on it
    const t3 = tower();
    st().replaceDesign(t3.d);
    st().apply((x) => moveShapes(x as Design, [t3.base, t3.top], [0, 10, 0]));
    expect(st().design.sculpt!.shapes[t3.top]).toMatchObject({ at: [0, 70, 0], on: t3.base });
  });

  it('a file keeps it; a bad or looping one stands on nothing', () => {
    const { d, base, top } = tower();
    const back = parseProject(serializeProject(d));
    expect(back.sculpt!.shapes[top].on).toBe(base);
    const bad = structuredClone(d) as Design;
    (bad.sculpt!.shapes[top] as any).on = 'nope';
    checkSculpt(bad);
    expect(bad.sculpt!.shapes[top].on).toBeUndefined();
    // a loop: each on the other; one of them is let go
    const loop = structuredClone(d) as Design;
    loop.sculpt!.shapes[base].on = top;
    restack(loop.sculpt!);
    expect([loop.sculpt!.shapes[base].on, loop.sculpt!.shapes[top].on].filter(Boolean).length).toBe(1);
    // an older file without it reads as before
    const old = structuredClone(d) as Design;
    delete old.sculpt!.shapes[top].on;
    checkSculpt(old);
    expect(old.sculpt!.shapes[top].at).toEqual([0, 60, 0]);
  });
});

describe('the two ways to make it, shown before Make', () => {
  it('a dry run counts the pieces and names the board, with no change to the design', async () => {
    const d = createWaffleDesign(card);
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
    st().replaceDesign(d);
    const before = st().design;
    const past = st().past.length;
    const fold = await dryMake(before, 'fold');
    const boards = await dryMake(before, 'boards');
    expect(fold).toMatchObject({ n: 1, material: { kind: 'card' } });
    expect(boards).toMatchObject({ n: 6, material: { id: ply.id } });
    // the picture is the SVG illustration when the made design has one, else none here (no WebGL in this run)
    expect(fold!.picture === null || fold!.picture.startsWith('data:image/')).toBe(true);
    expect(st().design).toBe(before);
    expect(st().past.length).toBe(past);
    // asked again, the same answer, kept
    expect(dryMake(before, 'fold')).toBe(dryMake(before, 'fold'));
    // the count is the one Make then gives
    await makeNow('fold', {}, { play: false });
    expect(buildPieces(st().design).length).toBe(fold!.n);
  });

  it('its key follows what Make reads: the shapes, the open sides and the board', () => {
    const d = createWaffleDesign(card);
    const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
    const k0 = previewKey(d, 'fold');
    const taller = structuredClone(d) as Design;
    taller.sculpt!.shapes[id].size = [60, 80, 60];
    expect(previewKey(taller, 'fold')).not.toBe(k0);
    const open = structuredClone(d) as Design;
    open.faces = { [`${id}:+y`]: { state: 'open' } };
    expect(previewKey(open, 'fold')).not.toBe(k0);
    const named = structuredClone(d) as Design;
    named.name = 'Tower';
    expect(previewKey(named, 'fold')).toBe(k0);
  });

  it('nothing to make: no answer', async () => {
    expect(await dryMake(createWaffleDesign(card), 'fold')).toBeNull();
  });
});
