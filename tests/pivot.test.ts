// M1: Hardware-free Spin mechanisms ('self' sheet-cut snap pin + keeper washer vs 'splitPin' 3.5 mm brad),
// compatible user hole reuse, underlying board isolation (through = false), web checks, mid-turn
// travel-adaptive collision detection (`val.motionClash`), and localized spec hardware notes.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import {
  addDetail,
  addPlacedPanel,
  addRootPanel,
  addRoundPanel,
  createDesign,
  solve,
} from '../src/model/ops';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/notes';
import { prepareExport } from '../src/export/prepare';
import { addSpinMotion } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { specText } from '../src/ui/printPlan';
import { translate } from '../src/i18n';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;

describe('M1: hardware-free Spin pivot', () => {
  it('120 × 80 ply-3 base + 48 mm wheel defaults to self-cut snap pin & keeper washer and passes validate + prepareExport', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const wheel = addRoundPanel(d, 150, 0, 48, 48, { shape: 'circle' })!;
    solve(d);

    const m = addSpinMotion(d, base, wheel, { at: { x: 60, y: 40 } })!;
    expect(m.fastener).toBe('self');

    // Anchor has t × t (3 × 3) square mortise; rotor has t*√2 + 0.4 round bore
    const mortise = d.panels[base].details.find((dt) => dt.shape === 'rect');
    expect(mortise?.w).toBeCloseTo(3, 5);
    expect(mortise?.h).toBeCloseTo(3, 5);
    expect(mortise?.through).toBe(false);

    const bore = d.panels[wheel].details.find((dt) => dt.shape === 'circle');
    expect(bore?.w).toBeCloseTo(3 * Math.SQRT2 + 0.4, 2);
    expect(bore?.through).toBe(false);

    // Creates 2 sheet-cut owned helper panels (`snapPin` and `keeperWasher`)
    expect(m.helperIds?.length).toBe(2);
    const helpers = m.helperIds!.map((id) => d.panels[id]);
    expect(helpers.map((h) => h.mechHelper?.role).sort()).toEqual(['keeperWasher', 'snapPin']);

    const issues = validate(d).filter((i) => !NOTE_KEYS.has(i.key));
    expect(issues).toEqual([]);
    expect(prepareExport(d, 'compensated').errors).toEqual([]);
  });

  it('card-0.5 base + wheel + underlying 3rd board defaults to splitPin (through=false) and leaves 3rd board untouched', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const under = addRootPanel(d, 0, 0, 120, 80);
    // Position `under` directly below `base` at y = [-0.5, 0]
    d.panels[under].frame = { o: [0, -0.5, 0], u: [1, 0, 0], v: [0, 0, -1], side: 1 };
    const wheel = addRoundPanel(d, 150, 0, 48, 48, { shape: 'circle' })!;
    solve(d);

    const m = addSpinMotion(d, base, wheel, { at: { x: 60, y: 40 } })!;
    expect(m.fastener).toBe('splitPin');
    expect(m.helperIds).toBeUndefined();

    const hostCut = d.panels[base].details.find((dt) => dt.shape === 'circle');
    const rotorCut = d.panels[wheel].details.find((dt) => dt.shape === 'circle');
    expect(hostCut?.w).toBeCloseTo(3.7, 4);
    expect(hostCut?.through).toBe(false);
    expect(rotorCut?.w).toBeCloseTo(4.0, 4);
    expect(rotorCut?.through).toBe(false);

    // Re-run solve and verify 3rd underlying board stays completely untouched
    solve(d);
    expect(d.panels[under].details.length).toBe(0);

    // Spec notes in both English and Hebrew call out the 3.5 mm split pin
    const enSpec = specText(d, (k, v) => translate('en', k, v), 'en');
    const heSpec = specText(d, (k, v) => translate('he', k, v), 'he');
    expect(enSpec.hardware).toContain('split pin');
    expect(heSpec.hardware).toContain('סיכה מתפצלת');
  });

  it('reuses a compatible user circle cut at the pivot instead of duplicating it', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 100, 80);
    const wheel = addRootPanel(d, 140, 0, 40, 40);
    addDetail(d, base, 'circle', 'cut', 50, 40, 3.7, 3.7);
    solve(d);

    addSpinMotion(d, base, wheel, { at: { x: 50, y: 40 } });
    expect(d.panels[base].details.filter((dt) => dt.shape === 'circle').length).toBe(1);
    expect(d.panels[wheel].details.filter((dt) => dt.shape === 'circle').length).toBe(1);
  });

  it('flags mid-turn collision (`val.motionClash`) when endpoints 0°/180° clear an obstacle wall at 90°', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 140, 120);
    // Standing obstacle wall centered at y = 90..110 (above pivot y = 60, clear along X endpoints)
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 55, y: 92, rot: 0, side: 1 }, 30, 30);
    // Arm aligned along X (`w = 80, h = 14`, pivoted at `(40, 7)`): clears obstacle at 0° and 180°, sweeps through `y = 60 + 40 = 100` at 90°!
    const arm = addRootPanel(d, 200, 0, 80, 14);
    solve(d);

    addSpinMotion(d, base, arm, { at: { x: 70, y: 60 }, moverAt: { x: 40, y: 7 }, limits: [0, 180] });
    const issues = motionIssues(d);
    expect(issues.some((i) => i.key === 'val.motionClash')).toBe(true);
  });

  it('flags insufficient edge web around pivot (`val.motionWeb`)', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 100, 80);
    const wheel = addRoundPanel(d, 140, 0, 40, 40, { shape: 'circle' })!;
    solve(d);

    // 1.5 mm from edge leaves zero web on 3 mm plywood (`minWeb = 2`)
    addSpinMotion(d, base, wheel, { at: { x: 2, y: 40 } });
    const issues = motionIssues(d);
    expect(issues.some((i) => i.key === 'val.motionWeb')).toBe(true);
  });
});
