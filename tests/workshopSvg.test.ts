// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { importSvg } from '../src/io/svgImport';
import { addLine, addPathShape, addRootPanel, createDesign, findDetail, findLine } from '../src/model/ops';
import { shapeOf } from '../src/ui/Toolbar';
import { useStore } from '../src/store/store';

describe('Workshop SVG import nested under Shapes', () => {
  it('maps tool "svg" via shapeOf and chooseShape in 3D and 2D', () => {
    expect(shapeOf('svg', 'click', false)).toEqual({ foot: 'svg', board: false });
    expect(shapeOf('svg', 'click', true)).toEqual({ foot: 'svg', board: true });

    const s = useStore.getState();
    s.setView('3d');
    s.chooseShape('svg', true);
    expect(useStore.getState().tool).toBe('svg');
    expect(useStore.getState().shapeFoot).toBe('svg');
    expect(useStore.getState().shapeBoard).toBe(true);

    s.chooseShape('svg', false);
    expect(useStore.getState().tool).toBe('svg');
    expect(useStore.getState().shapeBoard).toBe(false);

    // Works in 2D cut plan too (not gated by ONLY_3D)
    s.setView('2d');
    s.chooseShape('svg');
    expect(useStore.getState().tool).toBe('svg');
  });

  it('updates a pending SVG import operator and open lines via setShapeOp', () => {
    const d = createDesign();
    const pid = addRootPanel(d, 0, 0, 100, 100);
    const st = useStore.getState();
    st.replaceDesign(d, false);
    st.setView('3d');
    st.chooseShape('svg', false);
    st.setShapeOp('score');

    let detailId: string | null = null;
    let lineId: string | null = null;
    st.apply((x) => {
      detailId = addPathShape(x, pid, [[{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0, y: 0.5 }]], 50, 50, 20, 20, 'score');
      lineId = addLine(x, pid, [{ x: 40, y: 40 }, { x: 60, y: 60 }], 'crease', detailId ?? undefined);
    });
    st.beginPending({ kind: 'shape', ids: [detailId!, lineId!], panelId: pid });

    // Switching operator while SVG pending updates the pending path detail & open line
    useStore.getState().setShapeOp('engrave');
    const cur = useStore.getState();
    expect(cur.pending).not.toBeNull();
    expect(findDetail(cur.design, detailId!)?.detail.op).toBe('engrave');
    expect(findLine(cur.design, lineId!)?.line.type).toBe('engrave');

    useStore.getState().setShapeOp('cut');
    expect(findDetail(useStore.getState().design, detailId!)?.detail.op).toBe('cut');
  });

  it('preserves open SVG paths when keepOpen is true and keeps legacy behavior by default', () => {
    const openOnly = `<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 L20 0 L20 10"/><line x1="0" y1="10" x2="20" y2="10"/></svg>`;
    expect(importSvg(openOnly)).toEqual({ error: 'noClosed' });

    const kept = importSvg(openOnly, undefined, { keepOpen: true });
    expect('error' in kept).toBe(false);
    if ('error' in kept) return;
    expect(kept.polys).toEqual([]);
    expect(kept.openPaths).toHaveLength(2);
    expect(kept.w).toBeCloseTo(20, 6);
    expect(kept.h).toBeCloseTo(10, 6);
    expect(kept.problems).not.toContain('openDropped');
    // Unit-box normalized (-0.5..0.5, y-up)
    expect(kept.openPaths![0][0]).toEqual({ x: -0.5, y: 0.5 });
    expect(kept.openPaths![1][1]).toEqual({ x: 0.5, y: -0.5 });

    // Mixed closed + open SVG keeps both when keepOpen is true
    const mixed = `<svg xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="20" height="20"/><polyline points="0,10 10,20 20,10"/></svg>`;
    const res = importSvg(mixed, undefined, { keepOpen: true });
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    expect(res.polys).toHaveLength(1);
    expect(res.openPaths).toHaveLength(1);
  });
});
