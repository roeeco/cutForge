// Golden exports: SVG and DXF for both templates in every material and a few
// hand-built designs, compared byte for byte with the files in tests/golden/.
// They were written before the schema v6 (edge keys, sketches) refactor and
// guard that rectangles keep exporting exactly as before.
//
// Regenerate (only for an intended change in output): UPDATE_GOLDEN=1 npx vitest run tests/golden.test.ts
// The v5 project fixtures (tests/golden/v5-*.json) were saved by the schema v5
// code and are never regenerated: they check the v5 → v6 migration.
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tuckDustBoard, hangTabBoard, plainFlapBoard, linesBoard, haspBox, dropinBox, lidKindBox, cartonDesign, lockTray, closedBox, roundBoxDesign, roundedTray, bandLidBox, cardTray, corrDividers, plyBox, plyLean, v6CardGable, v6CorrFoldover, v6PlyHexThrough } from './goldenDesigns';
import { serializeProject } from '../src/model/serialize';
import { boxSolid, foldedSolid, houseSolid, prismSolid, pyramidSolid } from './solids';
import { reassemble } from '../src/model/reassemble';
import { createDesign } from '../src/model/ops';
import type { Polyhedron } from '../src/model/polyhedron';

/** A solid made as a sculpture would be (a fixed id: the unfolder's seed). */
function made(P: Polyhedron, m: MaterialProfile, as: 'fold' | 'boards'): Design {
  const d = createDesign(m);
  d.id = 'golden';
  d.kind = 'waffle';
  d.sculpt = { shapes: {}, order: [] };
  reassemble(d, P, { as });
  return d;
}
import { cartonDesign as styleCarton } from '../src/templates/structures/carton';
import { MATERIALS } from '../src/model/materials';
import { prepareExport, type KerfMode } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import { sheetsToDxf } from '../src/export/dxf';
import { defaults, generate, templateById } from '../src/templates/registry';
import { parseProject } from '../src/model/serialize';
import { FONTS } from '../src/text/fonts';
import { registerFont } from '../src/text/registerFont';
import type { Design, MaterialProfile } from '../src/model/types';

const DIR = 'tests/golden';
const UPDATE = process.env.UPDATE_GOLDEN === '1';
const [CARD, CORR16, CORR4, PLY] = MATERIALS;

const buf = (f: string) => {
  const b = readFileSync(`public/fonts/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
beforeAll(() => {
  for (const f of FONTS) registerFont(f.id, buf(`${f.file}-hebrew-400-normal.woff`), buf(`${f.file}-latin-400-normal.woff`));
});

function templateDesign(id: string, m: MaterialProfile, over: Record<string, number | string> = {}): Design {
  const t = templateById(id)!;
  return generate(t, m, { ...defaults(t), ...over });
}

type Case = { name: string; make: () => Design; kerf?: KerfMode };
const CASES: Case[] = [];
for (const m of [PLY, CORR16, CORR4, CARD]) {
  CASES.push({ name: `organiser-${m.id}`, make: () => templateDesign('organiser', m) });
  CASES.push({ name: `organiser-${m.id}-lid`, make: () => templateDesign('organiser', m, { lid: 'liftoff' }) });
  CASES.push({ name: `organiser-${m.id}-plain`, make: () => templateDesign('organiser', m, { dividersX: 0, dividersY: 0 }) });
  // (the rack of slots: on plywood and 4 mm board the stand's default is an easel since 12 December 2026)
  CASES.push({ name: `stand-${m.id}`, make: () => templateDesign('stand', m, { form: 'rack' }) });
}
CASES.push({ name: 'stand-ply-3-30', make: () => templateDesign('stand', PLY, { angle: 30, slots: 2, form: 'rack' }) });
CASES.push({ name: 'hand-ply-box', make: plyBox });
CASES.push({ name: 'hand-ply-box-compensated', make: plyBox, kerf: 'compensated' });
CASES.push({ name: 'hand-card-tray', make: cardTray });
CASES.push({ name: 'hand-ply-lean', make: plyLean });
CASES.push({ name: 'hand-corr-dividers', make: corrDividers });
// milestone 63: folds with a radius
CASES.push({ name: 'band-card-score-r8', make: () => bandLidBox(MATERIALS[0], 8) });
CASES.push({ name: 'band-ply-hinge', make: () => bandLidBox(MATERIALS[3]) });
CASES.push({ name: 'band-ply-hinge-compensated', make: () => bandLidBox(MATERIALS[3]), kerf: 'compensated' });
// milestone 64: curved tray walls
CASES.push({ name: 'rounded-tray-card', make: () => roundedTray(MATERIALS[0], 15) });
CASES.push({ name: 'rounded-tray-ply-strip', make: () => roundedTray(MATERIALS[3], 32) });
// milestone 66: the pattern library
CASES.push({ name: 'pattern-card-perf', make: () => bandLidBox(MATERIALS[0], 3.5) });
CASES.push({ name: 'pattern-corr-kiss', make: () => roundedTray(MATERIALS[1], 14) });
CASES.push({ name: 'pattern-ply-wave', make: () => bandLidBox(MATERIALS[3], 40, 'wave') });
CASES.push({ name: 'pattern-ply-diamond', make: () => bandLidBox(MATERIALS[3], 40, 'diamond') });
CASES.push({ name: 'pattern-ply-diamond-compensated', make: () => bandLidBox(MATERIALS[3], 40, 'diamond'), kerf: 'compensated' });
// milestone 67: closures
CASES.push({ name: 'closure-card-tuck-lock', make: () => closedBox(MATERIALS[0], 'tuckLock', true) });
CASES.push({ name: 'closure-corr-tab', make: () => closedBox(MATERIALS[1]) });
// DIELINE_DNA_PLAN.md D4 item 2: the lip on a side of the lid
CASES.push({ name: 'closure-card-side-lip', make: () => closedBox(MATERIALS[0], 'tuckLock', true, 'e1') });
// milestone 68: glue-free joints and cartons
CASES.push({ name: 'lock-card-tray', make: lockTray });
CASES.push({ name: 'carton-card-tuck-snap', make: () => cartonDesign(MATERIALS[0], 'tuck', 'snap') });
CASES.push({ name: 'carton-card-reverse-tuck', make: () => cartonDesign(MATERIALS[0], 'tuck', 'tuck') });
CASES.push({ name: 'carton-corr-seal', make: () => cartonDesign(MATERIALS[1], 'seal', 'seal') });
// milestone 65: round boxes
CASES.push({ name: 'round-box-card-circle', make: () => roundBoxDesign(MATERIALS[0], 'circle', 90, 90) });
CASES.push({ name: 'round-box-ply-circle', make: () => roundBoxDesign(MATERIALS[3], 'circle', 110, 110) });
CASES.push({ name: 'round-box-corr-oval', make: () => roundBoxDesign(MATERIALS[1], 'oval', 150, 100) });
// milestone 79: lids of their own
CASES.push({ name: 'lid-flat-ply', make: () => lidKindBox(MATERIALS[3], 'flat') });
CASES.push({ name: 'lid-flat-corr4', make: () => lidKindBox(MATERIALS[2], 'flat') });
CASES.push({ name: 'lid-cap-full-corr16', make: () => lidKindBox(MATERIALS[1], 'capFull') });
CASES.push({ name: 'lid-dropin-ply', make: () => dropinBox(MATERIALS[3]) });
CASES.push({ name: 'lid-flat-ply-hasp2', make: haspBox });
// milestone 83: lines of each type
CASES.push({ name: 'lines-card', make: linesBoard });
// milestone 111: a fold-over and plain flaps, generated before the edge-feature registry
CASES.push({ name: 'foldover-corr', make: v6CorrFoldover });
CASES.push({ name: 'flap-card-plain', make: plainFlapBoard });
// milestone 112: shaped flaps
CASES.push({ name: 'flap-card-tuck-dust', make: tuckDustBoard });
CASES.push({ name: 'flap-card-hang', make: hangTabBoard });
// milestone C2: a straight tuck end, a regular slotted container, a drawer box
CASES.push({ name: 'carton-card-straight-tuck', make: () => styleCarton(MATERIALS[0], 'tuck', 'tuckBack') });
CASES.push({ name: 'carton-corr4-rsc', make: () => styleCarton(MATERIALS[2], 'rsc', 'rsc', 150, 100, 100) });
CASES.push({ name: 'drawer-card', make: () => templateDesign('drawer', MATERIALS[0]) });
// milestone C3: a crash-lock (auto) bottom
CASES.push({ name: 'carton-card-crash', make: () => styleCarton(MATERIALS[0], 'tuck', 'crash') });
// milestone C4: a gable top box, a one-piece hexagon box
CASES.push({ name: 'gable-card', make: () => templateDesign('carton', MATERIALS[0], { top: 'gable', bottom: 'tuck' }) });
// milestone C5: flat pieces
CASES.push({ name: 'envelope-card-pointed', make: () => templateDesign('envelope', MATERIALS[0], { flaps: 'pointed' }) });
CASES.push({ name: 'envelope-card-pocket', make: () => templateDesign('envelope', MATERIALS[0], { flaps: 'pocket', width: 100, height: 160 }) });
CASES.push({ name: 'folder-card', make: () => templateDesign('folder', MATERIALS[0]) });
CASES.push({ name: 'card-holder-card', make: () => templateDesign('cardHolder', MATERIALS[0]) });
CASES.push({ name: 'hex-box-card', make: () => templateDesign('box', MATERIALS[0], { shape: 'poly', sides: 6, lid: 'hinged', width: 120, depth: 120, height: 60 }) });
// milestone 123: free boards with seam folds and glue, at 90°, 120°, about 55° and 150°
CASES.push({ name: 'seam-cube-card', make: () => foldedSolid(boxSolid(60, 60, 60)) });
CASES.push({ name: 'seam-hexprism-card', make: () => foldedSolid(prismSolid(6, 40, 60)) });
CASES.push({ name: 'seam-pyramid-card', make: () => foldedSolid(pyramidSolid(4, 40 * Math.SQRT2, 60)) });
CASES.push({ name: 'seam-tube12-card', make: () => foldedSolid(prismSolid(12, 40, 60)) });
// milestones 125–127: a cube made in four materials (folded card and corrugated, plywood boards), a house folded and built
for (const m of [CARD, CORR16, CORR4]) CASES.push({ name: `make-cube-${m.id}`, make: () => made(boxSolid(70, 70, 70), m, 'fold') });
CASES.push({ name: 'make-cube-ply-3', make: () => made(boxSolid(70, 70, 70), PLY, 'boards') });
CASES.push({ name: 'make-house-card', make: () => made(houseSolid(), CARD, 'fold') });
CASES.push({ name: 'make-house-ply-3', make: () => made(houseSolid(), PLY, 'boards') });

function exportsOf(d: Design, kerf: KerfMode = 'nominal') {
  const prep = prepareExport(d, kerf);
  return { svg: sheetsToSvg(prep.sheets), dxf: sheetsToDxf(prep.sheets) };
}

function compare(file: string, actual: string) {
  const path = `${DIR}/${file}`;
  if (UPDATE || !existsSync(path)) {
    if (!UPDATE) throw new Error(`missing golden file ${path} (run with UPDATE_GOLDEN=1)`);
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, actual);
    return;
  }
  // byte-for-byte; a plain equality keeps the failure message short
  const same = readFileSync(path, 'utf8') === actual;
  expect(same, `${file} differs from the golden file`).toBe(true);
}

describe('golden exports', () => {
  for (const c of CASES)
    it(c.name, () => {
      const { svg, dxf } = exportsOf(c.make(), c.kerf);
      compare(`${c.name}.svg`, svg);
      compare(`${c.name}.dxf`, dxf);
    });
});

// An intended change to what an old file makes (the overhaul of 19 November: a crease folds in the
// middle of its corner, so old card and corrugated nets change on purpose): UPDATE_MIGRATED=1 writes
// the exports the migrated files now make. The project files themselves are never rewritten.
const MIGRATED = process.env.UPDATE_MIGRATED === '1';
function writeMigrated(name: string, svg: string, dxf: string) {
  writeFileSync(`${DIR}/${name}.svg`, svg);
  writeFileSync(`${DIR}/${name}.dxf`, dxf);
}

// Project files saved by the schema v5 code (before edge keys and sketches).
const V5 = [
  { file: 'v5-hand-ply-box.json', golden: 'hand-ply-box' },
  // saved with the 500 × 300 sheet: the file keeps it (its own export)
  { file: 'v5-hand-card-tray.json', golden: 'v5-hand-card-tray' },
  { file: 'v5-hand-ply-lean.json', golden: 'hand-ply-lean' },
  // saved before divider ends defaulted to tabs and slots on corrugated: the file keeps its slide fits (its own export)
  { file: 'v5-organiser-corr-1.6-lid.json', golden: 'v5-organiser-corr-1.6-lid' },
  { file: 'v5-stand-ply-3.json', golden: 'stand-ply-3' },
];

describe('v5 project files migrate to identical exports', () => {
  for (const v of V5)
    it(v.file, () => {
      const text = readFileSync(`${DIR}/${v.file}`, 'utf8');
      expect(JSON.parse(text).schemaVersion).toBe(5);
      const d = parseProject(text);
      const { svg, dxf } = exportsOf(d);
      if (MIGRATED) writeMigrated(v.golden, svg, dxf);
      expect(svg === readFileSync(`${DIR}/${v.golden}.svg`, 'utf8'), `${v.file} SVG`).toBe(true);
      expect(dxf === readFileSync(`${DIR}/${v.golden}.dxf`, 'utf8'), `${v.file} DXF`).toBe(true);
    });
});

// Project files saved by the schema v6 code (before rotation, schema v7), with
// the exports the v6 code made from them. Written once (GEN_V6=1) and never
// regenerated: they check the v6 → v7 migration.
const V6 = [
  { name: 'v6-ply-hex-through', make: v6PlyHexThrough },
  { name: 'v6-corr-foldover', make: v6CorrFoldover },
  { name: 'v6-card-gable', make: v6CardGable },
  { name: 'v6-ply-box', make: plyBox },
  { name: 'v6-organiser-ply-3-lid', make: () => templateDesign('organiser', PLY, { lid: 'liftoff' }) },
];

describe('v6 project files migrate to identical exports', () => {
  for (const v of V6)
    it(v.name, () => {
      const file = `${DIR}/${v.name}.json`;
      if (process.env.GEN_V6 === '1') {
        const d = v.make();
        writeFileSync(file, serializeProject(d));
        const { svg, dxf } = exportsOf(d);
        writeFileSync(`${DIR}/${v.name}.svg`, svg);
        writeFileSync(`${DIR}/${v.name}.dxf`, dxf);
      }
      const text = readFileSync(file, 'utf8');
      expect(JSON.parse(text).schemaVersion).toBe(6);
      const { svg, dxf } = exportsOf(parseProject(text));
      if (MIGRATED) writeMigrated(v.name, svg, dxf);
      expect(svg === readFileSync(`${DIR}/${v.name}.svg`, 'utf8'), `${v.name} SVG`).toBe(true);
      expect(dxf === readFileSync(`${DIR}/${v.name}.dxf`, 'utf8'), `${v.name} DXF`).toBe(true);
    });
});
