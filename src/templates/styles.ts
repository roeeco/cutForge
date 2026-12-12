// Named packaging styles (milestone C1, SENTENCE_STYLES_PLAN.md): each a name
// for a set of the sentence's words, not a template of its own. Picking one
// fills in several words at once; the sentence shows the name whenever its
// words match one. Nothing new is stored: the style is worked out from the
// words every time. The welcome screen's card grid lists the same styles.
import { CRASH_LOCK_OFFERED } from '../model/cartons';
import { isBellyBand } from '../model/cartonRules';
import type { MaterialKind, MaterialProfile } from '../model/types';
import type { MsgKey } from '../i18n';
import type { Params, TemplateDef } from './types';
import { makes } from './types';
import { chooseStructure, type Change } from '../sentence/resolve';

export type StyleGroup = 'boxes' | 'cartons' | 'shipping' | 'flat';
export type StyleUse = 'cosmetics' | 'pharma' | 'food' | 'gift' | 'retail' | 'shipping' | 'stationery' | 'cards' | 'jewelry';

export type StyleDef = {
  id: string;
  /** The structure (template) it sets. */
  structure: string;
  /** The words it fixes. */
  words: Params;
  group: StyleGroup;
  uses: StyleUse[];
  /**
   * The trade's code by board (STANDARD_LIBRARY_PLAN.md decision 4): the same words are an ECMA carton on card and a
   * FEFCO case on corrugated. Shown only once checked (`codeChecked`: the owner's, or pacxio's tables giving that code
   * for the recipe these words build, pacxio at 378fcc1; decision 6).
   */
  code?: Partial<Record<MaterialKind, string>>;
  codeChecked?: boolean;
  status: 'planned' | 'beta' | 'stable';
  /** Milestone 155: the sizes it starts at (a pen cup is tall and narrow), applied when it is chosen. */
  sizes?: Params;
  /**
   * A style no word tells apart, only its sizes (pacxio's belly band is its sleeve, short along the tube): whether these
   * words are it. Such a style is not an alias of its structure, and is more specific than one fixing no word.
   */
  fits?: (p: Params) => boolean;
};

/**
 * The styles in list order (most specific first within a structure, so `styleOf` finds the narrowest). Trade codes
 * checked against pacxio (PACXIO_PORT_PLAN.md §3.1): its ECMA class A grammar (`ecma.ts`, the cartons' own codes are
 * tested against it) and its FEFCO table (0201 and 0203 slotted containers, 0951 U liner, 0970 angle guard). Taken
 * away as wrong: *A10* for seal ends (A10 is four overlapping flaps) and *0130* for the accordion pad (0130 is a
 * fan-fold laid flat).
 */
export const STYLES: StyleDef[] = [
  // boxes and trays
  { id: 'openTray', structure: 'tray', words: {}, group: 'boxes', uses: ['food', 'gift'], code: { card: 'ECMA C10' }, status: 'stable' },
  // after pacxio's tray_lock (PACXIO_PORT_PLAN.md §3.3.3): a card tray whose corners lock, no glue (pacxio names no trade
  // code); an open box, as a tray is (`tray.sameAs`), 30 tall as the tray
  { id: 'lockTray', structure: 'box', words: { lid: 'none', cornerLock: 'lock' }, sizes: { height: 30 }, group: 'boxes', uses: ['food', 'gift'], status: 'stable' },
  // STANDARD_LIBRARY_PLAN.md L9: a display tray with a lowered front and sloped side walls (FEFCO 0802 family)
  { id: 'displayTray', structure: 'box', words: { lid: 'none', display: 'low' }, group: 'boxes', uses: ['retail'], code: { corrugated: 'FEFCO 0802' }, codeChecked: true, status: 'stable' },
  { id: 'hingedTray', structure: 'box', words: { lid: 'hinged' }, group: 'boxes', uses: ['gift'], code: { card: 'ECMA C30' }, status: 'stable' },
  { id: 'hexBox', structure: 'box', words: { shape: 'poly', sides: 6, lid: 'hinged' }, group: 'boxes', uses: ['gift'], code: { card: 'ECMA E50' }, status: 'stable' },
  { id: 'hexLid', structure: 'box', words: { shape: 'poly', sides: 6, lid: 'liftoff' }, group: 'boxes', uses: ['gift'], status: 'stable' },
  // milestone 171 (boxes.py's TwoPiece and ClosedBox; plywood): a cap as deep as the box, and a top fixed on
  { id: 'twoPiece', structure: 'box', words: { lid: 'liftoff', rim: 'full' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // after pacxio's tray_lid (FEFCO 0330): a tray and a lid as deep as it, both with rolled side walls, ears and lugs: no glue
  { id: 'rolledTwoPiece', structure: 'box', words: { lid: 'liftoff', double: 'sides' }, group: 'boxes', uses: ['gift', 'shipping'], code: { corrugated: 'FEFCO 0330' }, codeChecked: true, status: 'stable' },
  { id: 'closedBox', structure: 'box', words: { lid: 'closed' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // milestone 173 (UniversalBox's *flat* and *flatbrim* lids; plywood): a plug glued under the lid, or a brim of strips in slots
  { id: 'plugLid', structure: 'box', words: { lid: 'plug' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'brimLid', structure: 'box', words: { lid: 'brim' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'trayLid', structure: 'box', words: { lid: 'liftoff' }, group: 'boxes', uses: ['gift'], code: { card: 'ECMA C20', corrugated: 'FEFCO 0301' }, status: 'stable' },
  // STANDARD_LIBRARY_PLAN.md L1: the rolled tray with no lid (pacxio's FEFCO 0422: rolled double walls, ears, no glue)
  { id: 'rolledTray', structure: 'box', words: { lid: 'none', double: 'sides' }, sizes: { height: 45 }, group: 'boxes', uses: ['shipping', 'food'], code: { corrugated: 'FEFCO 0422' }, codeChecked: true, status: 'stable' },
  { id: 'drawerBox', structure: 'drawer', words: {}, group: 'boxes', uses: ['gift', 'jewelry'], status: 'stable' },
  // after pacxio's drawer (its tray a 0422 tray rolled in the direction it pulls; pacxio's FEFCO 0509 is not checked)
  { id: 'rolledDrawer', structure: 'drawer', words: { double: 'ends' }, group: 'boxes', uses: ['gift', 'jewelry'], status: 'stable' },
  // milestone 155: new styles on the engine as it is
  { id: 'roundBox', structure: 'box', words: { shape: 'round', lid: 'none' }, group: 'boxes', uses: ['gift'], status: 'stable' },
  // PLYWOOD_ENGINE_PLAN.md 4e (Oval Box): the round box drawn long, its ends half round; at least half as long again as
  // it is wide, so a round box of the usual proportions stays a round box
  { id: 'ovalBox', structure: 'box', words: { shape: 'round', lid: 'none' }, sizes: { width: 240, depth: 110, height: 60 }, fits: (p) => Math.max(Number(p.width), Number(p.depth)) >= 1.5 * Math.min(Number(p.width), Number(p.depth)), group: 'boxes', uses: ['gift', 'stationery'], status: 'beta' },
  { id: 'penCup', structure: 'box', words: { shape: 'poly', sides: 6, lid: 'none' }, sizes: { width: 75, depth: 75, height: 100 }, group: 'boxes', uses: ['stationery'], status: 'stable' },
  { id: 'windowCarton', structure: 'carton', words: { top: 'tuck', bottom: 'snap', window: 'rect' }, sizes: { width: 70, depth: 40, height: 110 }, group: 'cartons', uses: ['retail', 'food'], status: 'stable' },
  // milestone 156: the insert's profiles (FEFCO 09), on the strip builder
  // the grid insert under its code (pacxio's FEFCO 0933: slotted boards crossing, any number of cells); its structure's alias
  { id: 'gridInsert', structure: 'gridInsert', words: {}, group: 'flat', uses: ['shipping'], code: { corrugated: 'FEFCO 0933' }, codeChecked: true, status: 'stable' },
  { id: 'uLiner', structure: 'insert', words: { profile: 'u' }, group: 'flat', uses: ['shipping'], code: { corrugated: 'FEFCO 0951' }, codeChecked: true, status: 'stable' },
  { id: 'zProfile', structure: 'insert', words: { profile: 'z' }, group: 'flat', uses: ['shipping'], status: 'stable' },
  { id: 'angleGuard', structure: 'insert', words: { profile: 'l' }, group: 'flat', uses: ['shipping'], code: { corrugated: 'FEFCO 0970' }, codeChecked: true, status: 'stable' },
  { id: 'accordionPad', structure: 'insert', words: { profile: 'accordion' }, group: 'flat', uses: ['shipping'], status: 'stable' },
  // after pacxio's insert_card: a platform on two legs, its locating holes the insert's words (no trade code)
  { id: 'insertPlatform', structure: 'insert', words: { profile: 'platform' }, group: 'flat', uses: ['retail', 'gift', 'cosmetics'], status: 'stable' },
  // milestone 171 (HalfBox): the half box's other uses: hung on a wall by keyholes, and a square to clamp two boards in
  { id: 'wallShelf', structure: 'bookend', words: { ends: 'triangles', hang: 'keyholes', clamp: 'none' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'clampSquare', structure: 'bookend', words: { ends: 'triangles', hang: 'none', clamp: 'holes' }, sizes: { width: 80, depth: 120, height: 120 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'sturdyBookend', structure: 'bookend', words: { ends: 'one', hang: 'none', clamp: 'none' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 172 (StorageRack): a shelf whose levels between its lowest and highest are rails, for trays to slide in
  { id: 'rack', structure: 'shelf', words: { rails: 'rails' }, sizes: { shelves: 4 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 182 (boxes.py's EngravingFrame and Shadowbox; plywood): a frame over a back to engrave, and one with spacer layers
  { id: 'plaque', structure: 'frame', words: { kind: 'plaque' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'shadowBox', structure: 'frame', words: { kind: 'shadow' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // milestone 177 (E6, plywood): boxes that stack on feet: a crate with handle slots (Crate), an open-front box
  // (NotesHolder) and a rack (StorageRack)
  { id: 'crate', structure: 'box', words: { lid: 'none', handles: 'slots', stack: 'feet' }, sizes: { width: 200, depth: 150, height: 100 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'stackNotes', structure: 'frontOpen', words: { stack: 'feet' }, sizes: { width: 100, depth: 100, height: 40 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'stackRack', structure: 'shelf', words: { rails: 'rails', stack: 'feet' }, sizes: { shelves: 4 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 176 (E5, plywood; boxes.py's IntegratedHingeBox, UniversalBox's hinge edges): a lid on pin hinges
  { id: 'pinHinge', structure: 'box', words: { lid: 'pins' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // (the owner, 12 December 2026, R2: the Keepsake on slotted corners, the Gift box on a chamfered plate, the Bottle box
  // with a pattern of holes on corner feet)
  // PLYWOOD_PRESETS_PLAN.md §3.1 (P2), on pins (the owner, 11 December 2026): a low keepsake box on an overhanging base,
  // a square gift box, and a tall bottle box with a window cut in its front
  { id: 'keepsake', structure: 'box', words: { lid: 'pins', overhang: 'plate', wallJoin: 'slotted' }, sizes: { width: 100, depth: 70, height: 35 }, group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'giftBox', structure: 'box', words: { lid: 'pins', overhang: 'plate', plateCorner: 'chamfer' }, sizes: { width: 120, depth: 120, height: 60 }, fits: (p) => Math.abs(Number(p.width) - Number(p.depth)) < 0.5 && Number(p.height) < 1.5 * Number(p.width), group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'bottleBox', structure: 'box', words: { lid: 'pins', window: 'pattern', boxFeet: 'corner' }, sizes: { width: 90, depth: 90, height: 190 }, fits: (p) => Number(p.height) >= 2 * Math.max(Number(p.width), Number(p.depth)), group: 'boxes', uses: ['gift', 'food'], status: 'beta' },
  // PLYWOOD_PRESETS_PLAN.md §3.4, §4 (P3): the slotted box with hand slots in its ends (a planter crate), and with a
  // wavy top (a wavy planter: raw plywood needs a liner)
  { id: 'planterCrate', structure: 'slotBox', words: { handles: 'slots' }, sizes: { width: 300, depth: 200, height: 140 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'wavyPlanter', structure: 'slotBox', words: { edge: 'wave' }, sizes: { width: 160, depth: 160, height: 140, wave: 20 }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // the owner, 6 December 2026 (boxes.py's IntegratedHingeBox, its ChestHinge): a lid box turning on knuckles and discs
  { id: 'chestHinge', structure: 'box', words: { lid: 'chest' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // milestone 174 (boxes.py's ShutterBox, double, and BreadBox; plywood): the roll-top box over two corners, and the bread box
  { id: 'rollTopTwo', structure: 'rollTop', words: { roll: 'two' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'breadBox', structure: 'rollTop', words: { roll: 'bread' }, group: 'boxes', uses: ['food'], status: 'beta' },
  // milestone 175 (boxes.py's FlexBox; plywood): the flex-door box with one door
  { id: 'flexBox', structure: 'flexDoor', words: { doors: 'one' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  // PLYWOOD_ENGINE_PLAN.md 6d (plywood): the chest with an arched crown of living hinge
  { id: 'archChest', structure: 'chest', words: { crown: 'arch' }, group: 'boxes', uses: ['gift'], status: 'beta' },
  { id: 'phoneStand', structure: 'stand', words: { slots: 1, form: 'rack' }, sizes: { cardWidth: 80, cardThickness: 11 }, group: 'flat', uses: ['retail'], status: 'stable' },
  // cartons
  { id: 'ste', structure: 'carton', words: { top: 'tuck', bottom: 'tuck', tuckFrom: 'same' }, group: 'cartons', uses: ['cards', 'cosmetics'], code: { card: 'ECMA A20.20.01.01', corrugated: 'FEFCO 0210' }, codeChecked: true, status: 'stable' },
  { id: 'rte', structure: 'carton', words: { top: 'tuck', bottom: 'tuck', tuckFrom: 'opposite' }, group: 'cartons', uses: ['cosmetics', 'pharma'], code: { card: 'ECMA A20.20.03.01', corrugated: 'FEFCO 0211' }, codeChecked: true, status: 'stable' },
  { id: 'tuckSnap', structure: 'carton', words: { top: 'tuck', bottom: 'snap' }, group: 'cartons', uses: ['retail'], code: { card: 'ECMA A55.20.03.01', corrugated: 'FEFCO 0215' }, codeChecked: true, status: 'stable' },
  // after pacxio (PACXIO_PORT_PLAN.md §3.3.2): hanger cartons, a hang tab with a euro slot on the back and the top's tuck off the front
  { id: 'rteHanger', structure: 'carton', words: { top: 'tuck', bottom: 'tuck', tuckFrom: 'opposite', hanger: 'euro' }, group: 'cartons', uses: ['retail'], code: { card: 'ECMA A20.21.01.01' }, codeChecked: true, status: 'stable' },
  { id: 'steHanger', structure: 'carton', words: { top: 'tuck', bottom: 'tuck', tuckFrom: 'same', hanger: 'euro' }, group: 'cartons', uses: ['retail'], code: { card: 'ECMA A20.21.03.01' }, codeChecked: true, status: 'stable' },
  { id: 'snapHanger', structure: 'carton', words: { top: 'tuck', bottom: 'snap', hanger: 'euro' }, group: 'cartons', uses: ['retail'], code: { card: 'ECMA A55.21.03.01', corrugated: 'FEFCO 0240' }, codeChecked: true, status: 'stable' },
  { id: 'autoBottom', structure: 'carton', words: { top: 'tuck', bottom: 'crash' }, group: 'cartons', uses: ['retail', 'cosmetics'], code: { card: 'ECMA A60.20.00.01' }, codeChecked: true, status: CRASH_LOCK_OFFERED ? 'stable' : 'planned' },
  // STANDARD_LIBRARY_PLAN.md L1: the coded combinations the engine builds that had no name (pacxio's FEFCO table at
  // 378fcc1: 0212 a tuck top over ½W flaps, 0216 ½W flaps over a snap bottom, 0221 an open top over a snap bottom; the
  // ECMA grammar: A55.01.03.00 and A20.01.03.00, an open top over a snap-lock or a tuck bottom off the front)
  { id: 'tuckRsc', structure: 'carton', words: { top: 'tuck', bottom: 'rsc' }, group: 'shipping', uses: ['shipping', 'retail'], code: { corrugated: 'FEFCO 0212' }, codeChecked: true, status: 'stable' },
  { id: 'rscSnap', structure: 'carton', words: { top: 'rsc', bottom: 'snap' }, group: 'shipping', uses: ['shipping'], code: { corrugated: 'FEFCO 0216' }, codeChecked: true, status: 'stable' },
  { id: 'openSnap', structure: 'carton', words: { top: 'open', bottom: 'snap' }, group: 'cartons', uses: ['retail', 'food'], code: { card: 'ECMA A55.01.03.00', corrugated: 'FEFCO 0221' }, codeChecked: true, status: 'stable' },
  { id: 'openTuck', structure: 'carton', words: { top: 'open', bottom: 'tuck' }, group: 'cartons', uses: ['retail', 'food'], code: { card: 'ECMA A20.01.03.00' }, codeChecked: true, status: 'stable' },
  { id: 'gable', structure: 'carton', words: { top: 'gable' }, group: 'cartons', uses: ['gift', 'food'], status: 'stable' },
  { id: 'sealed', structure: 'carton', words: { top: 'seal', bottom: 'seal' }, group: 'cartons', uses: ['pharma', 'food'], status: 'stable' },
  // shipping
  { id: 'rsc', structure: 'carton', words: { top: 'rsc', bottom: 'rsc' }, group: 'shipping', uses: ['shipping'], code: { corrugated: 'FEFCO 0201' }, codeChecked: true, status: 'stable' },
  // after pacxio (PACXIO_PORT_PLAN.md §3.3.1): the outer flaps overlapping by 20 mm, and a slotted box with its top open
  // after pacxio's crashlock_rsc: a slotted top over a crash-lock bottom, offered with the card one (`CRASH_LOCK_OFFERED`);
  // FEFCO 0711 is the code pacxio's table gives this recipe (½W top flaps over an auto-lock bottom), checked as decision 6 says
  { id: 'crashRsc', structure: 'carton', words: { top: 'rsc', bottom: 'crash' }, group: 'shipping', uses: ['shipping', 'retail'], code: { corrugated: 'FEFCO 0711' }, codeChecked: true, status: CRASH_LOCK_OFFERED ? 'stable' : 'planned' },
  { id: 'osc', structure: 'carton', words: { top: 'overlap', bottom: 'overlap' }, group: 'shipping', uses: ['shipping'], code: { corrugated: 'FEFCO 0202' }, codeChecked: true, status: 'stable' },
  // PACXIO_PORT_PLAN.md §3.3.4 (pacxio's fefco_0427, its code there): the roll-end mailer, a box whose side walls are
  // rolled and whose hinged lid locks with ears in their pockets; no glue
  // PACXIO_PORT_PLAN.md §3.7 (pacxio's counter_display, no trade code): rolled side walls, the back carried up into a
  // header card folded down inside it to the base, and a scoop in the front (on by default, not what names it)
  { id: 'counterDisplay', structure: 'box', words: { lid: 'none', double: 'sides', header: 'card' }, sizes: { width: 120, depth: 80, height: 50, headerH: 60, finger: 'scoop' }, group: 'cartons', uses: ['retail'], status: 'stable' },
  { id: 'rollEndMailer', structure: 'box', words: { lid: 'hinged', double: 'sides', close: 'roll' }, sizes: { height: 45 }, group: 'shipping', uses: ['shipping', 'gift'], code: { corrugated: 'FEFCO 0427' }, codeChecked: true, status: 'stable' },
  // pacxio's other mailers on the same rolled body (mailer_tuck, mailer_front_lock, mailer_tear_seal; no trade code)
  { id: 'tuckMailer', structure: 'box', words: { lid: 'hinged', double: 'sides', close: 'tuck' }, sizes: { height: 45 }, group: 'shipping', uses: ['shipping', 'gift'], status: 'stable' },
  { id: 'lockMailer', structure: 'box', words: { lid: 'hinged', double: 'sides', close: 'lock' }, sizes: { height: 45 }, group: 'shipping', uses: ['shipping', 'gift'], status: 'stable' },
  // STANDARD_LIBRARY_PLAN.md L13 (*Structural Package Designs*, pp. 305–306; the owner's dielinegenerator `pillow`):
  // two boards whose ends close by curved creases, glued along one side or closed by a tongue through a slit (card)
  // (the glued one is the structure as it starts: its entry stands for it)
  { id: 'pillowTongue', structure: 'pillow', words: { close: 'tongue' }, group: 'cartons', uses: ['gift', 'retail', 'jewelry'], status: 'beta' },
  { id: 'pillowPack', structure: 'pillow', words: {}, group: 'cartons', uses: ['gift', 'retail', 'jewelry'], status: 'beta' },
  // STANDARD_LIBRARY_PLAN.md L11 (*Structural Package Designs*, p. 299; the owner's dielinegenerator `ring`): a hexagonal
  // box, a row of three walls folded up off the base and a belt of three glued on, the lid tucked in (card, corrugated)
  { id: 'ringBox', structure: 'ringBox', words: {}, group: 'boxes', uses: ['gift', 'jewelry'], status: 'beta' },
  // the owner's list (L9; pacxio's `corners: strip` folders): end walls folded off the back wall, wings inside them, the
  // lid hinged on the back (FEFCO 0443) or the front (0444); no glue (card, corrugated)
  { id: 'folderBox', structure: 'folderBox', words: {}, group: 'boxes', uses: ['shipping', 'gift'], code: { corrugated: 'FEFCO 0443' }, codeChecked: true, status: 'beta' },
  { id: 'folderBoxFront', structure: 'folderBox', words: { hinge: 'front' }, group: 'boxes', uses: ['shipping', 'gift'], code: { corrugated: 'FEFCO 0444' }, codeChecked: true, status: 'beta' },
  { id: 'tearMailer', structure: 'box', words: { lid: 'hinged', double: 'sides', close: 'tear' }, sizes: { height: 45 }, group: 'shipping', uses: ['shipping'], status: 'stable' },
  { id: 'hsc', structure: 'carton', words: { top: 'open', bottom: 'rsc' }, group: 'shipping', uses: ['shipping'], code: { corrugated: 'FEFCO 0200' }, codeChecked: true, status: 'stable' },
  // milestone 149: the first style that is only a list of flaps (END_STYLES.full)
  { id: 'fol', structure: 'carton', words: { top: 'full', bottom: 'full' }, group: 'shipping', uses: ['shipping'], code: { corrugated: 'FEFCO 0203' }, codeChecked: true, status: 'stable' },
  // flat pieces
  { id: 'diamondEnvelope', structure: 'envelope', words: { flaps: 'pointed' }, group: 'flat', uses: ['gift', 'stationery'], status: 'stable' },
  { id: 'pocketEnvelope', structure: 'envelope', words: { flaps: 'pocket' }, group: 'flat', uses: ['cards', 'stationery'], status: 'stable' },
  { id: 'presFolder', structure: 'folder', words: {}, group: 'flat', uses: ['stationery'], status: 'stable' },
  { id: 'giftCardHolder', structure: 'cardHolder', words: {}, group: 'flat', uses: ['gift', 'cards'], status: 'stable' },
  // after pacxio's header_card (PACXIO_PORT_PLAN.md §3.7): a flat card folded over at its top, a euro slot through both layers
  { id: 'headerCard', structure: 'flatCard', words: { fold: 'half' }, sizes: { width: 100, height: 50, hangHole: 'euro' }, group: 'flat', uses: ['retail'], status: 'stable' },
  { id: 'openSleeve', structure: 'sleeve', words: {}, group: 'cartons', uses: ['cosmetics'], code: { card: 'ECMA A01.01.00.00', corrugated: 'FEFCO 0501' }, codeChecked: true, status: 'stable' },
  // after pacxio's belly_band (its sleeve, short along the tube: a band around a box); no trade code
  { id: 'bellyBand', structure: 'sleeve', words: {}, fits: (p) => isBellyBand(Number(p.width), Number(p.depth), Number(p.height)), sizes: { height: 25 }, group: 'cartons', uses: ['gift', 'retail'], status: 'stable' },
  // milestone 178 (BOXES_PLYWOOD_PLAN.md §3.2; plywood): a scoop tray with a ramp at each end (SmallPartsTray two-sided),
  // a sliding-lid box with spaces under its lid (CompartmentBox), a magazine file with a height per corner (UnevenHeightBox)
  { id: 'scoopBoth', structure: 'scoopTray', words: { scoops: 'both' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'compartmentBox', structure: 'slideBox', words: { parts: 3 }, group: 'boxes', uses: ['gift', 'stationery'], status: 'beta' },
  { id: 'unevenFile', structure: 'magazineFile', words: { uneven: 'uneven' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 178 (boxes.py's Ramp): the console with no front, its panel from the base's front edge up to the back
  { id: 'wedge', structure: 'console', words: { frontWall: 'none' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 178 (boxes.py's SkadisStand): the pegboard standing on two feet
  { id: 'pegboardStand', structure: 'pegboard', words: { mount: 'feet' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  // milestone 179 (BOXES_PLYWOOD_PLAN.md §3.3; plywood): the tool holder's shelf with round holes (WallChiselHolder) or
  // slanted slots of stepped widths (WallWrenchHolder); hooks under a shelf (KeyHolder); the drill stand on a wall (WallDrillBox)
  { id: 'toolHoles', structure: 'toolHolder', words: { kind: 'holes' }, sizes: { size: 25 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'wrenchHolder', structure: 'toolHolder', words: { kind: 'wrench' }, sizes: { size: 24, tools: 8 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'keyBoard', structure: 'wallHooks', words: { shelf: 'shelf' }, sizes: { hooks: 6, mouth: 12 }, group: 'boxes', uses: ['stationery'], status: 'beta' },
  { id: 'wallDrillBox', structure: 'drillStand', words: { hang: 'keyholes' }, group: 'boxes', uses: ['stationery'], status: 'beta' },
];

export const styleById = (id: string) => STYLES.find((s) => s.id === id);

/** A style's trade code on this board, when it has one and it is checked; else null. */
export const styleCode = (s: StyleDef | null | undefined, kind: MaterialKind): string | null => (s?.codeChecked && s.code?.[kind]) || null;
const shown = (s: StyleDef) => s.status !== 'planned';

const same = (a: unknown, b: unknown) => String(a) === String(b);

/** The style these words are, or null (the sentence then shows the plain structure word). */
export function styleOf(structure: string, p: Params): StyleDef | null {
  const hits = STYLES.filter((s) => shown(s) && s.structure === structure && Object.entries(s.words).every(([k, v]) => same(p[k], v)) && (!s.fits || s.fits(p)));
  // the most specific: the one fixing the most words, then one its sizes tell apart (list order breaks ties)
  const n = (s: StyleDef) => Object.keys(s.words).length + (s.fits ? 0.5 : 0);
  return hits.sort((a, b) => n(b) - n(a))[0] ?? null;
}

/**
 * Choose a style: its structure (the words it shares kept) with its own words
 * set, then every word checked in order as the resolver does. A word the
 * material cannot have takes its fallback and is reported.
 */
export function chooseStyle(s: StyleDef, m: MaterialProfile, params: Params, byId: (id: string) => TemplateDef | undefined): { id: string; params: Params; changes: Change[] } | null {
  const to = byId(s.structure);
  if (!to || !makes(to, m)) return null;
  const r = chooseStructure(to, m, { ...params, ...(s.sizes ?? {}), ...s.words });
  if (styleOf(to.id, r.params)?.id === s.id) return { id: to.id, params: r.params, changes: r.changes };
  // not at these sizes (a gable top on a shallow box): the structure's own sizes, and a note for each size that changed
  const own: Params = {};
  for (const p of to.params) if (p.type === 'number' && p.unit === 'mm') own[p.key] = p.default;
  const r2 = chooseStructure(to, m, { ...params, ...own, ...(s.sizes ?? {}), ...s.words });
  const sizes: Change[] = Object.keys(own).filter((k) => k in params && String(params[k]) !== String(r2.params[k])).map((k) => ({ key: k, from: params[k], to: r2.params[k], why: 'sen.why.styleSize' as MsgKey }));
  return { id: to.id, params: r2.params, changes: [...sizes, ...r2.changes] };
}

const listedCache = new Map<string, boolean>();
/** Can this material make this style as it is (every word it fixes allowed)? Hidden otherwise, never greyed. */
export function styleListed(s: StyleDef, m: MaterialProfile, params: Params, byId: (id: string) => TemplateDef | undefined): boolean {
  if (!shown(s)) return false;
  const key = JSON.stringify([s.id, m.id, m.thickness, m.kind, params]);
  const hit = listedCache.get(key);
  if (hit !== undefined) return hit;
  const r = chooseStyle(s, m, params, byId);
  // and every word it names in the sentence on this material (a hidden word keeps its value but is not made: a card
  // tray's locking corners on corrugated)
  const def = r ? byId(r.id) : undefined;
  const shownHere = (k: string) => {
    const w = def?.params.find((x) => x.key === k);
    return !w?.when || w.when(r!.params, m);
  };
  const ok = !!r && styleOf(r.id, r.params)?.id === s.id && Object.keys(s.words).every(shownHere);
  if (listedCache.size > 400) listedCache.clear();
  listedCache.set(key, ok);
  return ok;
}

/** A style's words in the interface. */
export const styleName = (s: StyleDef) => `style.${s.id}` as MsgKey;
export const styleWord = (s: StyleDef) => `style.${s.id}.word` as MsgKey;
export const styleDesc = (s: StyleDef) => `style.${s.id}.desc` as MsgKey;
export const GROUPS: (StyleGroup | 'more')[] = ['boxes', 'cartons', 'shipping', 'flat', 'more'];
/** Where each structure sits in the first word's list (a structure not named here goes last). */
export const STRUCTURE_GROUP: Record<string, StyleGroup | 'more'> = { box: 'boxes', tray: 'boxes', drawer: 'boxes', carton: 'cartons', sleeve: 'cartons', envelope: 'flat', folder: 'flat', cardHolder: 'flat', flatCard: 'flat', stand: 'more', insert: 'more', magazineFile: 'boxes', diceTower: 'more', mailer: 'cartons', pillow: 'cartons', ringBox: 'boxes', folderBox: 'boxes' };
/** A style whose words are all its structure's own (no word fixed): the structure's entry stands for it. */
export const isAlias = (s: StyleDef) => Object.keys(s.words).length === 0 && !s.fits;
