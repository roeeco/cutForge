// PACXIO_PORT_PLAN.md §3.3.3: the four-corner locking tray (pacxio's `tray_lock`, `styles/regular_tray.py`): a card
// tray whose corner flaps end in an arrow tongue pushed through a slot in the side wall: no glue.
import '../src/templates/registry';
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { lockFlapDepth, lockTongue, LOCK } from '../src/model/cartonRules';
import { recognise } from '../src/templates/catalogue';
import { styleById, styleListed } from '../src/templates/styles';

const [CARD, CORR16] = MATERIALS;
const tray = templateById('tray')!, box = templateById('box')!;

describe("pacxio's locking corners", () => {
  it('a corner flap 20 deep, or 0.3 of the wall it lies on', () => {
    expect(lockFlapDepth(100)).toBe(20);
    expect(lockFlapDepth(50)).toBeCloseTo(15);
  });
  it('a tongue 8 long, its neck min(10, 0.35 of the flap), shoulders 1.5 at 0.6 of its length; a slot 2t + 0.5 wide', () => {
    const k = lockTongue(40, 0.5);
    expect(k.neck).toBe(10);
    expect(k.len).toBe(LOCK.len);
    expect(k.hook).toBe(LOCK.hook);
    expect(k.slotW).toBeCloseTo(1.5);
    expect(k.slotL).toBeCloseTo(10 + LOCK.clearance);
    expect(lockTongue(20, 0.3).neck).toBeCloseTo(6.3);
    expect(lockTongue(20, 0.2).slotW).toBe(1);
  });
});

describe('a locking tray on card', () => {
  it('every corner a lock: flaps with tongues on one wall, a slot in the other, no glue, clean', () => {
    const d = generate(box, CARD, { ...defaults(box), lid: 'none', height: 30, cornerLock: 'lock' });
    const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId);
    expect(corners.length).toBe(4);
    expect(corners.every((c) => c.kind === 'lock')).toBe(true);
    for (const c of corners) expect(c.geom!.holes.length).toBeGreaterThanOrEqual(1);
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(recognise(d)?.v.id).toBe('lockTray');
    // the tray's own words too (a tray is an open box)
    const t = generate(tray, CARD, { ...defaults(tray), cornerLock: 'lock' });
    expect(Object.values(t.connections).filter((c) => !c.grown && c.trayId).every((c) => c.kind === 'lock')).toBe(true);
    expect(recognise(t)?.v.id).toBe('lockTray');
  });
  it('listed as a first word on card, not on corrugated', () => {
    const s = styleById('lockTray')!;
    expect(styleListed(s, CARD, defaults(box), templateById)).toBe(true);
    expect(styleListed(s, CORR16, defaults(box), templateById)).toBe(false);
  });
  it('not offered on corrugated', () => {
    const p = tray.params.find((x) => x.key === 'cornerLock')!;
    expect(p.when!(defaults(tray), CORR16)).toBe(false);
    expect(p.when!(defaults(tray), CARD)).toBe(true);
  });
  it('a box with a lid locks its corners too', () => {
    const d = generate(box, CARD, { ...defaults(box), lid: 'liftoff', cornerLock: 'lock' });
    expect(Object.values(d.connections).filter((c) => !c.grown && c.trayId && c.kind === 'glue')).toEqual([]);
    expect(validate(d).map((i) => i.key)).toEqual([]);
  });
});
