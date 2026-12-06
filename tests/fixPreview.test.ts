// The export check's problems as the student reads them (Workshop M5, src/easy/fixPreview.ts): each names its boards,
// says what it does, is shown where it can be seen, and its fix is named by what it does and says beforehand what it
// will change. Worked out on a copy: the design itself is never changed by a preview.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';
import { paramsFor } from '../src/templates/dielines';
import { addDetail, addRootPanel, createDesign, setMaterial, solve } from '../src/model/ops';
import { gluedFlaps } from '../src/model/foldChecks';
import { validate, type Issue } from '../src/model/validate';
import { fixIssue } from '../src/easy/fix';
import { flapWidth } from '../src/model/jointDefaults';
import { pieceKeyOf } from '../src/model/pieces';
import { panelLabel } from '../src/model/names';
import { translate } from '../src/i18n';
import { describeChanges, fixLabel, issueEffect, issueParts, issueWhere, previewFix, previewFixAll } from '../src/easy/fixPreview';
import type { Design, MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const PLY = mat('ply-3');
const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate('en', k, v);
const he = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate('he', k, v);
const issue = (d: Design, key: string) => validate(d).find((i) => i.key === key) as Issue;
const styled = (id: string, m: MaterialProfile): Design => {
  const s = styleById(id)!;
  return generate(templateById(s.structure)!, m, paramsFor(s, { w: 80, d: 55, h: 100, material: m })!);
};
const ply = () => {
  const d = createDesign();
  setMaterial(d, PLY);
  return d;
};

/** A carton with a hole where its side seam's glue flap lies. */
function holed() {
  const d = styled('rte', CARD);
  const f = gluedFlaps(d).find((x) => d.connections[x.conn].kind === 'glue' && !d.connections[x.conn].grown)!;
  const cx = f.poly.reduce((s, q) => s + q.x, 0) / f.poly.length,
    cy = f.poly.reduce((s, q) => s + q.y, 0) / f.poly.length;
  addDetail(d, f.panel, 'circle', 'cut', cx, cy, 4, 4);
  solve(d);
  return { d, f };
}

describe('a problem as the student reads it', () => {
  it('a glue flap over a hole: both boards named, what it does, Narrow the flap, and by how much beforehand', () => {
    const { d, f } = holed();
    const i = issue(d, 'val.flapCovers');
    expect(i).toBeTruthy();
    expect(issueParts(d, i).sort()).toEqual([f.panel, f.owner].sort());
    expect(issueWhere(i)).toBe('3d');
    expect(issueEffect(i)).toBe('eff.flapShows');
    expect(fixLabel(i)).toBe('fix.narrowFlap');
    const before = JSON.stringify(d);
    const name = (id: string) => panelLabel(d, id, en);
    const p = previewFix(d, i, name);
    // the design is as it was
    expect(JSON.stringify(d)).toBe(before);
    expect(p.ok).toBe(true);
    const c = p.changes.find((x) => x.key === 'fixd.flap')!;
    expect(c).toBeTruthy();
    const w0 = flapWidth(d, d.connections[f.conn]);
    expect(Number(c.vars.w0)).toBeCloseTo(w0, 1);
    expect(Number(c.vars.w)).toBeLessThan(w0);
    // what the fix then does is what was said
    const work = JSON.parse(JSON.stringify(d)) as Design;
    expect(fixIssue(work, i)).toBe(true);
    expect(flapWidth(work, work.connections[f.conn])).toBeCloseTo(Number(c.vars.w), 1);
    // said with the boards' names, in both languages
    const said = describeChanges(en, p.changes);
    expect(said).toMatch(/glue flap between .+ and .+ becomes [\d.]+ mm wide \(now [\d.]+ mm\)/);
    expect(said).not.toContain('t:');
    expect(describeChanges(he, p.changes)).toContain('דש ההדבקה');
  });

  it('a board too big for its sheet: Shrink to fit the sheet, with its new size said beforehand; shown on the sheet', () => {
    const d = ply();
    const b = addRootPanel(d, 0, 0, PLY.sheetW + 50, 100);
    solve(d);
    const i = issue(d, 'val.tooBig');
    expect(issueParts(d, i)).toEqual([b]);
    expect(issueWhere(i)).toBe('sheet');
    expect(issueEffect(i)).toBe('eff.tooBig');
    expect(fixLabel(i)).toBe('fix.shrink');
    const p = previewFix(d, i, (id) => panelLabel(d, id, en));
    expect(p.ok).toBe(true);
    expect(p.changes[0].key).toBe('fixd.size');
    expect(Number(p.changes[0].vars.w)).toBeLessThan(Number(p.changes[0].vars.w0));
    expect(Number(p.changes[0].vars.w0)).toBeCloseTo(PLY.sheetW + 50, 0);
  });

  it('a piece placed by hand off its sheet: Repack sheets, which places it again; the design does not change', () => {
    const d = ply();
    const a = addRootPanel(d, 0, 0, 100, 60);
    addRootPanel(d, 200, 0, 80, 50);
    solve(d);
    d.placements[`${pieceKeyOf(d, a)}#0`] = { sheet: 0, x: -40, y: 10, rot: 0, manual: true };
    const i = issue(d, 'val.offSheet');
    expect(issueWhere(i)).toBe('sheet');
    expect(issueEffect(i)).toBe('eff.offSheet');
    expect(fixLabel(i)).toBe('fix.repack');
    const p = previewFix(d, i, (id) => panelLabel(d, id, en));
    expect(p.changes.map((c) => c.key)).toEqual(['fixd.repack', 'fixd.repackManual']);
    expect(describeChanges(en, p.changes)).toBe(
      'Every piece is placed on the sheets again; the design does not change. 1 piece you placed by hand is placed again too.',
    );
  });

  it('many changes: the first few said, the rest counted, a hand placement always said', () => {
    const cs = [1, 2, 3, 4, 5].map((n) => ({ key: 'fixd.height' as const, vars: { panel: `Wall ${n}`, h: 40, h0: 50 } }));
    const said = describeChanges(en, [...cs, { key: 'fixd.repackManual', vars: { n: 2 } }]);
    expect(said).toContain('Wall 3');
    expect(said).not.toContain('Wall 4');
    expect(said).toContain('And 2 more changes.');
    expect(said).toContain('2 pieces you placed by hand are placed again too.');
  });

  it('Fix all says what it will change, made on a copy', () => {
    const d = ply();
    addRootPanel(d, 0, 0, PLY.sheetW + 50, 100);
    const a = addRootPanel(d, 0, 300, 100, 60);
    solve(d);
    d.placements[`${pieceKeyOf(d, a)}#0`] = { sheet: 0, x: -40, y: 10, rot: 0, manual: true };
    const before = JSON.stringify(d);
    const all = previewFixAll(d, (id) => panelLabel(d, id, en));
    expect(JSON.stringify(d)).toBe(before);
    expect(all.n).toBeGreaterThanOrEqual(1);
    expect(all.changes.some((c) => c.key === 'fixd.size')).toBe(true);
    // the piece placed by hand is placed again, whichever fix did it
    expect(all.changes.some((c) => c.key === 'fixd.repackManual')).toBe(true);
  });
});
