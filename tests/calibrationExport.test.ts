import { expect, it } from 'vitest';
import { fitCoupon, kerfCoupon } from '../src/calibration/coupons';
import { MATERIALS } from '../src/model/materials';
import { contourBBox } from '../src/geom/vec';
import { sheetsToDxf } from '../src/export/dxf';
import { sheetToSvg } from '../src/export/svg';

const material = { ...MATERIALS.find((m) => m.id === 'ply-3')!, thickness: 3, kerf: 0.15 };
const setup = { grain: 'x' as const, setup: 'Laser A', stock: 'Test', face: 'A' };

it('uses one 20 mm uncompensated boundary for the plug and opening', () => {
  const { output } = kerfCoupon(material, setup);
  expect(output.kerfMode).toBe('nominal');
  const paths = output.sheets.flatMap((s) => s.contours.filter((c) => c.op === 'cut'));
  expect(paths).toHaveLength(2);
  const bb = contourBBox(paths.find((p) => p.role === 'hole')!.contour);
  expect(bb.maxX - bb.minX).toBeCloseTo(20);
  expect(bb.maxY - bb.minY).toBeCloseTo(20);
});

it('writes 3.10 mm nominal and 2.95 mm compensated slot paths in SVG and DXF', () => {
  for (const [mode, width] of [['nominal', 3.10], ['compensated', 2.95]] as const) {
    const coupon = fitCoupon(material, setup, 0, 0.05, mode)!;
    expect(coupon.pathWidths[2]).toBeCloseTo(width);
    const sheet = coupon.output.sheets.find((s) => s.contours.some((c) => c.role === 'hole'))!;
    const hole = sheet.contours.filter((c) => c.role === 'hole')[2];
    const bb = contourBBox(hole.contour);
    const svg = sheetToSvg(sheet), dxf = sheetsToDxf([sheet]);
    const x1 = String(Number(bb.minX.toFixed(4))), x2 = String(Number(bb.maxX.toFixed(4)));
    expect(svg).toMatch(new RegExp(`[ML]${x1.replace('.', '\\.')}(?:[ ,])`));
    expect(svg).toMatch(new RegExp(`[ML]${x2.replace('.', '\\.')}(?:[ ,])`));
    expect(dxf).toContain(`\n10\n${x1}\n`);
    expect(dxf).toContain(`\n10\n${x2}\n`);
    expect(Number(x2) - Number(x1)).toBeCloseTo(width);
  }
  expect(fitCoupon({ ...material, thickness: 0.1, kerf: 0.5 }, setup, 0, 0.05, 'compensated')).toBeUndefined();
});
