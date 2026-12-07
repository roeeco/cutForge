// Phones are not supported yet (the owner, 6 December 2026): which screens count as a phone.
import { describe, expect, it } from 'vitest';
import { isPhone } from '../src/ui/MobileNotice';
import { translate } from '../src/i18n';

const win = (touchOnly: boolean, w: number, h: number) =>
  ({ matchMedia: (q: string) => ({ matches: q === '(hover: none) and (pointer: coarse)' && touchOnly }), screen: { width: w, height: h } }) as unknown as Window;

describe('the phone notice', () => {
  it('counts a touch-only screen under 600 px on its shorter side as a phone, upright or turned', () => {
    expect(isPhone(win(true, 390, 844))).toBe(true);
    expect(isPhone(win(true, 844, 390))).toBe(true);
  });
  it('does not count a tablet, a laptop with a touch screen, or a narrow desktop window', () => {
    expect(isPhone(win(true, 820, 1180))).toBe(false);
    expect(isPhone(win(false, 1366, 768))).toBe(false);
    expect(isPhone(win(false, 390, 844))).toBe(false);
    expect(isPhone(undefined)).toBe(false);
  });
  it('is worded in both languages, with the app named', () => {
    for (const lang of ['en', 'he'] as const) {
      expect(translate(lang, 'mobile.body', { name: 'CutForge' })).toContain('CutForge');
      expect(translate(lang, 'mobile.title')).not.toBe('mobile.title');
      expect(translate(lang, 'mobile.continue')).not.toBe('mobile.continue');
    }
  });
});
