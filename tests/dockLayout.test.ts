import { describe, expect, it } from 'vitest';
import { computeAddBarLayout } from '../src/ui/dockLayout';

function physicalSpan(stageW: number, barW: number, layout: ReturnType<typeof computeAddBarLayout>) {
  const w = Math.min(barW, layout.maxWidth);
  const left = stageW / 2 - w / 2 + layout.shiftX;
  return { left, right: left + w };
}

describe('computeAddBarLayout dock collision avoidance', () => {
  it.each([
    { name: '1024 LTR narrow compacted dock', stageW: 1024, barW: 540, startOcc: 200, endOcc: 210, rtl: false },
    { name: '1024 RTL narrow compacted dock', stageW: 1024, barW: 540, startOcc: 200, endOcc: 210, rtl: true },
    { name: '1152 LTR translated wide labels', stageW: 1152, barW: 680, startOcc: 210, endOcc: 220, rtl: false },
    { name: '1152 RTL translated wide labels', stageW: 1152, barW: 680, startOcc: 210, endOcc: 220, rtl: true },
    { name: '1024 LTR asymmetrical dock', stageW: 1024, barW: 600, startOcc: 16, endOcc: 230, rtl: false },
    { name: '1024 RTL asymmetrical dock', stageW: 1024, barW: 600, startOcc: 16, endOcc: 230, rtl: true },
    { name: '1366 LTR comfortable width', stageW: 1366, barW: 520, startOcc: 220, endOcc: 220, rtl: false },
  ])('avoids overlap at $name', ({ stageW, barW, startOcc, endOcc, rtl }) => {
    const layout = computeAddBarLayout({ stageW, barW, barH: 64, startOcc, endOcc, gutter: 12, rtl });
    const { left, right } = physicalSpan(stageW, barW, layout);
    const leftOcc = rtl ? endOcc : startOcc;
    const rightOcc = rtl ? startOcc : endOcc;
    expect(left).toBeGreaterThanOrEqual(leftOcc + 12 - 0.1);
    expect(right).toBeLessThanOrEqual(stageW - rightOcc - 12 + 0.1);
  });

  it('triggers wrap and grows hint clearance for tall two-row bars', () => {
    const layout = computeAddBarLayout({ stageW: 1024, barW: 720, barH: 122, startOcc: 210, endOcc: 240, rtl: false });
    expect(layout.wraps).toBe(true);
    expect(layout.maxWidth).toBe(1024 - 210 - 240 - 24);
    expect(layout.hintBottom).toBe(146);
  });

  it('shifts symmetrically between LTR and RTL', () => {
    const ltr = computeAddBarLayout({ stageW: 1024, barW: 580, barH: 64, startOcc: 16, endOcc: 230, rtl: false });
    const rtl = computeAddBarLayout({ stageW: 1024, barW: 580, barH: 64, startOcc: 16, endOcc: 230, rtl: true });
    expect(ltr.maxWidth).toBe(rtl.maxWidth);
    expect(ltr.shiftX).toBeLessThan(0);
    expect(rtl.shiftX).toBe(-ltr.shiftX);
  });
});
