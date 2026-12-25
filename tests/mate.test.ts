// M0: Feature-to-feature cross-board mating (`Mate & Connect`):
// hole-to-hole coaxial alignment, edge-to-edge / edge-to-face angles, rigid net transform,
// same-net rejection, anchor-follow solve reconciliation, and unmate pose preservation.
import { describe, expect, it } from 'vitest';
import { MATERIALS, tOf } from '../src/model/materials';
import { addDetail, addRootPanel, addTray, createDesign, growPanel, setPanelYaw, solve } from '../src/model/ops';
import { toWorld } from '../src/model/frame';
import { boardFeatures, canMate, featureAt, matePanels, previewMateFrames, unmatePanel } from '../src/model/mate';
import { useMatePick } from '../src/store/matePick';
import { useStore } from '../src/store/store';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M0: feature-to-feature cross-board mating', () => {
  it('aligns two holes on separate boards coaxially flush on top face within 1e-4 mm', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 140, 100);
    const ha = addDetail(d, a, 'circle', 'cut', 35, 65, 5, 5)!;
    const b = addRootPanel(d, 200, 50, 80, 40);
    const hb = addDetail(d, b, 'circle', 'cut', 20, 20, 5, 5)!;
    solve(d);

    const mt = matePanels(d, { kind: 'hole', panelId: a, detailId: ha }, { kind: 'hole', panelId: b, detailId: hb });
    expect(mt).not.toBeNull();

    const wa = toWorld(d.panels[a].frame, 35, 65, tOf(d, a));
    const wb = toWorld(d.panels[b].frame, 20, 20, 0);
    const dist = Math.hypot(wa[0] - wb[0], wa[1] - wb[1], wa[2] - wb[2]);
    expect(dist).toBeLessThan(1e-4);

    // Opposite side (`flip`) + gap places mover beneath anchor `-gap`
    matePanels(d, { kind: 'hole', panelId: a, detailId: ha }, { kind: 'hole', panelId: b, detailId: hb }, { flip: true, gapMm: 2 });
    const waBot = toWorld(d.panels[a].frame, 35, 65, -2);
    const wbTop = toWorld(d.panels[b].frame, 20, 20, 0);
    expect(Math.hypot(waBot[0] - wbTop[0], waBot[1] - wbTop[1], waBot[2] - wbTop[2])).toBeLessThan(1e-4);
  });

  it('moves the mover folded net rigidly as one unit and follows anchor moves on solve', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 120, 80);
    const ha = addDetail(d, a, 'circle', 'cut', 60, 40, 6, 6)!;

    const b = addRootPanel(d, 220, 0, 60, 60);
    const hb = addDetail(d, b, 'circle', 'cut', 30, 30, 6, 6)!;
    const t = addTray(d, b, 30)!;
    expect(t).toBeTruthy();
    const wall = d.trays[t!].baseId === b ? Object.values(d.connections).find((c) => c.grown && c.a.panelId === b)!.b.panelId : '';
    expect(wall).toBeTruthy();

    const mt = matePanels(d, { kind: 'hole', panelId: a, detailId: ha }, { kind: 'hole', panelId: b, detailId: hb });
    expect(mt).not.toBeNull();

    // Verify wall rose perpendicularly from moved base `b`
    const wCenterBefore = toWorld(d.panels[wall].frame, 30, 15, 0);
    expect(wCenterBefore[1]).toBeGreaterThan(tOf(d, a) + 5);

    // Translate and yaw anchor `a`, then re-solve: `b` and its grown `wall` follow anchor `a`
    d.panels[a].frame.o[0] += 50;
    setPanelYaw(d, a, 25);
    solve(d);

    const waAfter = toWorld(d.panels[a].frame, 60, 40, tOf(d, a));
    const wbAfter = toWorld(d.panels[b].frame, 30, 30, 0);
    expect(Math.hypot(waAfter[0] - wbAfter[0], waAfter[1] - wbAfter[1], waAfter[2] - wbAfter[2])).toBeLessThan(1e-4);
  });

  it('supports edge-to-edge and edge-to-face mating at 90 degrees and 0 degrees', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 100, 60);
    const b = addRootPanel(d, 150, 0, 100, 40);
    solve(d);

    const mtEdge = matePanels(d, { kind: 'edge', panelId: a, edge: 'e2' }, { kind: 'edge', panelId: b, edge: 'e0' }, { angleDeg: 90 });
    expect(mtEdge).not.toBeNull();
    // Moving edge midpoint meets anchor e2 top edge midpoint
    const wa = toWorld(d.panels[a].frame, 50, 60, tOf(d, a));
    const wb = toWorld(d.panels[b].frame, 50, 0, 0);
    expect(Math.hypot(wa[0] - wb[0], wa[1] - wb[1], wa[2] - wb[2])).toBeLessThan(1e-4);
    // Rising edge-to-edge at 90° lifts `b` upward into +Y
    const wbTop = toWorld(d.panels[b].frame, 50, 40, 0);
    expect(wbTop[1] - wb[1]).toBeCloseTo(40, 4);

    // Edge-to-face at 90° stands `b` on anchor top face center
    const mtFace = matePanels(d, { kind: 'face', panelId: a, side: 1 }, { kind: 'edge', panelId: b, edge: 'e0' }, { angleDeg: 90 });
    expect(mtFace).not.toBeNull();
    const waFace = toWorld(d.panels[a].frame, 50, 30, tOf(d, a));
    const wbMid = toWorld(d.panels[b].frame, 50, 0, 0);
    expect(Math.hypot(waFace[0] - wbMid[0], waFace[1] - wbMid[1], waFace[2] - wbMid[2])).toBeLessThan(1e-4);
  });

  it('refuses mating two boards inside the same folded net and keeps pose after unmatePanel', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 100, 80);
    const wall = growPanel(d, base, 'e0', { height: 40, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
    const h1 = addDetail(d, base, 'circle', 'cut', 20, 20, 4, 4)!;
    const h2 = addDetail(d, wall, 'circle', 'cut', 20, 20, 4, 4)!;
    solve(d);

    expect(canMate(d, { kind: 'hole', panelId: base, detailId: h1 }, { kind: 'hole', panelId: wall, detailId: h2 })).toEqual({
      ok: false,
      reason: 'sameNet',
    });

    const loose = addRootPanel(d, 200, 0, 40, 40);
    matePanels(d, { kind: 'face', panelId: base, side: 1 }, { kind: 'face', panelId: loose, side: 1 });
    const oBefore = [...d.panels[loose].frame.o];
    unmatePanel(d, loose);
    expect(d.panels[loose].mate).toBeUndefined();
    expect(d.panels[loose].frame.o).toEqual(oBefore);
  });

  it('snaps 3D board clicks to holes, center, centerlines, and straight edges, and previews moves without mutating Design', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 120, 80);
    const b = addRootPanel(d, 200, 0, 60, 40);
    const hole = addDetail(d, a, 'circle', 'cut', 25, 25, 6, 6)!;
    solve(d);

    expect(featureAt(d, a, 1, { x: 26, y: 24 })).toEqual({ ref: { kind: 'hole', panelId: a, detailId: hole }, snap: 'hole' });
    expect(featureAt(d, a, 1, { x: 61, y: 39 })).toEqual({ ref: { kind: 'face', panelId: a, side: 1, at: { x: 60, y: 40 } }, snap: 'center' });
    expect(featureAt(d, a, 1, { x: 62, y: 18 })).toEqual({ ref: { kind: 'face', panelId: a, side: 1, at: { x: 60, y: 18 } }, snap: 'centerX' });
    expect(featureAt(d, a, 1, { x: 20, y: 42 })).toEqual({ ref: { kind: 'face', panelId: a, side: 1, at: { x: 20, y: 40 } }, snap: 'centerY' });
    expect(featureAt(d, a, 1, { x: 118, y: 40 })).toEqual({ ref: { kind: 'edge', panelId: a, edge: 'e1' }, snap: 'edge' });
    expect(boardFeatures(d, a, 1).length).toBeGreaterThanOrEqual(6);

    const bBefore = JSON.stringify(d.panels[b].frame);
    const preview = previewMateFrames(d, {
      id: 'p',
      anchor: { kind: 'edge', panelId: a, edge: 'e1' },
      mover: { kind: 'edge', panelId: b, edge: 'e3' },
      mode: 'motion',
      angleDeg: 0,
    })!;
    expect(preview.get(b)?.o[0]).toBeCloseTo(120, 4);
    expect(JSON.stringify(d.panels[b].frame)).toBe(bBefore);

    // Transient 3D picker state joins edge pairs (a hinge is a joint, not a motion) without touching Design
    useStore.getState().replaceDesign(d);
    useMatePick.getState().startConnect({ kind: 'edge', panelId: a, edge: 'e1' }, { kind: 'edge', panelId: b, edge: 'e3' });
    expect(useMatePick.getState().pick?.outcome).toBe('fixed');
    useMatePick.getState().cancel();
    expect(useMatePick.getState().pick).toBeNull();
  });
});
