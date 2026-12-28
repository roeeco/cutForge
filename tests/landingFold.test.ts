// The phone's landing page (src/phone/landing, 28 December 2026): the box shuts and opens flat, its net is the app's own
// and lies over the app's picture of it, and the tour's view stays on the computer's screen.
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { cutDesign } from '../src/templates/optimise';
import { prepareExport } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import { BOARDS, CUT, NET, SCORE, foldAt, viewAt } from '../src/phone/landing/fold';
import { BACK, SCREEN, STAGE, STOPS, T, kept, lookAt, netLook, wiped } from '../src/phone/landing/tour';

const numbers = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

describe('the landing page’s box', () => {
  it('is shut at the start and flat at the end, seen straight from above', () => {
    for (const b of foldAt(0)) expect(b.angle, b.id).toBeGreaterThanOrEqual(b.id === 'base' ? 0 : 90);
    for (const b of foldAt(1)) expect(b.angle, b.id).toBe(0);
    expect(viewAt(1)).toEqual({ rx: 0, rz: 0 });
  });
  it('opens in an order that can be done: the tuck before the lid, the lid before the walls', () => {
    const when = (id: string) => BOARDS.find((b) => b.id === id)!.fold!.when;
    expect(when('tuck')[0]).toBeLessThan(when('lid')[0]);
    for (const w of ['front', 'left', 'right']) expect(when('lid')[1] - when(w)[0]).toBeLessThan(0.1);
  });
  it('is the net the app cuts for the hinged-lid tray, line for line', () => {
    const def = templateById('box')!, m = MATERIALS.find((x) => x.id === 'corr-1.6')!;
    const d = generate(def, m, { ...defaults(def), width: 160, depth: 110, height: 50, lid: 'hinged' });
    const svg = sheetsToSvg(prepareExport(cutDesign(d)).sheets) as unknown as string | string[] | { svg: string }[];
    const text = typeof svg === 'string' ? svg : JSON.stringify(svg);
    const cut = numbers(text.split('CUT')[1].match(/ d=\\?"([^"\\]+)/)![1]);
    const ours = numbers(CUT);
    expect(ours.length).toBe(cut.length);
    ours.forEach((v, i) => expect(Math.abs(v - cut[i])).toBeLessThan(0.02));
    expect(SCORE.match(/M/g)!.length).toBe(text.split('CUT')[0].match(/<path/g)!.length);
  });
});

describe('the landing page’s tour', () => {
  it('has a picture of every stop, and of the net, in both languages', () => {
    for (const s of ['net', ...STOPS.map((x) => x.id)]) for (const lang of ['en', 'he']) expect(existsSync(`public/landing/${s}-${lang}.webp`), `${s}-${lang}`).toBe(true);
  });
  it('starts with the net where the flat box lies, at its shape', () => {
    for (const lang of ['en', 'he'] as const) {
      const net = netLook(lang, 0.9);
      expect(lookAt(T.out[0], lang, net)).toEqual(net);
    }
    expect((NET[2] / NET[3]).toFixed(2)).toBe(((0.50211 * 1280) / (0.7225 * 800)).toFixed(2));
  });
  it('never looks past the edge of a screen larger than its window', () => {
    for (const lang of ['en', 'he'] as const)
      for (let u = 0; u < STAGE; u += 0.05) {
        const [x, , z] = kept(lookAt(u, lang, netLook(lang, 0.9)), 0.9);
        if (z < 1) continue;
        expect(x - 0.5 / z).toBeGreaterThanOrEqual(-1e-9);
        expect(x + 0.5 / z).toBeLessThanOrEqual(1 + 1e-9);
      }
  });
  it('fills a phone’s window at every stop, and shows the whole computer before and after', () => {
    STOPS.forEach((s, i) => {
      const z = lookAt(T.first + (i + 0.7) * T.each, 'en', netLook('en', 0.9))[2];
      expect(z * SCREEN, s.id).toBeGreaterThan(0.9);
      expect(wiped(T.first + (i + 0.7) * T.each, i)).toBe(1);
    });
    for (const u of [T.first - 0.1, BACK[1] + 0.1]) expect(lookAt(u, 'en', netLook('en', 0.9))[2]).toBeLessThan(1);
  });
});
