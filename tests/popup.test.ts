import { describe, expect, it } from 'vitest';
import { prepareExport } from '../src/export/prepare';
import { pieceCopies } from '../src/model/pack';
import { fabricationDesign, outputPaper } from '../src/popup/fabrication';
import { DEPTH, WIDTH, alignLayer, artBase, artLeft, attachStep, blank, convertBookMode, fitDepth, moveLayer, newLayer, opening, resizeFromCorner, resizeStep, posed, remaining, supportLayout, validOutline } from '../src/popup/model';
import { loadBook, saveBook } from '../src/popup/session';
import { sample, sampleVSlot } from '../src/popup/sample';
import { DEFAULT_CAMERA, projection, turnCamera, vslotWingFrame } from '../src/popup/camera';
import { advanceLesson, isLessonReady, rewindLesson, startLesson, updateLessonFrame } from '../src/popup/lesson';
import { chooseStepSupport, closedReach, layerStep, mechanismConflicts, newStep, resizeSpread, stepCreases, stepPose, vFoldPattern, vFoldPose, type Point3, type Step, type VFold } from '../src/popup/mechanisms';
import { vslotFitX, vslotFrame, vslotGeometry, vslotLayout } from '../src/popup/vslot';

import { DEFAULT_SPREAD, SPREAD_PRESETS } from '../src/popup/sizes';

const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const book = () => sample('Mountain cabin', { cabin: 'Cabin', peaks: 'Peaks', pine: 'Pine', sun: 'Sun' });

describe('parallel fold pop-up', () => {
  it('keeps the support span constant and derives the closed reach from the final outline', () => {
    const model = book();
    const cabin = model.layers.find((layer) => layer.id === 'cabin')!;
    const support = supportLayout(model).supports.get(cabin.id)!;
    for (const angle of [0, 30, 60, 90]) {
      const pose = opening(angle);
      const a = posed(support.x, 0, support.height, pose);
      const b = posed(support.x, cabin.depth, support.height, pose);
      expect(b.z).toBeCloseTo(a.z);
      expect(b.y - a.y).toBeCloseTo(cabin.depth);
    }
    const moved = moveLayer(cabin, cabin.x, 68);
    expect(remaining(moved)).toBe(-10);
    expect(fitDepth(moved)).toBe(53);
    expect(remaining(moveLayer(moved, moved.x, fitDepth(moved)))).toBe(5);
    expect(remaining({ ...moved, lift: 10 })).toBe(-20);
    expect(remaining({ ...moved, outline: moved.outline?.map((p) => ({ x: p.x, y: p.y / 2 })) })).toBe(21);
  });

  it('packs a single spread, three picture cutouts and three scored support strips', () => {
    const model = book();
    const layout = supportLayout(model);
    expect([...layout.supports.values()].map((s) => s.length)).toEqual([61, 76, 90]);
    expect(layout.conflicts.size).toBe(0);
    for (const method of ['hand', 'cutter'] as const) {
      const { design } = fabricationDesign(model, method);
      expect(pieceCopies(design)).toHaveLength(7);
      const output = prepareExport(design);
      expect(output.sheets.flatMap((sheet) => sheet.contours).filter((c) => c.op === 'score')).toHaveLength(10);
      expect(output.sheets.flatMap((sheet) => sheet.prints ?? [])).toHaveLength(4);
      expect(output.sheets.every((s) => s.contours.every((c) => c.contour.segs.every(({ a, b }) =>
        [a, b].every((p) => p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h))))).toBe(true);
    }
  });

  it('rejects crossed outlines and overlapping pictures at the same depth', () => {
    expect(validOutline([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 0 }])).toBe(false);
    const model = book();
    const cabin = model.layers.find((layer) => layer.id === 'cabin')!;
    expect(validOutline(cabin.outline!)).toBe(true);
    const other = newLayer({ ...cabin.art, name: 'New picture' }, 'stand', 113, cabin.depth);
    const overlap = { ...model, layers: [...model.layers, other] };
    const { conflicts } = supportLayout(overlap);
    expect(conflicts.has(cabin.id)).toBe(true);
    expect(conflicts.has(other.id)).toBe(true);
    expect(() => fabricationDesign(overlap, 'hand')).toThrow('support');
  });
});

describe('fold mechanisms', () => {
  it('folds a cut-in step with a rigid rise and run and scores its spine only once', () => {
    const step: Step = { id: 'step', kind: 'step', x: 23, width: 42, depth: 25 };
    const model = { ...blank('Step'), mechanisms: [step] };
    for (const angle of [0, 25, 60, 90]) {
      const { floor, back, ridge } = stepPose(step, angle);
      expect(distance(floor[0], ridge[0])).toBeCloseTo(step.depth);
      expect(distance(back[0], ridge[0])).toBeCloseTo(step.depth);
    }
    expect(stepPose(step, 0).ridge[0].y).toBe(closedReach(step));
    const { design, mountain } = fabricationDesign(model, 'hand');
    const copy = pieceCopies(design)[0];
    expect(pieceCopies(design)).toHaveLength(1);
    expect(copy.contours.filter((c) => c.op === 'cut' && c.role === 'line')).toHaveLength(2);
    expect(copy.contours.filter((c) => c.op === 'score')).toHaveLength(5);
    expect(copy.contours.filter((c) => c.op === 'score' && mountain.has(c.ref?.detailId ?? ''))).toHaveLength(1);
    const spine = design.panels[design.order[0]].lines!.filter((l) => l.type === 'crease' && l.pts.every((p) => p.y === DEPTH));
    expect(spine.map((l) => l.pts.map((p) => p.x))).toEqual([[0, 23], [23, 65], [65, WIDTH]]);
  });

  it('keeps both V-fold faces congruent from closed to open and exports its cutout and matching tab guides', () => {
    const fold: VFold = { id: 'fold', kind: 'vfold', x: 96, size: 42, art: book().layers[0].art };
    const pattern = vFoldPattern(fold);
    const blankEdge = Math.hypot(pattern.ridge.x - pattern.wing.x, pattern.ridge.y - pattern.wing.y);
    for (const angle of [0, 25, 60, 90]) {
      const { root, ridge, floor, back } = vFoldPose(fold, angle);
      expect(distance(root, ridge)).toBeCloseTo(fold.size);
      expect(distance(root, floor)).toBeCloseTo(fold.size);
      expect(distance(root, back)).toBeCloseTo(fold.size);
      expect(distance(ridge, floor)).toBeCloseTo(blankEdge);
      expect(distance(ridge, back)).toBeCloseTo(blankEdge);
    }
    expect(vFoldPose(fold, 0).ridge.y).toBeCloseTo(closedReach(fold));
    expect(vFoldPose(fold, 90).ridge.z).toBeGreaterThan(20);
    const { design, mountain } = fabricationDesign({ ...blank('V-fold'), mechanisms: [fold] }, 'cutter');
    const contours = prepareExport(design).sheets.flatMap((s) => s.contours);
    expect(pieceCopies(design)).toHaveLength(2);
    expect(contours.filter((c) => c.op === 'guide')).toHaveLength(2);
    expect(contours.filter((c) => c.op === 'score')).toHaveLength(4);
    expect(mountain.size).toBe(1);
    expect(prepareExport(design).sheets.flatMap((s) => s.prints ?? [])).toHaveLength(1);
  });

  it('blocks overlapping mechanisms and keeps newly added ones in clear areas when possible', () => {
    const empty = blank('Fold clearance');
    const first = newStep(empty, new Map());
    const placed = { ...empty, mechanisms: [first] };
    const second = newStep(placed, new Map());
    const ready = { ...placed, mechanisms: [first, second] };
    expect(mechanismConflicts(ready, new Map()).size).toBe(0);
    expect(pieceCopies(fabricationDesign(ready, 'hand').design)).toHaveLength(1);
    const overlap = { ...ready, mechanisms: [first, { ...second, x: first.x }] };
    expect(mechanismConflicts(overlap, new Map()).size).toBe(2);
    expect(() => fabricationDesign(overlap, 'hand')).toThrow('mechanism clearance');
  });
});

describe('orbit camera', () => {
  it('round trips input coordinates on each page as the camera swivels', () => {
    for (const yaw of [0, 48, 83, 145, -140, -62]) {
      const view = projection(90, { yaw, tilt: 10 });
      const floor = view.floor(view.at(106, 34));
      const back = view.back(view.at(120, 0, 55));
      expect(floor?.x).toBeCloseTo(106);
      expect(floor?.y).toBeCloseTo(34);
      expect(back?.x).toBeCloseTo(120);
      expect(back?.y).toBeCloseTo(55);
    }
    expect(projection(90).front).toBe(true);
    expect(projection(90, turnCamera(DEFAULT_CAMERA, 180, 0)).front).toBe(false);
    expect(turnCamera(DEFAULT_CAMERA, 360, 0)).toEqual(DEFAULT_CAMERA);
  });
});

describe('integrated step and base sizing', () => {
  it('mounts artwork on the riser without a separate support strip and keeps the closed reach tied to its depth', () => {
    const picture = newLayer({ id: 'sample:cabin', name: 'Cabin', w: 58, h: 62 }, 'stand', 90, 38);
    const base = { ...blank('Step support'), layers: [picture] };
    const layer = chooseStepSupport(base, picture);
    const model = { ...base, layers: [layer] };
    const step = layerStep(layer)!;
    expect(layer.w).toBe(picture.w);
    expect(layer.h).toBe(picture.h);
    expect(step.depth).toBe(layer.depth);
    expect(remaining(layer)).toBeGreaterThanOrEqual(5);
    const layout = supportLayout(model);
    expect(layout.stepMounts.has(layer.id)).toBe(true);
    expect(layout.supports.has(layer.id)).toBe(false);
    expect(layout.conflicts.size).toBe(0);
    expect(mechanismConflicts(model, layout.supports).size).toBe(0);
    const more = moveLayer(layer, layer.x, layer.depth + 5);
    expect(remaining(more)).toBeCloseTo(remaining(layer) - 5);
    expect(layerStep(more)?.height).toBe(step.height);
    expect(artBase(layer)).toBe(0);
    expect(remaining(moveLayer(more, more.x, fitDepth(more)))).toBeGreaterThanOrEqual(5);
    const resized = resizeStep(layer, 26);
    expect(layerStep(resized)?.width).toBe(26);
    expect(resized.w).toBe(layer.w);
    const { design, spread, standing } = fabricationDesign(model, 'hand');
    expect(pieceCopies(design)).toHaveLength(2);
    expect(standing).toHaveLength(0);
    expect(design.panels[spread].lines?.filter((l) => l.type === 'guide')).toHaveLength(1);
    expect(design.panels[spread].lines?.filter((l) => l.type === 'cut')).toHaveLength(2);
  });

  it('sizes the flat spread to each print preset and chooses stock with clearance', () => {
    const model = resizeSpread(blank('A3'), SPREAD_PRESETS.a3);
    const { design, spread } = fabricationDesign(model, 'hand');
    expect(design.panels[spread].w).toBe(277);
    expect(design.panels[spread].h).toBe(400);
    expect(outputPaper(model.size, 'hand').name).toBe('A3');
    expect(outputPaper(model.size, 'cutter').name).toBe('A2');
    expect(outputPaper(SPREAD_PRESETS.a4, 'hand').name).toBe('A4');
    const view = projection(90, DEFAULT_CAMERA, model.size);
    expect(view.floor(view.at(270, 190))?.x).toBeCloseTo(270);
    expect(view.floor(view.at(270, 190))?.y).toBeCloseTo(190);
  });
});

describe('independent steps and artwork transforms', () => {
  it('uses an offset reverse crease for an unequal step and keeps its two faces rigid', () => {
    const step: Step = { id: 'unequal', kind: 'step', x: 30, width: 40, depth: 21, height: 35 };
    const flat = stepCreases(step, DEPTH);
    expect(flat).toEqual({ bottom: 99, middle: 134, top: 155 });
    for (const angle of [0, 45, 90]) {
      const pose = stepPose(step, angle);
      expect(distance(pose.floor[0], pose.ridge[0])).toBeCloseTo(35);
      expect(distance(pose.back[0], pose.ridge[0])).toBeCloseTo(21);
    }
    expect(closedReach(step)).toBe(56);
    const { design, spread, mountain } = fabricationDesign({ ...blank('Unequal'), mechanisms: [step] }, 'hand');
    const lines = design.panels[spread].lines!;
    expect(lines.filter((l) => mountain.has(l.id)).map((l) => l.pts[0].y)).toEqual([flat.middle]);
    expect(lines.filter((l) => l.type === 'cut').map((l) => l.pts.map((p) => p.y))).toEqual([[flat.bottom, flat.top], [flat.bottom, flat.top]]);
  });

  it('aligns artwork inside the riser while retaining valid glue contact and safe overhang', () => {
    const picture = newLayer({ id: 'sample:cabin', name: 'Picture', w: 20, h: 20 }, 'stand');
    const base = attachStep({ ...picture, w: 20, h: 20 }, { x: 55, width: 35, depth: 17, height: 40 });
    expect(artBase(base)).toBe(0);
    const topLeft = alignLayer(base, { horizontal: 'left', vertical: 'top' });
    expect(artLeft(topLeft)).toBeCloseTo(55);
    expect(artBase(topLeft)).toBeCloseTo(20);
    const center = alignLayer(base, { vertical: 'middle' });
    expect(artBase(center)).toBeCloseTo(10);
    const right = alignLayer(base, { horizontal: 'right' });
    expect(artLeft(right)).toBeCloseTo(70);
    expect(supportLayout({ ...blank('Top left'), layers: [topLeft] }).stepMounts.has(topLeft.id)).toBe(true);
    expect(artBase({ ...topLeft, h: 60 })).toBe(0);
  });

  it('resizes with the opposite edge anchored and keeps a stand behind its aligned artwork', () => {
    const picture = newLayer({ id: 'sample:cabin', name: 'Picture', w: 36, h: 24 }, 'stand', 90, 30);
    const resized = resizeFromCorner(picture, { right: false, bottom: false }, 0.7);
    expect(artLeft(resized) + resized.w).toBeCloseTo(artLeft(picture) + picture.w);
    expect(resized.depth).toBe(picture.depth);
    expect(resized.w / resized.h).toBeCloseTo(picture.w / picture.h, 2);
    const aligned = alignLayer({ ...picture, w: 36, h: 24 }, { horizontal: 'right', vertical: 'top' });
    const result = supportLayout({ ...blank('Stand alignment'), layers: [aligned] });
    expect(result.supports.has(aligned.id)).toBe(true);
    expect(artBase(aligned)).toBeGreaterThan(0);
  });
});

describe('180-degree V-slot cutouts', () => {
  const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
  const norm = (a: Point3) => Math.hypot(a.x, a.y, a.z);
  const vBook = () => sampleVSlot('V-slot scene', { cabin: 'Cabin', peaks: 'Peaks', pine: 'Pine', sun: 'Sun' });

  it('keeps rigid orthonormal wing frames from 0 to 180 degrees across lean angles and directions', () => {
    const base = newLayer({ id: 'sample:cabin', name: 'Cabin', w: 58, h: 62 }, 'vslot', 90);
    const variants = [
      { ...base, alpha: 45, beta: 90, dir: 1 as const },
      { ...base, alpha: 35, beta: 70, dir: 1 as const },
      { ...base, alpha: 35, beta: 110, dir: 1 as const },
      { ...base, alpha: 50, beta: 90, dir: -1 as const },
    ];
    for (const layer of variants) {
      const cosBeta = Math.cos((layer.beta ?? 90) * Math.PI / 180);
      for (const angle of [0, 30, 60, 90, 135, 180]) {
        const frame = vslotFrame(layer, angle);
        expect(norm(frame.ridge)).toBeCloseTo(1, 5);
        expect(norm(frame.wF)).toBeCloseTo(1, 5);
        expect(norm(frame.wB)).toBeCloseTo(1, 5);
        expect(dot(frame.ridge, frame.wF)).toBeCloseTo(0, 5);
        expect(dot(frame.ridge, frame.wB)).toBeCloseTo(0, 5);
        expect(dot(frame.ridge, frame.uF)).toBeCloseTo(cosBeta, 5);
        expect(dot(frame.ridge, frame.uB)).toBeCloseTo(cosBeta, 5);
      }
      const open = vslotFrame(layer, 180);
      if (layer.beta === 90) {
        expect(open.ridge.x).toBeCloseTo(0, 5);
        expect(open.ridge.y).toBeCloseTo(0, 5);
        expect(open.ridge.z).toBeCloseTo(1, 5);
        expect(open.mapFloor(10, layer.h).z).toBeCloseTo(layer.h, 4);
      }
      const closed = vslotFrame(layer, 0);
      const geom = vslotGeometry(layer);
      for (const p of geom.rightWing) expect(closed.mapFloor(p.x, p.y).z).toBeCloseTo(0, 5);
      for (const p of geom.leftWing) expect(closed.mapBack(p.x, p.y).z).toBeCloseTo(0, 5);
    }
  });

  it('detects closed-book 4-edge overhang and computes a lateral fix when possible', () => {
    const base = newLayer({ id: 'sample:peaks', name: 'Peaks', w: 60, h: 50 }, 'vslot', 14);
    expect(remaining(base)).toBeLessThan(5);
    const fixX = vslotFitX(base);
    expect(fixX).toBeDefined();
    const fixed = moveLayer(base, fixX!, 0);
    expect(remaining(fixed)).toBeGreaterThanOrEqual(5);

    const rightOver = moveLayer(base, WIDTH - 10, 0);
    expect(remaining(rightOver)).toBeLessThan(5);
    const rightFix = vslotFitX(rightOver);
    expect(rightFix).toBeDefined();
    expect(remaining(moveLayer(rightOver, rightFix!, 0))).toBeGreaterThanOrEqual(5);

    const deepOver = { ...base, x: 90, w: 120, h: 110 };
    expect(remaining(deepOver)).toBeLessThan(0);
    expect(vslotFitX(deepOver)).toBeUndefined();
  });

  it('exports V-slot spread cuts or glue tab guides with mountain ridge and valley tab creases', () => {
    const layer = newLayer({ id: 'sample:cabin', name: 'Cabin', w: 58, h: 62 }, 'vslot', 90);
    const slotModel = { ...blank('V-slot', 'vslot'), layers: [layer] };
    for (const method of ['hand', 'cutter'] as const) {
      const { design, spread, mountain } = fabricationDesign(slotModel, method);
      expect(pieceCopies(design)).toHaveLength(2);
      const spreadLines = design.panels[spread].lines ?? [];
      const cuts = spreadLines.filter((l) => l.type === 'cut');
      expect(cuts).toHaveLength(2);
      expect(cuts[0].pts[0].y + cuts[1].pts[0].y).toBeCloseTo(2 * DEPTH, 4);
      const output = prepareExport(design);
      const scores = output.sheets.flatMap((s) => s.contours).filter((c) => c.op === 'score');
      expect(scores).toHaveLength(4);
      expect(mountain.size).toBe(1);
      expect(output.sheets.flatMap((s) => s.prints ?? [])).toHaveLength(1);
      expect(output.sheets.every((s) => s.contours.every((c) => c.contour.segs.every(({ a, b }) =>
        [a, b].every((p) => p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h))))).toBe(true);
    }

    const tabModel = { ...blank('V-tab', 'vslot'), layers: [{ ...layer, mount: 'tab' as const }] };
    const { design, spread } = fabricationDesign(tabModel, 'hand');
    const spreadLines = design.panels[spread].lines ?? [];
    expect(spreadLines.filter((l) => l.type === 'cut')).toHaveLength(0);
    expect(spreadLines.filter((l) => l.type === 'guide')).toHaveLength(2);
  });

  it('flags overlapping V-slots and missing wing base contact', () => {
    const a = newLayer({ id: 'sample:cabin', name: 'A', w: 50, h: 48 }, 'vslot', 90);
    const b = { ...newLayer({ id: 'sample:peaks', name: 'B', w: 60, h: 50 }, 'vslot', 92), id: 'other' };
    const overlap = { ...blank('Conflict', 'vslot'), layers: [a, b] };
    const layout = vslotLayout(overlap);
    expect(layout.slotConflicts.has(a.id)).toBe(true);
    expect(layout.slotConflicts.has(b.id)).toBe(true);
    expect(() => fabricationDesign(overlap, 'hand')).toThrow('vslot');

    const narrow = { ...a, w: 14, h: 30, outline: [{ x: 0.45, y: 0 }, { x: 0.55, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] };
    const badContact = vslotLayout({ ...blank('Narrow', 'vslot'), layers: [narrow] });
    expect(badContact.contactConflicts.has(narrow.id)).toBe(true);
  });

  it('builds a valid V-slot sample, converts modes, and projects 180-degree spreads in both orientations', () => {
    const sampleScene = vBook();
    expect(vslotLayout(sampleScene).conflicts.size).toBe(0);
    for (const l of sampleScene.layers.filter((x) => x.surface === 'vslot')) {
      expect(remaining(l, sampleScene.size)).toBeGreaterThanOrEqual(5);
    }
    expect(pieceCopies(fabricationDesign(sampleScene, 'hand').design)).toHaveLength(3);

    const parallel = book();
    const converted = convertBookMode(parallel, 'vslot', true);
    expect(converted.mode).toBe('vslot');
    expect(converted.orientation).toBe('vertical');
    expect(converted.layers.filter((l) => l.surface === 'vslot')).toHaveLength(3);
    expect(converted.layers.filter((l) => l.surface === 'back')).toHaveLength(1);
    const backParallel = convertBookMode(converted, 'parallel', true);
    expect(backParallel.mode).toBe('parallel');
    expect(backParallel.layers.filter((l) => l.surface === 'stand')).toHaveLength(3);

    for (const orientation of ['vertical', 'horizontal'] as const) {
      const view = projection(180, DEFAULT_CAMERA, DEFAULT_SPREAD, orientation);
      expect(view.front).toBe(true);
      const floor = view.floor(view.at(96, 44));
      const back = view.back(view.at(110, 0, 52));
      expect(floor?.x).toBeCloseTo(96);
      expect(floor?.y).toBeCloseTo(44);
      expect(back?.x).toBeCloseTo(110);
      expect(back?.y).toBeCloseTo(52);
    }
  });

  it('exports traced inner holes and laser engrave strokes in both 90 and 180 modes and persists them', () => {
    const hole = [{ x: 0.35, y: 0.35 }, { x: 0.65, y: 0.35 }, { x: 0.65, y: 0.65 }, { x: 0.35, y: 0.65 }];
    const stroke = [{ x: 0.25, y: 0.8 }, { x: 0.75, y: 0.8 }];
    const smooth = Array.from({ length: 80 }, (_, i) => {
      const a = (i / 80) * 2 * Math.PI;
      return { x: 0.5 + 0.45 * Math.cos(a), y: 0.5 + 0.45 * Math.sin(a) };
    });
    expect(validOutline(smooth)).toBe(true);

    const stand = { ...newLayer({ id: 'sample:cabin', name: 'Stand', w: 58, h: 62 }, 'stand', 90, 32), outline: smooth, holes: [hole], engraves: [stroke] };
    const vslot = { ...newLayer({ id: 'sample:cabin', name: 'VSlot', w: 58, h: 62 }, 'vslot', 90), holes: [hole], engraves: [stroke] };

    for (const testBook of [
      { ...blank('Stand trace'), layers: [stand] },
      { ...blank('VSlot trace', 'vslot'), layers: [vslot] },
    ]) {
      for (const method of ['hand', 'cutter'] as const) {
        const out = prepareExport(fabricationDesign(testBook, method).design);
        const contours = out.sheets.flatMap((s) => s.contours);
        expect(contours.some((c) => c.op === 'engrave')).toBe(true);
        expect(contours.some((c) => c.op === 'cut' && c.role === 'line')).toBe(true);
      }
      saveBook(testBook);
      const loaded = loadBook('Fallback');
      expect(loaded.layers[0].holes).toHaveLength(1);
      expect(loaded.layers[0].engraves).toHaveLength(1);
    }
  });

  it('round-trips V-slot wing corner coordinates and resizes proportionally around the spine anchor', () => {
    const layer = newLayer({ id: 'sample:cabin', name: 'Cabin', w: 58, h: 62 }, 'vslot', 90);
    for (const orientation of ['vertical', 'horizontal'] as const) {
      const view = projection(180, DEFAULT_CAMERA, DEFAULT_SPREAD, orientation);
      const floorFrame = vslotWingFrame(layer, 180, 'floor', view);
      const backFrame = vslotWingFrame(layer, 180, 'back', view);
      for (const [ax, ay] of [[layer.w, 0], [layer.w, layer.h]] as const) {
        const local = floorFrame.local(floorFrame.at(ax, ay));
        expect(local?.x).toBeCloseTo(ax, 4);
        expect(local?.y).toBeCloseTo(ay, 4);
      }
      for (const [ax, ay] of [[0, 0], [0, layer.h]] as const) {
        const local = backFrame.local(backFrame.at(ax, ay));
        expect(local?.x).toBeCloseTo(ax, 4);
        expect(local?.y).toBeCloseTo(ay, 4);
      }
    }

    const bigger = resizeFromCorner(layer, { right: true, bottom: false }, 1.25);
    expect(bigger.x).toBe(layer.x);
    expect(bigger.w / bigger.h).toBeCloseTo(layer.w / layer.h, 1);
    expect(bigger.w).toBeGreaterThan(layer.w);
  });

  it('splits V-slot wings asymmetrically when fold position is shifted and exports aligned artwork', () => {
    const base = newLayer({ id: 'sample:cabin', name: 'Cabin', w: 58, h: 62 }, 'vslot', 90);
    const shifted = { ...base, fold: 0.35 };
    const geom = vslotGeometry(shifted);
    expect(geom.validContact).toBe(true);
    expect(Math.min(...geom.leftWing.map((p) => p.x))).toBeCloseTo(-0.35 * shifted.w, 3);
    expect(Math.max(...geom.rightWing.map((p) => p.x))).toBeCloseTo(0.65 * shifted.w, 3);

    const view = projection(180, DEFAULT_CAMERA, DEFAULT_SPREAD, 'vertical');
    const floorFrame = vslotWingFrame(shifted, 180, 'floor', view);
    const backFrame = vslotWingFrame(shifted, 180, 'back', view);
    expect(floorFrame.local(floorFrame.at(shifted.w, 0))?.x).toBeCloseTo(shifted.w, 4);
    expect(backFrame.local(backFrame.at(0, 0))?.x).toBeCloseTo(0, 4);

    const model = { ...blank('Shifted fold', 'vslot'), layers: [shifted] };
    expect(prepareExport(fabricationDesign(model, 'cutter').design).sheets.flatMap((s) => s.prints ?? [])).toHaveLength(1);
    saveBook(model);
    expect(loadBook('Fallback').layers[0].fold).toBeCloseTo(0.35, 4);
  });

  it('keeps tutorial progress unlocked after demonstrating overflow and rewinding to fix depth', () => {
    let lesson = startLesson(false);
    expect(isLessonReady(lesson, 10, 5)).toBe(false);
    lesson = updateLessonFrame(lesson, { angle: 90 });
    expect(isLessonReady(lesson, 10, 5)).toBe(true);

    // Step 2: move cabin out to 68 mm, then pull back to 53 mm directly -> stays unlocked
    lesson = advanceLesson(lesson);
    lesson = updateLessonFrame(lesson, { depth: 68 });
    expect(isLessonReady(lesson, -10, 5)).toBe(true);
    lesson = updateLessonFrame(lesson, { depth: 53 });
    expect(isLessonReady(lesson, 5, 5)).toBe(true);

    // Rewind from Step 3 after closing and fix depth on Step 2 -> can advance all the way to finish
    lesson = updateLessonFrame(lesson, { depth: 68 });
    lesson = advanceLesson(lesson);
    lesson = updateLessonFrame(lesson, { angle: 0 });
    expect(isLessonReady(lesson, -10, 5)).toBe(true);
    lesson = rewindLesson(lesson);
    expect(lesson.step).toBe(1);
    lesson = updateLessonFrame(lesson, { depth: 53 });
    expect(isLessonReady(lesson, 5, 5)).toBe(true);
    lesson = advanceLesson(lesson);
    expect(lesson.step).toBe(2);
    expect(isLessonReady(lesson, 5, 5)).toBe(true);
    lesson = advanceLesson(lesson);
    expect(lesson.step).toBe(3);
    expect(isLessonReady(lesson, 5, 5)).toBe(true);
    lesson = advanceLesson(lesson);
    expect(lesson.step).toBe(4);
  });
});
