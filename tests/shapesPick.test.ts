// SHAPES_STUDIO_PLAN.md P2–P3: combining two shapes as asked, in one step, and picking the second shape with a click.
import { beforeEach, describe, expect, it } from 'vitest';
import { addShape, combineAs, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { activePartner, pickPartner, startPartner, stopPartner } from '../src/sculpt/ui/commands';
import { useStore } from '../src/store/store';
import { MATERIALS } from '../src/model/materials';
import type { Design } from '../src/model/types';

function twoShapes(): { d: Design; box: string; cyl: string } {
  const d = createWaffleDesign(MATERIALS[3]);
  const box = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 120, d: 80 }, 70));
  const cyl = addShape(d, primitiveShape('cylinder', { x: 30, z: 0, w: 50, d: 50 }, 110));
  return { d, box, cyl };
}

describe('combineAs', () => {
  it('cuts one shape out of the other: the cutter becomes a hole, both one group', () => {
    const { d, box, cyl } = twoShapes();
    const g = combineAs(d, [box], [cyl])!;
    expect(g).toBeTruthy();
    expect(d.sculpt!.order).toEqual([g]);
    expect(d.sculpt!.shapes[g].children!.sort()).toEqual([box, cyl].sort());
    expect(d.sculpt!.shapes[cyl].hole).toBe(true);
    expect(d.sculpt!.shapes[box].hole).toBeUndefined();
  });
  it('the other way round turns the old hole back into a solid', () => {
    const { d, box, cyl } = twoShapes();
    d.sculpt!.shapes[cyl].hole = true;
    combineAs(d, [cyl], [box]);
    expect(d.sculpt!.shapes[cyl].hole).toBeUndefined();
    expect(d.sculpt!.shapes[box].hole).toBe(true);
  });
  it('joins: every shape solid', () => {
    const { d, box, cyl } = twoShapes();
    d.sculpt!.shapes[cyl].hole = true;
    combineAs(d, [box, cyl], []);
    expect(d.sculpt!.shapes[cyl].hole).toBeUndefined();
    expect(d.sculpt!.order.length).toBe(1);
  });
  it('changes nothing when the shapes are at different levels, or there is no solid', () => {
    const { d, box, cyl } = twoShapes();
    const third = addShape(d, primitiveShape('box', { x: 200, z: 0, w: 20, d: 20 }, 20));
    groupShapes(d, [box, cyl]);
    const before = JSON.stringify(d.sculpt);
    expect(combineAs(d, [box], [third])).toBeNull();
    expect(combineAs(d, [], [third, box])).toBeNull();
    expect(JSON.stringify(d.sculpt)).toBe(before);
  });
});

describe('picking a second shape with a click', () => {
  let box: string, cyl: string;
  beforeEach(() => {
    const t = twoShapes();
    box = t.box;
    cyl = t.cyl;
    const st = useStore.getState();
    useStore.setState({ design: t.d, tool: 'select', selection: { kind: 'shape', id: box, ids: [box] } });
    st.setSculpt({ stage: 'shape', partner: null });
  });
  it('select: the click adds the shape to the selection and ends the pick', () => {
    startPartner('select');
    expect(activePartner(useStore.getState())?.from).toBe(box);
    expect(pickPartner(box)).toBe(true); // the first shape again: ignored, still picking
    expect(activePartner(useStore.getState())).not.toBeNull();
    expect(pickPartner(cyl)).toBe(true);
    const s = useStore.getState();
    expect(s.selection?.kind === 'shape' && s.selection.ids).toEqual([box, cyl]);
    expect(activePartner(s)).toBeNull();
  });
  it('cut: the selected hole is combined with the shape clicked', () => {
    useStore.getState().apply((d) => void ((d as Design).sculpt!.shapes[box].hole = true));
    startPartner('cut');
    pickPartner(cyl);
    const d = useStore.getState().design;
    expect(d.sculpt!.order.length).toBe(1);
    expect(d.sculpt!.shapes[box].hole).toBe(true);
    expect(d.sculpt!.shapes[cyl].hole).toBeUndefined();
  });
  it('a new selection or another tool ends it; a click then is an ordinary click', () => {
    startPartner('select');
    useStore.setState({ selection: { kind: 'shape', id: cyl, ids: [cyl] } });
    expect(activePartner(useStore.getState())).toBeNull();
    expect(pickPartner(box)).toBe(false);
    stopPartner();
    expect(useStore.getState().sculpt.partner).toBeNull();
  });
});

describe('the overlap a Combine works on', () => {
  it('is the common volume of two shapes, and follows a move; none when they only sit apart', async () => {
    const { kernel } = await import('../src/sculpt/kernel');
    const { overlapOf } = await import('../src/sculpt/ui/geom');
    const { moveShapes } = await import('../src/sculpt/ops');
    const k = await kernel();
    const { d, box, cyl } = twoShapes();
    // the cylinder (Ø50, 110 tall) stands in the box (70 tall) right through: its lower 70 mm overlap
    const v0 = overlapOf(k, d.sculpt!, box, cyl)!.volume();
    expect(v0).toBeGreaterThan(0.95 * Math.PI * 25 * 25 * 70);
    expect(v0).toBeLessThan(Math.PI * 25 * 25 * 70 + 1);
    // moved half out past the box's end (x 60): less overlap
    moveShapes(d, [cyl], [30, 0, 0]);
    const v1 = overlapOf(k, d.sculpt!, box, cyl)!.volume();
    expect(v1).toBeLessThan(v0 * 0.7);
    // moved clear: none
    moveShapes(d, [cyl], [200, 0, 0]);
    expect(overlapOf(k, d.sculpt!, box, cyl)).toBeNull();
  });
});
