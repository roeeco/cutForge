// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { wheelFits, wheelFromLayer, placeWheel, wheelPoint } from '../src/popup/attachments';
import { fabricationDesign, cuttingFile, loadArtwork } from '../src/popup/fabrication';
import { blank, newLayer } from '../src/popup/model';
import { loadBook, recoveryBook, saveBook } from '../src/popup/session';
import { prepareExport } from '../src/export/prepare';
import { contourBBox } from '../src/geom/vec';

const art = { id: 'sample:pine', name: 'Pine', w: 100, h: 100 };
const key = 'cutforge.popup.book.v1';
beforeEach(() => { localStorage.clear(); loadBook("Empty"); });

it.each(['floor', 'back'] as const)('uses one host bore, one printed rotor and the corresponding %s page pose', async (face) => {
  const orig = blank('Mechanisms');
  const layer = newLayer(art, face, orig.size.width / 2, 56, orig.size);
  const book = { ...orig, layers: [layer] };
  const wheel = { ...wheelFromLayer(book, layer), radius: 13, centre: { x: 65, y: 40 } };
  const applied = placeWheel(book, wheel);
  expect(applied.layers).toEqual([]);
  expect(applied.attachments).toEqual([wheel]);
  expect(wheelPoint(wheel, 65, 40, 90)).toEqual(face === 'floor' ? { x: 65, y: 40, z: 0 } : { x: 65, y: 40 * Math.cos(Math.PI / 2), z: 40 });
  const { design, spread } = fabricationDesign(applied, 'hand');
  const centre = design.panels[spread].details.find((d) => d.id === 'host-' + wheel.id)!;
  expect(centre.cx).toBe(65);
  expect(centre.cy).toBe(orig.size.depth + (face === 'floor' ? -40 : 40));
  const prepared = prepareExport(design);
  const holes = prepared.sheets.flatMap((s) => s.contours.filter((c) => c.role === 'hole'));
  const diameters = holes.map((c) => {
    const b = contourBBox(c.contour);
    return Math.round((b.maxX - b.minX) * 1000) / 1000;
  }).sort();
  expect(diameters).toEqual([3.7, 4]);
  expect(prepared.sheets.flatMap((s) => s.prints ?? [])).toHaveLength(1);
  expect((await loadArtwork(applied)).has(art.id)).toBe(true);
  expect(cuttingFile(fabricationDesign(applied, 'cutter').design)).toContain('M18 14 A4 4');
  expect(saveBook(applied)).toBe(true);
  expect(loadBook('Fallback').attachments).toEqual([wheel]);
});

it('blocks the spine, unsupported spread types, and colliding closed footprints', () => {
  const book = blank('Book');
  const l = newLayer(art, 'back', 70, 30, book.size);
  const wheel = wheelFromLayer(book, l);
  expect(wheelFits(book, { ...wheel, centre: { x: 60, y: 1 } })).toBe(false);
  expect(wheelFits({ ...book, mode: 'vslot' }, wheel)).toBe(false);
  expect(wheelFits({ ...book, attachments: [wheel] }, {
    ...wheel, id: 'other', host: { kind: 'page', face: 'floor' },
  })).toBe(false);
});

it('backs up older books and keeps the raw bytes of a newer book', () => {
  const old = JSON.stringify({ version: 2, title: 'Previous', layers: [], mechanisms: [] });
  localStorage.setItem(key, old);
  const current = loadBook('Fallback');
  expect(current.version).toBe(3);
  expect(current.attachments).toEqual([]);
  expect(saveBook(current)).toBe(true);
  expect(localStorage.getItem('cutforge.popup.book.backup')).toBe(old);
  const unknown = '{"version":99,"title":"Future","layers":[]}';
  localStorage.setItem(key, unknown);
  expect(loadBook('Fallback').title).toBe('Previous');
  expect(saveBook(blank('Empty'))).toBe(false);
  expect(recoveryBook()).toBe(unknown);
  expect(localStorage.getItem(key)).toBe(unknown);
});
