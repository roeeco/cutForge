// PHONE_SENTENCE_PLAN.md PS2, PS5: the phone's one design. A word changes the design as the sentence changes it and
// keeps what the student added by hand; Guided's own actions do the same as in Guided, and when one changes the box's
// size the size words follow, so the next word does not take the box back.
import { beforeEach, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { presetWords } from '../src/templates/catalogue';
import { useStore } from '../src/store/store';
import { followSizes, wordsOfDesign } from '../src/phone/words';
import { removeAddon, setEntry, setMaterial, setWord, startFrom } from '../src/phone/actions';
import { usePhone } from '../src/phone/state';
import { insideSize, setInsideSize, spaces, splitSpace, splitDirFor } from '../src/guided/box';
import { fitInPlace } from '../src/guided/fit';
import { guidedApply } from '../src/guided/apply';
import { followSizesNow } from '../src/phone/actions';
import { wantsPhone } from '../src/phone/route';
import type { Design } from '../src/model/types';

const ply = MATERIALS.find((m) => m.id === 'ply-3') ?? MATERIALS.find((m) => m.kind === 'plywood')!;
const corr = MATERIALS.find((m) => m.kind === 'corrugated')!;
const box = templateById('box')!;
const design = () => useStore.getState().design;
const words = () => wordsOfDesign(design())!;

beforeEach(() => {
  startFrom('box', ply);
});

describe('a word on the phone', () => {
  it('changes the design and its words as one undo step', () => {
    expect(setWord('width', 180)).toBeNull();
    expect(words().params.width).toBe(180);
    expect(insideSize(design())!.w).toBeCloseTo(180, 1);
    useStore.getState().undo();
    expect(words().params.width).toBe(160);
  });
  it('refuses a number outside its range, changing nothing', () => {
    const r = setWord('width', 5000);
    expect(r).not.toBeNull();
    expect(r!.max).toBeLessThanOrEqual(300);
    expect(words().params.width).toBe(160);
  });
  it('adds an add-on and takes it away again (×)', () => {
    setWord('lid', 'liftoff');
    expect(words().params.lid).toBe('liftoff');
    removeAddon('lid');
    expect(words().params.lid).toBe('none');
  });
  it('keeps the dividers the student split by hand and what goes inside when a size changes', () => {
    const k = spaces(design())[0];
    expect(guidedApply((x) => void splitSpace(x as Design, k, splitDirFor(k)))).toBe(true);
    useStore.getState().apply((x) => {
      x.contents = [{ id: 'o1', object: 'pencil', baseId: x.trays[Object.keys(x.trays)[0]].baseId, x: 40, y: 40, count: 1 }];
    });
    const before = design().order.length;
    setWord('height', 60);
    expect(design().order.length).toBe(before);
    expect(design().contents?.length).toBe(1);
    expect(spaces(design()).length).toBe(2);
  });
  it('another preset starts at its own sizes, not the last one\'s (owner, 20 December 2026)', () => {
    setWord('width', 150);
    setEntry('tray');
    expect(design().template?.id).toBe('tray');
    expect(words().params.width).toBe(presetWords('tray')!.width);
  });
  it('another material checks the words for it, with a note when the structure changes', () => {
    startFrom('carton', corr);
    setMaterial(ply);
    expect(design().material.id).toBe(ply.id);
    expect(design().template?.id).not.toBe('carton');
    expect(usePhone.getState().notes[0]?.key).toBe('structure');
  });
});

describe("the size words follow Guided's own changes", () => {
  it('after an arrow made the box wider, the width word is the new width', () => {
    const was = design();
    useStore.getState().apply((x) => setInsideSize(x as Design, { w: 200 }));
    followSizesNow(was);
    expect(words().params.width).toBeCloseTo(200, 1);
    // and the next word keeps it
    setWord('height', 50);
    expect(insideSize(design())!.w).toBeCloseTo(200, 1);
  });
  it('after Make it fit, the words are the grown box', () => {
    const d: Design = JSON.parse(JSON.stringify(design()));
    d.contents = [{ id: 'o1', object: 'pencil', baseId: d.trays[Object.keys(d.trays)[0]].baseId, x: 40, y: 40, count: 30 }];
    useStore.getState().replaceDesign(d, false);
    const was = design();
    useStore.getState().apply((x) => void fitInPlace(x as Design, 'o1'));
    followSizesNow(was);
    const s = insideSize(design())!;
    expect(words().params.width).toBeCloseTo(s.w, 0);
    expect(words().params.depth).toBeCloseTo(s.d, 0);
    expect(words().params.height).toBeCloseTo(s.h, 0);
  });
  it('changes nothing when the design is as its words build it', () => {
    expect(followSizes(generate(box, ply, defaults(box)))).toBeNull();
  });
});

describe('the phone mode is reached', () => {
  it('at #/phone on any screen, never on the teacher page', () => {
    expect(wantsPhone('#/phone')).toBe(true);
    expect(wantsPhone('#/teacher')).toBe(false);
    expect(wantsPhone('')).toBe(false);
  });
});

describe('the start list, found a little at a time', () => {
  it('ends with the very list the sentence gives, for every material, and the lists on the way keep its order', async () => {
    const { sentenceEntries, sentenceEntriesSoon } = await import('../src/templates/catalogue');
    for (const m of MATERIALS) {
      const whole = sentenceEntries(m, defaults(box));
      const seen: string[][] = [];
      const soon = await sentenceEntriesSoon(m, defaults(box), undefined, (some) => seen.push(some.map(String)));
      expect(soon).toEqual(whole);
      for (const some of seen) expect(some.length).toBeLessThanOrEqual(whole.length + 1);
    }
  }, 120_000);
  it('stops, with no list, once it is no longer wanted', async () => {
    const { sentenceEntriesSoon } = await import('../src/templates/catalogue');
    let calls = 0;
    expect(await sentenceEntriesSoon(corr, { ...defaults(box), width: 137 }, undefined, undefined, () => ++calls < 2)).toBeNull();
  }, 60_000);
});
