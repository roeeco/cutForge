// Wave 2.5: multi-phase fold + lid-opening slider with magnetic snap detents.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addLid, addRootPanel, addTray, autoConnect, createDesign, solve } from '../src/model/ops';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, styleById } from '../src/templates/styles';
import { assembleClose, assembleFold } from '../src/easy/assemble';
import { boxLid } from '../src/easy/lid';
import { toWorld } from '../src/model/frame';
import { flapMatrix, foldDisplay } from '../src/views/foldView';
import { applyLidPoses } from '../src/views/lidPose';
import { openWrapOnStage, STAGE_ENDS_OPEN, stageFlapT } from '../src/views/pose';
import { CLOSED_STOP, SNAP_EPS, dustCloseProgress, foldPhases, hasStageLid, lidCloseProgress, snapFoldSlider } from '../src/views/foldPhase';
import type { Design } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const C16 = MATERIALS.find((m) => m.id === 'corr-1.6')!;
const BOX_DEFAULTS = defaults(templateById('box')!);

function styled(id: string, m = CARD): Design {
  const r = chooseStyle(styleById(id)!, m, BOX_DEFAULTS, templateById)!;
  return generate(templateById(r.id)!, m, r.params);
}

function plainTray(m = C16): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 120, 80);
  addTray(d, b, 45);
  autoConnect(d);
  solve(d);
  return d;
}

function stagePose(d: Design, foldT: number) {
  const phases = foldPhases(d, foldT, null);
  const r = foldDisplay(d, phases.bodyFold);
  const lidCloseK = phases.closeK !== undefined ? lidCloseProgress(phases.closeK) : undefined;
  applyLidPoses(d, r, {
    shut: {},
    selected: [],
    foldT: phases.bodyFold,
    assembling: false,
    ...(lidCloseK !== undefined ? { closeK: lidCloseK } : {}),
  });
  openWrapOnStage(d, r, {
    shut: {},
    selected: [],
    foldT: phases.bodyFold,
    ...(lidCloseK !== undefined ? { closeK: lidCloseK } : {}),
  });
  return { phases, r };
}

describe('hasStageLid & foldPhases', () => {
  it('tuck-top / snap-bottom carton folds smoothly to Closed (0.72) with zero jump and opens monotonically to 1.0', () => {
    const carton = generate(templateById('carton')!, CARD, defaults(templateById('carton')!));
    expect(hasStageLid(carton)).toBe(true);

    const t = Object.values(carton.trays).find((x) => !x.lidOf)!;
    const lid = boxLid(carton, t.id);
    expect(lid.kind).toBe('hinged');
    const lidPanel = carton.panels[(lid as { lid: string }).lid];
    const farLocal = toWorld(lidPanel.frame, lidPanel.w / 2, lidPanel.h);

    const lidFarAt = (ft: number) => {
      const { r } = stagePose(carton, ft);
      return new THREE.Vector3(...farLocal).applyMatrix4(r.xf.get(lidPanel.id) ?? new THREE.Matrix4());
    };

    // Phase values across key stops
    expect(foldPhases(carton, 0, null)).toEqual({ bodyFold: 0, closeK: 1, hasLid: true, isClosed: false, phase: 'unfold' });
    const mid = foldPhases(carton, 0.5, null);
    expect(mid.bodyFold).toBeCloseTo(0.5 / CLOSED_STOP, 6);
    expect(mid.closeK).toBe(1);
    expect(mid.isClosed).toBe(false);
    expect(mid.phase).toBe('unfold');

    const almostClosed = foldPhases(carton, 0.719, null);
    expect(almostClosed.bodyFold).toBeCloseTo(0.719 / CLOSED_STOP, 6);
    expect(almostClosed.closeK).toBe(1);
    expect(almostClosed.isClosed).toBe(true);
    expect(almostClosed.phase).toBe('closed');

    expect(foldPhases(carton, CLOSED_STOP, null)).toEqual({ bodyFold: 1, closeK: 1, hasLid: true, isClosed: true, phase: 'closed' });

    const halfOpen = foldPhases(carton, 0.86, null);
    expect(halfOpen.bodyFold).toBe(1);
    expect(halfOpen.closeK).toBeCloseTo(0.5, 6);
    expect(halfOpen.isClosed).toBe(false);
    expect(halfOpen.phase).toBe('lid');

    expect(foldPhases(carton, 1.0, null)).toEqual({ bodyFold: 1, closeK: 0, hasLid: true, isClosed: false, phase: 'open' });

    // Continuity: zero jump across 0.719 -> 0.72 -> 0.721
    const p719 = lidFarAt(0.719);
    const p720 = lidFarAt(CLOSED_STOP);
    const p721 = lidFarAt(0.721);
    expect(p719.distanceTo(p720)).toBeLessThan(1.5);
    expect(p720.distanceTo(p721)).toBeLessThan(2.5);

    // At 0.72 the lid is completely shut (matches design coordinates)
    const shutWorld = new THREE.Vector3(...farLocal);
    expect(p720.distanceTo(shutWorld)).toBeLessThan(1e-5);

    // Monotonic staged lid opening angle: lid opens first over 0.72 -> 0.93 (k: 1 -> 0.25) and holds full open through 1.0
    const lidNormalAt = (ft: number) => {
      const { r } = stagePose(carton, ft);
      return new THREE.Vector3(0, 0, 1).transformDirection(r.xf.get(lidPanel.id) ?? new THREE.Matrix4());
    };
    const shutNormal = lidNormalAt(CLOSED_STOP);
    const openAngles = [CLOSED_STOP, 0.79, 0.86, 0.93, 1.0].map((ft) => lidNormalAt(ft).angleTo(shutNormal));
    expect(openAngles[0]).toBeCloseTo(0, 5);
    for (let i = 1; i <= 3; i++) {
      expect(openAngles[i]).toBeGreaterThan(openAngles[i - 1] + 0.2);
    }
    expect(openAngles[4]).toBeCloseTo(openAngles[3], 5);

    // At 1.0 matches legacy full-open stage pose (foldT = 1, closeK = undefined)
    const p100 = lidFarAt(1.0);
    const legacy = foldDisplay(carton, 1);
    applyLidPoses(carton, legacy, { shut: {}, selected: [], foldT: 1, assembling: false });
    const legacyPt = new THREE.Vector3(...farLocal).applyMatrix4(legacy.xf.get(lidPanel.id) ?? new THREE.Matrix4());
    expect(p100.distanceTo(legacyPt)).toBeLessThan(1e-5);
  });

  it('sealed corrugated carton with hinged top end flaps folds shut then smoothly opens top flaps', () => {
    const sealed = styled('sealed', C16);
    expect(hasStageLid(sealed)).toBe(true);

    const topFlaps = Object.values(sealed.connections).flatMap((c) =>
      (c.geom?.flaps3d ?? []).filter((f) => f.endOf === 'top' && !!f.hinge).map((f) => ({ connId: c.id, f })),
    );
    expect(topFlaps.length).toBeGreaterThan(0);

    const flapAngleT = (ft: number) => {
      const ph = foldPhases(sealed, ft, null);
      return stageFlapT(sealed, topFlaps[0].connId, topFlaps[0].f, { foldT: ph.bodyFold, shut: {}, selected: [], closeK: ph.closeK });
    };

    const t719 = flapAngleT(0.719);
    const t720 = flapAngleT(CLOSED_STOP);
    const t860 = flapAngleT(0.86);
    const t100 = flapAngleT(1.0);

    // Continuous across 0.719 -> 0.72 (no jump!)
    expect(Math.abs(t720 - t719)).toBeLessThan(0.01);
    expect(t720).toBeCloseTo(1, 6);
    // topFlaps[0] is folded first (a side, under the front and back): it stays shut while the front and back open,
    // then opens (flap foldT decreases from 1 toward 1 - STAGE_ENDS_OPEN)
    expect(t860).toBeCloseTo(1, 6);
    expect(t100).toBeLessThan(t860 - 0.3);

    // World tip position continuous across 0.719 -> 0.72
    const tipAt = (ft: number) => {
      const { phases, r } = stagePose(sealed, ft);
      const tFlap = stageFlapT(sealed, topFlaps[0].connId, topFlaps[0].f, { foldT: phases.bodyFold, shut: {}, selected: [], closeK: phases.closeK });
      const M = flapMatrix(sealed, topFlaps[0].f, r.xf, tFlap);
      const q = topFlaps[0].f.poly[0];
      return new THREE.Vector3(q.x, q.y, (topFlaps[0].f.z0 + topFlaps[0].f.z1) / 2).applyMatrix4(M);
    };
    expect(tipAt(0.719).distanceTo(tipAt(CLOSED_STOP))).toBeLessThan(1.5);
  });

  it('a sealed carton opens two opposite top flaps first, then the other two (8 December 2026)', () => {
    const sealed = styled('sealed', C16);
    const c = Object.values(sealed.connections).find((x) => x.id.startsWith('end:') && (x.geom?.flaps3d ?? []).some((f) => f.endOf === 'top' && !!f.hinge))!;
    const top = c.geom!.flaps3d.filter((f) => f.endOf === 'top' && !!f.hinge);
    expect(top.length).toBe(4);
    const at = (f: (typeof top)[number], ft: number) => {
      const ph = foldPhases(sealed, ft, null);
      return stageFlapT(sealed, c.id, f, { foldT: ph.bodyFold, shut: {}, selected: [], closeK: ph.closeK });
    };
    const last = top[3];
    const mid = CLOSED_STOP + (1 - CLOSED_STOP) / 2; // closeK 0.5
    const first = top.filter((f) => Math.abs(at(f, mid) - at(last, mid)) < 1e-9);
    const second = top.filter((f) => !first.includes(f));
    expect(first.length).toBe(2);
    expect(second.length).toBe(2);
    // halfway: the first pair is all the way open, the second still shut
    for (const f of first) expect(at(f, mid)).toBeCloseTo(1 - STAGE_ENDS_OPEN, 6);
    for (const f of second) expect(at(f, mid)).toBeCloseTo(1, 6);
    // a quarter of the way: the first pair is moving, the second has not
    const q = CLOSED_STOP + (1 - CLOSED_STOP) / 4;
    for (const f of first) expect(at(f, q)).toBeLessThan(0.9);
    for (const f of second) expect(at(f, q)).toBeCloseTo(1, 6);
    // open: all four
    for (const f of top) expect(at(f, 1)).toBeCloseTo(1 - STAGE_ENDS_OPEN, 6);
    // each pair is two opposite walls (their owners face each other)
    const n = (f: (typeof top)[number]) => sealed.panels[f.owner!].frame.u;
    const dot = (a: number[], b: number[]) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
    expect(dot(n(first[0]), n(first[1]))).toBeCloseTo(1, 3);
    expect(dot(n(second[0]), n(second[1]))).toBeCloseTo(1, 3);
  });

  it('mailer (wrap lid) folds shut to 0.72 then smoothly opens the wrap lid to 1.0', () => {
    const mailer = generate(templateById('mailer')!, CARD, defaults(templateById('mailer')!));
    expect(hasStageLid(mailer)).toBe(true);

    const lid = mailer.panels['t:lid'];
    const lidY = (ft: number) => {
      const { r } = stagePose(mailer, ft);
      return new THREE.Vector3(...toWorld(lid.frame, lid.w / 2, lid.h / 2, 0)).applyMatrix4(r.xf.get(lid.id) ?? new THREE.Matrix4()).y;
    };
    const lidNormal = (ft: number) => {
      const { r } = stagePose(mailer, ft);
      return new THREE.Vector3(0, 0, 1).transformDirection(r.xf.get(lid.id) ?? new THREE.Matrix4());
    };

    const y719 = lidY(0.719);
    const y720 = lidY(CLOSED_STOP);
    const y100 = lidY(1.0);

    expect(Math.abs(y720 - y719)).toBeLessThan(1.5);
    expect(y100).toBeGreaterThan(y720 + 20);

    // Monotonic staged wrap-lid opening angle over 0.72 -> 0.93, holding full open at 1.0
    const shutN = lidNormal(CLOSED_STOP);
    const wrapAngles = [CLOSED_STOP, 0.79, 0.86, 0.93, 1.0].map((ft) => lidNormal(ft).angleTo(shutN));
    expect(wrapAngles[0]).toBeCloseTo(0, 5);
    for (let i = 1; i <= 3; i++) {
      expect(wrapAngles[i]).toBeGreaterThan(wrapAngles[i - 1] + 0.2);
    }
    expect(wrapAngles[4]).toBeCloseTo(wrapAngles[3], 5);

    // Matches legacy open wrap pose at 1.0
    const legacy = foldDisplay(mailer, 1);
    openWrapOnStage(mailer, legacy, { shut: {}, selected: [], foldT: 1 });
    const legacyY = new THREE.Vector3(...toWorld(lid.frame, lid.w / 2, lid.h / 2, 0)).applyMatrix4(legacy.xf.get(lid.id) ?? new THREE.Matrix4()).y;
    expect(y100).toBeCloseTo(legacyY, 5);
  });

  it('plain corrugated tray (no lid) and lift-off lid tray keep linear 1:1 fold', () => {
    const tray = plainTray(C16);
    expect(hasStageLid(tray)).toBe(false);
    for (const ft of [0, 0.35, CLOSED_STOP, 0.9, 1]) {
      expect(foldPhases(tray, ft, null)).toEqual({
        bodyFold: ft,
        closeK: undefined,
        hasLid: false,
        isClosed: false,
        phase: ft >= 0.999 ? 'open' : 'unfold',
      });
    }

    // Lift-off lid stays separate and does not activate two-phase lid opening
    const withLiftOff = plainTray(CARD);
    const trayId = Object.keys(withLiftOff.trays)[0];
    addLid(withLiftOff, trayId);
    solve(withLiftOff);
    expect(hasStageLid(withLiftOff)).toBe(false);
  });

  it('pillow pack returns hasStageLid === false and keeps linear bodyFold for bowSplit', () => {
    const pillow = generate(templateById('pillow')!, CARD, defaults(templateById('pillow')!));
    expect(hasStageLid(pillow)).toBe(false);
    expect(foldPhases(pillow, 0.5, null)).toEqual({ bodyFold: 0.5, closeK: undefined, hasLid: false, isClosed: false, phase: 'unfold' });
    expect(foldPhases(pillow, 0.8, null)).toEqual({ bodyFold: 0.8, closeK: undefined, hasLid: false, isClosed: false, phase: 'unfold' });
  });

  it('assemble mode delegates directly to assembleFold and assembleClose', () => {
    const carton = generate(templateById('carton')!, CARD, defaults(templateById('carton')!));
    for (const a of [0, 0.2, 0.6, 0.9, 1]) {
      expect(foldPhases(carton, 0.5, a)).toEqual({
        bodyFold: assembleFold(a),
        closeK: assembleClose(a),
        hasLid: true,
        isClosed: false,
        phase: 'unfold',
      });
    }
  });
});

describe('staged lidCloseProgress / dustCloseProgress & phase classification', () => {
  it('opens the lid past 50% before side dust flaps begin opening (non-collision invariant)', () => {
    // Endpoints: shut at k = 1, open at k = 0
    expect(lidCloseProgress(1)).toBe(1);
    expect(dustCloseProgress(1)).toBe(1);
    expect(lidCloseProgress(0)).toBe(0);
    expect(dustCloseProgress(0)).toBe(0);

    // While k >= 0.55, dust flaps remain completely shut (1.0)
    for (const k of [1.0, 0.85, 0.7, 0.55]) {
      expect(dustCloseProgress(k)).toBe(1);
    }

    // At k = 0.55 (right when dust flaps start opening), lid is already > 50% open (60% open -> progress = 0.4)
    expect(lidCloseProgress(0.55)).toBeCloseTo(0.4, 6);
    expect(1 - lidCloseProgress(0.55)).toBeGreaterThan(0.5);

    // At k = 0.45, lid is ~73% open and fully clear of the dust flaps
    expect(1 - lidCloseProgress(0.45)).toBeGreaterThan(0.7);

    // At k = 0.25, lid is 100% open while dust flaps continue opening smoothly to 0
    expect(lidCloseProgress(0.25)).toBe(0);
    expect(dustCloseProgress(0.25)).toBeCloseTo(0.25 / 0.55, 6);

    // Verify real carton closure flaps via stageFlapT: dust flaps stay tucked while lid lip opens first
    const carton = generate(templateById('carton')!, CARD, defaults(templateById('carton')!));
    const closeConn = Object.values(carton.connections).find((c) => c.kind === 'closure' && c.id.startsWith('close:'))!;
    const lip = closeConn.geom!.flaps3d.find((f) => f.opensWith && f.owner === f.opensWith)!;
    const dust = closeConn.geom!.flaps3d.find((f) => f.opensWith && f.owner !== f.opensWith)!;
    expect(lip).toBeDefined();
    expect(dust).toBeDefined();

    // At closeK = 0.60: dust flap is still completely shut (1.0) while tuck lip is already > 50% open
    const lipAt60 = stageFlapT(carton, closeConn.id, lip, { foldT: 1, shut: {}, selected: [], closeK: 0.6 });
    const dustAt60 = stageFlapT(carton, closeConn.id, dust, { foldT: 1, shut: {}, selected: [], closeK: 0.6 });
    expect(dustAt60).toBe(1);
    expect(lipAt60).toBeLessThan(0.6);

    // At closeK = 0: both match legacy un-staged full-open pose (closeK = undefined)
    expect(stageFlapT(carton, closeConn.id, lip, { foldT: 1, shut: {}, selected: [], closeK: 0 })).toBeCloseTo(
      stageFlapT(carton, closeConn.id, lip, { foldT: 1, shut: {}, selected: [] }),
      6,
    );
    expect(stageFlapT(carton, closeConn.id, dust, { foldT: 1, shut: {}, selected: [], closeK: 0 })).toBeCloseTo(
      stageFlapT(carton, closeConn.id, dust, { foldT: 1, shut: {}, selected: [] }),
      6,
    );
  });

  it('classifies phase accurately as unfold, closed, lid, and open', () => {
    const carton = generate(templateById('carton')!, CARD, defaults(templateById('carton')!));
    expect(foldPhases(carton, 0, null).phase).toBe('unfold');
    expect(foldPhases(carton, 0.68, null).phase).toBe('unfold');
    expect(foldPhases(carton, 0.7, null).phase).toBe('closed');
    expect(foldPhases(carton, CLOSED_STOP, null).phase).toBe('closed');
    expect(foldPhases(carton, 0.74, null).phase).toBe('closed');
    expect(foldPhases(carton, 0.75, null).phase).toBe('lid');
    expect(foldPhases(carton, 0.89, null).phase).toBe('lid');
    expect(foldPhases(carton, 0.99, null).phase).toBe('lid');
    expect(foldPhases(carton, 0.999, null).phase).toBe('open');
    expect(foldPhases(carton, 1.0, null).phase).toBe('open');

    const tray = plainTray(C16);
    expect(foldPhases(tray, 0, null).phase).toBe('unfold');
    expect(foldPhases(tray, CLOSED_STOP, null).phase).toBe('unfold');
    expect(foldPhases(tray, 0.89, null).phase).toBe('unfold');
    expect(foldPhases(tray, 1.0, null).phase).toBe('open');
  });
});

describe('snapFoldSlider', () => {
  it('magnetically snaps near Closed (0.72) and endpoints when design has a stage lid', () => {
    const carton = generate(templateById('carton')!, CARD, defaults(templateById('carton')!));
    expect(snapFoldSlider(carton, 0.7)).toBe(CLOSED_STOP);
    expect(snapFoldSlider(carton, 0.74)).toBe(CLOSED_STOP);
    expect(snapFoldSlider(carton, CLOSED_STOP - SNAP_EPS + 1e-6)).toBe(CLOSED_STOP);
    expect(snapFoldSlider(carton, CLOSED_STOP + SNAP_EPS - 1e-6)).toBe(CLOSED_STOP);
    expect(snapFoldSlider(carton, 0.6)).toBe(0.6);
    expect(snapFoldSlider(carton, 0.85)).toBe(0.85);
    expect(snapFoldSlider(carton, 0.01)).toBe(0);
    expect(snapFoldSlider(carton, 0.99)).toBe(1);
  });

  it('leaves raw slider values untouched when design has no stage lid', () => {
    const tray = plainTray(C16);
    expect(snapFoldSlider(tray, 0.7)).toBe(0.7);
    expect(snapFoldSlider(tray, 0.72)).toBe(0.72);
    expect(snapFoldSlider(tray, 0.01)).toBe(0.01);
    expect(snapFoldSlider(tray, 0.99)).toBe(0.99);
  });
});
