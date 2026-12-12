// M3 pass (mech_and_optimise plan): a 200 mm number line with two markers on one track. Each slides on its own two
// pins in the one slot; neither passes the other (each stops at the other's footprint), neither is glued, and taking
// one away leaves the other its slot.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addPlacedOutline, addRootPanel, createDesign } from '../src/model/ops';
import { addSlide, slideOffer, type SlideOffer } from '../src/model/slide';
import { motionIssues, slideRange } from '../src/model/motionChecks';
import { removeMotion } from '../src/model/motionOps';
import { checkDesign } from '../src/model/check';
import type { Slide } from '../src/model/motionTypes';

const CARD = MATERIALS.find((m) => m.kind === 'card')!;
const rect = (x: number, y: number, w: number, h: number) => ({ kind: 'poly' as const, pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });

describe('a number line with two markers', () => {
  it('two markers share one track and never cross', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 200, 40);
    const a = addPlacedOutline(d, base, 1, rect(30, 10, 20, 20))!;
    const b = addPlacedOutline(d, base, 1, rect(140, 10, 20, 20))!;
    addSlide(d, slideOffer(d, a) as SlideOffer);
    const ob = slideOffer(d, b) as SlideOffer;
    expect(ob.ok).toBe(true);
    // the second marker runs in the first one's slot: one track, no second slot
    expect(ob.slot).toBeTruthy();
    const mb = d.motions![addSlide(d, ob)] as Slide;
    const A = d.motions![Object.keys(d.motions!)[0]] as Slide;
    expect(d.panels[base].details).toHaveLength(1);
    // independent travel, each stopped by the other's footprint: A's right side 50, B's left 140
    const ra = slideRange(d, A), rb = slideRange(d, mb);
    expect(ra.fwd).toBeGreaterThan(88.5);
    expect(ra.fwd).toBeLessThanOrEqual(90);
    expect(ra.hit).toEqual({ mover: a, obstacle: b });
    expect(rb.back).toBeGreaterThan(88.5);
    expect(rb.back).toBeLessThanOrEqual(90);
    // both reach the slot's ends the other way
    expect(ra.back).toBeCloseTo(A.axis.back, 3);
    expect(rb.fwd).toBeCloseTo(mb.axis.fwd, 3);
    // neither is glued: no connection holds either marker
    expect(Object.values(d.connections).some((c) => [a, b].includes(c.a.panelId) || [a, b].includes(c.b.panelId))).toBe(false);
    expect(motionIssues(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
    // A goes: its slot stays, now B's
    removeMotion(d, A.id);
    expect(d.panels[base].details).toHaveLength(1);
    expect((d.motions![mb.id] as Slide).bores.find((x) => x.panel === base)!.ownership).toBe('generated');
    expect(motionIssues(d)).toEqual([]);
  });
});
