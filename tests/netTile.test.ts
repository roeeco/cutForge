// ONE_FRAME_PLAN.md U9: the flat pieces beside the model. Every piece once, flat, laid out to fit a small tile; a
// point in a piece of several boards names the board under it; on at every level unless a view setting turns it off.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { useStore } from '../src/store/store';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, setMaterial, solve } from '../src/model/ops';
import { pieceCopies } from '../src/model/pack';
import { defaults, generate, templateById } from '../src/templates/registry';
import { boardAt, tileLayout } from '../src/views/NetTile';
import { featureState } from '../src/easy/features';
import { translate } from '../src/i18n';
import { applyX } from '../src/geom/vec';

const s = () => useStore.getState();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const box = (m = PLY) => generate(templateById('box')!, m, defaults(templateById('box')!));

beforeEach(() => s().setPrefs({ mode: 'quick', modeLocked: false, netTile: undefined }));

describe('the tile’s layout', () => {
  it('nothing to draw before there is a piece', () => {
    expect(tileLayout(createDesign())).toBeNull();
  });

  it('every piece once, side by side without overlapping, inside the layout’s size', () => {
    const d = box();
    const l = tileLayout(d)!;
    const keys = pieceCopies(d).filter((c) => c.copy === 0).map((c) => c.key).sort();
    expect(l.pieces.map((p) => p.copy.key).sort()).toEqual(keys);
    for (const p of l.pieces) {
      expect(p.ox + p.copy.w).toBeLessThanOrEqual(l.W + 1e-6);
      expect(p.oy + p.copy.h).toBeLessThanOrEqual(l.H + 1e-6);
    }
    for (const a of l.pieces)
      for (const b of l.pieces)
        if (a !== b) expect(a.ox + a.copy.w <= b.ox || b.ox + b.copy.w <= a.ox || a.oy + a.copy.h <= b.oy || b.oy + b.copy.h <= a.oy).toBe(true);
  });

  it('copies of a piece are drawn once', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    const id = addRootPanel(d, 0, 0, 80, 60);
    d.pieces[id] = { quantity: 3 };
    solve(d);
    expect(tileLayout(d)!.pieces).toHaveLength(1);
  });

  it('five boards of a plywood box fill a wide tile in rows, not one strip or one column', () => {
    const l = tileLayout(box(), 1.7)!;
    const rows = new Set(l.pieces.map((p) => p.oy)).size;
    expect(rows).toBeGreaterThan(1);
    expect(rows).toBeLessThan(5);
  });
});

describe('a piece of several boards', () => {
  it('a point inside one of its boards names that board', () => {
    const d = box(CARD);
    const l = tileLayout(d)!;
    const p = l.pieces.find((x) => x.copy.panels.length > 1)!;
    expect(p).toBeTruthy();
    for (const n of p.copy.panels) {
      const P = d.panels[n.panelId];
      const mid = applyX(n.xf, { x: P.w / 2, y: P.h / 2 });
      // piece-local to the tile's mm (y down)
      const at = { x: p.ox + mid.x - p.copy.origin.x, y: p.oy + p.copy.h - (mid.y - p.copy.origin.y) };
      expect(boardAt(d, p, at)).toBe(n.panelId);
    }
  });
});

describe('on at every level, unless turned off', () => {
  it('its feature row shows it in Guided, Quick build and Workshop', () => {
    for (const m of ['guided', 'quick', 'workshop'] as const) expect(featureState('net.tile', m)).toBe('show');
  });

  it('the view setting keeps it off, per browser', () => {
    expect(s().viewPrefs.netTile).toBeUndefined();
    s().setPrefs({ netTile: false });
    expect(s().viewPrefs.netTile).toBe(false);
  });

  it('the words, in both languages', () => {
    for (const k of ['tile.title', 'tile.show', 'tile.back', 'tile.expand', 'viewset.netTile'] as const) {
      expect(translate('he', k)).not.toBe(k);
      expect(translate('he', k)).not.toBe(translate('en', k));
    }
  });
});
