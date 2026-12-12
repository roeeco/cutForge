// M0: Schema v12 serialization round-trip, v11 -> v12 migration, and DamagedError structural validation.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addDetail, addPartBoard, addRootPanel, createDesign, solve } from '../src/model/ops';
import { matePanels } from '../src/model/mate';
import { parseProject, ProjectError, serializeProject } from '../src/model/serialize';
import { SCHEMA_VERSION } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M0: motion file migration and validation', () => {
  it('round-trips motions, couplings, Panel.mate, Panel.part, and Panel.mechHelper through v12 serialize/parse', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 140, 100);
    addDetail(d, base, 'circle', 'cut', 40, 50, 5, 5);
    const g1 = addPartBoard(d, { kind: 'gear', p: { teeth: 18, module: 2, bore: 4.6, spokes: 4 } }, 80, 50)!;
    const g2 = addPartBoard(d, { kind: 'gear', p: { teeth: 24, module: 2, bore: 4.6, spokes: 4 } }, 140, 50)!;
    const helper = addRootPanel(d, 180, 0, 14, 14);
    d.panels[helper].mechHelper = { motionId: 'mot_a', role: 'snapPin' };

    matePanels(d, { kind: 'face', panelId: base, side: 1, at: { x: 40, y: 50 } }, { kind: 'gear', panelId: g1 }, { mode: 'motion' });
    d.motions = {
      mot_a: { id: 'mot_a', kind: 'spin', anchorId: base, moverId: g1, at: { x: 40, y: 50 }, fastener: 'self', helperIds: [helper] },
      mot_b: { id: 'mot_b', kind: 'spin', anchorId: base, moverId: g2, at: { x: 90, y: 50 }, fastener: 'splitPin' },
    };
    d.couplings = {
      cp_1: { id: 'cp_1', kind: 'spurGear', driverMotionId: 'mot_a', followerMotionId: 'mot_b', ratio: -0.75, module: 2, z1: 18, z2: 24 },
    };
    solve(d);

    const parsed = parseProject(serializeProject(d));
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.panels[g1].part?.kind).toBe('gear');
    expect(parsed.panels[g1].mate?.mode).toBe('motion');
    expect(parsed.panels[helper].mechHelper).toEqual({ motionId: 'mot_a', role: 'snapPin' });
    expect(parsed.motions?.mot_a.fastener).toBe('self');
    expect(parsed.motions?.mot_b.fastener).toBe('splitPin');
    expect(parsed.couplings?.cp_1.ratio).toBe(-0.75);
  });

  it('migrates v11 project files to v12 cleanly', () => {
    const d = createDesign(PLY);
    addRootPanel(d, 0, 0, 80, 60);
    const v11 = JSON.parse(serializeProject(d));
    v11.schemaVersion = 11;
    v11.design.schemaVersion = 11;
    const parsed = parseProject(JSON.stringify(v11));
    expect(parsed.schemaVersion).toBe(12);
  });

  it('rejects forbidden non-hardware-free fasteners and drops dangling motion/mate references', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 100, 80);
    const b = addRootPanel(d, 150, 0, 40, 40);
    d.motions = {
      mot_bad: { id: 'mot_bad', kind: 'spin', anchorId: a, moverId: b, at: { x: 20, y: 20 }, fastener: 'dowel' as never },
    };
    const badText = serializeProject(d);
    expect(() => parseProject(badText)).toThrow(ProjectError);

    // Dangling motion / mate IDs are safely pruned on load
    const d2 = createDesign(PLY);
    const p1 = addRootPanel(d2, 0, 0, 100, 80);
    const p2 = addRootPanel(d2, 120, 0, 40, 40);
    d2.motions = {
      mot_orphan: { id: 'mot_orphan', kind: 'spin', anchorId: p1, moverId: 'p_missing', at: { x: 20, y: 20 }, fastener: 'splitPin' },
    };
    d2.couplings = {
      cp_orphan: { id: 'cp_orphan', kind: 'spurGear', driverMotionId: 'mot_orphan', followerMotionId: 'mot_orphan', ratio: -1 },
    };
    d2.panels[p2].mate = {
      id: 'mt_orphan',
      anchor: { kind: 'face', panelId: 'p_missing', side: 1 },
      mover: { kind: 'face', panelId: p2, side: 1 },
      mode: 'fixed',
    };
    const cleaned = parseProject(serializeProject(d2));
    expect(cleaned.motions?.mot_orphan).toBeUndefined();
    expect(cleaned.couplings?.cp_orphan).toBeUndefined();
    expect(cleaned.panels[p2].mate).toBeUndefined();
  });
});
