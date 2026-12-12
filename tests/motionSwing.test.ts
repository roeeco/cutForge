// M2: Hardware-free Swing mechanisms (`crease`, `pinLid`, `living`, and generalized Edge<->Edge / Edge<->Face `knuckle`
// with t x t square outer knuckles, round inner knuckle bore, 105 deg stop shoulder, and 1 flat axial split-barb pin).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MATERIALS, tOf } from '../src/model/materials';
import { matDir, toWorld } from '../src/model/frame';
import { addPlacedPanel, addRootPanel, createDesign, growPanel, solve } from '../src/model/ops';
import {
  addSpinMotion,
  addSwingMotion,
  motionDetailPrefix,
  SELF_BORE_PLAY,
  snapPointOnPanel,
  SPLIT_PIN_HOST_PLAY,
  SPLIT_PIN_ROTOR_PLAY,
  SPLIT_PIN_SHAFT_D,
  updateMotionPlacement,
} from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { applyMotionPose, clampMotionValue } from '../src/views/motionPose';
import { defaults, generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M2: hardware-free swing hinges', () => {
  it('adds a grown card crease swing that rotates only the flap about its hinge line without moving the anchor', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 100, 80);
    const flap = growPanel(d, base, 'e2', { height: 35, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    solve(d);

    const beforeFrame = JSON.stringify(d.panels[flap].frame);
    const m = addSwingMotion(d, base, flap, { style: 'crease' })!;
    expect(m).toBeTruthy();
    expect(m.style).toBe('crease');
    expect(m.limits).toEqual([-105, 105]);

    const xf = new Map<string, THREE.Matrix4>();
    for (const id of d.order) xf.set(id, new THREE.Matrix4());
    applyMotionPose(d, xf, { [m.id]: 45 });

    // Anchor stays untouched at identity; flap receives a non-identity rotation; Design is not mutated
    expect(xf.get(base)!.equals(new THREE.Matrix4())).toBe(true);
    expect(xf.get(flap)!.equals(new THREE.Matrix4())).toBe(false);
    expect(JSON.stringify(d.panels[flap].frame)).toBe(beforeFrame);
  });

  it('wraps an existing pinLid box lid in a SwingMotion [0, 105]', () => {
    const t = templateById('box')!;
    const st = styleById('pinHinge')!;
    const d = generate(t, PLY, { ...defaults(t), ...st.words, ...(st.sizes ?? {}) });
    solve(d);
    const lid = d.order.map((id) => d.panels[id]).find((p) => p.pinLid)!;
    expect(lid).toBeTruthy();
    const trayBase = d.trays[lid.pinLid!.tray]!.baseId;

    const m = addSwingMotion(d, trayBase, lid.id, { style: 'pinLid' })!;
    expect(m.style).toBe('pinLid');
    expect(m.limits).toEqual([0, 105]);
    expect(clampMotionValue(m, 140)).toBe(105);
  });

  it('generates staggered living-hinge kerf relief slits on plywood edges', () => {
    const d = createDesign(PLY);
    const a = addRootPanel(d, 0, 0, 120, 80);
    const b = addRootPanel(d, 150, 0, 120, 50);
    solve(d);

    const m = addSwingMotion(d, a, b, { style: 'living', edgeA: 'e2', edgeB: 'e0' })!;
    expect(m.style).toBe('living');
    const prefix = motionDetailPrefix(m.id);
    const slits = d.panels[a].details.filter((dt) => dt.id.startsWith(`${prefix}slit_`));
    expect(slits.length).toBeGreaterThanOrEqual(3);
    expect(slits.every((dt) => dt.op === 'cut' && !dt.through)).toBe(true);
  });

  it('builds generalized Edge<->Edge & Edge<->Face knuckle hinges with square/round knuckles and 1 axial split-barb pin, switching cleanly to splitPin', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 100, 80);
    const door = addRootPanel(d, 200, 0, 100, 60);
    solve(d);

    // Edge <-> Edge with 'self' fastener
    const mEdge = addSwingMotion(d, base, door, { style: 'knuckle', edgeA: 'e2', edgeB: 'e0', fastener: 'self' })!;
    expect(mEdge.style).toBe('knuckle');
    expect(mEdge.limits).toEqual([0, 105]);

    const prefix = motionDetailPrefix(mEdge.id);
    const t = tOf(d, base);
    const outerMortises = d.panels[base].details.filter((dt) => dt.id.startsWith(`${prefix}km`));
    const innerBores = d.panels[door].details.filter((dt) => dt.id.startsWith(`${prefix}kb`));
    expect(outerMortises).toHaveLength(2);
    expect(outerMortises[0].shape).toBe('rect');
    expect(outerMortises[0].w).toBe(t);
    expect(outerMortises[0].h).toBe(t);
    expect(innerBores).toHaveLength(1);
    expect(innerBores[0].shape).toBe('circle');
    expect(innerBores[0].w).toBeCloseTo(t * Math.SQRT2 + SELF_BORE_PLAY, 3);

    // 3 standing knuckle boards + 1 flat axial hinge pin helper panel generated
    expect(mEdge.helperIds).toHaveLength(4);
    const hpinId = mEdge.helperIds![0];
    expect(d.panels[hpinId]?.mechHelper?.role).toBe('hingePin');
    expect(mEdge.helperIds!.filter((id) => d.panels[id]?.mechHelper?.role === 'knuckle')).toHaveLength(3);

    // Switch to 'splitPin' -> host/rotor bores cut locally, uncustomized hingePin helper removed while 3 knuckles keep round pin bores
    mEdge.fastener = 'splitPin';
    solve(d);
    const spHost = d.panels[base].details.filter((dt) => dt.id.startsWith(`${prefix}kh`));
    const spRotor = d.panels[door].details.filter((dt) => dt.id.startsWith(`${prefix}kb`));
    expect(spHost).toHaveLength(2);
    expect(spHost[0].w).toBeCloseTo(SPLIT_PIN_SHAFT_D + SPLIT_PIN_HOST_PLAY, 3);
    expect(spRotor[0].w).toBeCloseTo(SPLIT_PIN_SHAFT_D + SPLIT_PIN_ROTOR_PLAY, 3);
    expect(d.panels[hpinId]).toBeUndefined();
    expect(mEdge.helperIds!.filter((id) => d.panels[id]?.mechHelper?.role === 'knuckle')).toHaveLength(3);

    // Edge <-> Face variant on a separate flap
    const midFlap = addRootPanel(d, 0, 200, 60, 40);
    solve(d);
    const mFace = addSwingMotion(d, base, midFlap, { style: 'knuckle', edgeA: 'face', edgeB: 'e0', fastener: 'self' })!;
    expect(d.panels[midFlap].mate?.anchor.kind).toBe('face');
    expect(motionIssues(d).filter((i) => i.target?.id === midFlap && i.key === 'val.motionWeb')).toHaveLength(0);
    expect(mFace.helperIds).toHaveLength(4);
  });

  it('flags swept collision during swing when a hinged door hits an obstacle wall mid-arc', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const door = addRootPanel(d, 200, 0, 80, 60);
    // Standing obstacle rising right above the door's open sweep zone
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 10, y: 78, rot: 0, side: 1 }, 60, 40);
    solve(d);

    addSwingMotion(d, base, door, { style: 'knuckle', edgeA: 'e2', edgeB: 'e0', limits: [0, 105] });
    const issues = motionIssues(d);
    expect(issues.some((i) => i.key === 'val.motionClash')).toBe(true);
  });

  it('connects side hinges cleanly coplanar & right-side-up on all 4 edges (e0..e3) and swings upward at +90°', () => {
    for (const [edgeA, edgeB] of [
      ['e0', 'e2'],
      ['e1', 'e3'],
      ['e2', 'e0'],
      ['e3', 'e1'],
    ] as const) {
      const d = createDesign(PLY);
      const base = addRootPanel(d, 0, 0, 100, 80);
      const door = addRootPanel(d, 220, 0, 60, 60);
      solve(d);

      const m = addSwingMotion(d, base, door, { style: 'knuckle', edgeA, edgeB, fastener: 'self' })!;
      // Rest pose is coplanar on y = 0..t and normal points upward (+Y)
      expect(d.panels[door].frame.o[1]).toBeCloseTo(0, 4);
      expect(matDir(d.panels[door].frame)[1]).toBeCloseTo(1, 4);

      const xf = new Map<string, THREE.Matrix4>();
      for (const id of d.order) xf.set(id, new THREE.Matrix4());
      applyMotionPose(d, xf, { [m.id]: 90 });

      const tipLocal = toWorld(d.panels[door].frame, 30, 30, 0);
      const tipWorld = new THREE.Vector3(tipLocal[0], tipLocal[1], tipLocal[2]).applyMatrix4(xf.get(door)!);
      expect(tipWorld.y).toBeGreaterThan(15);
    }
  });

  it('relocates hinge edges and snaps spin/slide connection points after setup via updateMotionPlacement', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 140, 100);
    const door = addRootPanel(d, 250, 0, 60, 80);
    const wheel = addRootPanel(d, 400, 0, 40, 40);
    solve(d);

    // Move swing hinge from back edge (e2) to right side edge (e1 <-> e3) after creation
    const sw = addSwingMotion(d, base, door, { style: 'knuckle', edgeA: 'e2', edgeB: 'e0' })!;
    expect(updateMotionPlacement(d, sw.id, { edgeA: 'e1', edgeB: 'e3', angleDeg: 0 })).toBe(true);
    expect(sw.edgeA).toBe('e1');
    expect(d.panels[door].mate?.anchor).toEqual({ kind: 'edge', panelId: base, edge: 'e1' });
    const doorCenter = toWorld(d.panels[door].frame, 30, 40, 0);
    expect(doorCenter[0]).toBeGreaterThan(base ? 140 : 0);

    // Move spin pivot after creation using snap presets (`centerX`, then inset `e1`)
    const sp = addSpinMotion(d, base, wheel, { at: { x: 25, y: 25 } })!;
    const cx = snapPointOnPanel(d.panels[base], 'centerX', sp.at);
    expect(cx).toEqual({ x: 70, y: 25 });
    updateMotionPlacement(d, sp.id, { at: cx });
    expect(sp.at).toEqual({ x: 70, y: 25 });
    expect(toWorld(d.panels[wheel].frame, 20, 20, 0)[0]).toBeCloseTo(70, 3);
  });
});
