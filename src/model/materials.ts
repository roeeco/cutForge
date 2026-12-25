import type { BendLimits, ConnectionKind, Design, MaterialKind, MaterialProfile } from './types';

// Starting points only: calibrate thickness, kerf and clearance on the actual
// material and laser with a test cut. Card and corrugated come on the largest
// sheet the laser takes, 688 × 488 mm (owner, 24 December 2026). Plywood's kerf is
// 0.25 mm at every thickness (owner, 25 December 2026).
export const MATERIALS: MaterialProfile[] = [
  { id: 'card-0.5', kind: 'card', nameKey: 'mat.card', thickness: 0.5, kerf: 0.1, clearance: 0.1, foldAllowance: 0, sheetW: 688, sheetH: 488, grain: 'none', density: 0.7 },
  { id: 'corr-1.6', kind: 'corrugated', nameKey: 'mat.corr16', thickness: 1.6, kerf: 0.2, clearance: 0.2, foldAllowance: 0, sheetW: 688, sheetH: 488, grain: 'y', density: 0.25 },
  { id: 'corr-4', kind: 'corrugated', nameKey: 'mat.corr4', thickness: 4, kerf: 0.25, clearance: 0.3, foldAllowance: 0, sheetW: 688, sheetH: 488, grain: 'y', density: 0.18 },
  { id: 'ply-3', kind: 'plywood', nameKey: 'mat.ply3', thickness: 3, kerf: 0.25, clearance: 0.1, foldAllowance: 0, sheetW: 600, sheetH: 400, grain: 'x', density: 0.65 },
];

/** Default volumetric density (g/cm³) for a material profile without an explicit override. */
export function defaultDensity(m: Pick<MaterialProfile, 'id' | 'kind' | 'thickness'>): number {
  if (m.kind === 'plywood') return 0.65;
  if (m.kind === 'corrugated') return m.thickness < 2.5 ? 0.25 : 0.18;
  return m.id.startsWith('grey-') || m.thickness > 0.8 ? 0.75 : 0.7;
}

/** Effective volumetric density (g/cm³) of a material profile. */
export function densityOf(m: Pick<MaterialProfile, 'id' | 'kind' | 'thickness' | 'density'>): number {
  return typeof m.density === 'number' && Number.isFinite(m.density) && m.density > 0 ? m.density : defaultDensity(m);
}

export const CARDSTOCK_MATERIAL = MATERIALS[0];
export const DEFAULT_MATERIAL = MATERIALS[3];

export function materialById(id: string): MaterialProfile | undefined {
  return MATERIALS.find((m) => m.id === id);
}

/** The thickest card that folds into a carton (milestone 116: greyboard is card, and does not). */
export const CARD_FOLD_MAX = 1;
/** Does this board fold into a carton, a sleeve or a flat piece: card up to `CARD_FOLD_MAX`, corrugated up to `corrMax`? */
export const foldsAsCarton = (m: Pick<MaterialProfile, 'kind' | 'thickness'>, corrMax: number) => (m.kind === 'card' && m.thickness <= CARD_FOLD_MAX + 1e-9) || (m.kind === 'corrugated' && m.thickness <= corrMax + 1e-9);

export const ANGLES = [90, 60, 45, 30, 15] as const;

/** Corner angles joints are cut for (a laser cuts square through the sheet), and the ones of them that take fingers. */
export const slantCut = (angle: number) => angle >= 30 - 1e-6 && angle <= 150 + 1e-6;
export const slantFingers = (angle: number) => angle >= 60 - 1e-6 && angle <= 120 + 1e-6;

/**
 * Connections offered when growing a panel, by the fold angle. A laser cuts
 * square through the sheet, so slots and fingers only fit panels at 90°.
 * Plywood off 90° joins its parent as a corner of that angle does, from 30° to
 * 150°; leaning over it, side walls can hold it instead; past that, glue does.
 */
export function connectionsFor(m: MaterialProfile, angle: number): ConnectionKind[] {
  const square = Math.abs(angle - 90) < 1e-6;
  // plywood folds only round a living hinge (milestone 63): offered last, never a default
  if (m.kind === 'plywood') {
    // off square (the owner, 25 December 2026), the joints Build from boards takes at a corner of that angle: fingers
    // while they reach well into each other, tabs where they no longer do, a glued edge past what a laser cuts square
    const cut: ConnectionKind[] = square || slantFingers(angle) ? ['finger', 'tabslot'] : slantCut(angle) ? ['tabslot'] : [];
    return [...cut, ...(!square && angle < 90 ? ['lean' as const] : []), 'butt', 'fold'];
  }
  // milestone 163 (owner, 21 November): 4 mm board is rigid enough to hold a leaning board by angled tabs in side
  // walls' slots, as plywood is; offered last, so a board grown at an angle still folds unless it is asked for
  if (!square && angle < 90 && holdsLean(m)) return ['fold', 'glue', 'lock', 'lean'];
  return square ? ['fold', 'glue', 'lock', 'tabslot', 'butt'] : ['fold', 'glue', 'lock'];
}

/**
 * Can a board of this material lean in angled slots cut in side walls (milestone 163)? Plywood, and corrugated of
 * 3 mm or more: thinner board bends where the tabs bear on it.
 */
export function holdsLean(m: MaterialProfile): boolean {
  return m.kind === 'plywood' || (m.kind === 'corrugated' && m.thickness >= 3 - 1e-9);
}

/**
 * Does this board take glue flaps by default where it is glued to another: card and corrugated board, every
 * thickness (the owner, 6 December 2026: "default joint option for cardboard and cardstock should be glue flaps";
 * 26 November it was card and corrugated under 3 mm, 4 mm board keeping tabs). Its corners, the edges that stand on a
 * face (dividers, walls cut as their own pieces) and the seams *Fold it* makes start as glue flaps; tabs and slots
 * stay one choice away. Plywood keeps its fingers.
 */
export function gluesByDefault(m: Pick<MaterialProfile, 'kind' | 'thickness'>): boolean {
  return m.kind === 'card' || m.kind === 'corrugated';
}

/**
 * The play a part that slides on another needs each side (mm; boxes.py audit, 6 December 2026): a cap's rim over its
 * box, a drawer in its sleeve. Plywood's clearance (0.1 on 3 mm) is a joint's press fit, and a laser-cut plywood part
 * that slides needs more: 0.15 of the board, at least 0.3 (0.45 on 3 mm, 0.9 on 6). Card and corrugated keep their own
 * clearance: they give. A starting value for the test cut, as every fit is.
 */
export function slideFit(m: Pick<MaterialProfile, 'kind' | 'thickness' | 'clearance'>): number {
  return m.kind === 'plywood' ? Math.max(m.clearance, 0.3, 0.15 * m.thickness) : m.clearance;
}

/** Smallest safe web of material between a cut and an edge (mm). */
export function minWeb(m: MaterialProfile): number {
  return m.kind === 'plywood' ? 2 : m.kind === 'corrugated' ? 3 : 1.5;
}

// ---------------------------------------------------------------------------
// A material for each board (milestone 36). The design has a working material
// (`Design.material`); a board may override it (`Panel.material`, a profile id
// found in `Design.materials`, or the working material's own id). Absent: the
// working material, so designs with one material are exactly as before.

type MatDesign = Pick<Design, 'material' | 'materials' | 'panels'>;

/** The profile a material id stands for in this design (the working material, one of its others, or a built-in one). */
export function profileOf(d: Pick<Design, 'material' | 'materials'>, id: string | undefined): MaterialProfile {
  if (!id || id === d.material.id) return d.material;
  return d.materials?.[id] ?? materialById(id) ?? d.material;
}

/** A board's material. */
export function matOf(d: MatDesign, panelId: string): MaterialProfile {
  return profileOf(d, d.panels[panelId]?.material);
}

/** A board's thickness. */
export function tOf(d: MatDesign, panelId: string): number {
  return matOf(d, panelId).thickness;
}

/** The id of a board's material (the working material's id when it has no override). */
export function matIdOf(d: MatDesign, panelId: string): string {
  const id = d.panels[panelId]?.material;
  return id && id !== d.material.id && profileOf(d, id) !== d.material ? id : d.material.id;
}

/** Does the design use more than one material? */
export function mixedMaterials(d: MatDesign): boolean {
  for (const p of Object.values(d.panels)) if (p.material && p.material !== d.material.id && profileOf(d, p.material) !== d.material) return true;
  return false;
}

/** Same material for folding: the same kind and thickness (a fold or fold-over joins only these). */
export function sameMaterial(a: MaterialProfile, b: MaterialProfile): boolean {
  return a === b || (a.kind === b.kind && Math.abs(a.thickness - b.thickness) < 1e-9 && Math.abs(a.foldAllowance - b.foldAllowance) < 1e-9);
}

/**
 * Kinds a joint between boards of two materials may take, from the kinds the
 * feature-carrying board's material allows: fingers need both in plywood,
 * leaning boards both rigid boards of one kind (milestone 163), folds both in
 * the same card or corrugated material.
 */
export function pairFilter(kinds: ConnectionKind[], own: MaterialProfile, other: MaterialProfile | undefined): ConnectionKind[] {
  if (!other || own === other) return kinds;
  return kinds.filter((k) => {
    if (k === 'finger') return own.kind === 'plywood' && other.kind === 'plywood';
    // a leaning board and the side walls holding it: both rigid boards, of one kind
    if (k === 'lean') return own.kind === other.kind && holdsLean(own) && holdsLean(other);
    if (k === 'fold') return sameMaterial(own, other);
    return true;
  });
}

/** Grown joint kinds for a child board on a parent board at this angle. */
export function connectionsForPair(child: MaterialProfile, parent: MaterialProfile, angle: number): ConnectionKind[] {
  const k = pairFilter(connectionsFor(child, angle), child, parent);
  return k.length ? k : ['butt'];
}

/** Every material the design uses, the working material first, with how many boards each has. */
export function materialsInUse(d: MatDesign & Pick<Design, 'order'>): { id: string; profile: MaterialProfile; count: number; working: boolean }[] {
  const n = new Map<string, number>();
  for (const id of d.order) if (d.panels[id]) n.set(matIdOf(d, id), (n.get(matIdOf(d, id)) ?? 0) + 1);
  const out = [{ id: d.material.id, profile: d.material, count: n.get(d.material.id) ?? 0, working: true }];
  for (const [id, count] of n) if (id !== d.material.id) out.push({ id, profile: profileOf(d, id), count, working: false });
  return out;
}

/**
 * Keep `Design.materials` to the materials boards use: overrides naming the
 * working material are dropped (they are the working material), a working
 * material that boards still name after a change of working material is kept
 * there, and unused profiles go. `prev` is the working material before a change.
 */
export function normalizeMaterials(d: Design, prev?: MaterialProfile) {
  if (prev && prev.id !== d.material.id) {
    const named = Object.values(d.panels).some((p) => p.material === prev.id);
    if (named && !d.materials?.[prev.id]) d.materials = { ...(d.materials ?? {}), [prev.id]: { ...prev } };
  }
  const used = new Set<string>();
  for (const p of Object.values(d.panels)) {
    if (!p.material) continue;
    if (p.material === d.material.id) {
      delete p.material;
      continue;
    }
    used.add(p.material);
  }
  if (d.materials) {
    for (const id of Object.keys(d.materials)) if (!used.has(id) || id === d.material.id) delete d.materials[id];
    if (!Object.keys(d.materials).length) delete d.materials;
  }
}

// ---------------------------------------------------------------------------
// How tightly a material bends (milestone 62, PACKAGING_PLAN.md §6.2).
// Starting points from the bending study, to calibrate with a test strip:
// card bends on its own to ~10 mm (scored, ~4 mm); corrugated with the flutes
// up the wall to ~6t (liner-scored, ~5t); 3 mm plywood only with a living
// hinge (~30 mm at a 2 mm pitch).

/** A kind's bend limits, scaled by thickness where the study gives them per t. */
export function bendDefaults(kind: MaterialKind, t: number): BendLimits {
  if (kind === 'card') return { smoothR: 10, patternR: 4, pitch: 2.5, k: 0.5 };
  if (kind === 'corrugated') return t >= 3 ? { smoothR: 60, patternR: 20, pitch: 7, k: 1 } : { smoothR: 25, patternR: 8, pitch: 3.5, k: 1 };
  return { smoothR: Math.max(150, 50 * t), patternR: Math.max(25, 10 * t), pitch: 2, k: 0.5, strain: 0.016 };
}

/**
 * Where across the board a bend's flat length is measured (0 its inside face, 1 its outside): its k, except plywood's
 * living hinges, which develop at their inner radius as boxes.py's flex boxes do (the slits open on the outside; the
 * inside face keeps its length). The slit spacing still works from k.
 */
export const flatK = (m: MaterialProfile) => (m.kind === 'plywood' ? 0 : bendOf(m).k);

/** A material's bend limits: its own, else its kind's. */
export function bendOf(m: MaterialProfile): BendLimits {
  return m.bend ?? bendDefaults(m.kind, m.thickness);
}
