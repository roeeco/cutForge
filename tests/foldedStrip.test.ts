// The folded strip (STANDARD_LIBRARY_PLAN.md L7): every row of the table is built on corrugated 1.6 and 4 and on card,
// at its own sizes and at four fifths of them; the rows that fold clean are exactly the ones the library lists, and the
// rows left out are counted. A strip's panels are the table's widths, its bends the table's, a liner's seam a gap.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { STRIPS, STRIP_CLEAN, stripPanelsText, stripUses, stripV, stripValue } from '../src/templates/structures/foldedStrip';
import { buildsClean } from '../src/standards/build';
import { STD_ENTRIES, STRIP_LISTED, stdById } from '../src/standards/entries';
import { OUT_OF_SCOPE } from '../src/standards/scope';
import { coverage, notYet, PACXIO } from '../src/standards/coverage';
import { standardOf } from '../src/standards/name';
import { validate } from '../src/model/validate';

const def = templateById('foldedStrip')!;
const BOARDS = ['card-0.5', 'corr-1.6', 'corr-4'].map((id) => MATERIALS.find((m) => m.id === id)!);
const SIZES = { length: 110, width: 70, height: 50 };
/** The sizes a row opens at: its entry's (the can sleeve's are a row of cans), else the strips'. */
const sizesOf = (code: string) => (stdById(`fefco-${code}`)?.sizes ?? SIZES) as typeof SIZES;

function clean(code: string): boolean {
  const s = sizesOf(code);
  for (const m of BOARDS)
    for (const k of [1, 0.8]) {
      const p = { ...defaults(def), code, length: s.length * k, width: s.width * k, height: s.height * k };
      if (!buildsClean(generate(def, m, p))) return false;
    }
  return true;
}

describe('the table', () => {
  it('expressions: sizes, shares and v', () => {
    expect(stripValue('L', 100, 60, 40)).toBe(100);
    expect(stripValue('W/2', 100, 60, 40)).toBe(30);
    expect(stripValue('1.414H', 100, 60, 40)).toBeCloseTo(56.56);
    expect(stripValue('v', 100, 60, 40)).toBe(20);
    expect(stripV(100)).toBe(30);
    expect([...stripUses(STRIPS['0904'])].sort()).toEqual(['H', 'L', 'W']);
    expect([...stripUses(STRIPS['0900'])].sort()).toEqual(['H', 'W']);
    expect(stripPanelsText(STRIPS['0942'])).toBe('1.41H · H · H · W · H · H · 1.41H');
  });

  it("every row is one of pacxio's strip codes", () => {
    const strip = new Set(PACXIO.codes.filter((r) => r.table === 'SHEETS' || r.table === 'INSERTS').map((r) => r.code));
    for (const c of Object.keys(STRIPS)) expect(strip.has(c), c).toBe(true);
  });

  it("a row's panels and bends are the table's", () => {
    const m = BOARDS[1];
    const d = generate(def, m, { ...defaults(def), code: '0113', ...SIZES });
    // a panel's w runs along the creases, its h across the strip: v, H, W, H at H 50 are 25, 50, 70, 50; along L 110
    expect(Object.values(d.panels).map((p) => Math.round(p.h * 10) / 10)).toEqual([25, 50, 70, 50]);
    expect(Object.values(d.panels).every((p) => Math.abs(p.w - 110) < 1e-6)).toBe(true);
  });

  it("a liner's last panel stops short: the seam a gap of a board and a millimetre, not boards touching", () => {
    for (const m of BOARDS.slice(1)) {
      const d = generate(def, m, { ...defaults(def), code: '0904', ...SIZES });
      // W, L, W, L across, the last L short
      const hs = Object.values(d.panels).map((p) => p.h);
      expect(hs[3]).toBeCloseTo(110 - m.thickness - 1);
      expect(validate(d).filter((x) => x.key.startsWith('notJoined'))).toEqual([]);
    }
  });

  it('holes: the bottle holder has two in its top, the can sleeve six', () => {
    const d = generate(def, BOARDS[1], { ...defaults(def), code: '0952', ...SIZES });
    expect(Object.values(d.panels).map((p) => p.details.length)).toEqual([0, 2, 0]);
    const c = generate(def, BOARDS[2], { ...defaults(def), code: '0752', ...sizesOf('0752') });
    expect(Object.values(c.panels).map((p) => p.details.length)).toEqual([6, 0, 0]);
  });
});

describe('the rows that fold clean are the ones in STRIP_CLEAN', () => {
  for (const code of Object.keys(STRIPS))
    it(code, () => {
      expect(clean(code), `${code} builds clean: is it in STRIP_CLEAN?`).toBe(STRIP_CLEAN.includes(code));
    }, 60_000);
});

describe('in the library', () => {
  it('each listed row is an entry, on corrugated, named from its kind, and the design says its code', () => {
    for (const code of STRIP_LISTED) {
      const e = stdById(`fefco-${code}`)!;
      expect(e, code).toBeTruthy();
      expect(e.structure).toBe('foldedStrip');
      expect(e.kinds).toEqual(['corrugated']);
      expect(e.name).toBe(`std.strip.kind.${STRIPS[code].kind}`);
      const s = standardOf({ template: { id: 'foldedStrip', version: 1, params: { ...defaults(def), code } }, material: BOARDS[1] });
      expect(s?.code).toBe(`FEFCO ${code}`);
      // on card it is no FEFCO code
      expect(standardOf({ template: { id: 'foldedStrip', version: 1, params: { ...defaults(def), code } }, material: BOARDS[0] })).toBeNull();
    }
  });

  it('a 2 × 2 grid is the cross divider (0930), a larger one the grid insert (0933)', () => {
    const grid = templateById('gridInsert')!;
    const at = (nx: number, ny: number) => standardOf({ template: { id: 'gridInsert', version: 1, params: { ...defaults(grid), nx, ny } }, material: BOARDS[1] })?.code;
    expect(at(2, 2)).toBe('FEFCO 0930');
    expect(at(3, 2)).toBe('FEFCO 0933');
  });

  it('the library lists the clean rows in its scope: dividers, liners, bottle holders and the can sleeve', () => {
    expect(STRIP_LISTED).toEqual(STRIP_CLEAN.filter((c) => !OUT_OF_SCOPE.has(c)));
    expect(STRIP_LISTED).toEqual(['0902', '0903', '0904', '0905', '0906', '0907', '0908', '0909', '0910', '0952', '0953', '0752']);
  });

  it('the strip codes left out are counted, each with its reason; sheets, channels, pads and guards are out of scope', () => {
    const strips = PACXIO.codes.filter((r) => r.table === 'SHEETS' || r.table === 'INSERTS');
    const listed = new Set(STD_ENTRIES.map((e) => e.code?.replace('FEFCO ', '')));
    const out = strips.filter((r) => !listed.has(r.code));
    expect([strips.length, strips.length - out.length, out.filter((r) => OUT_OF_SCOPE.has(r.code)).length]).toEqual([57, 12, 38]);
    expect(out.every((r) => notYet(r).milestone !== 'L7')).toBe(true);
    expect(out.filter((r) => OUT_OF_SCOPE.has(r.code)).every((r) => notYet(r).milestone === 'out')).toBe(true);
    // FEFCO 01 is all out of scope
    expect(coverage().bySeries['01']).toBeUndefined();
  });
});
