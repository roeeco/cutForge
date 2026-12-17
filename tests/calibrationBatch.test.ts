import { expect, it } from 'vitest';
import { batchExport, productionBatches } from '../src/export/batch';
import { projectBatches } from '../src/export/project';
import { addRootPanel, createDesign } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';

const ply = MATERIALS.find((m) => m.id === 'ply-3')!;
function board(kerf: number) {
  const design = createDesign({ ...ply, kerf, id: 'ply-custom' });
  addRootPanel(design, 0, 0, 50, 40);
  return design;
}

it('splits equal thickness submissions with different kerfs despite their matching profile IDs', () => {
  const a = board(0.12), b = board(0.18);
  const items = [{ id: '1', label: 'One', design: a }, { id: '2', label: 'Two', design: b }];
  expect(batchExport(items, 'compensated')).toEqual({ error: 'mixed' });
  const batches = productionBatches(items, 'compensated');
  expect(batches.map((g) => g.material.kerf)).toEqual([0.12, 0.18]);
  expect(batches.map((g) => g.number)).toEqual([1, 2]);
  expect(batches.every((g) => 'sheets' in g.result && g.result.sheets.length === 1)).toBe(true);
  expect(projectBatches([a, b])).toHaveLength(2);
  b.material.kerf = a.material.kerf;
  expect(projectBatches([a, b])).toHaveLength(1);
  b.sheetMargin += 1;
  expect(projectBatches([a, b])).toHaveLength(2);
});

it('refuses a mixed-material design with a specific reason', () => {
  const design = board(0.12);
  const other = addRootPanel(design, 0, 0, 30, 30);
  design.panels[other].material = MATERIALS[0].id;
  expect(batchExport([{ id: 'mix', label: 'Mixed', design }])).toEqual({ error: 'mixedDesign' });
});
