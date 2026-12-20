// The sentence's first structures (milestone 95, SENTENCE_BUILDER_PLAN.md S2):
// *a box* and *a tray*, over the recipes Quick build already uses
// (`boxRecipe`, `setBoxLid`, `dividerLine`, `holeRecipe`) and the size intent
// of milestone 93 (`setBoxSize`). Every list asks the engine (`lidWhy`,
// `roundedMin`, `MIN_COMPARTMENT`) so a word is offered only where it can be
// made.
import type { ClosureStyle, Design, MaterialProfile } from '../../model/types';
import { closureOf, closureStyleOf, sealOf } from '../../model/closures';
import type { MsgKey } from '../../i18n';
import { cornersWord } from './corners';
import { SIZE_MAX, SIZE_MIN, SPACES_MAX, type Limit, type ParamDef, type Params, type TemplateDef } from '../types';
import { boxRecipe, dividerLine, holeRecipe, roundedMin, type Footprint } from '../../easy/recipes';
import { boxLid, hingeStyleWhy, lidWhy, setBoxLid, setCapRim, type CapRim, type LidChoice } from '../../easy/lid';
import { validate } from '../../model/validate';
import { NOTE_KEYS } from '../../easy/notes';
import { boxSize, setBoxSize, type SizeAs } from '../../model/boxSize';
import { MIN_COMPARTMENT } from '../../model/dividers';
import { tearBand, trayRing } from '../../model/cartons';
import { linedDepth } from '../../model/foldover';
import { rollFrontBack, setHeaderCard, setRollEnds } from '../../model/rollEnd';
import { LOW_FRONT, setDoubleBack, setFlapsOn, setLowFront } from '../../model/displayTray';
import { setTopFlaps } from '../../model/topFlaps';
import { setInnerEars } from '../../model/rollEnd';
import { setStackTabs } from '../../model/fruitTray';
import { addBasePlate, addTopRing, addDetail, type PlateCorner, addChestLid, addChestHasps, addLidHandle, addPinLid, addPolygonShape, addWallInsert, connectSeams, createDesign, growPanel, setClosure, setPanelSize, setTrayKinds, solve } from '../../model/ops';
import { PIN_SIZES, pinFor, pinLids, pinRoom } from '../../model/pinHinge';
import { layerDepth, lidLayers, lidOn } from '../../model/lid';
import { frontScoop, HEADER, rollMinWall, trayLidNotch } from '../../model/cartonRules';
import { dividersOn } from '../../model/dividers';
import { flatSeam, wingBands } from '../../model/wings';
import { minWeb, tOf } from '../../model/materials';
import { chestHaspPlan, chestSizes, splitLine } from '../../model/chestHinge';
import { largestOk, sheetLimit } from '../../sentence/resolve';
import { addStack, stackLeast } from '../../model/stack';
import { addEuroRails, addRackFront, addScrewTop, blockRoom, EURO_DEPTH, fittingsOf, rackFits, type RackKind } from './enclosure';

export type Shape = 'rect' | 'rounded' | 'round' | 'poly';

/** The box tray a structure's design has (its first tray that is not a lid). */
export function mainTray(d: Design): string | null {
  return Object.values(d.trays ?? {}).find((t) => !t.lidOf)?.id ?? null;
}

/** The sleeve's tray in a drawer's design (the second tray, not a lid). */
export function drawerShell(d: Design): string | null {
  const main = mainTray(d);
  return Object.values(d.trays ?? {}).find((t) => !t.lidOf && t.id !== main)?.id ?? null;
}

/** The wall at the front of a box (on its base's first edge), if it is a flat board. */
export function frontWall(d: Design, trayId: string): string | null {
  const t = d.trays?.[trayId];
  if (!t) return null;
  const ring = trayRing(d, t);
  const w = ring.find((r) => r.edge === 'e0')?.wall ?? ring[0]?.wall;
  return w && d.panels[w]?.sketch.kind === 'wall' ? w : null;
}

/** A structure's design built once per material and words, for the lists' questions (`lidWhy`) and the measured readout. */
const builds = new Map<string, Design>();
export function builtFor(def: TemplateDef, m: MaterialProfile, p: Params, skipLid = false): Design {
  const key = JSON.stringify([def.id, m, p, skipLid]);
  const hit = builds.get(key);
  if (hit) return hit;
  const d = createDesign(m);
  def.generate(d, skipLid ? { ...p, lid: 'none' } : p, () => undefined);
  solve(d);
  if (builds.size > 300) builds.delete(builds.keys().next().value!);
  builds.set(key, d);
  return d;
}

/**
 * Can an option be made now? Asked of the engine (SENTENCE_BUILDER_PLAN.md
 * §3.1): the structure built with this option, the words after it that are
 * add-ons left off (each is checked on its own when its turn comes), and
 * nothing that stops the cut. Cached per material and words.
 */
const cleanCache = new Map<string, boolean>();
export function cleanWith(def: TemplateDef, m: MaterialProfile, p: Params, key: string, v: string | number): boolean {
  const q: Params = { ...p, [key]: v };
  const i = def.params.findIndex((x) => x.key === key);
  for (const x of def.params.slice(i + 1)) if (x.addon) q[x.key] = x.addon.off;
  const ck = JSON.stringify([def.id, m, q]);
  const hit = cleanCache.get(ck);
  if (hit !== undefined) return hit;
  let ok = false;
  try {
    const d = builtFor(def, m, q);
    ok = !validate(d).some((x) => !NOTE_KEYS.has(x.key));
    if (ok && key === 'lid' && v !== 'none') {
      const tr = mainTray(d);
      // the word *closed* makes the lid the engine calls *fixed* (milestone 171); a plug or brim lid lifts off (173)
      const l = tr ? boxLid(d, tr) : null;
      // milestone 176: *pins*, a lid hinged on pins
      // milestone 184: *screwed*, a top on corner blocks (the engine's drop-in lid, resting on them)
      ok = !!l && (v === 'plug' || v === 'brim' ? l.kind === 'liftoff' && l.style === v : v === 'pins' ? l.kind === 'hinged' && !!l.pins : v === 'chest' ? l.kind === 'hinged' && !!l.chest : v === 'screwed' ? l.kind === 'liftoff' && l.style === 'dropin' && fittingsOf(d, 'block').length >= 4 : l.kind === (v === 'closed' ? 'fixed' : v));
    }
    // how a mailer's lid closes (after pacxio's mailers): only where that closure fits (it would fall back to the tuck);
    // the default, the roll-end cover, is every box's (`cleanAll` asks through the last word)
    if (ok && key === 'close' && v !== 'roll') {
      const tr = mainTray(d);
      const l = tr ? boxLid(d, tr) : null;
      const s = l?.kind === 'hinged' ? sealOf(d, l.lid) : null;
      ok = !!s && closureStyleOf(d, s, closureOf(d, s.lid)) === v;
    }
    // a carton's tear strip (after pacxio) only where its walls have room for it
    if (ok && key === 'tear' && v !== 'none') {
      const tr = mainTray(d);
      ok = !!tr && !!tearBand(d, d.trays[tr]);
    }
  } catch {
    ok = false;
  }
  if (cleanCache.size > 2000) cleanCache.delete(cleanCache.keys().next().value!);
  cleanCache.set(ck, ok);
  return ok;
}

/** The whole sentence as it stands, built and checked (no add-on turned off). */
export function cleanAll(def: TemplateDef, m: MaterialProfile, p: Params): boolean {
  const last = def.params[def.params.length - 1];
  return cleanWith(def, m, p, last.key, p[last.key] ?? last.default);
}

/** The clear inside along one direction for these words (a quick build of the box without its lid and spaces). */
function insideOf(def: TemplateDef, m: MaterialProfile, p: Params): { w: number; d: number; h: number; t: number; walls: { w: number; d: number } } | null {
  const d = builtFor(def, m, { ...p, spacesBy: 'none', window: 'none', finger: 'none' }, true);
  const tr = mainTray(d);
  if (!tr) return null;
  const s = boxSize(d, tr, 'inside')!, o = boxSize(d, tr, 'outside')!;
  return { ...s, t: m.thickness, walls: { w: o.w - s.w, d: o.d - s.d } };
}

/** How many equal spaces of at least `MIN_COMPARTMENT` fit across `L` with dividers `t` thick. */
export const mostSpaces = (L: number, t: number) => Math.max(1, Math.floor((L + t) / (MIN_COMPARTMENT + t) + 1e-9));
/** The count a wanted space size makes (SENTENCE_BUILDER_PLAN.md §3.5): n = max(1, floor((W + t) / (s + t))). */
export const spacesFor = (L: number, t: number, s: number) => Math.max(1, Math.floor((L + t) / (s + t) + 1e-9));
/** Each space's size for n spaces across L. */
export const spaceSize = (L: number, t: number, n: number) => (L - (n - 1) * t) / n;

const sizeLimit = (m: MaterialProfile): number => Math.min(m.sheetW, m.sheetH) - 10;

const SHAPES: Shape[] = ['rect', 'rounded', 'round', 'poly'];

/** Room for stacking feet (milestone 177): every wall at least as wide as both feet and a tongue between them take. */
export const stackRoom = (m: MaterialProfile, p: Params) => Math.min(Number(p.width), Number(p.depth)) >= stackLeast(m) && Number(p.height) >= 20;

/** The parameters a box and a tray share (keys shared across structures: SENTENCE_BUILDER_PLAN.md §3.2). */
function boxParams(o: { height: number; lid: boolean; addons: ('window' | 'finger' | 'handles')[] }): ParamDef[] {
  const def = () => (o.lid ? box : tray);
  const shapeOk = (v: string | number, p: Params, m: MaterialProfile) => {
    if (v === 'rect') return true;
    // a bent wall needs the box at least twice as wide as the tightest it bends round, and the engine to make it clean
    if (v !== 'poly' && Math.min(Number(p.width), Number(p.depth)) < 2 * roundedMin(m, Number(p.height) + 10) + 10) return false;
    return cleanWith(def(), m, p, 'shape', v);
  };
  const engine = (key: string) => (v: string | number, p: Params, m: MaterialProfile) => v === 'none' || cleanWith(def(), m, p, key, v);
  const out: ParamDef[] = [
    { key: 'width', label: 'sen.width', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 160, affects: ['base'] },
    { key: 'depth', label: 'sen.depth', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 110, affects: ['base'] },
    { key: 'height', label: 'sen.height', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: o.height, affects: ['walls'] },
    {
      key: 'sizeAs', label: 'sen.sizeAs', type: 'choice', default: 'inside',
      options: [{ value: 'inside', label: 'sen.sizeAs.inside' }, { value: 'outside', label: 'sen.sizeAs.outside' }, { value: 'crease', label: 'sen.sizeAs.crease' }],
      allowed: (v, p, m) => (v !== 'crease' || m.kind !== 'plywood') && cleanWith(def(), m, p, 'sizeAs', v),
      why: (v, _p, m) => (v === 'crease' && m.kind === 'plywood' ? 'sen.why.noCrease' : 'sen.why.engine'),
    },
    {
      key: 'shape', label: 'sen.shape', type: 'choice', default: 'rect',
      options: SHAPES.map((s) => ({ value: s, label: `sen.shape.${s}` as MsgKey })),
      allowed: shapeOk,
      why: (v, p, m) => (Math.min(Number(p.width), Number(p.depth)) < 2 * roundedMin(m, Number(p.height) + 10) + 10 ? 'sen.why.tooSmallToBend' : 'sen.why.engine'),
      affects: ['base', 'walls'],
    },
    { key: 'sides', label: 'sen.sides', type: 'int', min: 3, max: 12, default: 6, when: (p) => p.shape === 'poly' },
    // PLYWOOD_ENGINE_PLAN.md 4a: a rounded box's corner radius, or the least that bends clean
    {
      key: 'bendRadius', label: 'sen.radius', type: 'choice', default: 'auto',
      options: [{ value: 'auto', label: 'sen.radius.auto' }, ...RADII.map((v) => ({ value: v, label: `sen.radius.${v}` as MsgKey }))],
      when: (p) => p.shape === 'rounded',
      allowed: (v, p, m) => v === 'auto' || (Number(v) >= roundedMin(m, Number(p.height) + 10) && 2 * Number(v) + 10 <= Math.min(Number(p.width), Number(p.depth)) && cleanWith(def(), m, p, 'bendRadius', v)),
      why: (v, p, m) => (Number(v) < roundedMin(m, Number(p.height) + 10) ? 'sen.why.radiusTight' : 2 * Number(v) + 10 > Math.min(Number(p.width), Number(p.depth)) ? 'sen.why.radiusWide' : 'sen.why.engine'),
      affects: ['base', 'walls'],
    },
  ];
  if (o.lid)
    out.push({
      key: 'lid', label: 'sen.lid', type: 'choice', default: 'none', addon: { off: 'none' },
      // milestone 171 (UniversalBox's closed top): *closed*, a top fixed on with the walls' joint, on plywood
      // milestone 173 (UniversalBox's *flat* and *flatbrim*): a lid with a plug glued under it, or a brim of strips in slots
      // milestone 176 (UniversalBox's hinge edges, IntegratedHingeBox): *pins*, a lid hinged on knuckles and a pin, on plywood
      // milestone 184 (boxes.py's ElectronicsBox): *screwed*, a top screwed on corner blocks, on plywood
      // the owner, 6 December 2026 (boxes.py's IntegratedHingeBox, its ChestHinge): *chest*, a shallow box turning on
      // knuckles and discs at the side walls' back corners, on plywood
      // the owner, 20 December 2026: a closed box was hard to make (Workshop only, several steps): *closed* is second,
      // right after no lid, on every board (card and corrugated board fix the top on with a glue flap)
      options: (['none', 'closed', 'liftoff', 'pins', 'hinged', 'arched', 'plug', 'brim', 'chest', 'screwed'] as const).map((v) => ({ value: v, label: `sen.lid.${v}` as MsgKey })),
      allowed: (v, p, m) => {
        if (v === 'none') return true;
        if (v === 'screwed') return m.kind === 'plywood' && p.shape === 'rect' && blockRoom(m.thickness, insideWords(p, m)) && cleanWith(box, m, p, 'lid', v);
        if (v === 'pins') return m.kind === 'plywood' && p.shape === 'rect' && pinFits(m, p) && cleanWith(box, m, p, 'lid', v);
        if (v === 'chest') return m.kind === 'plywood' && p.shape === 'rect' && chestFits(m, p) && cleanWith(box, m, p, 'lid', v);
        if (v === 'closed') return p.shape !== 'round' && p.shape !== 'rounded' && cleanWith(box, m, p, 'lid', v);
        if (v === 'plug' || v === 'brim') return m.kind === 'plywood' && (p.shape === 'rect' || (v === 'plug' && p.shape === 'poly')) && cleanWith(box, m, p, 'lid', v);
        const d = builtFor(box, m, { ...p, lid: 'none' }, true);
        const tr = mainTray(d);
        return !!tr && !wordLidWhy(d, tr, v as LidChoice) && cleanWith(box, m, p, 'lid', v);
      },
      why: (v, p, m) => {
        if (v === 'closed') return p.shape === 'round' || p.shape === 'rounded' ? 'sen.why.closedShape' : 'sen.why.engine';
        if (v === 'screwed') return m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape !== 'rect' ? 'sen.why.lidShape' : !blockRoom(m.thickness, insideWords(p, m)) ? 'sen.why.blockRoom' : 'sen.why.engine';
        if (v === 'pins') return m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape !== 'rect' ? 'sen.why.pinShape' : !pinFits(m, p) ? 'sen.why.pinRoom' : 'sen.why.engine';
        if (v === 'chest') return m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape !== 'rect' ? 'sen.why.lidShape' : !chestFits(m, p) ? 'sen.why.chestRoom' : 'sen.why.engine';
        if (v === 'plug' || v === 'brim') return m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape === 'rect' || (v === 'plug' && p.shape === 'poly') ? 'sen.why.engine' : 'sen.why.lidShape';
        const d = builtFor(box, m, { ...p, lid: 'none' }, true);
        const tr = mainTray(d);
        return (tr ? wordLidWhy(d, tr, v as LidChoice) : 'lid.why.none') ?? 'sen.why.engine';
      },
      affects: ['lid'],
    });
  if (o.lid)
    // milestone 171 (TwoPiece): how deep a lid that lifts off reaches down the box; as deep as the box, a two-piece box
    out.push({
      key: 'rim', label: 'sen.rim', type: 'choice', default: 'none', addon: { off: 'none' },
      options: (['none', 'half', 'full'] as const).map((v) => ({ value: v, label: `sen.rim.${v}` as MsgKey })),
      // not over rolled side walls on card and corrugated: the cap is rolled too, as deep as the box (`rollCap`)
      when: (p, m) => p.lid === 'liftoff' && !(rollable(p, m) && p.double === 'sides'),
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && cleanWith(box, m, p, 'rim', v)),
      why: (_v, _p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : 'sen.why.engine'),
      affects: ['lid'],
    });
  if (o.lid)
    // milestone 173 (UniversalBox's lid handle): a board standing on a one-board lid that lifts off, with a hand hole
    out.push({
      key: 'lidHandle', label: 'sen.lidHandle', type: 'choice', default: 'none', addon: { off: 'none' },
      options: (['none', 'handle'] as const).map((v) => ({ value: v, label: `sen.lidHandle.${v}` as MsgKey })),
      when: (p) => p.lid === 'liftoff' || p.lid === 'plug' || p.lid === 'brim',
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && (p.lid !== 'liftoff' || (p.rim ?? 'none') === 'none') && cleanWith(box, m, p, 'lidHandle', v) && !!handleOf(builtFor(box, m, { ...p, lidHandle: v }))),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.lid === 'liftoff' && (p.rim ?? 'none') !== 'none' ? 'sen.why.handleCap' : 'sen.why.handleRoom'),
      affects: ['lid'],
    });
  if (o.lid)
    // milestone 176: the pin's diameter, for a lid on pin hinges (a dowel or a wire the student has)
    out.push({
      key: 'pin', label: 'sen.pin', type: 'choice', default: 'auto', addon: { off: 'auto' },
      options: (['auto', ...PIN_SIZES] as const).map((v) => ({ value: v, label: `sen.pin.${v}` as MsgKey })),
      when: (p) => p.lid === 'pins',
      allowed: (v, p, m) => v === 'auto' || (m.kind === 'plywood' && pinFits(m, { ...p, pin: v }) && cleanWith(box, m, p, 'pin', v)),
      why: (_v, _p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : 'sen.why.pinRoom'),
      affects: ['lid'],
    });
  if (o.lid)
    // PLYWOOD_ENGINE_PLAN.md G1: two lids on pins, one hinged at the back and one at the front, meeting over a divider
    out.push({
      key: 'lids', label: 'sen.lids', type: 'choice', default: 1, addon: { off: 1 },
      options: [1, 2].map((v) => ({ value: v, label: `sen.lids.${v}` as MsgKey })),
      when: (p) => p.lid === 'pins',
      allowed: (v, p, m) => Number(v) === 1 || (m.kind === 'plywood' && p.shape === 'rect' && cleanWith(box, m, p, 'lids', v) && pinLids(builtFor(box, m, { ...p, lids: v })).length === 2),
      why: (_v, _p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : 'sen.why.lidsTwo'),
      affects: ['lid', 'dividers'],
    });
  out.push(
    {
      key: 'spacesBy', label: 'sen.spacesBy', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.spacesBy.none' }, { value: 'count', label: 'sen.spacesBy.count', card: 'sen.spacesBy.countCard' }, { value: 'size', label: 'sen.spacesBy.size', card: 'sen.spacesBy.sizeCard' }],
      // equal steps give spaces of different sizes in a round or many-sided box: a count only
      allowed: (v, p, m) => (v !== 'size' || p.shape === 'rect' || p.shape === 'rounded') && engine('spacesBy')(v, p, m),
      why: (v, p) => (v === 'size' && p.shape !== 'rect' && p.shape !== 'rounded' ? 'sen.why.sizeOnRect' : 'sen.why.engine'),
      affects: ['dividers'],
    },
    { key: 'nx', label: 'sen.nx', type: 'int', min: 1, max: SPACES_MAX, default: 3, when: (p) => p.spacesBy === 'count', affects: ['dividers'] },
    { key: 'ny', label: 'sen.ny', type: 'int', min: 1, max: SPACES_MAX, default: 2, when: (p) => p.spacesBy === 'count', affects: ['dividers'] },
    { key: 'sx', label: 'sen.sx', type: 'number', unit: 'mm', min: MIN_COMPARTMENT, max: SIZE_MAX, default: 50, when: (p) => p.spacesBy === 'size', affects: ['dividers'] },
    { key: 'sy', label: 'sen.sy', type: 'number', unit: 'mm', min: MIN_COMPARTMENT, max: SIZE_MAX, default: 50, when: (p) => p.spacesBy === 'size', affects: ['dividers'] },
  );
  if (o.addons.includes('window'))
    out.push({
      key: 'window', label: 'sen.window', type: 'choice', default: 'none', addon: { off: 'none' },
      // G4: *pattern*, a field of small round holes on plywood, kept clear of the joints
      options: [{ value: 'none', label: 'sen.window.none' }, { value: 'circle', label: 'sen.window.circle' }, { value: 'rect', label: 'sen.window.rect' }, { value: 'pattern', label: 'sen.window.pattern' }],
      // on a flat front wall tall enough for one
      // (5b: on a round box of plywood, a circle or a rectangle cut in the bend, the slits kept clear of it)
      allowed: (v, p, m) =>
        v === 'none' ||
        (p.shape === 'round'
          ? m.kind === 'plywood' && v !== 'pattern' && Number(p.height) >= 30 && engine('window')(v, p, m) && bendWindowHolds(builtFor(def(), m, { ...p, window: v }))
          : (v !== 'pattern' || m.kind === 'plywood') && (p.shape === 'rect' || p.shape === 'poly') && Number(p.height) >= 30 && engine('window')(v, p, m)),
      why: (v, p, m) => (v === 'pattern' && m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape === 'round' && m.kind !== 'plywood' ? 'sen.why.plyOnly' : 'sen.why.window'),
      affects: ['walls'],
    });
  if (o.addons.includes('finger'))
    out.push({
      key: 'finger', label: 'sen.finger', type: 'choice', default: 'none', addon: { off: 'none' },
      // a scoop (after pacxio's counter display): a wide cut-out of the front's top, its sides at 45°, a straight box's
      options: [{ value: 'none', label: 'sen.finger.none' }, { value: 'notch', label: 'sen.finger.notch' }, { value: 'scoop', label: 'sen.finger.scoop' }],
      allowed: (v, p, m) =>
        v === 'none' ||
        ((p.shape === 'rect' || p.shape === 'poly') && Number(p.height) >= 25 && (v !== 'scoop' || (p.shape === 'rect' && !!frontScoop(Number(p.width), Number(p.height)))) && engine('finger')(v, p, m)),
      why: () => 'sen.why.window',
      affects: ['walls'],
    });
  if (o.addons.includes('handles'))
    out.push({
      key: 'handles', label: 'sen.handles', type: 'choice', default: 'none', addon: { off: 'none' },
      // milestone 171 (UniversalBox's handle edges): grips raised above the side walls, with a hand hole, on plywood with no lid
      options: [{ value: 'none', label: 'sen.handles.none' }, { value: 'slots', label: 'sen.handles.slots' }, { value: 'grips', label: 'sen.handles.grips' }],
      allowed: (v, p, m) =>
        v === 'none' ||
        (p.shape === 'rect' && Number(p.height) >= 25 && Number(p.depth) >= 60 && (v !== 'grips' || (m.kind === 'plywood' && (p.lid ?? 'none') === 'none')) && engine('handles')(v, p, m)),
      why: (v, p, m) => (v === 'grips' && m.kind !== 'plywood' ? 'sen.why.plyOnly' : v === 'grips' && (p.lid ?? 'none') !== 'none' ? 'sen.why.gripsLid' : 'sen.why.window'),
      affects: ['walls'],
    });
  if (o.lid)
    // milestone 173 (boxes.py's BasedBox): a base plate wider than the box all round, glued under its base
    out.push({
      key: 'overhang', label: 'sen.overhang', type: 'choice', default: 'none', addon: { off: 'none' },
      options: (['none', 'plate'] as const).map((v) => ({ value: v, label: `sen.overhang.${v}` as MsgKey })),
      // (4b: and under a rounded box, its corners round about the box's)
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && (p.shape === 'rect' || p.shape === 'poly' || p.shape === 'rounded') && cleanWith(box, m, p, 'overhang', v)),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape === 'rect' || p.shape === 'poly' || p.shape === 'rounded' ? 'sen.why.engine' : 'sen.why.lidShape'),
      affects: ['base'],
    });
  if (o.lid) {
    // PLYWOOD_ENGINE_PLAN.md G3 (the Gift box, the Keepsake): the base plate's corners square, rounded about the box's
    // corner or cut off; and a field engraved on the lid's top, to write a name or a message in
    out.push({
      key: 'plateCorner', label: 'sen.plateCorner', type: 'choice', default: 'square', addon: { off: 'square' },
      options: (['square', 'round', 'chamfer'] as const).map((v) => ({ value: v, label: `sen.plateCorner.${v}` as MsgKey })),
      // (a rounded box's plate is rounded already)
      when: (p) => p.overhang === 'plate' && p.shape !== 'rounded',
      allowed: (v, p, m) => v === 'square' || (m.kind === 'plywood' && p.overhang === 'plate' && cleanWith(box, m, p, 'plateCorner', v)),
      why: () => 'sen.why.engine',
      affects: ['base'],
    });
    out.push({
      key: 'lidField', label: 'sen.lidField', type: 'choice', default: 'none', addon: { off: 'none' },
      options: (['none', 'field'] as const).map((v) => ({ value: v, label: `sen.lidField.${v}` as MsgKey })),
      when: (p, m) => m.kind === 'plywood' && LID_FIELD_ON.has(String(p.lid ?? 'none')),
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && LID_FIELD_ON.has(String(p.lid ?? 'none')) && !!lidFieldOf(builtFor(box, m, { ...p, lidField: v }))),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : !LID_FIELD_ON.has(String(p.lid ?? 'none')) ? 'sen.why.lidField' : 'sen.why.engine'),
      affects: ['walls'],
    });
  }
  if (o.addons.includes('handles'))
    // milestone 177 (boxes.py's Crate, UniversalBox's stackable edges): feet under the walls and tongues on their tops,
    // so one box stacks on another like it; on plywood, a square box with no lid (a lid would rest on the tongues)
    out.push({
      key: 'stack', label: 'sen.stack', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.stack.none' }, { value: 'feet', label: 'sen.stack.feet' }],
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && p.shape === 'rect' && (p.lid ?? 'none') === 'none' && p.handles !== 'grips' && stackRoom(m, p) && engine('stack')(v, p, m)),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : (p.lid ?? 'none') !== 'none' ? 'sen.why.stackLid' : p.handles === 'grips' ? 'sen.why.stackGrips' : p.shape !== 'rect' ? 'sen.why.stackShape' : !stackRoom(m, p) ? 'sen.why.stackRoom' : 'sen.why.engine'),
      affects: ['walls'],
    });
  if (o.addons.includes('handles'))
    // PLYWOOD_ENGINE_PLAN.md G4: the stacking feet alone (milestone 177's, no tongues), raising the box off the table;
    // any lid, as nothing stacks on it; not with stacking edges (they have their feet), a base plate or grips
    out.push({
      key: 'boxFeet', label: 'sen.boxFeet', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.boxFeet.none' }, { value: 'corner', label: 'sen.boxFeet.corner' }],
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && p.shape === 'rect' && (p.stack ?? 'none') === 'none' && (p.overhang ?? 'none') === 'none' && p.handles !== 'grips' && (p.wallJoin ?? 'fingers') === 'fingers' && stackRoom(m, p) && engine('boxFeet')(v, p, m)),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.shape !== 'rect' ? 'sen.why.stackShape' : !stackRoom(m, p) ? 'sen.why.stackRoom' : (p.stack ?? 'none') !== 'none' || (p.overhang ?? 'none') !== 'none' || p.handles === 'grips' || (p.wallJoin ?? 'fingers') !== 'fingers' ? 'sen.why.boxFeetWith' : 'sen.why.engine'),
      affects: ['walls'],
    });
  if (o.lid)
    // milestone 184 (boxes.py's Rack19Box, Rack10Box, EuroRackSkiff): a front panel with a rack's ears on a box with a
    // top screwed on or fixed on, or Eurorack rails along an open box's front and back walls; plywood, a rectangle
    out.push({
      key: 'rack', label: 'sen.rack', type: 'choice', default: 'none', addon: { off: 'none' },
      options: (['none', '19', '10', 'euro'] as const).map((v) => ({ value: v, label: `sen.rack.${v}` as MsgKey })),
      allowed: (v, p, m) => v === 'none' || (rackWhy(v, p, m) === null && fittingsOf(builtFor(box, m, { ...p, rack: v }), v === 'euro' ? 'rail' : 'front').length > 0 && cleanWith(box, m, p, 'rack', v)),
      why: (v, p, m) => rackWhy(v, p, m) ?? 'sen.why.engine',
      affects: ['walls'],
    });
  // a many-sided box of boards: its angled corners kept within the outline, or rigid (fingers reach past them)
  out.push(cornersWord((v, p, m) => cleanWith(box, m, p, 'corners', v), (p, m) => p.shape === 'poly' && m.kind === 'plywood'));
  // PLYWOOD_ENGINE_PLAN.md 6b: the box and its integrated-hinge lid parted along a line falling to the front
  out.push({
    key: 'splitDrop', label: 'sen.splitDrop', type: 'choice', default: 0, addon: { off: 0 },
    options: [0, 10, 20, 30].map((v) => ({ value: v, label: `sen.splitDrop.${v}` as MsgKey })),
    when: (p, m) => m.kind === 'plywood' && p.lid === 'chest',
    allowed: (v, p, m) => Number(v) === 0 || (m.kind === 'plywood' && p.lid === 'chest' && cleanWith(def(), m, p, 'splitDrop', v) && splitHolds(builtFor(def(), m, { ...p, splitDrop: v }))),
    why: () => 'sen.why.splitDrop',
    affects: ['walls'],
  });
  // PLYWOOD_ENGINE_PLAN.md 6c: padlock hasps through the integrated-hinge lid's top
  out.push({
    key: 'chestHasp', label: 'sen.chestHasp', type: 'choice', default: 0, addon: { off: 0 },
    options: [0, 1, 2].map((v) => ({ value: v, label: `sen.chestHasp.${v}` as MsgKey })),
    when: (p, m) => m.kind === 'plywood' && p.lid === 'chest',
    allowed: (v, p, m) => Number(v) === 0 || (m.kind === 'plywood' && p.lid === 'chest' && haspFits(builtFor(def(), m, { ...p, chestHasp: 0 }), Number(v)) && cleanWith(def(), m, p, 'chestHasp', v)),
    why: () => 'sen.why.chestHasp',
    affects: ['walls'],
  });
  // PLYWOOD_ENGINE_PLAN.md 4c: a rim ring on a rounded box's walls, open on top (it keeps the bends round at the top)
  out.push({
    key: 'topRing', label: 'sen.topRing', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.topRing.none' }, { value: 'ring', label: 'sen.topRing.ring' }],
    when: (p, m) => m.kind === 'plywood' && p.shape === 'rounded',
    allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && p.shape === 'rounded' && (p.lid ?? 'none') === 'none' && cleanWith(def(), m, p, 'topRing', v)),
    why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : (p.lid ?? 'none') !== 'none' ? 'sen.why.topRingLid' : 'sen.why.engine'),
    affects: ['walls'],
  });
  // PLYWOOD_ENGINE_PLAN.md 4d(ii): the strip keyed shut at its closing corner (as before) or in the middle of the
  // straight wall after it, that corner bent round in one piece too; refused where the strip is keyed there anyway
  out.push({
    key: 'seamRun', label: 'sen.seamRun', type: 'choice', default: 'corner', addon: { off: 'corner' },
    options: [{ value: 'corner', label: 'sen.seamRun.corner' }, { value: 'flat', label: 'sen.seamRun.flat' }],
    when: (p, m) => m.kind === 'plywood' && p.shape === 'rounded',
    allowed: (v, p, m) => v === 'corner' || (m.kind === 'plywood' && p.shape === 'rounded' && cleanWith(def(), m, p, 'seamRun', v) && seamRunHolds(builtFor(def(), m, { ...p, seamRun: v }))),
    why: (_v, _p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : 'sen.why.seamRunLong'),
    affects: ['walls'],
  });
  // PLYWOOD_ENGINE_PLAN.md T: tabs of the base through the middle of each bend (a rounded or round box of plywood)
  out.push(bendTabsWord(def, (p, m) => m.kind === 'plywood' && (p.shape === 'rounded' || p.shape === 'round')));
  // PLYWOOD_ENGINE_PLAN.md G2: slotted corners, the walls running past each other and crossing in half-laps (the
  // slotted box's corner, keeping the box's lid, window, handles and spaces); not with a lid that sits over or round
  // the walls' ends, stacking tongues, or grips cut in the walls' corners
  out.push({
    key: 'wallJoin', label: 'sen.wallJoin', type: 'choice', default: 'fingers', addon: { off: 'fingers' },
    options: [{ value: 'fingers', label: 'sen.wallJoin.fingers' }, { value: 'slotted', label: 'sen.wallJoin.slotted' }],
    when: (p, m) => m.kind === 'plywood' && p.shape === 'rect',
    allowed: (v, p, m) => v === 'fingers' || (slotJoinWhy(p, m) === null && cleanWith(def(), m, p, 'wallJoin', v)),
    why: (_v, p, m) => slotJoinWhy(p, m) ?? 'sen.why.engine',
    affects: ['walls'],
  });
  // after pacxio's tray_lock (PACXIO_PORT_PLAN.md §3.3.3): on card, corner flaps that lock with arrow tongues through
  // slots in the walls beside them, no glue; a box of straight walls only (a round one's corners are bands)
  out.push({
    key: 'cornerLock', label: 'sen.cornerLock', type: 'choice', default: 'glue', addon: { off: 'glue' },
    options: [{ value: 'glue', label: 'sen.cornerLock.glue' }, { value: 'lock', label: 'sen.cornerLock.lock' }],
    when: (p, m) => m.kind === 'card' && p.shape !== 'round' && (p.double ?? 'none') === 'none',
    allowed: (v, p, m) => v === 'glue' || (m.kind === 'card' && p.shape !== 'round' && cleanWith(def(), m, p, 'cornerLock', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  // after pacxio's fefco_0427 (PACXIO_PORT_PLAN.md §3.3.4): the side walls folded over at the top, their inner layer
  // locked into the base with lugs, the front's and the back's ears held between the layers: no glue (card and
  // corrugated, a box of four straight walls; the locking corners give way to it)
  out.push({
    key: 'double', label: 'sen.double', type: 'choice', default: 'none', addon: { off: 'none' },
    // (the owner's list, L9: the front and back rolled instead, FEFCO 0423; or all four walls, after 0425; an open tray only)
    options: (['none', 'sides', 'ends', 'all'] as const).map((v) => ({ value: v, label: `sen.double.${v}` as MsgKey })),
    when: (p, m) => rollable(p, m),
    allowed: (v, p, m) => v === 'none' || (rollable(p, m) && (v === 'sides' || (p.lid ?? 'none') === 'none') && cleanWith(def(), m, p, 'double', v)),
    why: () => 'sen.why.engine',
    affects: ['walls', 'lid'],
  });
  // FEFCO 0425 (the owner's list, L9; after pacxio's `inner_ears`): on a tray rolled on all four walls, the front's and
  // back's liners with ears too, folded into the side walls' pockets
  const allRolled = (p: Params, m: MaterialProfile) => rollable(p, m) && p.double === 'all' && (p.lid ?? 'none') === 'none';
  out.push({
    key: 'innerEars', label: 'sen.innerEars', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.innerEars.none' }, { value: 'ears', label: 'sen.innerEars.ears' }],
    when: allRolled,
    allowed: (v, p, m) => v === 'none' || (allRolled(p, m) && cleanWith(def(), m, p, 'innerEars', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  // after pacxio's counter_display (PACXIO_PORT_PLAN.md §3.7): the back carried up past the box into a header card,
  // folded over at its top and down its inner face to the base, locked there with tabs; over rolled side walls, no lid
  const headed = (p: Params, m: MaterialProfile) => rollable(p, m) && p.double === 'sides' && (p.lid ?? 'none') === 'none';
  out.push({
    key: 'header', label: 'sen.header', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.header.none' }, { value: 'card', label: 'sen.header.card' }],
    when: headed,
    allowed: (v, p, m) => v === 'none' || (headed(p, m) && cleanWith(def(), m, p, 'header', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  out.push({ key: 'headerH', label: 'sen.headerH', type: 'number', unit: 'mm', min: HEADER.min, max: 300, default: 80, when: (p, m) => headed(p, m) && p.header === 'card' });
  // display trays (STANDARD_LIBRARY_PLAN.md L9, after pacxio's extend_display and _front_double; FEFCO 0802, 0803, 0817,
  // 0826): a low front with the side walls sloping down to it, which walls carry the glued corner flaps, and a back
  // rolled into two layers; on an open box of four straight walls, single side walls, glued corners
  const shown = (p: Params, m: MaterialProfile) => rollable(p, m) && (p.lid ?? 'none') === 'none' && (p.double ?? 'none') === 'none' && p.cornerLock !== 'lock';
  const display = (key: string, off: string, values: string[]): ParamDef => ({
    key, label: `sen.${key}` as MsgKey, type: 'choice', default: off, addon: { off },
    options: values.map((v) => ({ value: v, label: `sen.${key}.${v}` as MsgKey })),
    when: shown,
    allowed: (v, p, m) => v === off || (shown(p, m) && cleanWith(def(), m, p, key, v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  out.push(display('display', 'none', ['none', 'low']));
  // which walls carry the corner flaps: an open tray's, or (FEFCO 0307) a lift-off lid's and its box's alike
  const cornered = (p: Params, m: MaterialProfile) => shown(p, m) || (rollable(p, m) && p.lid === 'liftoff' && (p.rim ?? 'none') === 'none' && (p.double ?? 'none') === 'none' && p.cornerLock !== 'lock');
  out.push({ ...display('flapsOn', 'auto', ['auto', 'long', 'end']), when: cornered, allowed: (v, p, m) => v === 'auto' || (cornered(p, m) && cleanWith(def(), m, p, 'flapsOn', v)) });
  // and glued outside the other walls (the owner's list, after pacxio's `corner_side: out`; FEFCO 0873, 0307), once it
  // is said which walls carry them
  const sided = (p: Params, m: MaterialProfile) => cornered(p, m) && (p.flapsOn === 'long' || p.flapsOn === 'end');
  out.push({ ...display('flapSide', 'in', ['in', 'out']), when: sided, allowed: (v, p, m) => v === 'in' || (sided(p, m) && cleanWith(def(), m, p, 'flapSide', v)) });
  out.push(display('backWall', 'single', ['single', 'double']));
  // top flaps (the owner's list, L9; FEFCO 0416, 0403): two half-width lid flaps on the long walls' tops, meeting in the
  // middle, dust ears at their ends folding down inside the end walls; an open box of four straight walls, front full height
  const flapped = (p: Params, m: MaterialProfile) => rollable(p, m) && (p.lid ?? 'none') === 'none' && (p.display ?? 'none') === 'none' && (p.header ?? 'none') === 'none';
  // the top flaps hinge on the long walls' tops, so not where a finger cut takes the front's top away
  const lidded = (p: Params, m: MaterialProfile) => flapped(p, m) && (p.finger ?? 'none') === 'none';
  // open corners (FEFCO 0403): the walls only stand edge to edge, no corner flaps, held by the rolls and the top flaps
  out.push({
    key: 'cornerJoin', label: 'sen.cornerJoin', type: 'choice', default: 'joined', addon: { off: 'joined' },
    options: [{ value: 'joined', label: 'sen.cornerJoin.joined' }, { value: 'open', label: 'sen.cornerJoin.open' }],
    when: (p, m) => flapped(p, m) && p.cornerLock !== 'lock',
    allowed: (v, p, m) => v === 'joined' || (flapped(p, m) && p.cornerLock !== 'lock' && cleanWith(def(), m, p, 'cornerJoin', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  // a fruit tray's stacking tabs (FEFCO 0435, 0436): one in the middle of each end wall's top, a hole in the base under it
  out.push({
    key: 'stackTab', label: 'sen.stackTab', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.stackTab.none' }, { value: 'center', label: 'sen.stackTab.center' }],
    when: flapped,
    allowed: (v, p, m) => v === 'none' || (flapped(p, m) && cleanWith(def(), m, p, 'stackTab', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  out.push({
    key: 'topFlaps', label: 'sen.topFlaps', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.topFlaps.none' }, { value: 'half', label: 'sen.topFlaps.half' }, { value: 'narrow', label: 'sen.topFlaps.narrow' }],
    when: lidded,
    allowed: (v, p, m) => v === 'none' || (lidded(p, m) && cleanWith(def(), m, p, 'topFlaps', v)),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  });
  // after pacxio's mailers (PACXIO_PORT_PLAN.md §3.3.4): how a hinged lid over rolled side walls closes, the roll-end
  // cover's tuck with locking ears (fefco_0427), an inner tuck (mailer_tuck), two lock tabs through the front
  // (mailer_front_lock) or a tear strip and a sticky seal (mailer_tear_seal)
  if (o.lid)
    out.push({
      key: 'close', label: 'sen.close', type: 'choice', default: 'roll', addon: { off: 'roll' },
      options: (['roll', 'tuck', 'lock', 'tear'] as const).map((v) => ({ value: v, label: `sen.close.${v}` as MsgKey })),
      when: (p, m) => rollable(p, m) && p.double === 'sides' && p.lid === 'hinged',
      allowed: (v, p, m) => v === 'roll' || (rollable(p, m) && p.double === 'sides' && p.lid === 'hinged' && cleanWith(def(), m, p, 'close', v)),
      why: (v) => (v === 'lock' || v === 'tear' ? 'sen.why.close' : 'sen.why.engine'),
      affects: ['lid'],
    });
  return out;
}

/** Each number's range: the sizes as big as one sheet takes, the counts while every space is at least the smallest compartment. */
/** Where the largest-size search starts: sizes a box is known to cut clean at (the minimums before 20 November). */
const SEARCH_FROM = { width: 20, depth: 20, height: 10 } as const;

function boxLimits(def: TemplateDef) {
  return (m: MaterialProfile, p: Params): Record<string, Limit> => {
    const big = sizeLimit(m);
    const ins = insideOf(def, m, p);
    const as = (p.sizeAs as SizeAs) ?? 'inside';
    // an outside of one sheet, stated in the box's intent
    const k = as === 'inside' ? 1 : as === 'crease' ? 0.5 : 0;
    // the largest size that still cuts clean with the words before it (square corners, no add-ons), found
    // by bisection over builds (SENTENCE_BUILDER_PLAN.md §3.3); worked out only for the number asked about
    const sheetMax = (key: 'width' | 'depth' | 'height', hi: number): Limit => {
      // the search starts where a box is known to cut clean (sizes go down to SIZE_MIN, but a 5 mm box may not, and
      // a search from a size that fails gave that size as the largest: everything was squeezed to it)
      const lo = Math.max(SEARCH_FROM[key], Number(def.params.find((x) => x.key === key)!.type === 'choice' ? 0 : (def.params.find((x) => x.key === key) as { min: number }).min));
      const base: Params = { ...p, shape: 'rect' };
      const ck = JSON.stringify([def.id, m, { ...base, [key]: null }, key]);
      return sheetLimit(ck, lo, hi, (x) => cleanWith(def, m, { ...base, [key]: x }, key, x), lo, 'sen.why.sheet');
    };
    const out: Record<string, Limit> = {};
    Object.defineProperty(out, 'width', { enumerable: true, get: () => sheetMax('width', Math.floor(big - k * (ins?.walls.w ?? 0))) });
    Object.defineProperty(out, 'depth', { enumerable: true, get: () => sheetMax('depth', Math.floor(big - k * (ins?.walls.d ?? 0))) });
    Object.defineProperty(out, 'height', { enumerable: true, get: () => sheetMax('height', Math.floor(Math.min(300, big / 2))) });
    // a header card (pacxio's counter display): at most three times the box's depth, and no taller than its back, folded
    // over down to the base, fits on a sheet
    if (p.header === 'card')
      Object.defineProperty(out, 'headerH', {
        enumerable: true,
        get: (): Limit => {
          const most = Math.floor(HEADER.perDepth * (ins?.d ?? Number(p.depth)));
          const ck = JSON.stringify([def.id, m, { ...p, headerH: null }, 'headerH']);
          const ok = (x: number) => cleanWith(def, m, { ...p, headerH: x }, 'headerH', x);
          // the largest only when it is asked for (as `sheetLimit`); a height that holds is under it
          let r: Limit | undefined;
          const at = (): Limit => {
            if (r) return r;
            const v = largestOk(ck, HEADER.min, most, ok, 9, 0.5);
            return (r = v < most - 0.5 ? { max: Math.max(HEADER.min, v), why: 'sen.why.sheet' } : { max: most, why: 'sen.why.headerTall' });
          };
          return { get max() { return at().max; }, get why() { return at().why; }, holds: (x) => x <= most + 1e-9 && ok(x) };
        },
      });
    if (ins) {
      out.nx = { max: mostSpaces(ins.w, ins.t), why: 'sen.why.spaceSmall' };
      out.ny = { max: mostSpaces(ins.d, ins.t), why: 'sen.why.spaceSmall' };
      out.sx = { max: Math.floor(ins.w * 10) / 10, why: 'sen.why.inside' };
      out.sy = { max: Math.floor(ins.d * 10) / 10, why: 'sen.why.inside' };
    }
    return out;
  };
}

/** The warnings that say a bent wall does not bend there (too tight, no room, too short). */
const BEND_KEYS = new Set(['val.bendTight', 'val.bendRoom', 'val.bendShort']);
const autoRadii = new Map<string, number>();

/**
 * A rounded box's corner radius (PLYWOOD_ENGINE_PLAN.md 4a): the one asked (never under the least the board bends
 * round), or *auto*: the least, as before, unless a box built at it has a bend that does not bend; then the next
 * radius up (a fifth more each time) that builds every bend clean, while the box is wide enough for it. A box clean at
 * the least is built exactly as before; one refused at every radius stays as it was.
 */
export function roundedRadius(def: TemplateDef, m: MaterialProfile, p: Params, W: number, D: number, H: number): number {
  const least = roundedMin(m, H + 10);
  if (p.bendRadius !== undefined && p.bendRadius !== 'auto') return Math.max(Number(p.bendRadius), least);
  const key = JSON.stringify([def.id, m, { ...p, bendRadius: 'auto' }]);
  const hit = autoRadii.get(key);
  if (hit !== undefined) return hit;
  const bends = (r: number) => !validate(builtFor(def, m, { ...p, bendRadius: r })).some((i) => BEND_KEYS.has(i.key));
  let out = least;
  if (!bends(least))
    for (let r = Math.round(least * 1.2 * 2) / 2; 2 * r + 10 <= Math.min(W, D); r = Math.round(r * 1.2 * 2) / 2)
      if (bends(r)) {
        out = r;
        break;
      }
  autoRadii.set(key, out);
  return out;
}

/** The radii a rounded box offers (4a), mm, beside *auto*. */
const RADII = [10, 15, 20, 25, 30, 40, 50];

/** The footprint on the floor for these words, centred on the origin. */
function footprint(p: Params, W: number, D: number, H: number, r = 0): Footprint {
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  switch (p.shape) {
    case 'rounded':
      // the walls end up taller than stated inside: bend for a little more
      return { kind: 'rounded', x0, z0, x1, z1, r, height: H + 10 };
    case 'round':
      return { kind: 'round', x0, z0, x1, z1, height: H + 10 };
    case 'poly':
      return { kind: 'regular', x0, z0, x1, z1, sides: Math.round(Number(p.sides) || 6) };
    default:
      return { kind: 'rect', x0, z0, x1, z1 };
  }
}

/** The number of equal spaces each way these words ask for, in a box of this inside. */
export function spaceCounts(p: Params, inside: { w: number; d: number }, t: number): { nx: number; ny: number } {
  if (p.spacesBy === 'count') return { nx: Math.max(1, Math.round(Number(p.nx))), ny: Math.max(1, Math.round(Number(p.ny))) };
  if (p.spacesBy === 'size') return { nx: spacesFor(inside.w, t, Number(p.sx)), ny: spacesFor(inside.d, t, Number(p.sy)) };
  return { nx: 1, ny: 1 };
}

/** Dividers at equal steps across a box's clear inside (base coordinates). */
export function addSpaces(d: Design, trayId: string, p: Params) {
  const tray = d.trays[trayId];
  const base = d.panels[tray.baseId];
  const t = tOf(d, tray.baseId);
  const inside = boxSize(d, trayId, 'inside')!, out = boxSize(d, trayId, 'outside')!;
  const x0 = (out.w - inside.w) / 2, y0 = (out.d - inside.d) / 2;
  const { nx, ny } = spaceCounts(p, inside, t);
  const step = (L: number, n: number, k: number) => k * spaceSize(L, t, n) + (k - 1) * t + t / 2;
  // across first (dividers from front to back), then the ones from side to side between them
  for (let k = 1; k < nx; k++) {
    const x = x0 + step(inside.w, nx, k);
    dividerLine(d, base.id, { x, y: y0 + 1 }, { x, y: y0 + inside.d - 1 });
  }
  for (let k = 1; k < ny; k++) {
    const y = y0 + step(inside.d, ny, k);
    dividerLine(d, base.id, { x: x0 + 1, y }, { x: x0 + inside.w - 1, y });
  }
}

function generateBox(d: Design, p: Params, kindLid: boolean, role: (name: string, id: string) => void) {
  const as = (p.sizeAs as SizeAs) ?? 'inside';
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  const rr = p.shape === 'rounded' ? roundedRadius(defOf(kindLid), d.material, p, W, D, H) : 0;
  const r = boxRecipe(d, footprint(p, W, D, H, rr), H, 'open');
  if (!r) return;
  const tray = mainTray(d)!;
  // G2: slotted corners on a box of plywood (after its size is set, below)
  const slotted = p.wallJoin === 'slotted' && d.material.kind === 'plywood' && p.shape === 'rect';
  // rigid corners on a many-sided box of boards (exploratory test report, the coffin box)
  if (p.corners === 'rigid' && p.shape === 'poly') d.trays[tray].outsideCorners = 'reach';
  if (as !== 'outside') d.sizeAs = as;
  // the base and walls at the sizes as stated (a round box's base never smaller than its walls bend round)
  if (p.shape === 'rect' || p.shape === 'poly') setBoxSize(d, tray, { w: W, d: D, h: H }, as);
  else setBoxSize(d, tray, { h: H }, as);
  if (slotted) slotWallCorners(d, tray);
  // T: the base's tabs through the bends
  if (p.shape === 'rounded' || p.shape === 'round') setBendTabs(d, tray, p);
  // 4d(ii): the strip keyed in the middle of a straight wall
  if (p.seamRun === 'flat' && p.shape === 'rounded' && d.material.kind === 'plywood' && d.trays[tray]) {
    d.trays[tray].seamRun = 'flat';
    solve(d);
  }
  // rolled side walls (after pacxio's fefco_0427): the box's own
  if (p.double === 'sides' && rollable(p, d.material)) setRollEnds(d, tray);
  // or its front and back (FEFCO 0423), or all four walls: the sides rolled, then the front and back folded over too
  // (their liners stop clear of the sides' liners), an open tray only
  if ((p.double === 'ends' || p.double === 'all') && rollable(p, d.material) && (p.lid ?? 'none') === 'none') {
    setRollEnds(d, tray, p.double === 'ends');
    if (p.double === 'all') rollFrontBack(d, tray);
    if (p.double === 'all' && p.innerEars === 'ears') setInnerEars(d, tray);
  }
  // a rolled wall's pocket and liner come off the inside (7 December 2026): the stated sizes set again, so the inside
  // asked for is between the liners, before the spaces are laid out in it
  if ((p.shape === 'rect' || p.shape === 'poly') && as !== 'outside' && trayRing(d, d.trays[tray]).some((r) => linedDepth(d, d.panels[r.wall]) > 0)) setBoxSize(d, tray, { w: W, d: D }, as);
  if (p.spacesBy && p.spacesBy !== 'none') addSpaces(d, tray, p);
  const front = frontWall(d, tray);
  const fw = front ? d.panels[front] : null;
  if (p.shape === 'round' && d.material.kind === 'plywood' && (p.window === 'circle' || p.window === 'rect') && d.trays[tray]) {
    // 5b: in the bend where the box faces front, its lower middle as on a flat wall
    const H = d.trays[tray] && Math.max(...trayRing(d, d.trays[tray]).map((r) => d.panels[r.wall]?.h ?? 0));
    const s = H * 0.35;
    d.trays[tray].bendWindow = { shape: p.window, w: s, h: s, y: H * 0.45 };
    solve(d);
  } else if (fw && p.window === 'pattern') {
    if (d.material.kind === 'plywood') addHolePattern(d, fw.id);
  } else if (fw && p.window && p.window !== 'none') {
    // in the wall's lower middle, clear of a finger notch at its top
    const s = Math.min(fw.w * 0.4, fw.h * 0.35);
    holeRecipe(d, fw.id, p.window === 'circle' ? 'circle' : 'rect', fw.w / 2, fw.h * 0.42, s, s);
  }
  if (fw && p.finger === 'notch') holeRecipe(d, fw.id, 'circle', fw.w / 2, fw.h, 20, 20);
  // pacxio's counter display's scoop: a trapezoid cut down from the front's top edge (reaching past it, so it is a notch)
  const scoop = fw && p.finger === 'scoop' ? frontScoop(fw.w, fw.h) : null;
  if (fw && scoop) {
    const cx = fw.w / 2, h = fw.h, b = scoop.bottom / 2, dp = scoop.depth, e = 1;
    addPolygonShape(d, fw.id, [{ x: cx - b - dp - e, y: h + e }, { x: cx - b, y: h - dp }, { x: cx + b, y: h - dp }, { x: cx + b + dp + e, y: h + e }], 'cut');
  }
  if (p.handles === 'grips') addGrips(d, tray);
  if (p.handles === 'slots') {
    const t = d.trays[tray];
    for (const e of ['e1', 'e3']) {
      const w = trayRing(d, t).find((x) => x.edge === e)?.wall;
      const P = w && d.panels[w];
      if (P) holeRecipe(d, P.id, 'roundrect', P.w / 2, P.h - 12, Math.min(40, P.w * 0.4), 10);
    }
  }
  // milestone 177: stacking feet and tongues on every wall
  if (p.stack === 'feet') addStack(d, trayRing(d, d.trays[tray]).map((r) => r.wall));
  // G4: corner feet alone
  else if (p.boxFeet === 'corner' && d.material.kind === 'plywood') addStack(d, trayRing(d, d.trays[tray]).map((r) => r.wall), undefined, undefined, false);
  // (plywood: the walls' own joint; card and corrugated board: the design card's top fixed on, a glue flap)
  if (kindLid && p.lid === 'closed') void (d.material.kind === 'plywood' ? addClosedTop(d, tray) : setBoxLid(d, tray, 'fixed'));
  // milestone 184: a top screwed on corner blocks; the dividers stop under the blocks
  else if (kindLid && p.lid === 'screwed') {
    addScrewTop(d, tray);
    lowerUnder(d, tray, (tOf(d, d.trays[tray].baseId) < 5 - 1e-9 ? 3 : 2) * tOf(d, d.trays[tray].baseId));
  }
  // milestone 176: a lid hinged on pins
  else if (kindLid && p.lid === 'pins' && Number(p.lids) === 2) addTwoPinLids(d, tray, pinOf(p, d.material));
  else if (kindLid && p.lid === 'pins') addPinLid(d, tray, { pin: pinOf(p, d.material) });
  // a lid on an integrated hinge (boxes.py's IntegratedHingeBox)
  else if (kindLid && p.lid === 'chest') {
    const lt = addChestLid(d, tray);
    // 6b: parted along a line falling to the front
    if (lt && Number(p.splitDrop) > 0 && d.trays[lt]?.chest) {
      d.trays[lt].chest!.split = Number(p.splitDrop);
      solve(d);
    }
    // 6c: padlock hasps through its top
    if (lt && Number(p.chestHasp) > 0) addChestHasps(d, lt, Number(p.chestHasp));
  }
  else if (kindLid && (p.lid === 'plug' || p.lid === 'brim')) {
    // milestone 173: a plug or a brim under the lid's top reaches into the box: the dividers stop under it
    setBoxLid(d, tray, 'liftoff', p.lid);
    lowerUnderLid(d, tray);
  } else if (kindLid && p.lid && p.lid !== 'none') {
    // milestone 171: a rim asks for a cap (a shallow tray over the box) as deep as it says
    const rim = p.lid === 'liftoff' && (p.rim === 'half' || p.rim === 'full') ? (p.rim as CapRim) : null;
    // (the word *hinged* is a living hinge on plywood: pins and the integrated hinge are words of their own; the Lid
    // section's *Hinged* puts a flat lid on pins, 11 December 2026)
    setBoxLid(d, tray, p.lid as LidChoice, rim ? 'cap' : undefined, p.lid === 'hinged' && d.material.kind === 'plywood' ? 'living' : undefined);
    if (rim) {
      setCapRim(d, tray, typeof p.capRimMm === 'number' && p.capRimMm > 0 ? p.capRimMm : rim);
      solve(d);
    }
  }
  // milestone 173: a handle on a one-board lid that lifts off; a base plate under the box
  if (kindLid && p.lidHandle === 'handle') {
    const l = boxLid(d, tray);
    if (l.kind === 'liftoff' && l.style !== 'cap' && l.style !== 'dropin') addLidHandle(d, l.top);
  }
  // (slotted corners: the plate reaches past the walls' ends by the same overhang, so they stand on it; the owner,
  // 12 December 2026, the Keepsake)
  if (kindLid && p.overhang === 'plate') {
    const tb = tOf(d, d.trays[tray].baseId);
    addBasePlate(d, tray, overhangOf(tb) + (slotted ? slotCornerReach(d.material.thickness) + d.material.thickness : 0), (p.plateCorner ?? 'square') as PlateCorner);
  }
  // 4c: a rim ring on a bent-wall box's walls (no lid)
  if (p.topRing === 'ring' && p.shape === 'rounded' && d.material.kind === 'plywood' && (p.lid ?? 'none') === 'none') addTopRing(d, tray);
  if (kindLid && p.lidField === 'field') addLidField(d, tray);
  // milestone 184: a rack's front panel, or Eurorack rails (the dividers stop under the rails)
  if (kindLid && (p.rack === '19' || p.rack === '10')) addRackFront(d, tray, p.rack);
  if (kindLid && p.rack === 'euro') {
    lowerUnder(d, tray, 2 * tOf(d, d.trays[tray].baseId));
    addEuroRails(d, tray);
  }
  // locking corners (after pacxio's tray_lock): every tray's, the box's and its lid's, where the material takes them
  if (p.cornerLock === 'lock' && d.material.kind === 'card' && p.shape !== 'round' && (p.double ?? 'none') === 'none') for (const t of Object.keys(d.trays)) setTrayKinds(d, t, { cornerKind: 'lock' });
  // and its back carried up into a header card (after pacxio's counter display)
  if (p.header === 'card' && p.double === 'sides' && rollable(p, d.material) && (p.lid ?? 'none') === 'none') setHeaderCard(d, tray, Number(p.headerH));
  // a display tray's walls (after pacxio's extend_display): the low front first (it joins the corners again), then which
  // walls carry the corner flaps, then the back rolled double
  if (rollable(p, d.material) && (p.lid ?? 'none') === 'none' && (p.double ?? 'none') === 'none' && p.cornerLock !== 'lock') {
    if (p.display === 'low') setLowFront(d, tray, typeof p.frontRatio === 'number' ? p.frontRatio : LOW_FRONT);
    if (p.flapsOn === 'long' || p.flapsOn === 'end') setFlapsOn(d, tray, p.flapsOn, p.flapSide === 'out');
    if (p.backWall === 'double') setDoubleBack(d, tray);
  }
  // a lift-off lid's corners and its box's (FEFCO 0307): the box's first, so the lid stands out past its flaps
  if (rollable(p, d.material) && p.lid === 'liftoff' && (p.rim ?? 'none') === 'none' && (p.double ?? 'none') === 'none' && p.cornerLock !== 'lock' && (p.flapsOn === 'long' || p.flapsOn === 'end')) {
    const lidTray = Object.keys(d.trays).find((t) => t !== tray);
    setFlapsOn(d, tray, p.flapsOn, p.flapSide === 'out');
    if (lidTray) setFlapsOn(d, lidTray, p.flapsOn, p.flapSide === 'out');
  }
  // and top flaps over it (FEFCO 0416, 0403), last: they hinge on the long walls as the corners and rolls left them
  if (p.cornerJoin === 'open' && rollable(p, d.material) && (p.lid ?? 'none') === 'none' && (p.display ?? 'none') === 'none' && (p.header ?? 'none') === 'none' && p.cornerLock !== 'lock') setTrayKinds(d, tray, { cornerKind: 'butt' });
  if (p.stackTab === 'center' && rollable(p, d.material) && (p.lid ?? 'none') === 'none' && (p.display ?? 'none') === 'none' && (p.header ?? 'none') === 'none') setStackTabs(d, tray);
  if ((p.topFlaps === 'half' || p.topFlaps === 'narrow') && (p.finger ?? 'none') === 'none' && rollable(p, d.material) && (p.lid ?? 'none') === 'none' && (p.display ?? 'none') === 'none' && (p.header ?? 'none') === 'none') setTopFlaps(d, tray, p.topFlaps);
  // and a cap's (after pacxio's tray_lid, FEFCO 0330: base and lid both 0422 trays): as deep as the box, grown for its
  // liners and pacxio's fit, a thumb notch at the middle of its front's and back's free edges
  if (kindLid && p.double === 'sides' && rollable(p, d.material)) rollCap(d, tray, typeof p.capRimMm === 'number' ? p.capRimMm : undefined);
  // and how its hinged lid closes over them (after pacxio's mailers); the roll-end cover's tuck is the default there
  if (kindLid && p.lid === 'hinged' && p.double === 'sides' && rollable(p, d.material) && p.close && p.close !== 'roll') {
    const l = boxLid(d, tray);
    if (l.kind === 'hinged') setClosure(d, l.lid, { style: p.close as ClosureStyle });
  }
  // a lid's ears held in the rolls deepen their pockets: the stated inside set once more where it moved
  if ((p.shape === 'rect' || p.shape === 'poly') && as !== 'outside') {
    const now = boxSize(d, tray, as);
    if (now && (Math.abs(now.w - W) > 0.05 || Math.abs(now.d - D) > 0.05)) setBoxSize(d, tray, { w: W, d: D }, as);
  }
  nameRoles(d, role);
}

/**
 * A box's cap made pacxio's `tray_lid` lid: as deep as the box (it reaches the table, pacxio's default), its side walls
 * rolled (`setRollEnds`), its single walls notched for a thumb. A box too low for the cap's ears keeps a shallow cap.
 */
function rollCap(d: Design, tray: string, capRimMm?: number) {
  const l = boxLid(d, tray);
  const cap = l.kind === 'liftoff' && l.style === 'cap' ? lidOn(d, tray) : undefined;
  if (!cap) return;
  // the cap's walls as high as the box's (its height less its top), at least pacxio's least wall height (or custom capRimMm)
  const t = tOf(d, cap.baseId);
  if (d.trays[tray].height < rollMinWall(t)) return;
  const targetRim = typeof capRimMm === 'number' && capRimMm > 0 ? Math.max(rollMinWall(t), Math.min(d.trays[tray].height, capRimMm)) : 'full';
  setCapRim(d, tray, targetRim);
  if (!setRollEnds(d, cap.id)) return;
  solve(d);
  for (const r of trayRing(d, cap)) {
    if (r.edge !== 'e0' && r.edge !== 'e2') continue;
    const P = d.panels[r.wall], k = trayLidNotch(cap.height, t, P.w);
    if (k) holeRecipe(d, P.id, 'circle', P.w / 2, P.h, 2 * k, 2 * k);
  }
}

/** Can these words roll a box's side walls (card or corrugated, a box of four straight walls)? */
const rollable = (p: Params, m: Pick<MaterialProfile, 'kind'>) => (m.kind === 'card' || m.kind === 'corrugated') && p.shape === 'rect';

/**
 * A field of small round holes in a wall (G4, a window's *pattern*): in the wall's middle, over about three fifths of
 * its width and half its height, each hole twice the board across (4 to 8 mm) with a web of the board's or more
 * between, and three boards or more clear of every edge (its joints' notches and the web past them).
 */
export function addHolePattern(d: Design, wallId: string): string | null {
  const P = d.panels[wallId], t = tOf(d, wallId);
  const dia = Math.max(4, Math.min(8, 2 * t)), pitch = dia + Math.max(minWeb(d.material), t);
  const keep = 3 * t + dia / 2;
  const w = Math.min(P.w * 0.6, P.w - 2 * keep), h = Math.min(P.h * 0.5, P.h - 2 * keep);
  const nx = Math.floor((w - dia) / pitch) + 1, ny = Math.floor((h - dia) / pitch) + 1;
  if (nx < 2 || ny < 2) return null;
  // (an array's place is its first hole's)
  const id = addDetail(d, wallId, 'circle', 'cut', P.w / 2 - ((nx - 1) * pitch) / 2, P.h * 0.45 - ((ny - 1) * pitch) / 2, dia, dia);
  const dt = id ? d.panels[wallId].details.find((x) => x.id === id) : undefined;
  if (dt) dt.array = { nx, ny, dx: pitch, dy: pitch };
  return id;
}

/** T: give a tray's bends the base's tabs, as the word asks (plywood). */
export function setBendTabs(d: Design, trayId: string | null | undefined, p: Params) {
  if (!trayId || (p.bendTabs !== 'base' && p.bendTabs !== 'seated') || d.material.kind !== 'plywood' || !d.trays[trayId]) return;
  d.trays[trayId].bendTabs = p.bendTabs;
  solve(d);
}

/** 6c: do `n` padlock hasps fit through a design's integrated-hinge lid (built without them)? */
export function haspFits(d: Design, n: number): boolean {
  const lid = Object.values(d.trays ?? {}).find((t) => !!t.chest);
  return !!lid && !!chestHaspPlan(d, lid, n, 8);
}

/** 6b: does every integrated-hinge lid that asks for a sloped split part along one? */
export function splitHolds(d: Design): boolean {
  const ls = Object.values(d.trays ?? {}).filter((t) => (t.chest?.split ?? 0) > 0);
  return ls.length > 0 && ls.every((t) => !!splitLine(d, t));
}

/** 5b: does every tray that asks for a window in its bend have one cut? */
export function bendWindowHolds(d: Design): boolean {
  const bs = Object.values(d.connections).flatMap((c) => (c.wing ? wingBands(d, c) : []));
  return bs.some((b) => b.window) && !bs.some((b) => b.windowShort);
}

/** 4d(ii): is every tray that asks for its strip keyed mid-wall keyed there (not at the corner: the strip outgrew the sheet)? */
export function seamRunHolds(d: Design): boolean {
  const ts = Object.values(d.trays ?? {}).filter((t) => t.seamRun === 'flat');
  return ts.length > 0 && ts.every((t) => !!flatSeam(d, t));
}

/** T: does a design ask for tabs on its bends and leave a bend without them (too short), or have no bend to take one? */
export function bendTabsMissing(d: Design): boolean {
  const bands = Object.values(d.connections).flatMap((c) => (c.wing ? wingBands(d, c) : []));
  return !bands.some((b) => b.tabs?.length) || bands.some((b) => b.tabsShort);
}

/**
 * T, the tabbed living hinge: the word `bendTabs` on a template whose box has bends round its base's corners (plywood):
 * *base*, a tab of the base through each bend's middle; refused where a bend is too short to keep its hinge round one.
 */
export function bendTabsWord(def: () => TemplateDef, when: (p: Params, m: MaterialProfile) => boolean, dflt: 'none' | 'base' = 'none'): ParamDef {
  return {
    key: 'bendTabs', label: 'sen.bendTabs', type: 'choice', default: dflt, addon: { off: 'none' },
    // 4b: *seated*, the bends' own tabs down into a base plate (`overhang: plate`)
    options: [{ value: 'none', label: 'sen.bendTabs.none' }, { value: 'base', label: 'sen.bendTabs.base' }, { value: 'seated', label: 'sen.bendTabs.seated' }],
    when,
    allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && when(p, m) && (v !== 'seated' || p.overhang === 'plate') && cleanWith(def(), m, p, 'bendTabs', v) && !bendTabsMissing(builtFor(def(), m, { ...p, bendTabs: v }))),
    why: (v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : v === 'seated' && p.overhang !== 'plate' ? 'sen.why.bendTabsPlate' : 'sen.why.bendTabsShort'),
    affects: ['walls'],
  };
}

/** How far walls run past a slotted corner (mm, G2): as the slotted box's, at least a web and the board's thickness. */
export const slotCornerReach = (t: number) => Math.max(12, t + 4);

/** Why slotted corners (G2) cannot be had with these words, or null. */
function slotJoinWhy(p: Params, m: MaterialProfile): MsgKey | null {
  if (m.kind !== 'plywood') return 'sen.why.plyOnly';
  if (p.shape !== 'rect') return 'sen.why.slotJoinShape';
  // (an overhanging base plate reaches past the walls' ends: the owner, 12 December 2026, the Keepsake)
  if (!['none', 'pins', 'plug'].includes(String(p.lid ?? 'none')) || (p.stack ?? 'none') !== 'none' || p.handles === 'grips' || (p.boxFeet ?? 'none') !== 'none') return 'sen.why.slotJoinWith';
  return Number(p.height) + (p.sizeAs === 'outside' ? 0 : m.thickness) >= 4 * m.thickness + 12 ? null : 'sen.why.slotJoinLow';
}

/**
 * Slotted corners (G2): the walls run on past each square corner (`Tray.slotCorners`) and cross there in half-laps in
 * place of the corner joint; the front and the back are slotted from their tops, the sides from their bottoms.
 */
function slotWallCorners(d: Design, trayId: string) {
  const tray = d.trays[trayId];
  const ring = trayRing(d, tray);
  const walls = ring.map((r) => r.wall);
  tray.slotCorners = slotCornerReach(tOf(d, tray.baseId));
  for (const c of Object.values(d.connections)) if (walls.includes(c.a.panelId) && walls.includes(c.b.panelId)) delete d.connections[c.id];
  solve(d);
  for (const w of walls) connectSeams(d, w);
  const fb = ring.filter((r) => r.edge === 'e0' || r.edge === 'e2').map((r) => r.wall);
  for (const c of Object.values(d.connections))
    if (c.kind === 'halflap' && walls.includes(c.a.panelId) && walls.includes(c.b.panelId) && !fb.includes(c.a.panelId)) [c.a, c.b] = [c.b, c.a];
  solve(d);
}

/** The play between two pin-hinged lids where they meet over the divider (mm, G1). */
export const LIDS_PLAY = 1;

/**
 * Two lids on pins (PLYWOOD_ENGINE_PLAN.md G1): one hinged at the back wall, one at the front, each reaching to the
 * middle of the depth, a play apart, over a divider from side to side whose top they rest on. A divider already at the
 * middle (an even number of spaces from front to back) serves; any other from side to side would stand under a lid's
 * edge, so then only the back lid is made (the word refuses two).
 */
function addTwoPinLids(d: Design, trayId: string, pin: number) {
  const base = d.panels[d.trays[trayId].baseId];
  if (base.sketch.kind !== 'poly') return;
  const ys = base.sketch.pts.map((q) => q.y), xs = base.sketch.pts.map((q) => q.x);
  const y0 = Math.min(...ys), y1 = Math.max(...ys), mid = (y0 + y1) / 2;
  const across = dividersOn(d, base.id).filter((id) => Math.abs(Math.sin((d.panels[id].divider!.rot * Math.PI) / 180)) < 1e-6);
  const atMid = across.some((id) => Math.abs(d.panels[id].divider!.at.y - mid) < 0.5);
  const half = (y1 - y0) / 2 - LIDS_PLAY / 2;
  if (across.some((id) => Math.abs(d.panels[id].divider!.at.y - mid) >= 0.5)) {
    addPinLid(d, trayId, { pin });
    return;
  }
  if (!atMid) {
    const t = tOf(d, base.id), x0 = Math.min(...xs), x1 = Math.max(...xs);
    dividerLine(d, base.id, { x: x0 + t + 1, y: mid }, { x: x1 - t - 1, y: mid });
  }
  addPinLid(d, trayId, { pin, span: half });
  addPinLid(d, trayId, { pin, edge: 'front', span: half });
}

/** The pin's diameter these words ask for (milestone 176): the board's own, or the one said. */
export const pinOf = (p: Params, m: Pick<MaterialProfile, 'thickness'>) => (p.pin === undefined || p.pin === 'auto' ? pinFor(m.thickness) : Number(p.pin));

/** Is the box wide and tall enough for two pin hinges (milestone 176)? Its outside: the inside and two walls. */
export function pinFits(m: MaterialProfile, p: Params): boolean {
  const room = pinRoom(m.thickness, pinOf(p, m));
  const out = (v: number) => Number(v) + (p.sizeAs === 'outside' ? 0 : 2 * m.thickness);
  return out(Number(p.width)) >= room.width && Number(p.height) + (p.sizeAs === 'outside' ? 0 : m.thickness) >= room.height;
}

/** Why the lid word cannot be had on this box: as `lidWhy`, but *hinged* on plywood is the living hinge it builds. */
function wordLidWhy(d: Design, tr: string, v: LidChoice): MsgKey | null {
  return v === 'hinged' && d.material.kind === 'plywood' ? hingeStyleWhy(d, tr, 'living') : lidWhy(d, tr, v);
}

/** Is the box tall enough for an integrated hinge's knuckle above the walls' joint with the base (`hingeStyleWhy`)? */
export function chestFits(m: MaterialProfile, p: Params): boolean {
  const z = chestSizes(m.thickness, m.clearance, minWeb(m));
  return Number(p.height) + (p.sizeAs === 'outside' ? 0 : m.thickness) >= z.R + 3 * m.thickness - 1e-6;
}

/** A box's inside for these words (milestone 184): the sizes said inside, or outside less the walls and the base. */
export function insideWords(p: Params, m: Pick<MaterialProfile, 'thickness'>): { w: number; d: number; h: number } {
  const t = m.thickness, out = p.sizeAs === 'outside';
  return { w: Number(p.width) - (out ? 2 * t : 0), d: Number(p.depth) - (out ? 2 * t : 0), h: Number(p.height) - (out ? t : 0) };
}

/**
 * Why a rack fitting cannot be had with these words (milestone 184), or null: plywood and a rectangle; a rack's front
 * on a box whose top is screwed or fixed on, that goes between the rack's rails and is a unit tall or more; Eurorack
 * rails in an open box as deep inside as the modules and their screw lines take.
 */
export function rackWhy(v: string | number, p: Params, m: MaterialProfile): MsgKey | null {
  if (v === 'none') return null;
  if (m.kind !== 'plywood') return 'sen.why.plyOnly';
  if (p.shape !== 'rect') return 'sen.why.lidShape';
  if ((p.overhang ?? 'none') !== 'none') return 'sen.why.rackBase';
  const ins = insideWords(p, m), t = m.thickness;
  if (v === 'euro') {
    if ((p.lid ?? 'none') !== 'none') return 'sen.why.euroLid';
    return ins.d >= EURO_DEPTH.min - 1e-9 && ins.d <= EURO_DEPTH.max + 1e-9 && ins.h >= 3 * t + 20 ? null : 'sen.why.euroDepth';
  }
  if (p.lid !== 'screwed' && p.lid !== 'closed') return 'sen.why.rackLid';
  return rackFits(v as RackKind, { w: ins.w + 2 * t, h: ins.h + t }) ? null : 'sen.why.rackSize';
}

/** How far a base plate stands out past the walls (milestone 173): two boards, never under 6 mm. */
export const overhangOf = (t: number) => Math.max(6, 2 * t);

/** The lids whose top is one flat board a field can be engraved on (G3). */
const LID_FIELD_ON = new Set(['liftoff', 'pins', 'hinged', 'chest', 'closed', 'screwed', 'plug', 'brim']);
/** The engraved field's id on a lid (fixed, so a design rebuilt keeps one field). */
const LID_FIELD = 'lidField';

/** The board a lid's field is engraved on: the lid's top, if it is one flat board. */
function lidTopOf(d: Design, tray: string): string | null {
  const l = boxLid(d, tray);
  const id = l.kind === 'liftoff' ? l.top : l.kind === 'hinged' || l.kind === 'fixed' ? l.lid : null;
  return id && d.panels[id] ? id : null;
}

/**
 * A field engraved on the lid's top (G3): a rounded rectangle a margin inside the board (at least 10 mm, an eighth of
 * its shorter side), as the plaque's back has. None on a lid too small to leave a field 15 mm across.
 */
function addLidField(d: Design, tray: string) {
  const id = lidTopOf(d, tray);
  if (!id) return;
  const P = d.panels[id];
  const m = Math.max(10, Math.min(P.w, P.h) / 8);
  const w = P.w - 2 * m, h = P.h - 2 * m;
  if (Math.min(w, h) < 15) return;
  addDetail(d, id, 'roundrect', 'engrave', P.w / 2, P.h / 2, w, h, `${id}:${LID_FIELD}`);
}

/** The engraved field on a box's lid, if it has one (G3). */
export function lidFieldOf(d: Design): string | null {
  for (const id of d.order) if (d.panels[id].details.some((x) => x.id.endsWith(`:${LID_FIELD}`))) return id;
  return null;
}

/** A lid's handle (milestone 173): the board standing on a box's lid top, if it has one. */
export function handleOf(d: Design): string | null {
  const tr = mainTray(d);
  const l = tr ? boxLid(d, tr) : null;
  return l?.kind === 'liftoff' ? lidLayers(d, l.top, 1).find((p) => p.place?.pose === 'standing')?.id ?? null : null;
}

/** Dividers stop a play under a layered lid's plug or brim (milestone 173), so it seats. */
function lowerUnderLid(d: Design, trayId: string) {
  const l = boxLid(d, trayId);
  if (l.kind !== 'liftoff') return;
  lowerUnder(d, trayId, layerDepth(d, l.top));
}

/** Dividers stop a play under what reaches `depth` mm down from the walls' tops (a layered lid's plug, corner blocks, rails). */
function lowerUnder(d: Design, trayId: string, depth: number) {
  const t = d.trays[trayId];
  const B = d.panels[t.baseId];
  const walls = trayRing(d, t).map((r) => d.panels[r.wall]).filter(Boolean);
  if (!B || !walls.length) return;
  const top = Math.max(...walls.map((w) => w.frame.o[1] + w.h));
  const floor = B.frame.o[1] + tOf(d, B.id);
  const most = top - depth - 1 - floor;
  let changed = false;
  for (const id of dividersOn(d, B.id)) {
    const P = d.panels[id];
    if (P && P.h > most) {
      P.h = Math.max(5, most);
      changed = true;
    }
  }
  if (changed) solve(d);
}

/**
 * A top fixed on (milestone 171, UniversalBox's closed top): a board grown off the back wall's top, as far as the
 * base's front edge, joined to every wall it meets with the walls' own joint. It does not open (`boxLid`: *fixed*).
 */
export function addClosedTop(d: Design, trayId: string): string | null {
  // the box keeps its inside (boxes.py audit, 6 December 2026): the top lies inside the walls' tops, so they rise a board
  const h = boxSize(d, trayId, 'inside')?.h;
  const id = growClosedTop(d, trayId);
  const now = boxSize(d, trayId, 'inside')?.h;
  if (id && h !== undefined && now !== undefined && Math.abs(now - h) > 1e-9) {
    setBoxSize(d, trayId, { h }, 'inside');
    solve(d);
  }
  return id;
}

function growClosedTop(d: Design, trayId: string): string | null {
  const t = d.trays[trayId];
  const back = trayRing(d, t).find((r) => r.edge === 'e2')?.wall;
  const B = d.panels[t.baseId];
  if (!back || !B) return null;
  const g = growPanel(d, back, 'e2', { height: 10, angle: 90, dir: 'up', kind: t.cornerKind === 'tabslot' ? 'tabslot' : 'finger' });
  if (!g) return null;
  solve(d);
  // as far as the base's front edge (its frame's origin), measured along the top's own v
  const L = d.panels[g.panelId];
  const reach = (B.frame.o[0] - L.frame.o[0]) * L.frame.v[0] + (B.frame.o[1] - L.frame.o[1]) * L.frame.v[1] + (B.frame.o[2] - L.frame.o[2]) * L.frame.v[2];
  setPanelSize(d, g.panelId, undefined, reach);
  solve(d);
  connectSeams(d, g.panelId);
  solve(d);
  return g.panelId;
}

/** How far a grip rises above a side wall, and its hand hole (milestone 171). */
const GRIP = { rise: 24, hole: 13, web: 7 };

/**
 * Grips on the two side walls (milestone 171, UniversalBox's handle edges): each wall's top rises in the middle in a
 * rounded tongue with a hand hole through it.
 */
function addGrips(d: Design, trayId: string) {
  const t = d.trays[trayId];
  for (const e of ['e1', 'e3']) {
    const w = trayRing(d, t).find((x) => x.edge === e)?.wall;
    const P = w && d.panels[w];
    if (!P || P.sketch.kind !== 'wall') continue;
    const half = Math.min(40, P.w * 0.22) / P.w, shoulder = Math.min(18, P.w * 0.1) / P.w;
    // its top edge (e2) runs back from the far corner: the points in order along it
    const at: [number, number][] = [[0.5 - half - shoulder, 0], [0.5 - half, GRIP.rise], [0.5 + half, GRIP.rise], [0.5 + half + shoulder, 0]];
    for (const [tt, off] of at) {
      const id = addWallInsert(d, P.id, 'e2', tt, off);
      const s = d.panels[P.id].sketch;
      const ins = s.kind === 'wall' ? s.inserts?.find((x) => x.id === id) : undefined;
      // the raised points curve over the top; the shoulders are corners, so the wall's top stays straight up to them (curved, they bowed it under the top)
      if (ins && off > 0) ins.curve = 'auto';
    }
    solve(d);
    const hw = 2 * half * P.w * 0.78;
    holeRecipe(d, P.id, 'roundrect', P.w / 2, P.h + GRIP.rise - GRIP.web - GRIP.hole / 2, hw, GRIP.hole);
  }
  solve(d);
}

/**
 * Every board gets a role (milestone 95), so a regenerated design keeps the
 * student's shapes on the same board: the base, each wall by its base edge,
 * the dividers in order across then front to back, a lid of its own's base
 * and walls, and anything else in the order it was made.
 */
export function nameRoles(d: Design, role: (name: string, id: string) => void) {
  const named = new Set<string>();
  const name = (n: string, id: string | undefined) => {
    // a carton's top (`<tray>/top`), a hanger's header (`<tray>/hanger`) and a folded header's back (`<tray>/hanger/back`) are found by `solve` from their tray's id:
    // they keep that form (the tray's id is made stable)
    if (!id || named.has(id) || !d.panels[id] || /\/(top|hanger|hanger\/back)$/.test(id)) return;
    named.add(id);
    role(n, id);
  };
  for (const t of Object.values(d.trays ?? {})) {
    const pre = t.lidOf ? 'lid' : '';
    name(`${pre}base`, t.baseId);
    for (const r of trayRing(d, t)) name(`${pre}wall-${r.edge}`, r.wall);
  }
  const divs = d.order.filter((id) => d.panels[id]?.divider);
  divs.sort((a, b) => {
    const A = d.panels[a].divider!, B = d.panels[b].divider!;
    const ra = Math.round(((A.rot % 180) + 180) % 180), rb = Math.round(((B.rot % 180) + 180) % 180);
    return ra - rb || A.at.x - B.at.x || A.at.y - B.at.y;
  });
  divs.forEach((id, i) => name(`div-${i + 1}`, id));
  // milestone 176: a lid on pin hinges and its knuckles, left to right
  for (const id of d.order) {
    const p = d.panels[id];
    if (p?.pinLid) name(p.pinLid.edge === 'front' ? 'lid-front' : 'lid', id);
    else if (p?.knuckle) name(`knuckle-${d.panels[p.knuckle.lid]?.pinLid?.edge === 'front' ? 'front-' : ''}${p.knuckle.k + 1}`, id);
  }
  let k = 0;
  for (const id of d.order) if (!named.has(id)) name(`part-${++k}`, id);
}

export const box: TemplateDef = {
  id: 'box',
  version: 1,
  name: 'sen.box',
  description: 'sen.box.desc',
  word: 'sen.box',
  status: 'stable',
  materials: ['plywood', 'corrugated', 'card'],
  // milestone 153: a box has a tray's handles too, so the tray is one card with it (Open box) and loses nothing
  params: boxParams({ height: 45, lid: true, addons: ['window', 'finger', 'handles'] }),
  generate: (d, p, role) => generateBox(d, p, true, role),
  sentence: { main: 'sen.s.box' },
};
box.limits = boxLimits(box);
box.accepts = (m, p) => (cleanAll(box, m, p) ? null : 'sen.why.engineSize');

export const tray: TemplateDef = {
  id: 'tray',
  version: 1,
  name: 'sen.tray',
  description: 'sen.tray.desc',
  word: 'sen.tray',
  status: 'stable',
  materials: ['plywood', 'corrugated', 'card'],
  params: boxParams({ height: 30, lid: false, addons: ['handles'] }),
  generate: (d, p, role) => generateBox(d, p, false, role),
  sentence: { main: 'sen.s.box' },
};
tray.limits = boxLimits(tray);
// the same generator as the box's (`generateBox`): a tray is a box with no lid, window or finger notch (milestone 153: handles on both)
tray.sameAs = (p) => ({ id: 'box', params: { ...p, lid: 'none', window: 'none', finger: 'none' } });
tray.accepts = (m, p) => (cleanAll(tray, m, p) ? null : 'sen.why.engineSize');


/** The box (with a lid) or the tray (without): the structure a build of `generateBox` is for. */
function defOf(lid: boolean): TemplateDef {
  return lid ? box : tray;
}
