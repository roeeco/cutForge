// The library of standard packages (STANDARD_LIBRARY_PLAN.md, milestone L1): each entry is a structure and its words,
// as a named style is (decision 1), under its trade code where it has one. FEFCO codes are listed on corrugated and
// ECMA codes on card, as the catalogues are (decision 3); a package with no code on every board that makes it. A code
// is listed only where the engine builds what pacxio's recipe describes (decision 2); pacxio's tables are the check
// (decision 6, pacxio-dev/pacxio at 378fcc1). Unbuilt codes are not listed: `coverage.ts` counts them for the owner.
//
// Traits are measured (`traitsOf`) and stored here for speed, by board kind (a mailer on card glues where corrugated
// does not); a unit test compares them with the measurement. Nothing in a design records that it came from here.
import type { MaterialKind } from '../model/types';
import type { MsgKey } from '../i18n';
import type { Trait } from '../templates/dielines';
import type { Params } from '../templates/types';
import { styleById } from '../templates/styles';
import { ecmaWords } from './ecmaWords';
import { STRIPS, STRIP_CLEAN, stripPanelsText } from '../templates/structures/stripTable';
import { inScope } from './scope';

export type StdCatalogue = 'FEFCO' | 'ECMA' | 'none';
export type StdFamily = 'tuck' | 'lockBottom' | 'seal' | 'shipping' | 'mailer' | 'lidBase' | 'hinged' | 'tray' | 'drawerSleeve' | 'display' | 'carrier' | 'insert';
export const STD_FAMILIES: StdFamily[] = ['tuck', 'lockBottom', 'seal', 'shipping', 'mailer', 'lidBase', 'hinged', 'tray', 'drawerSleeve', 'display', 'carrier', 'insert'];

/** A part of an entry's name: a key in the language, or text that is the same in every language (*W · L · W · L*). */
export type StdVar = MsgKey | { raw: string };

export type StdEntry = {
  id: string;
  /** The trade code (*FEFCO 0427*, *ECMA A20.20.03.01*), absent for a package with no code. */
  code?: string;
  catalogue: StdCatalogue;
  family: StdFamily;
  /** The structure (template) it builds and the words it fixes. */
  structure: string;
  words: Params;
  /** The sizes it opens at, over its structure's defaults. */
  sizes?: Params;
  /** The boards it is listed on (each board of a kind that builds it clean is offered). */
  kinds: MaterialKind[];
  /** The named style it is, when it is one (the sentence and the box's card name it). */
  style?: string;
  name: MsgKey;
  desc: MsgKey;
  /** Words put into its name and description (each a key of its own, or text as it is), for an entry named from its parts. */
  vars?: Record<string, StdVar>;
  /** What it is good for, by board kind: measured (`traitsOf`) at its own sizes on the first board of that kind that lists it. */
  traits: Partial<Record<MaterialKind, Trait[]>>;
};

type Row = Omit<StdEntry, 'structure' | 'words' | 'name' | 'desc' | 'sizes'> & Partial<Pick<StdEntry, 'structure' | 'words' | 'name' | 'desc' | 'sizes'>>;

/** An entry that is a named style: its structure, words, sizes and words in the interface are the style's. */
function fromStyle(r: Row): StdEntry {
  const s = r.style ? styleById(r.style) : undefined;
  if (r.style && !s) throw new Error(`no style ${r.style}`);
  return {
    ...r,
    structure: r.structure ?? s!.structure,
    words: r.words ?? s!.words,
    ...(r.sizes ?? s?.sizes ? { sizes: r.sizes ?? s?.sizes } : {}),
    name: r.name ?? (`style.${s!.id}` as MsgKey),
    desc: r.desc ?? (`style.${s!.id}.desc` as MsgKey),
  };
}

const E = (code: string) => `ecma-${code.toLowerCase().replace(/\./g, '-')}`;
const F = (code: string) => `fefco-${code}`;
const C = 'corrugated' as MaterialKind, K = 'card' as MaterialKind;
type Traits = StdEntry['traits'];
const ecma = (code: string, family: StdFamily, style: string, traits: Traits): StdEntry => fromStyle({ id: E(code), code: `ECMA ${code}`, catalogue: 'ECMA', family, style, kinds: [K], traits });
const fefco = (code: string, family: StdFamily, style: string, traits: Traits, o: Partial<Row> = {}): StdEntry => fromStyle({ id: F(code), code: `FEFCO ${code}`, catalogue: 'FEFCO', family, style, kinds: [C], traits, ...o });
const plain = (style: string, family: StdFamily, kinds: MaterialKind[], traits: Traits): StdEntry => fromStyle({ id: style, catalogue: 'none', family, style, kinds, traits });

/** The codes the styles above already are (the grammar's own entries skip them). */
const STYLED_ECMA = ['A20.20.03.01', 'A20.20.01.01', 'A20.21.01.01', 'A20.21.03.01', 'A20.01.03.00', 'A55.20.03.01', 'A55.21.03.01', 'A55.01.03.00', 'A60.20.00.01', 'A01.01.00.00'];

/**
 * STANDARD_LIBRARY_PLAN.md L5: the class A codes the carton's words make (bottoms 01, 20, 55 and 60 under tops 01, 20
 * and 21, on either wall; L6: and 10, 11 and 40 at either end: every class A code), each named from its two ends (*Tuck top off the front, snap-lock bottom, tongue at the
 * back*). Their traits follow from the ends (a tuck top closes again, a snap-lock or auto-lock bottom locks, a hang tab
 * hangs; card glues its seam), as `traitsOf` measures them (a test checks).
 */
function ecmaGrammar(): StdEntry[] {
  const out: StdEntry[] = [];
  // (L6: and the four overlapping flaps, 10, reduced flaps, 11, and the side tuck, 40, at either end on either wall)
  const tops: [string, string][] = [['01', '00'], ['10', '01'], ['10', '03'], ['11', '01'], ['11', '03'], ['20', '01'], ['20', '03'], ['21', '01'], ['21', '03'], ['40', '01'], ['40', '03']];
  const bottoms: [string, string][] = [['01', '00'], ['10', '01'], ['10', '03'], ['11', '01'], ['11', '03'], ['20', '01'], ['20', '03'], ['40', '01'], ['40', '03'], ['55', '01'], ['55', '03'], ['60', '00']];
  // pacxio's index has no reduced end over a reduced end with both on the same wall
  const unlisted = ['A11.11.01.01', 'A11.11.03.03'];
  for (const [b, bw] of bottoms)
    for (const [t, tw] of tops) {
      const code = `A${b}.${t}.${bw}.${tw}`;
      const words = ecmaWords(code);
      if (!words || STYLED_ECMA.includes(code) || unlisted.includes(code)) continue;
      const locks = b === '55' || b === '60';
      // a tuck at either end is a tuck carton; flaps at both ends (or one end open) a carton with sealed ends
      const family: StdFamily = locks ? 'lockBottom' : ['20', '21', '40'].includes(t) || b === '20' || b === '40' ? 'tuck' : 'seal';
      const traits: Trait[] = [...(t === '20' || t === '21' || t === '40' ? (['reclosable'] as const) : []), ...(locks ? (['lockingBottom'] as const) : []), ...(t === '21' ? (['hangs'] as const) : []), 'flatPacks'];
      out.push({
        id: E(code),
        code: `ECMA ${code}`,
        catalogue: 'ECMA',
        family,
        structure: 'carton',
        words,
        kinds: [K],
        name: 'std.ecma.name',
        desc: 'std.ecma.desc',
        vars: { top: `std.ecma.top.${t}${t === '01' ? '' : `.${tw}`}` as MsgKey, bottom: `std.ecma.bottom.${b}${bw === '00' ? '' : `.${bw}`}` as MsgKey },
        traits: { card: traits },
      });
    }
  return out;
}

/**
 * STANDARD_LIBRARY_PLAN.md L7: the 09 inserts that are one strip, each a row of the folded strip's table
 * (`stripTable.ts`) that folds clean (`STRIP_CLEAN`) and is in the library's scope (`scope.ts`: dividers, liners,
 * holders and the can sleeve; not sheets, channels, pads or guards). Named by its kind; its description gives the
 * panels across the strip and the size its creases run along, in the box's inside sizes L, W and H (and v, a narrow
 * strip), as FEFCO draws them. 0752 carries cans. Nothing glued, all ship flat (measured, as every entry's traits).
 */
export const STRIP_LISTED = STRIP_CLEAN.filter(inScope);

function strips(): StdEntry[] {
  return STRIP_LISTED.map((code) => {
    const row = STRIPS[code];
    return {
      id: F(code),
      code: `FEFCO ${code}`,
      catalogue: 'FEFCO' as const,
      family: code === '0752' ? 'carrier' : 'insert',
      structure: 'foldedStrip',
      words: { code },
      // small enough that a liner round four sides is one piece on a 600 × 400 sheet across its flutes (larger, the
      // app cuts it in two and glues it, as any net too long for the sheet)
      // (the can sleeve: six cans of 66 mm in a row, 120 tall, its holes over them)
      sizes: code === '0752' ? { length: 400, width: 70, height: 120 } : { length: 110, width: 70, height: 50 },
      kinds: [C],
      name: `std.strip.kind.${row.kind}` as MsgKey,
      desc: row.panels.length > 1 ? 'std.strip.desc' : 'std.strip.flat',
      vars: { panels: { raw: stripPanelsText(row) }, along: { raw: row.along } },
      traits: { corrugated: ['noGlue', 'flatPacks'] },
    };
  });
}

/**
 * The owner's list (6 December), L9's display trays (FEFCO 08, pacxio's `extend_display` rows): the front 0.4 of the
 * height, the end walls' tops sloping down to it, the corners glued with flaps on the long walls (0817, 0803) or on
 * the end walls (0802, 0826), the back rolled double (0802, 0803). On the tray's words; the back's word is fixed both
 * ways, so each design is one code.
 */
function displayTrays(): StdEntry[] {
  const rows: [string, 'long' | 'end', 'single' | 'double'][] = [['0817', 'long', 'single'], ['0803', 'long', 'double'], ['0826', 'end', 'single'], ['0802', 'end', 'double']];
  return rows.map(([code, on, back]) => ({
    id: F(code),
    code: `FEFCO ${code}`,
    catalogue: 'FEFCO' as const,
    family: 'display' as const,
    structure: 'tray',
    words: { display: 'low', flapsOn: on, backWall: back },
    sizes: { width: 200, depth: 120, height: 70 },
    kinds: [C],
    name: (back === 'double' ? 'std.displayTray.double' : 'std.displayTray') as MsgKey,
    desc: 'std.displayTray.desc',
    vars: { flaps: `std.displayTray.${on}` as MsgKey },
    // glued corners: it is glued up and does not ship flat (measured)
    traits: { corrugated: back === 'double' ? ['doubleWalls'] : [] },
  }));
}

/** An entry's name or description in a language: its key, with its parts put in (`StdEntry.vars`; text as it is kept
 * left to right, so *W · L · W · L* reads the same in Hebrew). */
export function stdText(t: (key: MsgKey, vars?: Record<string, string | number>) => string, key: MsgKey, vars?: Record<string, StdVar>): string {
  return t(key, vars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === 'string' ? t(v) : `\u2066${v.raw}\u2069`])) : undefined);
}

/** The library in table order (§1.2); `STD_ORDER` lists them the common ones first. */
export const STD_ENTRIES: StdEntry[] = [
  // ECMA class A on card
  ecma('A20.20.03.01', 'tuck', 'rte', { card: ['reclosable', 'flatPacks'] }),
  ecma('A20.20.01.01', 'tuck', 'ste', { card: ['reclosable', 'flatPacks'] }),
  ecma('A20.21.01.01', 'tuck', 'rteHanger', { card: ['reclosable', 'hangs', 'flatPacks'] }),
  ecma('A20.21.03.01', 'tuck', 'steHanger', { card: ['reclosable', 'hangs', 'flatPacks'] }),
  ecma('A20.01.03.00', 'tuck', 'openTuck', { card: ['flatPacks'] }),
  ecma('A55.20.03.01', 'lockBottom', 'tuckSnap', { card: ['reclosable', 'lockingBottom', 'flatPacks'] }),
  ecma('A55.21.03.01', 'lockBottom', 'snapHanger', { card: ['reclosable', 'lockingBottom', 'hangs', 'flatPacks'] }),
  ecma('A55.01.03.00', 'lockBottom', 'openSnap', { card: ['lockingBottom', 'flatPacks'] }),
  ecma('A60.20.00.01', 'lockBottom', 'autoBottom', { card: ['reclosable', 'lockingBottom', 'flatPacks'] }),
  ecma('A01.01.00.00', 'drawerSleeve', 'openSleeve', { card: ['flatPacks'] }),
  // L5: every other class A code on the closures the engine has, named from its ends
  ...ecmaGrammar(),
  // FEFCO on corrugated
  fefco('0200', 'shipping', 'hsc', { corrugated: ['noGlue', 'flatPacks'] }),
  fefco('0201', 'shipping', 'rsc', { corrugated: ['noGlue', 'flatPacks'] }),
  fefco('0202', 'shipping', 'osc', { corrugated: ['noGlue', 'flatPacks'] }),
  fefco('0203', 'shipping', 'fol', { corrugated: ['noGlue', 'flatPacks'] }),
  fefco('0210', 'tuck', 'ste', { corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  fefco('0211', 'tuck', 'rte', { corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  fefco('0212', 'tuck', 'tuckRsc', { corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  fefco('0215', 'lockBottom', 'tuckSnap', { corrugated: ['reclosable', 'noGlue', 'lockingBottom', 'flatPacks'] }),
  fefco('0216', 'lockBottom', 'rscSnap', { corrugated: ['noGlue', 'lockingBottom', 'flatPacks'] }),
  fefco('0221', 'lockBottom', 'openSnap', { corrugated: ['noGlue', 'lockingBottom', 'flatPacks'] }),
  fefco('0240', 'lockBottom', 'snapHanger', { corrugated: ['reclosable', 'noGlue', 'lockingBottom', 'hangs', 'flatPacks'] }),
  // the owner's list: a gable top with a handle on a snap-lock bottom (0217), on corrugated as deep as its roofs need
  { id: F('0217'), code: 'FEFCO 0217', catalogue: 'FEFCO', family: 'carrier', structure: 'carton', words: { top: 'gable', bottom: 'snap' }, sizes: { width: 120, depth: 80, height: 100 }, kinds: [C], name: 'std.gableCase', desc: 'std.gableCase.desc', traits: { corrugated: ['lockingBottom', 'flatPacks'] } },
  { id: F('0242'), code: 'FEFCO 0242', catalogue: 'FEFCO', family: 'display', structure: 'carton', words: { top: 'tuck', bottom: 'snap', hanger: 'euro', hangFold: 'folded' }, sizes: { width: 100, depth: 50, height: 120 }, kinds: [C], name: 'std.hangCase', desc: 'std.hangCase.desc', traits: { corrugated: ['reclosable', 'noGlue', 'lockingBottom', 'hangs', 'flatPacks'] } },
  fefco('0711', 'lockBottom', 'crashRsc', { corrugated: ['lockingBottom', 'flatPacks'] }),
  fefco('0330', 'lidBase', 'rolledTwoPiece', { corrugated: ['reclosable', 'noGlue', 'doubleWalls', 'flatPacks'] }),
  fefco('0422', 'tray', 'rolledTray', { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] }),
  fefco('0427', 'mailer', 'rollEndMailer', { corrugated: ['reclosable', 'noGlue', 'doubleWalls', 'flatPacks'] }),
  // the owner's list: the folder box, end walls off the back wall, its lid on the back (0443) or the front (0444)
  fefco('0443', 'hinged', 'folderBox', { corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  fefco('0444', 'hinged', 'folderBoxFront', { corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  fefco('0501', 'drawerSleeve', 'openSleeve', { corrugated: ['noGlue', 'flatPacks'] }),
  fefco('0933', 'insert', 'gridInsert', { corrugated: ['noGlue', 'flatPacks'] }),
  // the owner's list (L9's display trays): a low front, the end walls sloping down to it, after pacxio's extend_display
  ...displayTrays(),
  // the owner's list: pacxio's 0307 set, a base and a lift-off lid, both trays with the long walls' corner flaps glued
  // outside the end walls
  { id: F('0307'), code: 'FEFCO 0307', catalogue: 'FEFCO', family: 'lidBase', structure: 'box', words: { lid: 'liftoff', flapsOn: 'long', flapSide: 'out' }, sizes: { width: 160, depth: 110, height: 60 }, kinds: [C], name: 'std.flapLidBase', desc: 'std.flapLidBase.desc', traits: { corrugated: ['reclosable'] } },
  // the owner's list: pacxio's magazine rack, 0802 with the end walls' corner flaps glued outside the long walls
  { id: F('0873'), code: 'FEFCO 0873', catalogue: 'FEFCO', family: 'display', structure: 'tray', words: { display: 'low', flapsOn: 'end', flapSide: 'out', backWall: 'double' }, sizes: { width: 200, depth: 120, height: 70 }, kinds: [C], name: 'std.magazineTray', desc: 'std.magazineTray.desc', traits: { corrugated: ['doubleWalls'] } },
  // the owner's list: pacxio's 0854 kit, a slope-mouthed display box with one long divider and two cross dividers
  { id: F('0854'), code: 'FEFCO 0854', catalogue: 'FEFCO', family: 'display', structure: 'tray', words: { display: 'low', backWall: 'single', spacesBy: 'count', nx: 3, ny: 2 }, sizes: { width: 200, depth: 120, height: 80 }, kinds: [C], name: 'std.displayGrid', desc: 'std.displayGrid.desc', traits: { corrugated: [] } },
  // the owner's list: the open tray rolled double on its front and back (0423, 0422 turned round) or on all four walls,
  // the outer walls carrying the corner ears (0425.1)
  { id: F('0423'), code: 'FEFCO 0423', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', double: 'ends' }, sizes: { height: 45 }, kinds: [C], name: 'std.rolled.ends', desc: 'std.rolled.ends.desc', traits: { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] } },
  // the owner's list: two half-width lid flaps on the long walls, their dust ears inside the end walls; on a tray whose
  // end walls carry the corner flaps (0416), or whose end walls are rolled and whose corners are open (0403)
  { id: F('0416'), code: 'FEFCO 0416', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', flapsOn: 'end', topFlaps: 'half' }, sizes: { height: 45 }, kinds: [C], name: 'std.topFlaps', desc: 'std.topFlaps.desc', traits: { corrugated: [] } },
  { id: F('0403'), code: 'FEFCO 0403', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', double: 'sides', cornerJoin: 'open', topFlaps: 'half' }, sizes: { height: 45 }, kinds: [C], name: 'std.topFlaps.rolled', desc: 'std.topFlaps.rolled.desc', traits: { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] } },
  // a slotted case on its side (0411): the top split into two half lids on the side walls, the ends of the base's end
  // flaps, the sides' flaps glued inside them and the lids' ears
  { id: F('0411'), code: 'FEFCO 0411', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', flapsOn: 'long', topFlaps: 'half' }, sizes: { height: 45 }, kinds: [C], name: 'std.topFlaps.side', desc: 'std.topFlaps.side.desc', traits: { corrugated: [] } },
  // the owner's list: fruit trays, a stacking tab up from the middle of each end wall's top and a notch in the base's end
  // under it for the tray below: on 0422's rolled ends (0435), or on corner flaps glued inside the long walls with a
  // narrow rim on each long wall's top, its ears folded down inside the ends (0436)
  { id: F('0435'), code: 'FEFCO 0435', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', double: 'sides', stackTab: 'center' }, sizes: { height: 45 }, kinds: [C], name: 'std.fruitTray', desc: 'std.fruitTray.desc', traits: { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] } },
  { id: F('0436'), code: 'FEFCO 0436', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', flapsOn: 'end', stackTab: 'center', topFlaps: 'narrow' }, sizes: { height: 45 }, kinds: [C], name: 'std.fruitTray.rim', desc: 'std.fruitTray.rim.desc', traits: { corrugated: [] } },
  { id: F('0425.1'), code: 'FEFCO 0425.1', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', double: 'all' }, sizes: { height: 45 }, kinds: [C], name: 'std.rolled.all', desc: 'std.rolled.all.desc', traits: { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] } },
  // with ears on the front's and back's inner layers too (pacxio's `inner_ears`), folded into the sides' pockets
  { id: F('0425'), code: 'FEFCO 0425', catalogue: 'FEFCO', family: 'tray', structure: 'box', words: { lid: 'none', double: 'all', innerEars: 'ears' }, sizes: { height: 45 }, kinds: [C], name: 'std.rolled.allEars', desc: 'std.rolled.allEars.desc', traits: { corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] } },
  // L7: the cross divider (two boards, one slot each) on the grid insert, and the strips as rows of a table
  { id: F('0930'), code: 'FEFCO 0930', catalogue: 'FEFCO', family: 'insert', structure: 'gridInsert', words: { nx: 2, ny: 2 }, kinds: [C], name: 'std.cross', desc: 'std.cross.desc', traits: { corrugated: ['noGlue', 'flatPacks'] } },
  ...strips(),
  // no trade code: on every board that makes it
  plain('tuckMailer', 'mailer', [K, C], { card: ['reclosable', 'doubleWalls'], corrugated: ['reclosable', 'noGlue', 'doubleWalls', 'flatPacks'] }),
  plain('lockMailer', 'mailer', [K, C], { card: ['reclosable', 'doubleWalls'], corrugated: ['reclosable', 'noGlue', 'doubleWalls', 'flatPacks'] }),
  plain('tearMailer', 'mailer', [K, C], { card: ['doubleWalls', 'tearStrip'], corrugated: ['doubleWalls', 'tearStrip'] }),
  plain('sealed', 'seal', [K, C], { card: ['flatPacks'], corrugated: ['flatPacks'] }),
  plain('windowCarton', 'lockBottom', [K, C], { card: ['reclosable', 'lockingBottom', 'window', 'flatPacks'], corrugated: ['reclosable', 'noGlue', 'lockingBottom', 'window', 'flatPacks'] }),
  plain('gable', 'carrier', [K], { card: ['lockingBottom', 'flatPacks'] }),
  plain('trayLid', 'lidBase', [K, C], { card: ['reclosable'], corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  plain('hingedTray', 'hinged', [K, C], { card: ['reclosable'], corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  plain('openTray', 'tray', [K, C], { card: [], corrugated: ['noGlue', 'flatPacks'] }),
  plain('lockTray', 'tray', [K], { card: ['noGlue', 'cornerLocks', 'flatPacks'] }),
  plain('drawerBox', 'drawerSleeve', [K, C], { card: ['reclosable'], corrugated: ['reclosable', 'noGlue', 'flatPacks'] }),
  plain('rolledDrawer', 'drawerSleeve', [K, C], { card: ['reclosable', 'doubleWalls'], corrugated: ['reclosable', 'noGlue', 'doubleWalls', 'flatPacks'] }),
  plain('bellyBand', 'drawerSleeve', [K, C], { card: ['flatPacks'], corrugated: ['noGlue', 'flatPacks'] }),
  plain('counterDisplay', 'display', [K, C], { card: ['doubleWalls'], corrugated: ['noGlue', 'doubleWalls', 'flatPacks'] }),
  // L13: the pillow pack (card only: a curved crease cracks corrugated's liner)
  plain('pillowPack', 'drawerSleeve', [K], { card: ['flatPacks'] }),
  plain('pillowTongue', 'drawerSleeve', [K], { card: ['reclosable', 'noGlue', 'flatPacks'] }),
  // L11: the hexagonal ring box (its belt glued on, its lid tucked in)
  plain('ringBox', 'hinged', [K, C], { card: ['reclosable'], corrugated: ['reclosable'] }),
];

export const stdById = (id: string) => STD_ENTRIES.find((e) => e.id === id);

/** pacxio's `COMMON` (catalog.py at 378fcc1): the codes factories make most, listed first. */
export const PACXIO_COMMON = ['0201', '0427', '0711', '0215', '0216', '0210', '0200', '0203', '0300', '0421', '0422', '0409', '0410', '0501', '0310', '0701', '0933', '0930', '0904', '0911', '0951', 'A20.20.03.01', 'A20.20.01.01', 'A55.20.03.01', 'A60.20.00.01'];

/** The bare code (*0427*, *A20.20.03.01*) of an entry, or null. */
export const bareCode = (e: Pick<StdEntry, 'code'>) => (e.code ? e.code.replace(/^(FEFCO|ECMA) /, '') : null);

/** The entries in the order the library shows them: pacxio's common codes first, then the table's order. */
export const STD_ORDER: StdEntry[] = (() => {
  const rank = (e: StdEntry) => {
    const c = bareCode(e);
    const i = c ? PACXIO_COMMON.indexOf(c) : -1;
    return i < 0 ? PACXIO_COMMON.length : i;
  };
  return STD_ENTRIES.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map((x) => x.e);
})();

/** An entry's traits on these board kinds (any of them; all its kinds when none is given). */
export function traitsFor(e: StdEntry, kinds?: MaterialKind[]): Set<Trait> {
  const out = new Set<Trait>();
  for (const k of kinds ?? e.kinds) for (const t of e.traits[k] ?? []) out.add(t);
  return out;
}
