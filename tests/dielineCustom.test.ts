// L3: Custom FEFCO parameter adaptation — 2-shell cap+base (`FEFCO 0330` `capRimMm`) and
// sloped display front (`FEFCO 0802` `frontRatio`).
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addPlacedPanel, addRootPanel, createDesign, setPanelSize, solve } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/notes';
import { mainTray } from '../src/templates/structures/box';
import { lidOn } from '../src/model/lid';
import { hasLowFront } from '../src/model/displayTray';
import { trayRing } from '../src/model/cartons';
import { recogniseFreehandBox } from '../src/model/freehandBox';
import { previewLayout } from '../src/templates/layoutPreview';
import { styleById } from '../src/templates/styles';
import { standardOf } from '../src/standards/name';
import { defaults, generate, templateById } from '../src/templates/registry';
import type { Frame } from '../src/model/types';

const CORR = MATERIALS.find((m) => m.id === 'corr-1.6')!;

describe('L3: custom FEFCO 0330 & FEFCO 0802 parameter adaptation', () => {
  it('recognises custom capRimMm ≈ 28 on a freehand 2-shell box and adapts FEFCO 0330 (rolledTwoPiece)', () => {
    const t = CORR.thickness;
    const inW = 120, inD = 80, inH = 60, rimMm = 28;
    const d = createDesign(CORR);
    const outW = inW + 2 * t, outD = inD + 2 * t;
    const base = addRootPanel(d, 0, 0, outW, outD);
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: 0, rot: 0, side: 1 }, outW, inH);
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: outD, rot: 0, side: -1 }, outW, inH);
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: t, rot: 90, side: 1 }, inD, inH);
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: outW, y: t, rot: 90, side: -1 }, inD, inH);

    // Outer cap shell resting over the base box at y = t + inH, cap walls hanging down `rimMm`
    const capGap = 2 * t;
    const capW = outW + 2 * capGap, capD = outD + 2 * capGap;
    const lidTop = addRootPanel(d, -capGap, capGap, capW, capD);
    const capFrame: Frame = { o: [-capGap, t + inH, capGap], u: [1, 0, 0], v: [0, 0, -1], side: 1 };
    d.panels[lidTop].frame = capFrame;
    // 4 cap walls dropping downward (`face: -1`, `height: rimMm`) around cap perimeter
    addPlacedPanel(d, { host: lidTop, face: -1, pose: 'standing', x: 0, y: 0, rot: 0, side: 1 }, capW, rimMm);
    addPlacedPanel(d, { host: lidTop, face: -1, pose: 'standing', x: 0, y: capD, rot: 0, side: -1 }, capW, rimMm);
    addPlacedPanel(d, { host: lidTop, face: -1, pose: 'standing', x: 0, y: t, rot: 90, side: 1 }, outD, rimMm);
    addPlacedPanel(d, { host: lidTop, face: -1, pose: 'standing', x: capW, y: t, rot: 90, side: -1 }, outD, rimMm);
    solve(d);

    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(fb!.opening).toBe('closed');
    expect(fb!.removableLid).toBe(true);
    expect(fb!.capRimMm).toBeCloseTo(rimMm, 0.5);

    const prev = previewLayout(d, 'workshop', 'rolledTwoPiece');
    expect(prev.ok).toBe(true);
    if (!prev.ok) return;
    expect(validate(prev.result).filter((x) => !NOTE_KEYS.has(x.key))).toEqual([]);
    const tr = mainTray(prev.result)!;
    const cap = lidOn(prev.result, tr)!;
    expect(cap.height - t).toBeCloseTo(rimMm, 1);
  }, 60_000);

  it('recognises custom sloped-front ratio ≈ 0.3 on a freehand display box and adapts FEFCO 0802 (displayTray)', () => {
    const t = CORR.thickness;
    const inW = 160, inD = 100, inH = 60, ratio = 0.3;
    const frontH = Math.round(inH * ratio * 100) / 100;
    const d = createDesign(CORR);
    const outW = inW + 2 * t, outD = inD + 2 * t;
    const base = addRootPanel(d, 0, 0, outW, outD);
    const e0 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: 0, rot: 0, side: 1 }, outW, frontH)!;
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: outD, rot: 0, side: -1 }, outW, inH);
    const e1 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: t, rot: 90, side: 1 }, inD, inH)!;
    const e3 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: outW, y: t, rot: 90, side: -1 }, inD, inH)!;
    setPanelSize(d, e0, undefined, frontH);
    solve(d);
    expect(e1 && e3).toBeTruthy();

    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(fb!.openFront).toBe(true);
    expect(fb!.frontRatio).toBeCloseTo(ratio, 2);

    const prev = previewLayout(d, 'workshop', 'displayTray');
    expect(prev.ok).toBe(true);
    if (!prev.ok) return;
    expect(validate(prev.result).filter((x) => !NOTE_KEYS.has(x.key))).toEqual([]);
    const tr = mainTray(prev.result)!;
    expect(hasLowFront(prev.result, tr)).toBe(true);
    const ring = trayRing(prev.result, prev.result.trays[tr]);
    const nw0 = prev.result.panels[ring.find((r) => r.edge === 'e0')!.wall];
    const nw1 = prev.result.panels[ring.find((r) => r.edge === 'e1')!.wall];
    expect(nw0.h / nw1.h).toBeCloseTo(ratio, 2);

    // Check style code and recognition for displayTray as well
    const dtStyle = styleById('displayTray')!;
    const gen = generate(templateById('box')!, CORR, { ...defaults(templateById('box')!), ...dtStyle.words, width: 160, depth: 100, height: 60 });
    expect(standardOf(gen)?.code).toBe('FEFCO 0802');
  }, 60_000);
});
