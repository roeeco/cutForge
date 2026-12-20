// The presets as one catalogue (milestone 146, PRESETS_OVERHAUL.md §3, §6). Every ready starting point a student
// can pick (a sentence structure, a named style, a mission, a Guided thing) belongs to exactly one card. A card is
// one thing that looks and works differently from every other card; its variants are the ways of it that differ
// underneath or in footprint (the tuck cartons' bottoms, the lidded box's hexagon). The lists read this file: the
// sentence's first word (`sentenceEntries`), Guided's gallery (`guided/things.ts`) and the missions offered
// (`catalogueMissions`). Nothing is stored: a design's card is worked out from its template, words or mission.
import type { Design, MaterialKind, MaterialProfile } from '../model/types';
import type { MsgKey } from '../i18n';
import { foldsAsCarton } from '../model/materials';
import { defaults, STRUCTURES, templateById } from './registry';
import { makes, type Params, type TemplateDef } from './types';
import { chooseStyle, isAlias, styleById, styleCode, styleListed, styleOf, type StyleDef } from './styles';
import { chooseStructure, type Change, type Value } from '../sentence/resolve';
import { MISSIONS, type Mission } from '../easy/missions';
import { fits, recordOf, specificity, type PresetRecord } from './records';
import { PRESET_LISTS } from './presetLists';

/** Where a card sits in a list (the sentence's group headings: `style.group.<group>`). */
export type CardGroup = 'boxes' | 'cartons' | 'flat' | 'more' | 'shapes';

/** A Guided gallery thing made from a variant: its id (kept for saved class lists), its words and when it is offered. */
export type GuidedEntry = { id: string; title: MsgKey; blurb: MsgKey; words: Params; can?: (m: MaterialProfile) => boolean; why?: MsgKey };

export type Variant = {
  /** Unique across the catalogue: the style's id, the structure's id, or the variant's own. */
  id: string;
  /** The structure (template) it builds; absent for a ready shape. */
  structure?: string;
  /** The named style it is (its words are the style's). */
  style?: string;
  /** Words it fixes when it is not a style (the round box's shape). */
  words?: Params;
  /** Sizes it starts at when picked from another variant of the same card, so the two are never the same thing (a tray is lower than a box). */
  own?: Params;
  /** In the sentence's first word (default: a structure with a word, or a style). */
  sentence?: boolean;
  /** A ready shape (Guided), not a structure. */
  solid?: 'pyramid' | 'diamond';
  /** Its Guided gallery thing, when it has one. */
  guided?: GuidedEntry;
  /** Milestone 150: the records it is (records.ts): `recognise` names a design by the most specific pattern it fits. */
  match: Partial<PresetRecord>;
};

export type Card = {
  id: string;
  title: MsgKey;
  /** Milestone 158: a custom preset's own name (its title is then *Your preset*). */
  name?: string;
  /** Milestone 153: the card as the sentence's first word (*a tuck-end carton*), when it stands for more than one variant. */
  word?: MsgKey;
  group: CardGroup;
  variants: Variant[];
  /** The missions that start from it (the plan's challenges), by mission id. */
  challenges: string[];
  status: 'stable' | 'beta' | 'planned';
  /** Milestone 151: how its pictures look at it (views/illustrate.ts): from where, and how far a tube's bottom flaps hang open. */
  view?: { dir?: 'front34' | 'high' | 'side34' | 'rear34'; bottomOpen?: number; /** What its pictures show inside it (milestone 155; paper, milestone 162; goods on shelves, milestone 171; sweets in a counter display, so it does not look like a mailer opened, 6 December 2026). */ prop?: 'cup' | 'product' | 'paper' | 'goods' | 'sweets' };
};

const BOX_G = { width: 120, depth: 80, height: 45, sizeAs: 'inside' };

/** The cards in list order (PRESETS_OVERHAUL.md §6; the new cards of milestones 152–153 are added when built). */
export const CATALOGUE: Card[] = [
  // boxes and trays
  {
    // milestone 184: the Eurorack case (an open box with rails)
    id: 'openBox', title: 'card.openBox', word: 'card.openBox.word', group: 'boxes', status: 'stable', challenges: ['euro-skiff'],
    variants: [
      { id: 'box', structure: 'box', own: { height: 45 }, match: { body: 'cross', lid: 'none' }, guided: { id: 'box', title: 'g.thing.box', blurb: 'g.thing.box.blurb', words: BOX_G } },
      { id: 'tray', structure: 'tray', own: { height: 30 }, match: { body: 'cross', lid: 'none' } },
      // after pacxio's tray_lock: corner flaps that lock with tongues through slots (card)
      { id: 'lockTray', structure: 'box', style: 'lockTray', match: { body: 'cross', lid: 'none', corner: 'lock' } },
      // STANDARD_LIBRARY_PLAN.md L9: sloped-front display tray (FEFCO 0802 family)
      { id: 'displayTray', structure: 'box', style: 'displayTray', match: { body: 'cross', lid: 'none', slope: true, display: true } },
      // milestone 177 (beta, plywood; boxes.py's Crate): handle slots and stacking feet
      { id: 'crate', structure: 'box', style: 'crate', match: { body: 'cross', lid: 'none', stack: true } },
      // STANDARD_LIBRARY_PLAN.md L1: rolled double walls and no lid (FEFCO 0422)
      { id: 'rolledTray', structure: 'box', style: 'rolledTray', match: { body: 'cross', lid: 'none', rolled: true } },
    ],
  },
  // PLYWOOD_PRESETS_PLAN.md P2–P3 (beta, plywood): walls crossing in half-laps at the corners, no glue; with hand slots
  // (a planter crate) and a wavy top (a wavy planter); and the basket. On plywood they are kinds of the Open box, the
  // Crate and cards of their own (PLY_SPEC)
  { id: 'slotBox', title: 'card.slotBox', group: 'boxes', status: 'beta', challenges: [], variants: [
    { id: 'slotBox', structure: 'slotBox', match: { body: 'slot', crossing: true, grid: true, shelves: true, lapped: true } },
    { id: 'planterCrate', structure: 'slotBox', style: 'planterCrate', match: { body: 'slot', crossing: true, grid: true, shelves: true, lapped: true } },
  ] },
  { id: 'wavyPlanter', title: 'card.wavyPlanter', group: 'boxes', status: 'beta', challenges: [], variants: [
    { id: 'wavyPlanter', structure: 'slotBox', style: 'wavyPlanter', match: { body: 'slot', crossing: true, grid: true, shelves: true, lapped: true, cradles: true } },
  ] },
  { id: 'basket', title: 'card.basket', group: 'boxes', status: 'beta', challenges: [], view: { dir: 'high' }, variants: [
    { id: 'basket', structure: 'basket', match: { body: 'slot', shelves: true, slant: true, tiers: true, carry: true } },
  ] },
  // milestone 162 (beta; BOXES_PRESETS_PLAN.md): boards with no top and no front, on plywood and 4 mm board only
  { id: 'frontOpen', title: 'card.frontOpen', group: 'boxes', status: 'beta', view: { prop: 'paper' }, challenges: [], variants: [{ id: 'frontOpen', structure: 'frontOpen', match: { body: 'cross', lid: 'none', open: 1 } }, { id: 'stackNotes', structure: 'frontOpen', style: 'stackNotes', match: { body: 'cross', lid: 'none', open: 1, stack: true } }] },
  // milestone 164 (beta): a box of boards with a plate partway down, pens standing in its holes
  { id: 'penHolder', title: 'card.penHolder', group: 'boxes', status: 'beta', view: { prop: 'cup', dir: 'high' }, challenges: [], variants: [{ id: 'penHolder', structure: 'penHolder', match: { body: 'cross', lid: 'none', plate: true } }] },
  // milestone 164 (beta): a low box of boards whose front is a ramp, for scooping tokens and screws out
  { id: 'scoopTray', title: 'card.scoopTray', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [
    { id: 'scoopTray', structure: 'scoopTray', match: { body: 'cross', lid: 'none', ramp: true } },
    // milestone 178 (boxes.py's two-sided SmallPartsTray): a ramp at each end
    { id: 'scoopBoth', structure: 'scoopTray', style: 'scoopBoth', match: { body: 'cross', lid: 'none', ramp: true, bothEnds: true } },
  ] },
  // milestone 169 (beta): a box of boards whose lid slides out in grooves made by rails on its side walls
  { id: 'slideBox', title: 'card.slideBox', group: 'boxes', status: 'beta', challenges: [], variants: [
    { id: 'slideBox', structure: 'slideBox', match: { body: 'cross', lid: 'none', rails: true } },
    // milestone 178 (boxes.py's CompartmentBox): partitions under the lid
    { id: 'compartmentBox', structure: 'slideBox', style: 'compartmentBox', match: { body: 'cross', lid: 'none', rails: true, partitions: true } },
  ] },
  { id: 'organiser', title: 'card.organiser', group: 'boxes', status: 'stable', view: { dir: 'high' }, challenges: ['pencil-box', 'game-organiser', 'wall-tray', 'game-insert', 'led-matrix'], variants: [
    { id: 'organiser', structure: 'organiser', sentence: false, match: { body: 'cross', lid: 'none', spaces: true } },
    // milestone 178 (beta, plywood; boxes.py's DividerTray): loose dividers resting in notches in the side walls' tops
    { id: 'dividerTray', structure: 'dividerTray', match: { body: 'cross', lid: 'none', loose: true } },
  ] },
  {
    id: 'liddedBox', title: 'card.liddedBox', word: 'card.liddedBox.word', group: 'boxes', status: 'stable', challenges: ['card-box', 'display-case', 'traffic-light', 'electronics-box', 'rack-box', 'segment-clock'],
    variants: [
      { id: 'trayLid', structure: 'box', style: 'trayLid', match: { body: 'cross', lid: 'liftoff' }, guided: { id: 'box-lid', title: 'g.thing.boxLid', blurb: 'g.thing.boxLid.blurb', words: { ...BOX_G, lid: 'liftoff' } } },
      { id: 'hexLid', structure: 'box', style: 'hexLid', match: { body: 'cross', lid: 'liftoff', footprint: 'poly', sides: 6 } },
      // milestone 171 (BOXES_PLYWOOD_PLAN.md §2.1): a cap as deep as the box (boxes.py's TwoPiece), and a top fixed on (ClosedBox)
      { id: 'twoPiece', structure: 'box', style: 'twoPiece', match: { body: 'cross', lid: 'liftoff', rim: 'full' } },
      // PACXIO_PORT_PLAN.md §3.3.5 (pacxio's tray_lid, FEFCO 0330): the tray and the lid both rolled, no glue
      { id: 'rolledTwoPiece', structure: 'box', style: 'rolledTwoPiece', match: { body: 'cross', lid: 'liftoff', rim: 'full', rolled: true } },
      { id: 'closedBox', structure: 'box', style: 'closedBox', match: { body: 'cross', lid: 'fixed' } },
      // milestone 173 (BOXES_PLYWOOD_PLAN.md §2.1): a lid located in the walls by a plug glued under it, or by a brim
      { id: 'plugLid', structure: 'box', style: 'plugLid', match: { body: 'cross', lid: 'liftoff', plug: true } },
      { id: 'brimLid', structure: 'box', style: 'brimLid', match: { body: 'cross', lid: 'liftoff', brim: true } },
    ],
  },
  {
    id: 'hingedBox', title: 'card.hingedBox', word: 'card.hingedBox.word', group: 'boxes', status: 'stable', challenges: ['escape-box'],
    variants: [
      // milestone 176 (beta, plywood; boxes.py's IntegratedHingeBox): the lid on pin hinges, knuckles and a pin behind
      // the back wall; first, so it is the card's kind on plywood (the owner, 11 December 2026: pins, not a living
      // hinge, for a flat hinged lid; card and corrugated, which cannot make it, start from the hinged tray)
      { id: 'pinHinge', structure: 'box', style: 'pinHinge', match: { body: 'cross', lid: 'hinged', pins: true } },
      // PLYWOOD_PRESETS_PLAN.md §3.1 (P2, beta, plywood): the pin-hinge box's kinds, told apart by their words and sizes
      { id: 'keepsake', structure: 'box', style: 'keepsake', match: { body: 'cross', lid: 'hinged', pins: true } },
      { id: 'giftBox', structure: 'box', style: 'giftBox', match: { body: 'cross', lid: 'hinged', pins: true } },
      // (12 December 2026: its window a pattern of small holes, no window to the record; told by its words, as the two above)
      { id: 'bottleBox', structure: 'box', style: 'bottleBox', match: { body: 'cross', lid: 'hinged', pins: true } },
      { id: 'hingedTray', structure: 'box', style: 'hingedTray', match: { body: 'cross', lid: 'hinged' } },
      { id: 'hexBox', structure: 'box', style: 'hexBox', match: { body: 'cross', lid: 'hinged', footprint: 'poly', sides: 6 } },
      // the owner, 6 December 2026 (beta, plywood; boxes.py's IntegratedHingeBox): a lid box on knuckles and discs
      { id: 'chestHinge', structure: 'box', style: 'chestHinge', match: { body: 'cross', lid: 'hinged', chest: true } },
    ],
  },
  {
    // owner question 12 (milestone 106): the round box is 100 × 100 outside, its inside measured; milestone 155: in the sentence
    id: 'roundBox', title: 'card.roundBox', group: 'boxes', status: 'stable', challenges: [],
    variants: [
      { id: 'roundBox', structure: 'box', style: 'roundBox', match: { body: 'cross', footprint: 'round', lid: 'none' }, guided: { id: 'round-box', title: 'g.thing.round', blurb: 'g.thing.round.blurb', words: { width: 100, depth: 100, height: 45, sizeAs: 'inside', shape: 'round' } } },
      // PLYWOOD_ENGINE_PLAN.md 4e: a long oval, its wall in two strips where it outgrows the sheet (4d(i))
      { id: 'ovalBox', structure: 'box', style: 'ovalBox', match: { body: 'cross', footprint: 'round', lid: 'none' } },
    ],
  },
  // milestone 155: a tall cup with sides, pencils standing in it; the dice tray (a low hexagon) is a challenge on it
  { id: 'penCup', title: 'card.penCup', group: 'boxes', status: 'stable', challenges: ['dice-tray'], view: { prop: 'cup' }, variants: [{ id: 'penCup', structure: 'box', style: 'penCup', match: { body: 'cross', footprint: 'poly', lid: 'none' } }] },
  { id: 'drawerBox', title: 'card.drawerBox', group: 'boxes', status: 'stable', challenges: [], variants: [
    { id: 'drawer', structure: 'drawer', match: { body: 'cross', relation: 'drawer' } },
    // PACXIO_PORT_PLAN.md §3.3.5 (pacxio's drawer): the drawer's front and back rolled, no glue in it
    { id: 'rolledDrawer', structure: 'drawer', style: 'rolledDrawer', match: { body: 'cross', relation: 'drawer', rolled: true } },
  ] },
  // milestone 157 (beta): a box whose side walls slope down to a low front
  { id: 'magazineFile', title: 'card.magazineFile', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [
    { id: 'magazineFile', structure: 'magazineFile', match: { body: 'cross', lid: 'none', slope: true } },
    // milestone 178 (boxes.py's UnevenHeightBox): a height per corner
    { id: 'unevenFile', structure: 'magazineFile', style: 'unevenFile', match: { body: 'cross', lid: 'none', slope: true, uneven: true } },
  ] },
  // cartons
  // milestone 155: a carton with a window and what it holds behind it (before the tuck cartons: of two equally specific, the first)
  { id: 'windowCarton', title: 'card.windowCarton', group: 'cartons', status: 'stable', challenges: [], view: { prop: 'product' }, variants: [{ id: 'windowCarton', structure: 'carton', style: 'windowCarton', match: { body: 'tube', top: 'tuck', window: true } }] },
  {
    id: 'tuckCarton', title: 'card.tuckCarton', word: 'card.tuckCarton.word', group: 'cartons', status: 'stable', view: { bottomOpen: 1.35 }, challenges: [],
    variants: [
      { id: 'carton', structure: 'carton', match: { body: 'tube', top: 'tuck' }, guided: { id: 'carton', title: 'g.thing.carton', blurb: 'g.thing.carton.blurb', words: {}, can: (m) => foldsAsCarton(m, 2), why: 'g.thing.cartonNo' } },
      { id: 'tuckSnap', structure: 'carton', style: 'tuckSnap', match: { body: 'tube', top: 'tuck', bottom: 'snap' } },
      { id: 'rte', structure: 'carton', style: 'rte', match: { body: 'tube', top: 'tuck', bottom: 'tuck' } },
      { id: 'ste', structure: 'carton', style: 'ste', match: { body: 'tube', top: 'tuck', bottom: 'tuckBack' } },
      { id: 'autoBottom', structure: 'carton', style: 'autoBottom', match: { body: 'tube', top: 'tuck', bottom: 'crash' } },
      // after pacxio: hanger cartons (a hang tab on the back, the top's tuck off the front)
      { id: 'rteHanger', structure: 'carton', style: 'rteHanger', match: { body: 'tube', top: 'tuck', bottom: 'tuckBack', hanger: true } },
      { id: 'steHanger', structure: 'carton', style: 'steHanger', match: { body: 'tube', top: 'tuck', bottom: 'tuck', hanger: true } },
      { id: 'snapHanger', structure: 'carton', style: 'snapHanger', match: { body: 'tube', top: 'tuck', bottom: 'snap', hanger: true } },
      // STANDARD_LIBRARY_PLAN.md L1: a tuck top over slotted flaps (FEFCO 0212)
      { id: 'tuckRsc', structure: 'carton', style: 'tuckRsc', match: { body: 'tube', top: 'tuck', bottom: 'rsc' } },
    ],
  },
  // PACXIO_PORT_PLAN.md §3.7 (pacxio's counter_display): a tray with rolled side walls, its back carried up into a header card
  { id: 'counterDisplay', title: 'card.counterDisplay', word: 'card.counterDisplay.word', group: 'cartons', status: 'stable', challenges: [], view: { dir: 'high', prop: 'sweets' }, variants: [{ id: 'counterDisplay', structure: 'box', style: 'counterDisplay', match: { body: 'cross', lid: 'none', rolled: true, header: true } }] },
  { id: 'gableBox', title: 'card.gableBox', group: 'cartons', status: 'stable', challenges: [], variants: [{ id: 'gable', structure: 'carton', style: 'gable', match: { body: 'tube', top: 'roof' } }] },
  {
    id: 'flappedBox', title: 'card.flappedBox', word: 'card.flappedBox.word', group: 'cartons', status: 'stable', view: { bottomOpen: 1.35 }, challenges: [],
    variants: [
      { id: 'sealed', structure: 'carton', style: 'sealed', match: { body: 'tube', top: 'seal', bottom: 'seal' } },
      { id: 'rsc', structure: 'carton', style: 'rsc', match: { body: 'tube', top: 'rsc', bottom: 'rsc' } },
      { id: 'osc', structure: 'carton', style: 'osc', match: { body: 'tube', top: 'overlap', bottom: 'overlap' } },
      { id: 'hsc', structure: 'carton', style: 'hsc', match: { body: 'tube', top: null, bottom: 'rsc' } },
      { id: 'crashRsc', structure: 'carton', style: 'crashRsc', match: { body: 'tube', top: 'rsc', bottom: 'crash' } },
      { id: 'fol', structure: 'carton', style: 'fol', match: { body: 'tube', top: 'full', bottom: 'full' } },
      // STANDARD_LIBRARY_PLAN.md L1: slotted flaps over a snap bottom (FEFCO 0216), and an open top over a snap-lock or a
      // tuck bottom (ECMA A55.01.03.00 / FEFCO 0221, ECMA A20.01.03.00)
      { id: 'rscSnap', structure: 'carton', style: 'rscSnap', match: { body: 'tube', top: 'rsc', bottom: 'snap' } },
      { id: 'openSnap', structure: 'carton', style: 'openSnap', match: { body: 'tube', top: null, bottom: 'snap' } },
      { id: 'openTuck', structure: 'carton', style: 'openTuck', match: { body: 'tube', top: null, bottom: 'tuck' } },
    ],
  },
  {
    id: 'sleeve', title: 'card.sleeve', group: 'cartons', status: 'stable', challenges: [],
    variants: [
      { id: 'sleeve', structure: 'sleeve', own: { height: 60 }, match: { body: 'tube', top: null, bottom: null } },
      // after pacxio's belly_band: the sleeve, short along its tube
      { id: 'bellyBand', structure: 'sleeve', style: 'bellyBand', match: { body: 'tube', top: null, bottom: null, band: true } },
    ],
  },
  // milestone 157 (beta): one wrap, its lid tucked in behind the front
  { id: 'mailer', title: 'card.mailer', group: 'cartons', status: 'beta', challenges: [], variants: [
    { id: 'mailer', structure: 'mailer', match: { body: 'folded', wrap: true } },
    // PACXIO_PORT_PLAN.md §3.3.4 (pacxio's fefco_0427): rolled side walls and a cover that locks with ears, no glue; and
    // pacxio's other mailers on the same body: an inner tuck, a front lock, a tear-off seal
    { id: 'rollEnd', structure: 'box', style: 'rollEndMailer', match: { body: 'cross', lid: 'hinged', rolled: true, close: 'roll' } },
    { id: 'rollTuck', structure: 'box', style: 'tuckMailer', match: { body: 'cross', lid: 'hinged', rolled: true, close: 'tuck' } },
    { id: 'rollLock', structure: 'box', style: 'lockMailer', match: { body: 'cross', lid: 'hinged', rolled: true, close: 'lock' } },
    { id: 'rollTear', structure: 'box', style: 'tearMailer', match: { body: 'cross', lid: 'hinged', rolled: true, close: 'tear' } },
  ] },
  // STANDARD_LIBRARY_PLAN.md L13 (beta, card): the pillow pack, glued or closed by a tongue through a slit
  { id: 'pillow', title: 'card.pillow', word: 'card.pillow.word', group: 'cartons', status: 'beta', challenges: [], variants: [
    { id: 'pillow', structure: 'pillow', match: { body: 'folded', boards: 2, flaps: 'glue,lens,lens,lens,lens' } },
    { id: 'pillowTongue', structure: 'pillow', style: 'pillowTongue', match: { body: 'folded', boards: 2, flaps: 'lens,lens,lens,lens,tuck', slits: true } },
  ] },
  // STANDARD_LIBRARY_PLAN.md L11 (beta, card and corrugated): the hexagonal ring box, its lid resting on the walls, tucked in
  { id: 'ringBox', title: 'card.ringBox', word: 'card.ringBox.word', group: 'boxes', status: 'beta', challenges: [], variants: [
    { id: 'ringBox', structure: 'ringBox', match: { body: 'folded', boards: 8, flaps: 'tuck,tuck,tuck', wrap: true } },
  ] },
  // the owner's list (L9, beta, card and corrugated): the folder box with end walls off the back wall, the lid on the
  // back (FEFCO 0443) or the front (0444)
  { id: 'folderBox', title: 'card.folderBox', word: 'card.folderBox.word', group: 'boxes', status: 'beta', view: { dir: 'rear34' }, challenges: [], variants: [
    { id: 'folderBox', structure: 'folderBox', match: { body: 'folded', boards: 6, flaps: 'dust,dust,dust,dust,dust,dust' } },
    { id: 'folderBoxFront', structure: 'folderBox', style: 'folderBoxFront', match: { body: 'folded', boards: 6, flaps: 'dust,dust,dust,dust,dust,dust' } },
  ] },
  // flat pieces
  {
    id: 'envelope', title: 'card.envelope', word: 'card.envelope.word', group: 'flat', status: 'stable', challenges: [],
    variants: [
      { id: 'envelope', structure: 'envelope', match: { body: 'flat' } },
      { id: 'diamondEnvelope', structure: 'envelope', style: 'diamondEnvelope', match: { body: 'flat', flaps: 'dust,dust,glue,tuck' } },
      { id: 'pocketEnvelope', structure: 'envelope', style: 'pocketEnvelope', match: { body: 'flat', flaps: 'glue,glue,glue,tuck' } },
    ],
  },
  { id: 'folder', title: 'card.folder', group: 'flat', status: 'stable', challenges: [], variants: [{ id: 'folder', structure: 'folder', match: { body: 'folded', boards: 4 } }] },
  { id: 'cardHolder', title: 'card.cardHolder', group: 'flat', status: 'stable', challenges: [], variants: [{ id: 'cardHolder', structure: 'cardHolder', match: { body: 'folded', boards: 2, slits: true } }] },
  // after pacxio's card and header_card (PACXIO_PORT_PLAN.md §3.7): one board of card, or two folded flat at the top
  {
    id: 'flatCard', title: 'card.flatCard', word: 'card.flatCard.word', group: 'flat', status: 'stable', challenges: [],
    variants: [
      { id: 'flatCard', structure: 'flatCard', match: { body: 'flat', tag: true } },
      { id: 'headerCard', structure: 'flatCard', style: 'headerCard', match: { body: 'folded', boards: 2, strip: true, folds: '+180' } },
    ],
  },
  // milestone 164 (beta, plywood only): a gabled box with a roof of two boards and a round door
  { id: 'birdHouse', title: 'card.birdHouse', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'birdHouse', structure: 'birdHouse', match: { body: 'cross', lid: 'fixed', roof: true } }] },
  // stands
  {
    id: 'stand', title: 'card.stand', word: 'card.stand.word', group: 'more', status: 'stable', view: { dir: 'side34' }, challenges: ['card-stand'],
    variants: [
      // the owner (12 December 2026): on plywood and 4 mm board, an easel (the card's picture)
      { id: 'easelStand', structure: 'stand', words: { form: 'easel' }, match: { body: 'slot', crossing: true, grid: true, slant: true } },
      { id: 'stand', structure: 'stand', match: { body: 'stand', lean: true } },
      // milestone 155: one support and a slot as thick as a phone
      { id: 'phoneStand', structure: 'stand', style: 'phoneStand', match: { body: 'stand', lean: true, supports: 1 } },
      // milestone 178 (beta, plywood; boxes.py's Display): a plate with rounded corners in a slotted foot
      { id: 'flyerStand', structure: 'flyerStand', match: { body: 'slot', shelves: true, foot: true } },
    ],
  },
  // milestone 157 (beta): a tall box with slanted baffles between its side walls and a way out at the bottom
  { id: 'diceTower', title: 'card.diceTower', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'diceTower', structure: 'diceTower', match: { body: 'cross', lid: 'none', baffles: true } }] },
  // milestone 165 (beta): slotted boards, no box and no base, on plywood and 4 mm board only
  { id: 'laptopStand', title: 'card.laptopStand', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [
    { id: 'laptopStand', structure: 'laptopStand', match: { body: 'slot', crossing: true, grid: true, slant: true, tiers: true, cradles: true } },
    // the crossed wedges of before (and the only build on card and thin board)
    { id: 'laptopWedges', structure: 'laptopStand', words: { form: 'wedges' }, match: { body: 'slot', crossing: true } },
  ] },
  { id: 'gridInsert', title: 'card.gridInsert', group: 'more', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'gridInsert', structure: 'gridInsert', match: { body: 'slot', crossing: true, grid: true } }] },
  {
    id: 'shelf', title: 'card.shelf', word: 'card.shelf.word', group: 'more', status: 'beta', view: { dir: 'high', prop: 'goods' }, challenges: ['sbc-rack'],
    variants: [
      { id: 'shelf', structure: 'shelf', match: { body: 'slot', shelves: true } },
      // milestone 172 (boxes.py's StorageRack): rails instead of shelves between the lowest and the highest
      { id: 'rack', structure: 'shelf', style: 'rack', match: { body: 'slot', shelves: true, rails: true } },
      // milestone 177 (StorageRack's stackable edges): a rack on feet that stacks
      { id: 'stackRack', structure: 'shelf', style: 'stackRack', match: { body: 'slot', shelves: true, rails: true, stack: true } },
    ],
  },
  {
    id: 'bottleRack', title: 'card.bottleRack', group: 'more', status: 'beta', challenges: [],
    variants: [
      { id: 'bottleRack', structure: 'bottleRack', match: { body: 'slot', shelves: true, holes: true } },
      // milestone 178, part 2 (beta, plywood): boxes.py's BottleStack (cradles on beams crossing feet) and SpicesRack (jars through holes)
      { id: 'bottleStack', structure: 'bottleStack', match: { body: 'slot', crossing: true, grid: true, cradles: true } },
      { id: 'jarRack', structure: 'jarRack', match: { body: 'slot', shelves: true, wells: true } },
    ],
  },
  // milestone 172 (beta, plywood; BOXES_PLYWOOD_PLAN.md §2): racks that hang on a wall by keyholes in their backs
  { id: 'binRack', title: 'card.binRack', group: 'more', status: 'beta', view: { dir: 'high', prop: 'goods' }, challenges: [], variants: [{ id: 'binRack', structure: 'binRack', match: { body: 'slot', shelves: true, slant: true, tiers: true, hang: true, steps: true, stadium: true } }] },
  { id: 'wallRack', title: 'card.wallRack', group: 'more', status: 'beta', view: { prop: 'goods' }, challenges: [], variants: [{ id: 'wallRack', structure: 'wallRack', match: { body: 'slot', shelves: true, hang: true } }] },
  // milestone 166 (beta): boards at a slant held in angled slots, on plywood and 4 mm board only
  { id: 'deskSign', title: 'card.deskSign', group: 'more', status: 'beta', view: { dir: 'rear34' }, challenges: [], variants: [{ id: 'deskSign', structure: 'deskSign', match: { body: 'slot', slant: true } }] },
  { id: 'slantedShelf', title: 'card.slantedShelf', group: 'more', status: 'beta', view: { dir: 'side34', prop: 'goods' }, challenges: [], variants: [
    { id: 'slantedShelf', structure: 'slantedShelf', match: { body: 'slot', slant: true, tiers: true, stadium: true } },
    // the tiers over each other of before (and where the steps find no room)
    { id: 'slantedStack', structure: 'slantedShelf', words: { stagger: 'stack' }, match: { body: 'slot', slant: true, tiers: true } },
  ] },
  // milestone 166 (beta): half of a box of boards, its front and one side open
  {
    // milestone 171 (BOXES_PLYWOOD_PLAN.md §2.2, boxes.py's HalfBox): the bookend card becomes the half box; its sides are triangles
    id: 'bookend', title: 'card.bookend', word: 'card.bookend.word', group: 'more', status: 'beta', challenges: [],
    variants: [
      { id: 'bookend', structure: 'bookend', match: { body: 'cross', lid: 'none', open: 1, slope: true } },
      { id: 'wallShelf', structure: 'bookend', style: 'wallShelf', match: { body: 'cross', lid: 'none', open: 1, slope: true, hang: true } },
      { id: 'clampSquare', structure: 'bookend', style: 'clampSquare', match: { body: 'cross', lid: 'none', open: 1, slope: true, jig: true } },
      { id: 'sturdyBookend', structure: 'bookend', style: 'sturdyBookend', match: { body: 'cross', lid: 'none', open: 2 } },
    ],
  },
  // milestone 182 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.4): layers glued face to face, leaning on two feet
  {
    id: 'frame', title: 'card.frame', word: 'card.frame.word', group: 'more', status: 'beta', challenges: [],
    variants: [
      { id: 'frame', structure: 'frame', match: { body: 'layers', layers: 3 } },
      { id: 'plaque', structure: 'frame', style: 'plaque', match: { body: 'layers', layers: 2 } },
      { id: 'shadowBox', structure: 'frame', style: 'shadowBox', match: { body: 'layers', deep: true } },
    ],
  },
  // milestone 182 (beta, plywood; boxes.py's Spool and FilamentSpool): two flanges on a hub of rings glued face to face
  { id: 'spool', title: 'card.spool', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'spool', structure: 'spool', match: { body: 'layers', deep: true, disc: true } }] },
  // milestone 174 (beta, plywood; boxes.py's ShutterBox and BreadBox): a door of living hinge sliding in grooves round rounded corners
  {
    id: 'rollTop', title: 'card.rollTop', word: 'card.rollTop.word', group: 'boxes', status: 'beta', challenges: [], view: { dir: 'side34' },
    variants: [
      { id: 'rollTop', structure: 'rollTop', match: { body: 'cross', lid: 'none', tambour: 1 } },
      { id: 'rollTopTwo', structure: 'rollTop', style: 'rollTopTwo', match: { body: 'cross', lid: 'none', tambour: 2 } },
      { id: 'breadBox', structure: 'rollTop', style: 'breadBox', match: { body: 'cross', lid: 'none', tambour: 1, open: 1 } },
    ],
  },
  // milestone 175 (beta, plywood; boxes.py's DoubleFlexDoorBox and FlexBox): a wall of living hinge round two side plates, its top split into doors
  {
    id: 'flexDoor', title: 'card.flexDoor', word: 'card.flexDoor.word', group: 'boxes', status: 'beta', challenges: [], view: { dir: 'high' },
    variants: [
      { id: 'flexDoor', structure: 'flexDoor', match: { body: 'ring', doors: 2 } },
      { id: 'flexBox', structure: 'flexDoor', style: 'flexBox', match: { body: 'ring', doors: 1 } },
    ],
  },
  // PLYWOOD_ENGINE_PLAN.md 5d (beta, plywood): one strip of living hinge as the back, the arched top and a flap down the front, a peg catch
  { id: 'archLid', title: 'card.archLid', group: 'boxes', status: 'beta', challenges: [], view: { dir: 'side34' }, variants: [{ id: 'archLid', structure: 'archLid', match: { body: 'ring', doors: 1, flap: true } }] },
  // milestone 156: inserts, one strip folded on parallel creases (the strip builder)
  {
    id: 'insert', title: 'card.insert', word: 'card.insert.word', group: 'more', status: 'stable', challenges: [],
    variants: [
      { id: 'insert', structure: 'insert', match: { body: 'folded', strip: true } },
      { id: 'uLiner', structure: 'insert', style: 'uLiner', match: { body: 'folded', strip: true, folds: '+90,+90' } },
      { id: 'zProfile', structure: 'insert', style: 'zProfile', match: { body: 'folded', strip: true, folds: '+90,-90' } },
      { id: 'angleGuard', structure: 'insert', style: 'angleGuard', match: { body: 'folded', strip: true, folds: '+90' } },
      { id: 'accordionPad', structure: 'insert', style: 'accordionPad', match: { body: 'folded', strip: true, accordion: true } },
      // after pacxio's insert_card: the U the other way up, standing on its legs
      { id: 'insertPlatform', structure: 'insert', style: 'insertPlatform', match: { body: 'folded', strip: true, folds: '-90,-90' } },
      // STANDARD_LIBRARY_PLAN.md L7: the folded strip, a row of FEFCO's table, named here by its own words (a U channel
      // with a lip, 0113); its other rows are named by the library's code (`standardOf`)
      { id: 'foldedStrip', structure: 'foldedStrip', match: { body: 'folded', strip: true, folds: '+90,+90,+90' } },
    ],
  },
  // milestone 177 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.7): boxes on stacking feet
  { id: 'stackBin', title: 'card.stackBin', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'stackBin', structure: 'stackBin', match: { body: 'cross', lid: 'none', open: 1, baffles: true, stack: true } }] },
  { id: 'sieveStack', title: 'card.sieveStack', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'sieveStack', structure: 'sieveStack', match: { body: 'cross', lid: 'none', stack: true, sieve: true } }] },
  // milestone 180 (beta, plywood; BOXES_PLYWOOD_PLAN.md E7): boxes of boards on any footprint, fingered at inside corners too
  { id: 'chamferBox', title: 'card.chamferBox', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'chamferBox', structure: 'chamferBox', match: { body: 'cross', footprint: 'free', lid: 'none' } }] },
  { id: 'coffinBox', title: 'card.coffinBox', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'coffinBox', structure: 'coffinBox', match: { body: 'cross', footprint: 'free', sides: 6, lid: 'liftoff' } }] },
  { id: 'tetrominoBox', title: 'card.tetrominoBox', group: 'boxes', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'tetrominoBox', structure: 'tetrominoBox', match: { body: 'cross', footprint: 'concave', lid: 'none' } }] },
  { id: 'starBox', title: 'card.starBox', group: 'boxes', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'starBox', structure: 'starBox', match: { body: 'cross', footprint: 'concave', star: true, lid: 'none' } }] },
  // milestone 181 (beta, plywood that bends; BOXES_PLYWOOD_PLAN.md E8): walls bent round living hinges on any outline
  { id: 'uBox', title: 'card.uBox', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'uBox', structure: 'uBox', match: { body: 'cross', lid: 'none', bends: true } }] },
  { id: 'roundPolyBox', title: 'card.roundPolyBox', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'roundPolyBox', structure: 'roundPolyBox', match: { body: 'cross', footprint: 'poly', rounded: true, lid: 'none' } }] },
  { id: 'roundTrapBox', title: 'card.roundTrapBox', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'roundTrapBox', structure: 'roundTrapBox', match: { body: 'cross', footprint: 'free', rounded: true, lid: 'none' } }] },
  { id: 'heartBox', title: 'card.heartBox', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'heartBox', structure: 'heartBox', match: { body: 'cross', footprint: 'concave', rounded: true } }] },
  // milestone 178 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.2): an organiser with a ramp in each space (boxes.py's SmallPartsTray2)
  { id: 'scoopOrganiser', title: 'card.scoopOrganiser', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'scoopOrganiser', structure: 'scoopOrganiser', match: { body: 'cross', lid: 'none', slope: true, ramp: true, partitions: true } }] },
  // milestone 178 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.2): boxes of boards with a shape of their own
  {
    // boxes.py's Console and Ramp: a top sloping from a low front to the back; with no front, a wedge
    id: 'console', title: 'card.console', word: 'card.console.word', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [],
    variants: [
      { id: 'console', structure: 'console', match: { body: 'cross', lid: 'none', slope: true, baffles: true } },
      { id: 'wedge', structure: 'console', style: 'wedge', match: { body: 'cross', lid: 'none', slope: true, ramp: true, open: 1 } },
    ],
  },
  { id: 'dispenser', title: 'card.dispenser', group: 'boxes', status: 'beta', challenges: [], variants: [{ id: 'dispenser', structure: 'dispenser', match: { body: 'cross', lid: 'none', open: 1, chute: true } }] },
  { id: 'gridfinityBase', title: 'card.gridfinityBase', group: 'boxes', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'gridfinityBase', structure: 'gridfinityBase', match: { body: 'cross', lid: 'none', plate: true, openings: true } }] },
  { id: 'caddy', title: 'card.caddy', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'caddy', structure: 'caddy', match: { body: 'cross', lid: 'none', partitions: true, carry: true } }] },
  { id: 'castle', title: 'card.castle', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'castle', structure: 'castle', match: { body: 'cross', lid: 'none', crenels: true } }] },
  // milestone 178 (beta, plywood): boards of their own with no box
  { id: 'recordRack', title: 'card.recordRack', group: 'more', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'recordRack', structure: 'recordRack', match: { body: 'slot', shelves: true, slant: true, combs: true } }] },
  { id: 'motorBracket', title: 'card.motorBracket', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'motorBracket', structure: 'motorBracket', match: { body: 'slot', shelves: true, holes: true, motor: true } }] },
  // boxes.py's WineRack: slats crossing at 60° in half-slots in a frame, diamond cells for bottles lying down
  { id: 'honeycombRack', title: 'card.honeycombRack', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'honeycombRack', structure: 'honeycombRack', match: { body: 'slot', crossing: true, grid: true, shelves: true, slant: true, tiers: true } }] },
  {
    // boxes.py's SkadisBoard and SkadisStand: hung by keyholes, or standing on two feet
    id: 'pegboard', title: 'card.pegboard', word: 'card.pegboard.word', group: 'more', status: 'beta', view: { dir: 'high' }, challenges: [],
    variants: [
      { id: 'pegboard', structure: 'pegboard', match: { body: 'flat', pegs: true, hang: true } },
      { id: 'pegboardStand', structure: 'pegboard', style: 'pegboardStand', match: { body: 'slot', crossing: true, grid: true, pegs: true } },
    ],
  },
  // milestone 176 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.6, E5): boxes whose lids are on pin hinges
  { id: 'diceBox', title: 'card.diceBox', group: 'boxes', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'diceBox', structure: 'diceBox', match: { body: 'cross', lid: 'hinged', pins: true, plate: true } }] },
  // PLYWOOD_ENGINE_PLAN.md 6e (beta, plywood): the integrated hinge parted along a sloped line, a plate with a hole inside
  { id: 'flipTop', title: 'card.flipTop', group: 'boxes', status: 'beta', challenges: [], view: { dir: 'side34' }, variants: [{ id: 'flipTop', structure: 'flipTop', match: { body: 'cross', lid: 'hinged', chest: true, plate: true } }] },
  { id: 'chest', title: 'card.chest', group: 'boxes', status: 'beta', challenges: [], variants: [
    // PLYWOOD_ENGINE_PLAN.md 6d: the arched chest, first (the owner, 12 December 2026, R2); the crown chest a kind
    { id: 'archChest', structure: 'chest', style: 'archChest', match: { body: 'cross', lid: 'hinged', pins: true, crown: true, arch: true } },
    { id: 'chest', structure: 'chest', match: { body: 'cross', lid: 'hinged', pins: true, crown: true } },
  ] },
  // milestone 183 (beta, plywood; BOXES_PLYWOOD_PLAN.md E10): cards built on parts (gears, a game's board)
  { id: 'gearbox', title: 'card.gearbox', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'gearbox', structure: 'gearbox', match: { body: 'cross', lid: 'none', gears: true } }] },
  { id: 'gameBoard', title: 'card.gameBoard', group: 'more', status: 'beta', view: { dir: 'high' }, challenges: [], variants: [{ id: 'gameBoard', structure: 'gameBoard', match: { body: 'cross', lid: 'liftoff', game: true } }] },
  // milestone 179 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.3): things that hang on a wall, by keyholes or on a cleat
  {
    // boxes.py's WallSlottedHolder, WallChiselHolder, WallWrenchHolder and WallPliersHolder
    id: 'toolHolder', title: 'card.toolHolder', word: 'card.toolHolder.word', group: 'more', status: 'beta', view: { dir: 'high' }, challenges: [],
    variants: [
      { id: 'toolHolder', structure: 'toolHolder', match: { body: 'slot', shelves: true, hang: true, notches: 'square' } },
      { id: 'toolHoles', structure: 'toolHolder', style: 'toolHoles', match: { body: 'slot', shelves: true, hang: true, wells: true } },
      { id: 'wrenchHolder', structure: 'toolHolder', style: 'wrenchHolder', match: { body: 'slot', shelves: true, hang: true, notches: 'angled' } },
      { id: 'pliersHolder', structure: 'pliersHolder', match: { body: 'slot', hang: true, bar: true } },
    ],
  },
  {
    // boxes.py's WallHook, KeyHolder and WallPinRow
    id: 'wallHooks', title: 'card.wallHooks', word: 'card.wallHooks.word', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [],
    variants: [
      { id: 'wallHooks', structure: 'wallHooks', match: { body: 'slot', hang: true, hooks: true } },
      { id: 'keyBoard', structure: 'wallHooks', style: 'keyBoard', match: { body: 'slot', hang: true, hooks: true, shelves: true } },
      { id: 'pinRow', structure: 'pinRow', match: { body: 'slot', hang: true, slant: true } },
    ],
  },
  { id: 'rollHolder', title: 'card.rollHolder', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'rollHolder', structure: 'rollHolder', match: { body: 'slot', hang: true, holes: true } }] },
  { id: 'hopper', title: 'card.hopper', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'hopper', structure: 'hopper', match: { body: 'cross', lid: 'none', chute: true, slope: true, stepped: true, hang: true } }] },
  {
    // boxes.py's WallStairs, DrillStand and WallDrillBox
    id: 'wallSteps', title: 'card.wallSteps', word: 'card.wallSteps.word', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [],
    variants: [
      { id: 'wallSteps', structure: 'wallSteps', match: { body: 'slot', shelves: true, hang: true, steps: true } },
      { id: 'drillStand', structure: 'drillStand', match: { body: 'cross', lid: 'none', partitions: true, slope: true, stepped: true } },
      { id: 'wallDrillBox', structure: 'drillStand', style: 'wallDrillBox', match: { body: 'cross', lid: 'none', partitions: true, slope: true, stepped: true, hang: true } },
    ],
  },
  // milestone 178, part 2 (beta, plywood; BOXES_PLYWOOD_PLAN.md §3.2): boxes.py's CoinDisplay, StevensonScreenBox, CanStorage, Folder, Clock
  { id: 'showcase', title: 'card.showcase', group: 'boxes', status: 'beta', challenges: [], variants: [
    // the owner (12 December 2026): the stepped riser of the card's picture first; the coin display a kind of it
    { id: 'tierRiser', structure: 'tierRiser', match: { body: 'slot', shelves: true, slant: true, tiers: true, stadium: true } },
    { id: 'showcase', structure: 'showcase', match: { body: 'cross', lid: 'none', slope: true, partitions: true, coin: true } },
  ] },
  { id: 'louvreBox', title: 'card.louvreBox', group: 'boxes', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'louvreBox', structure: 'louvreBox', match: { body: 'cross', lid: 'none', open: 2, baffles: true, plate: true } }] },
  { id: 'canDispenser', title: 'card.canDispenser', group: 'more', status: 'beta', view: { dir: 'side34' }, challenges: [], variants: [{ id: 'canDispenser', structure: 'canDispenser', match: { body: 'slot', shelves: true, slant: true, tiers: true } }] },
  { id: 'bookCover', title: 'card.bookCover', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'bookCover', structure: 'bookCover', match: { body: 'folded', strip: true, spine: true } }] },
  // PLYWOOD_ENGINE_PLAN.md 7c (beta, plywood): fins crossing two rings in slots at their own angle, for an LED candle
  { id: 'finLantern', title: 'card.finLantern', group: 'more', status: 'beta', challenges: [], view: { dir: 'high' }, variants: [{ id: 'finLantern', structure: 'finLantern', match: { body: 'slot', crossing: true, grid: true, shelves: true, disc: true, lapped: true, fins: true } }] },
  { id: 'clockFace', title: 'card.clockFace', group: 'more', status: 'beta', challenges: [], variants: [{ id: 'clockFace', structure: 'clockFace', match: { body: 'slot', crossing: true, grid: true, disc: true } }] },
  // ready shapes (Guided; the Shapes way in makes its own)
  { id: 'pyramid', title: 'card.pyramid', group: 'shapes', status: 'stable', challenges: [], variants: [{ id: 'pyramid', solid: 'pyramid', match: { body: 'solid', solid: 'pyramid' }, guided: { id: 'pyramid', title: 'g.thing.pyramid', blurb: 'g.thing.pyramid.blurb', words: {} } }] },
  { id: 'diamond', title: 'card.diamond', group: 'shapes', status: 'stable', challenges: [], variants: [{ id: 'diamond', solid: 'diamond', match: { body: 'solid', solid: 'diamond' }, guided: { id: 'diamond', title: 'g.thing.diamond', blurb: 'g.thing.diamond.blurb', words: {} } }] },
];

export const cardById = (id: string) => CATALOGUE.find((c) => c.id === id);

/** Every variant with its card. */
export function variants(): { card: Card; v: Variant }[] {
  return CATALOGUE.flatMap((card) => card.variants.map((v) => ({ card, v })));
}

/** The card a variant is on, by the variant's id. */
export const cardOfVariant = (id: string) => variants().find((x) => x.v.id === id);

// ---------------------------------------------------------------------------
// The sentence's first word

/** A first-word value: a structure's id or `style:<id>` (the sentence's values, unchanged since milestone C1). */
export const valueOf = (v: Variant): Value | null => (v.style ? (isAlias(styleById(v.style)!) ? v.structure! : `style:${v.style}`) : v.structure && !v.words ? v.structure : null);

/** The variant a first-word value is. */
export function variantOfValue(value: Value): { card: Card; v: Variant } | undefined {
  const k = String(value);
  if (k.startsWith('style:')) return variants().find((x) => x.v.style === k.slice(6));
  // a structure's own entry (a structure whose words name an alias style is that entry too)
  return variants().find((x) => x.v.structure === k && !x.v.words && (!x.v.style || isAlias(styleById(x.v.style)!)));
}

/** Is a variant in the sentence's list at all (before the material and words are asked)? */
function inSentence(v: Variant): boolean {
  if (v.sentence === false || v.solid) return false;
  if (v.style) return !isAlias(styleById(v.style)!);
  const def = v.structure ? templateById(v.structure) : undefined;
  return !!def?.word && !v.words;
}

export type EntryChoice = { id: string; params: Params; changes: Change[] };

/**
 * What picking a first-word entry makes from the sentence as it is (`current` is the value the word shows now):
 * a style's words, or the structure with the shared words kept; a variant with sizes of its own (`own`) starts at
 * them when picked from another variant of its card, with a note for each size that changed. Null when this
 * material cannot make it.
 */
export function entryChoice(value: Value, m: MaterialProfile, p: Params, current?: Value): EntryChoice | null {
  const k = String(value);
  if (k.startsWith('style:')) {
    const s = styleById(k.slice(6));
    return s ? chooseStyle(s, m, p, templateById) : null;
  }
  const def = templateById(k);
  if (!def || !makes(def, m)) return null;
  const at = variantOfValue(value), from = current !== undefined ? variantOfValue(current) : undefined;
  const own = at?.v.own && from && from.card.id === at.card.id && from.v.id !== at.v.id ? at.v.own : undefined;
  const r = chooseStructure(def, m, own ? { ...p, ...own } : p);
  const sizes: Change[] = own ? Object.keys(own).filter((x) => x in p && String(p[x]) !== String(r.params[x])).map((x) => ({ key: x, from: p[x], to: r.params[x], why: 'sen.why.ownSize' as MsgKey })) : [];
  return { id: def.id, params: r.params, changes: [...sizes, ...r.changes] };
}

/**
 * A key that is the same for two choices exactly when they build the same design: the structure (or the one it
 * builds the same as, `sameAs`) and every word it has, defaults filled in.
 */
export function choiceKey(id: string, params: Params): string {
  const def = templateById(id);
  if (!def) return id;
  const same = def.sameAs?.(params);
  const to = (same && templateById(same.id)) || def;
  const p = same ? same.params : params;
  return JSON.stringify([to.id, to.params.map((d) => String(p[d.key] ?? d.default))]);
}

const choices = new Map<string, EntryChoice | null>();
function cachedChoice(value: Value, m: MaterialProfile, p: Params, current: Value | undefined): EntryChoice | null {
  const key = JSON.stringify([value, m.id, m.kind, m.thickness, p, current ?? null]);
  if (!choices.has(key)) {
    if (choices.size > 600) choices.clear();
    choices.set(key, entryChoice(value, m, p, current));
  }
  return choices.get(key)!;
}

// ---------------------------------------------------------------------------
// The plywood list (PLYWOOD_PRESETS_PLAN.md §6, P1): seven groups, and cards that take others in as kinds

/** The plywood list's groups, in order (`ply.group.<id>`). */
export type PlyGroup = 'everyday' | 'gift' | 'bent' | 'crates' | 'desk' | 'shelves' | 'games';

/**
 * A card of the plywood list: the catalogue cards it takes in, whole (`cards`, the first its host: its title and its
 * word unless it has its own), and single variants of others (`plus`, taken from their cards; `minus`, left out).
 */
type PlyCardSpec = { id: string; title?: MsgKey; word?: MsgKey; cards: string[]; plus?: string[]; minus?: string[]; /** The `plus` variants after the card's own, so its host's first variant leads the list's entry (the open box). */ plusLast?: boolean };

/**
 * The plywood list (the owner, 11 December 2026): 62 cards in two headings became 46 in seven groups (the four new
 * designs, Flip-top box, Basket, Wavy planter and Fin lantern, are added when built). A card's id is its host's, or
 * its own where it is new; every variant keeps its id and its structure, so saved designs and class lists keep
 * working. Card and corrugated lists are the catalogue's own.
 */
const PLY_SPEC: { group: PlyGroup; cards: PlyCardSpec[] }[] = [
  { group: 'everyday', cards: [
    // the open box leads its card (the welcome screen's default must be in the list when another is picked)
    { id: 'openBox', cards: ['openBox', 'frontOpen'], plus: ['slotBox'], plusLast: true },
    { id: 'liddedBox', cards: ['liddedBox'] },
    { id: 'hingedBox', cards: ['hingedBox', 'diceBox'] },
    { id: 'slideBox', cards: ['slideBox'] },
    { id: 'drawerBox', cards: ['drawerBox'] },
    { id: 'organiser', word: 'card.organiser.word', cards: ['organiser', 'scoopTray', 'scoopOrganiser', 'gridfinityBase', 'gridInsert'] },
    { id: 'shapedBox', title: 'card.shapedBox', word: 'card.shapedBox.word', cards: ['chamferBox', 'coffinBox', 'tetrominoBox', 'starBox'] },
  ] },
  { group: 'gift', cards: [
    { id: 'chest', cards: ['chest'] },
    { id: 'flipTop', cards: ['flipTop'] },
    { id: 'showcase', cards: ['showcase'] },
    { id: 'frame', cards: ['frame'] },
  ] },
  { group: 'bent', cards: [
    { id: 'bentWall', title: 'card.bentWall', word: 'card.bentWall.word', cards: ['roundBox', 'roundPolyBox', 'roundTrapBox', 'uBox', 'heartBox'] },
    { id: 'flexDoor', cards: ['flexDoor'] },
    { id: 'archLid', cards: ['archLid'] },
    { id: 'rollTop', cards: ['rollTop'] },
    { id: 'bookCover', cards: ['bookCover'] },
  ] },
  { group: 'crates', cards: [
    { id: 'crate', title: 'card.crate', word: 'card.crate.word', cards: ['stackBin', 'sieveStack'], plus: ['crate', 'planterCrate'] },
    { id: 'basket', cards: ['basket'] },
    { id: 'caddy', cards: ['caddy'] },
    { id: 'wavyPlanter', cards: ['wavyPlanter'] },
    { id: 'birdHouse', cards: ['birdHouse'] },
    { id: 'louvreBox', cards: ['louvreBox'] },
  ] },
  { group: 'desk', cards: [
    { id: 'penHolder', word: 'card.penHolder.word', cards: ['penHolder', 'penCup'] },
    { id: 'magazineFile', cards: ['magazineFile'] },
    { id: 'stand', cards: ['stand'] },
    { id: 'laptopStand', cards: ['laptopStand'] },
    { id: 'deskSign', cards: ['deskSign'] },
    { id: 'bookend', cards: ['bookend'] },
    { id: 'clockFace', cards: ['clockFace'] },
    { id: 'finLantern', cards: ['finLantern'] },
    { id: 'dispenser', word: 'card.dispenser.word', cards: ['dispenser', 'hopper', 'canDispenser'] },
  ] },
  { group: 'shelves', cards: [
    { id: 'shelf', cards: ['shelf', 'binRack', 'slantedShelf'] },
    { id: 'bottleRack', word: 'card.bottleRack.word', cards: ['bottleRack', 'honeycombRack'] },
    { id: 'recordRack', cards: ['recordRack'] },
    { id: 'wallRack', cards: ['wallRack'] },
    { id: 'toolHolder', cards: ['toolHolder'] },
    { id: 'wallHooks', cards: ['wallHooks'] },
    { id: 'rollHolder', cards: ['rollHolder'] },
    { id: 'wallSteps', cards: ['wallSteps'] },
    { id: 'pegboard', cards: ['pegboard'] },
  ] },
  { group: 'games', cards: [
    { id: 'diceTower', cards: ['diceTower'] },
    { id: 'gameBoard', cards: ['gameBoard'] },
    { id: 'castle', cards: ['castle'] },
    { id: 'gearbox', cards: ['gearbox'] },
    { id: 'motorBracket', cards: ['motorBracket'] },
    { id: 'spool', cards: ['spool'] },
    { id: 'console', cards: ['console'] },
  ] },
];

/** The plywood list's groups and cards, resolved from `PLY_SPEC`; a card it does not place goes under *More*. */
let plyList: { group: PlyGroup | 'more'; cards: Card[] }[] | null = null;
export function plyCatalogue(): { group: PlyGroup | 'more'; cards: Card[] }[] {
  if (plyList) return plyList;
  const byId = new Map(CATALOGUE.map((c) => [c.id, c]));
  const vById = new Map(CATALOGUE.flatMap((c) => c.variants.map((v) => [v.id, v] as const)));
  const taken = new Set<string>();
  // a variant one plywood card takes from another card is that card's no longer (the crate is not the open box's)
  const moved = new Set(PLY_SPEC.flatMap((g) => g.cards.flatMap((c) => c.plus ?? [])));
  const out: { group: PlyGroup | 'more'; cards: Card[] }[] = PLY_SPEC.map((g) => ({
    group: g.group,
    cards: g.cards.map((spec) => {
      const from = spec.cards.map((id) => byId.get(id)).filter((c): c is Card => !!c);
      for (const c of from) taken.add(c.id);
      const host = from[0] ?? byId.get(cardOfVariantId(spec.plus?.[0] ?? '') ?? '')!;
      const minus = new Set(spec.minus ?? []);
      const plus = (spec.plus ?? []).map((id) => vById.get(id)).filter((v): v is Variant => !!v);
      const own = from.flatMap((c) => c.variants).filter((v) => !moved.has(v.id));
      const variants = (spec.plusLast ? [...own, ...plus] : [...plus, ...own]).filter((v) => !minus.has(v.id));
      const live = from.filter((c) => c.status !== 'planned');
      return {
        ...host,
        id: spec.id,
        title: spec.title ?? host.title,
        word: spec.word ?? host.word,
        variants,
        challenges: from.flatMap((c) => c.challenges),
        status: live.some((c) => c.status === 'stable') ? 'stable' : live.length ? 'beta' : 'planned',
        // (a crate's picture as the crate's, not the stacking bin's)
        view: spec.plus?.length ? byId.get(cardOfVariantId(spec.plus[0]) ?? '')?.view ?? host.view : host.view,
      } satisfies Card;
    }),
  }));
  const rest = CATALOGUE.filter((c) => !taken.has(c.id) && c.group !== 'shapes' && !c.variants.every((v) => moved.has(v.id))).map((c) => ({ ...c, variants: c.variants.filter((v) => !moved.has(v.id)) }));
  out.push({ group: 'more', cards: rest });
  plyList = out;
  return out;
}

/** The catalogue card a variant is on, by the variant's id. */
function cardOfVariantId(id: string): string | null {
  return CATALOGUE.find((c) => c.variants.some((v) => v.id === id))?.id ?? null;
}

/** The plywood list's card a variant is a kind of (by the variant's id), and its group. */
export function plyCardOf(variantId: string): { card: Card; group: PlyGroup | 'more' } | null {
  for (const g of plyCatalogue()) for (const card of g.cards) if (card.variants.some((v) => v.id === variantId)) return { card, group: g.group };
  return null;
}

export type Candidate = { value: Value; card: Card; v: Variant; choice: EntryChoice; key: string; /** Its list's group heading. */ group: MsgKey; /** What makes two entries one (`sameOf`), when known ahead (a shipped list). */ same?: string };

/**
 * The walk behind `sentenceCandidates`, one step at a time: it pushes each entry this material can make onto `out`,
 * and yields after each check that builds a design, so `sentenceEntriesSoon` can let the page paint in between.
 */
function* candidateSteps(m: MaterialProfile, p: Params, current: Value | undefined, out: Candidate[]): Generator<void> {
  const structs = new Set(STRUCTURES().filter((x) => makes(x, m)).map((x) => x.id));
  for (const { card, group } of listCards(m)) {
      if (card.status === 'planned') continue;
      for (const v of card.variants) {
        if (!inSentence(v)) continue;
        const value = valueOf(v);
        if (value === null) continue;
        if (v.style) {
          const listed = styleListed(styleById(v.style)!, m, p, templateById);
          yield;
          if (!listed) continue;
        } else if (!structs.has(v.structure!)) continue;
        const choice = cachedChoice(value, m, p, current);
        if (choice) out.push({ value, card, v, choice, key: choiceKey(choice.id, choice.params), group });
        yield;
      }
  }
}

/**
 * The cards a material's list walks, in order, each with its group heading: on plywood the plywood list's seven
 * groups (PLYWOOD_PRESETS_PLAN.md §6), elsewhere the catalogue's groups.
 */
function listCards(m: Pick<MaterialProfile, 'kind'>): { card: Card; group: MsgKey }[] {
  if (m.kind === 'plywood') return plyCatalogue().flatMap((g) => g.cards.map((card) => ({ card, group: (g.group === 'more' ? 'style.group.more' : `ply.group.${g.group}`) as MsgKey })));
  return SENTENCE_GROUPS.flatMap((g) => CATALOGUE.filter((c) => c.group === g).map((card) => ({ card, group: `style.group.${g}` as MsgKey })));
}

/** Every first-word entry this material can make from these words, before the same designs are made one (for the tests). */
export function sentenceCandidates(m: MaterialProfile, p: Params, current?: Value): Candidate[] {
  const out: Candidate[] = [];
  for (const _ of candidateSteps(m, p, current, out));
  return out;
}

/**
 * The sentence's first-word list for this material and these words: each card's variants in catalogue order, by
 * group (*Boxes and trays*, *Cartons*, *Flat pieces*, *More*), each design once. Two entries that would build the
 * same design (a carton whose words are the snap-lock style's), or the same named style at other sizes, are one
 * entry: the one the word shows now, else the named style, else the first.
 */
export function sentenceEntries(m: MaterialProfile, p: Params, current?: Value): Value[] {
  return entriesOf(sentenceCandidates(m, p, current), current);
}

/**
 * `sentenceEntries`, worked out a little at a time so the page stays live (the phone's start screen, PHONE_SENTENCE_PLAN.md
 * PS2: checking every card of a material builds each one, seconds on a phone). `some` is called with the list so far
 * whenever it has grown, in the same order; the promise ends with the whole list, the very one `sentenceEntries` gives,
 * or with null once `live` says the answer is no longer wanted.
 */
export async function sentenceEntriesSoon(
  m: MaterialProfile,
  p: Params,
  current?: Value,
  some?: (entries: Value[]) => void,
  live: () => boolean = () => true,
): Promise<Value[] | null> {
  const out: Candidate[] = [];
  let since = performance.now(), told = 0;
  for (const _ of candidateSteps(m, p, current, out)) {
    if (performance.now() - since < 12) continue;
    if (some && out.length > told) {
      told = out.length;
      some(entriesOf(out, current));
    }
    await new Promise((r) => setTimeout(r, 0));
    if (!live()) return null;
    since = performance.now();
  }
  return live() ? entriesOf(out, current) : null;
}

// ---------------------------------------------------------------------------
// The presets list, word for word its own (owner, 20 December 2026): the welcome screen no longer builds a
// sentence, so each preset is listed and picked at its own sizes and words, never the last one's. The list then hangs
// on the material alone: worked out once a board, kept, and worked out ahead in the background (`warmPresets`), so
// the What to make menu opens at once.

/** A preset's own words: its structure's defaults, with the words and sizes its variant fixes (a style's own are its choice's). */
export function presetWords(value: Value): Params | null {
  const at = variantOfValue(value);
  const s = String(value).startsWith('style:') ? styleById(String(value).slice(6)) : undefined;
  const def = templateById(s ? s.structure : String(value));
  if (!def) return null;
  return { ...defaults(def), ...(at?.v.words ?? {}), ...(at?.v.own ?? {}) };
}

/** What picking a preset makes: it at its own sizes and words, as this material settles them. Null when it cannot. */
export function presetChoice(value: Value, m: MaterialProfile): EntryChoice | null {
  const p = presetWords(value);
  return p ? cachedChoice(value, m, p, undefined) : null;
}

const boardKey = (m: MaterialProfile) => JSON.stringify([m.id, m.kind, m.thickness]);

function* presetSteps(m: MaterialProfile, out: Candidate[]): Generator<void> {
  const structs = new Set(STRUCTURES().filter((x) => makes(x, m)).map((x) => x.id));
  for (const { card, group } of listCards(m)) {
    if (card.status === 'planned') continue;
    for (const v of card.variants) {
      if (!inSentence(v)) continue;
      const value = valueOf(v);
      if (value === null) continue;
      const p = presetWords(value);
      if (!p) continue;
      if (v.style) {
        const listed = styleListed(styleById(v.style)!, m, p, templateById);
        yield;
        if (!listed) continue;
      } else if (!structs.has(v.structure!)) continue;
      const choice = cachedChoice(value, m, p, undefined);
      if (choice) out.push({ value, card, v, choice, key: choiceKey(choice.id, choice.params), group });
      yield;
    }
  }
}

/** Each board's presets, once worked out (and the walk under way, so two callers share it). */
const presetLists = new Map<string, Candidate[]>();

/**
 * A built-in board's list as the app ships it (`presetLists.ts`, written by `tests/presetLists.test.ts`, which fails
 * when it no longer matches the catalogue): no design built to open the menu. Null for another board.
 */
function shippedList(m: MaterialProfile): Candidate[] | null {
  const rows = PRESET_LISTS[boardKey(m)];
  if (!rows) return null;
  const cards = new Map(listCards(m).map((x) => [x.card.id, x.card]));
  const out: Candidate[] = [];
  for (const [vid, cardId, same, group] of rows) {
    const card = cards.get(cardId), v = card?.variants.find((x) => x.id === vid);
    const value = v ? valueOf(v) : null;
    if (!card || !v || value === null) return null;
    let choice: EntryChoice | null = null;
    out.push({
      value, card, v, key: same, same, group: group as MsgKey,
      get choice() {
        return (choice ??= presetChoice(value, m)!);
      },
    });
  }
  return out;
}

/** A short stand-in for a long key, only ever compared (FNV-1a, 32 bits, base 36). */
function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** A board's list kept or shipped, else null (still to be worked out). */
function keptList(m: MaterialProfile): Candidate[] | null {
  const k = boardKey(m);
  let l = presetLists.get(k);
  if (!l) {
    const shipped = shippedList(m);
    if (shipped) presetLists.set(k, (l = shipped));
  }
  return l ?? null;
}

/** The built-in boards' lists as worked out now, in `presetLists.ts`'s form (its test writes and checks it). */
export function presetListsNow(boards: MaterialProfile[]): Record<string, [string, string, string, string][]> {
  const out: Record<string, [string, string, string, string][]> = {};
  for (const m of boards) {
    const listed: Candidate[] = [];
    for (const _ of presetSteps(m, listed));
    out[boardKey(m)] = listed.map((e) => [e.v.id, e.card.id, shortHash(sameOf(e)), e.group]);
  }
  return out;
}
const presetWalks = new Map<string, Promise<unknown>>();

/**
 * The What to make list for a material: every preset it can make, each at its own sizes, one entry per card (the one
 * `current` is, else the card's first). Kept per board: only the first call for a board does the work.
 */
export function presetEntries(m: MaterialProfile, current?: Value): Value[] {
  let listed = keptList(m);
  if (!listed) {
    listed = [];
    for (const _ of presetSteps(m, listed));
    presetLists.set(boardKey(m), listed);
  }
  return entriesOf(listed, current);
}

/**
 * `presetEntries`, worked out a little at a time so the page stays live: `some` gets the list so far whenever it has
 * grown; the promise ends with the whole list, or null once `live` says it is no longer wanted. At once when kept.
 */
export async function presetEntriesSoon(
  m: MaterialProfile,
  current?: Value,
  some?: (entries: Value[]) => void,
  live: () => boolean = () => true,
): Promise<Value[] | null> {
  const k = boardKey(m);
  const kept = keptList(m);
  if (kept) return entriesOf(kept, current);
  const out: Candidate[] = [];
  let since = performance.now(), told = 0;
  for (const _ of presetSteps(m, out)) {
    if (presetLists.has(k)) return live() ? entriesOf(presetLists.get(k)!, current) : null;
    if (performance.now() - since < 12) continue;
    if (some && out.length > told) {
      told = out.length;
      some(entriesOf(out, current));
    }
    await new Promise((r) => setTimeout(r, 0));
    if (!live()) return null;
    since = performance.now();
  }
  if (!presetLists.has(k)) presetLists.set(k, out);
  return live() ? entriesOf(presetLists.get(k)!, current) : null;
}

/** Work a board's list out in the background, a little at a time (the welcome screen, as soon as it shows a board). */
export function warmPresets(m: MaterialProfile): Promise<unknown> {
  const k = boardKey(m);
  if (keptList(m)) return Promise.resolve();
  let walk = presetWalks.get(k);
  if (!walk) {
    walk = presetEntriesSoon(m).finally(() => presetWalks.delete(k));
    presetWalks.set(k, walk);
  }
  return walk;
}

/** What makes two entries one: the same design, or the same named style at other sizes. */
function sameOf(e: Pick<Candidate, 'choice' | 'key'>): string {
  const s = styleOf(e.choice.id, e.choice.params);
  return s && !isAlias(s) ? `style:${s.id}` : e.key;
}

function entriesOf(listed: Candidate[], current: Value | undefined): Value[] {
  const keep = new Map<string, Candidate>();
  // the same: the same design, or the same named style at other sizes (a carton on 4 mm board is the RSC)
  const same = (e: Candidate) => e.same ?? sameOf(e);
  for (const e of listed) {
    const had = keep.get(same(e));
    const named = (x: Candidate) => !!x.v.style;
    if (!had) keep.set(same(e), e);
    else if (e.value === current || (had.value !== current && named(e) && !named(had))) keep.set(same(e), e);
  }
  const kept = new Set([...keep.values()].map((e) => e.value));
  const once = listed.filter((e) => kept.has(e.value));
  // milestone 153: one entry per card (PRESETS_OVERHAUL.md §3 rule 1): the one the word shows now, else the card's
  // first; its other variants are a word away (the sentence's own words) and on the design card's Kind switch
  const byCard = new Map<string, Candidate>();
  for (const e of once) if (!byCard.has(e.card.id) || e.value === current) byCard.set(e.card.id, e);
  const shown = new Set([...byCard.values()].map((e) => e.value));
  lastKinds.clear();
  for (const e of once)
    if (shown.has(e.value)) {
      lastKinds.set(String(e.value), once.filter((x) => x.card.id === e.card.id).map((x) => x.v));
      lastCard.set(String(e.value), { card: e.card, group: e.group });
    }
  return once.filter((e) => shown.has(e.value)).map((e) => e.value);
}

/** The variants each entry of a list stood for (milestone 153), by the entry's value: the last list's. */
const lastKinds = new Map<string, Variant[]>();
/** The card and group heading each entry of the last list stood under (on plywood, its plywood card). */
const lastCard = new Map<string, { card: Card; group: MsgKey }>();

/**
 * How the sentence's list names an entry (milestone 153): a card that stands for more than one variant there by its
 * own word (*a tuck-end carton*) with its kinds under it; the word the sentence shows now, and a lone variant, by
 * their own.
 */
export function entryLabel(value: Value, current?: Value): { card?: MsgKey; kinds?: Variant[] } {
  const kinds = lastKinds.get(String(value));
  const card = lastCard.get(String(value))?.card ?? variantOfValue(value)?.card;
  if (!card || !kinds || kinds.length < 2 || value === current || !card.word) return {};
  return { card: card.word, kinds };
}

/** The groups of the sentence's first word, in order. */
export const SENTENCE_GROUPS: CardGroup[] = ['boxes', 'cartons', 'flat', 'more'];

/** A first-word entry's group heading key. */
export const entryGroupKey = (value: Value): MsgKey => lastCard.get(String(value))?.group ?? (`style.group.${variantOfValue(value)?.card.group ?? 'more'}` as MsgKey);

// ---------------------------------------------------------------------------
// Guided's gallery and the missions

/** The Guided things made from variants, in catalogue order: their entry, the structure or shape they make. */
export function guidedEntries(): { card: Card; v: Variant; g: GuidedEntry }[] {
  return variants().flatMap(({ card, v }) => (v.guided && card.status !== 'planned' ? [{ card, v, g: v.guided }] : []));
}

/** Can this material make a Guided entry? */
export function guidedCan(v: Variant, g: GuidedEntry, m: MaterialProfile): boolean {
  if (v.solid) return g.can ? g.can(m) : true;
  const def = templateById(v.structure!);
  return !!def && makes(def, m) && (g.can ? g.can(m) : true);
}

/** The missions on the catalogue's cards, in the missions' own order. */
export function catalogueMissions(): Mission[] {
  const on = new Set(CATALOGUE.filter((c) => c.status !== 'planned').flatMap((c) => c.challenges));
  return MISSIONS.filter((ms) => on.has(ms.id));
}

// ---------------------------------------------------------------------------
// A design's card

/**
 * The variant a design is (milestone 150): the most specific pattern its record fits; of equally specific ones, the
 * one its template's words name (a box and a tray are the same record), else the first. Null when none fits.
 */
export function recognise(d: Design): { card: Card; v: Variant } | null {
  const r = recordOf(d);
  const fitting = variants().filter((x) => x.card.status !== 'planned' && fits(r, x.v.match));
  if (!fitting.length) return null;
  const top = Math.max(...fitting.map((x) => specificity(x.v.match)));
  const best = fitting.filter((x) => specificity(x.v.match) === top);
  const def = d.template && templateById(d.template.id);
  const named = def ? variantOfWords(def, d.template!.params) : null;
  return best.find((x) => named && x.v.id === named.v.id) ?? best[0];
}

/** A variant's trade code on this board, when its style has one that is checked (`StyleDef.codeChecked`). */
export function tradeCode(v: Variant, kind: MaterialKind): string | null {
  return styleCode(v.style ? styleById(v.style) : undefined, kind);
}

/**
 * The card (and variant) a design was started from: its mission's card; else what its record is (milestone 150: a
 * design made by hand is recognised too); else its template's words. Null for a design that is none of them.
 */
export function cardOfDesign(d: Design | Pick<Design, 'template' | 'mission'>): { card: Card; v?: Variant } | null {
  if (d.mission) {
    const card = CATALOGUE.find((c) => c.challenges.includes(d.mission!.id));
    if (card) return { card };
  }
  if ('order' in d && d.order.length) {
    const r = recognise(d as Design);
    if (r) return r;
  }
  if (!d.template) return null;
  const def = templateById(d.template.id);
  if (!def) return null;
  return variantOfWords(def, d.template.params);
}

/** The variant a structure's words are: its style's, else a words variant they match, else the structure's own. */
export function variantOfWords(def: TemplateDef, p: Params): { card: Card; v: Variant } | null {
  const style: StyleDef | null = styleOf(def.id, p);
  const all = variants().filter((x) => x.v.structure === def.id);
  const byStyle = style && all.find((x) => x.v.style === style.id);
  if (byStyle) return byStyle;
  const byWords = all.find((x) => x.v.words && Object.entries(x.v.words).every(([k, w]) => String(p[k]) === String(w)));
  if (byWords) return byWords;
  return all.find((x) => !x.v.style && !x.v.words) ?? null;
}

/**
 * The variants a design's card offers it as a switch (milestone 151): those of its own card on its own structure
 * that the sentence would list for these words, its own among them; fewer than two, none.
 */
export type Sibling = { value: Value; v: Variant; params: Params; /** The structure it builds (on plywood, a merged card's kind may be another). */ id: string };
const siblingCache = new Map<string, Sibling[]>();
export function siblingsOf(d: Design): Sibling[] {
  const def = d.template && templateById(d.template.id);
  if (!def || !d.template) return [];
  const m = d.material, p = d.template.params;
  const key = JSON.stringify([def.id, m.id, m.kind, m.thickness, p]);
  const hit = siblingCache.get(key);
  if (hit) return hit;
  const at = variantOfWords(def, p);
  const own = at ? valueOf(at.v) : null;
  const out: Sibling[] = [];
  // the structure's own entry beside the style the design is: that style's words back at their off values (kept, it
  // made the same design and dropped out: a rolled drawer's row, or a compartment box's, offered nothing to go back to)
  const ownStyle = at?.v.style ? styleById(at.v.style) : undefined;
  const plain = (q: Params): Params => {
    // (a style this material does not make, its words kept from another, is not the design)
    if (!ownStyle || isAlias(ownStyle) || !styleListed(ownStyle, m, q, templateById)) return q;
    const r = { ...q };
    for (const k of Object.keys(ownStyle.words)) {
      const w = def.params.find((x) => x.key === k);
      if (w) r[k] = w.addon?.off ?? w.default;
    }
    return r;
  };
  if (at && own !== null) {
    const seen = new Set<string>();
    // (on plywood, its plywood card's kinds: the crate is a card of its own there, not the open box's)
    const ply = m.kind === 'plywood' ? plyCardOf(at.v.id) : null;
    for (const v of ply?.card.variants ?? at.card.variants) {
      if (v.structure !== def.id || !inSentence(v)) continue;
      const value = valueOf(v);
      if (value === null) continue;
      // listed for these words (the sentence's own test), its own always
      if (value !== own && v.style && !styleListed(styleById(v.style)!, m, p, templateById)) continue;
      const c = cachedChoice(value, m, value === def.id ? plain(p) : p, own);
      if (!c || c.id !== def.id) continue;
      // a button that would make another variant (this material cannot make its own: a tuck on 4 mm board settles to
      // a regular carton) is not this variant: picked, it left the strip of another card with nothing picked
      // (exploratory test report, a sweep of the variant switches)
      if (value !== own && variantOfWords(def, c.params)?.v.id !== v.id) continue;
      // each design once: a structure entry that is a listed style is that style
      const s = styleOf(c.id, c.params);
      const k = s && !isAlias(s) ? `style:${s.id}` : choiceKey(c.id, c.params);
      if (seen.has(k) && value !== own) continue;
      seen.add(k);
      out.push({ value, v, params: c.params, id: def.id });
    }
    // on plywood, a card that took others in (PLYWOOD_PRESETS_PLAN.md §6): its kinds on other structures, built from
    // these words as the list would build them
    for (const v of ply?.card.variants ?? []) {
      if (v.structure === def.id || !inSentence(v)) continue;
      const value = valueOf(v);
      if (value === null) continue;
      if (v.style && !styleListed(styleById(v.style)!, m, p, templateById)) continue;
      const other = v.structure ? templateById(v.structure) : undefined;
      if (!other || !makes(other, m)) continue;
      const c = cachedChoice(value, m, p, own);
      if (!c || variantOfWords(templateById(c.id)!, c.params)?.v.id !== v.id) continue;
      const s = styleOf(c.id, c.params);
      const k = s && !isAlias(s) ? `style:${s.id}` : choiceKey(c.id, c.params);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ value, v, params: c.params, id: c.id });
    }
  }
  // the structure's own entry when a named style of it is there too and is the same design: the style stands for it
  const res = out.length >= 2 ? out.filter((x, i) => !(x.value === def.id && out.some((y, j) => j !== i && y.v.style && styleOf(def.id, x.params)?.id === y.v.style))) : [];
  if (siblingCache.size > 200) siblingCache.clear();
  siblingCache.set(key, res.length >= 2 ? res : []);
  return siblingCache.get(key)!;
}
