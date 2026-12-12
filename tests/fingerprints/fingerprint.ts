// PLYWOOD_ENGINE_PLAN.md E0: a fingerprint of a design, to prove an engine change leaves today's presets as they are.
// It records what a maker gets: each piece's cut, score and engrave lines (rounded to 0.01 mm, hashed), the joints by
// kind, the warnings, the number of sheets, and the preset record the design is named by.
import { createHash } from 'node:crypto';
import type { Design } from '../../src/model/types';
import { buildPieces } from '../../src/model/pieces';
import { pack } from '../../src/model/pack';
import { validate } from '../../src/model/validate';
import { recordOf } from '../../src/templates/records';

export type Fingerprint = { boards: number; joints: Record<string, number>; issues: string[]; sheets: number; record: string; pieces: string };

const r2 = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : v);
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);

export function fingerprint(d: Design): Fingerprint {
  const joints: Record<string, number> = {};
  for (const c of Object.values(d.connections)) joints[c.kind] = (joints[c.kind] ?? 0) + 1;
  const pieces = buildPieces(d)
    .map((p) => hash(JSON.stringify(p.contours.map((tc) => ({ op: tc.op, role: tc.role, contour: tc.contour })), r2)))
    .sort();
  const pl = pack(d);
  const sheets = new Set(Object.values(pl).map((x) => `${x.mat ?? ''}#${x.sheet}`)).size;
  return {
    boards: d.order.length,
    joints: Object.fromEntries(Object.entries(joints).sort()),
    issues: validate(d).map((i) => i.key).sort(),
    sheets,
    record: hash(JSON.stringify(recordOf(d), r2)),
    pieces: hash(pieces.join(',')),
  };
}
