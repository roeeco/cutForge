// M0: Schema v12 data model invariants — preserved Panel.part metadata, handEdited sensitivity,
// autoConnect motion boundaries, and removePanelRecord cleanup vs customized helper retention.
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { MATERIALS } from '../src/model/materials';
import {
  addDetail,
  addPartBoard,
  addPlacedPanel,
  addRootPanel,
  autoConnect,
  createDesign,
  solve,
} from '../src/model/ops';
import { removePanelRecord } from '../src/model/place';
import { SCHEMA_VERSION } from '../src/model/types';
import { matePanels, motionBoundaryPairs } from '../src/model/mate';
import { handEdited } from '../src/templates/detach';
import { generate, templateById, defaults } from '../src/templates/registry';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M0: motion data model & solver boundaries', () => {
  it('bumps SCHEMA_VERSION to 12', () => {
    expect(SCHEMA_VERSION).toBe(12);
  });

  it('preserves Panel.part metadata and center on boards created by addPartBoard', () => {
    const d = createDesign(PLY);
    const gid = addPartBoard(d, { kind: 'gear', p: { teeth: 18, module: 2, bore: 4.6, spokes: 4 } }, 60, 40)!;
    expect(gid).toBeTruthy();
    const gp = d.panels[gid];
    expect(gp.part?.kind).toBe('gear');
    expect(gp.part?.p.teeth).toBe(18);
    expect(gp.part?.p.module).toBe(2);
    expect(gp.part?.center.x).toBeGreaterThan(10);
    expect(gp.part?.center.y).toBeGreaterThan(10);
  });

  it('marks template design as handEdited when a motion or mate is added', () => {
    const tpl = templateById('box')!;
    const a = generate(tpl, PLY, defaults(tpl));
    const baseId = Object.values(a.trays)[0].baseId;
    const b = produce(a, (draft) => {
      const other = addRootPanel(draft, 200, 0, 50, 50);
      draft.motions = {
        m1: { id: 'm1', kind: 'spin', anchorId: baseId, moverId: other, at: { x: 20, y: 20 }, fastener: 'self' },
      };
    });
    expect(handEdited(a, b)).toBe(true);

    const c = produce(a, (draft) => {
      const extra = addRootPanel(draft, 200, 0, 50, 50);
      matePanels(draft, { kind: 'face', panelId: baseId, side: 1 }, { kind: 'face', panelId: extra, side: 1 }, { mode: 'motion' });
    });
    expect(handEdited(a, c)).toBe(true);
  });

  it('guards autoConnect boundaries across active motion pairs', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const standing = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 10, y: 20, rot: 0, side: 1 }, 60, 40)!;
    // Disconnect static auto-seams first, then register motion boundary and run autoConnect
    d.connections = {};
    d.motions = {
      m1: {
        id: 'm1',
        kind: 'swing',
        anchorId: base,
        moverId: standing,
        style: 'knuckle',
        fastener: 'self',
      },
    };
    expect(motionBoundaryPairs(d).size).toBe(1);
    autoConnect(d);
    expect(Object.keys(d.connections)).toEqual([]);
  });

  it('cleans up motions, couplings, mates, and uncustomized helpers while preserving customized helpers on panel removal', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 100, 80);
    const b = addRootPanel(d, 0, 0, 40, 40);
    const c = addRootPanel(d, 150, 0, 40, 40);
    matePanels(d, { kind: 'face', panelId: a, side: 1 }, { kind: 'face', panelId: c, side: 1 });

    const pinPlain = addRootPanel(d, 200, 0, 15, 10);
    d.panels[pinPlain].mechHelper = { motionId: 'mot_1', role: 'snapPin' };

    const pinCustom = addRootPanel(d, 230, 0, 15, 10);
    d.panels[pinCustom].mechHelper = { motionId: 'mot_1', role: 'keeperWasher', customized: true };
    addDetail(d, pinCustom, 'circle', 'cut', 7.5, 5, 3, 3);

    d.motions = {
      mot_1: { id: 'mot_1', kind: 'spin', anchorId: a, moverId: b, at: { x: 40, y: 40 }, fastener: 'self', helperIds: [pinPlain, pinCustom] },
      mot_2: { id: 'mot_2', kind: 'spin', anchorId: a, moverId: c, at: { x: 80, y: 40 }, fastener: 'self' },
    };
    d.couplings = {
      cp_1: { id: 'cp_1', kind: 'spurGear', driverMotionId: 'mot_1', followerMotionId: 'mot_2', ratio: -1 },
    };
    solve(d);

    removePanelRecord(d, b);
    expect(d.motions!.mot_1).toBeUndefined();
    expect(d.motions!.mot_2).toBeDefined();
    expect(d.couplings!.cp_1).toBeUndefined();
    expect(d.panels[pinPlain]).toBeUndefined();
    expect(d.panels[pinCustom]).toBeDefined();
    expect(d.panels[pinCustom].mechHelper).toBeUndefined();

    removePanelRecord(d, a);
    expect(d.motions!.mot_2).toBeUndefined();
    expect(d.panels[c].mate).toBeUndefined();
  });
});
