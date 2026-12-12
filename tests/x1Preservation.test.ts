// X1: Cross-track mechanism preservation across smart FEFCO swaps + collision-free subgraph-only replacement.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { setBoxLid } from '../src/easy/lid';
import { setBoxSize } from '../src/model/boxSize';
import { addSpinMotion } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { scopeBox } from '../src/templates/layoutScope';
import { previewLayout } from '../src/templates/layoutPreview';
import { rolesOf } from '../src/templates/dielines';
import { useStore } from '../src/store/store';

const C16 = MATERIALS.find((m) => m.id === 'corr-1.6')!;
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('X1: mechanism preservation across layout swaps & subgraph replacement', () => {
  it('preserves a lid-mounted spinning dial and its helpers when swapping to another compatible lidded FEFCO style', () => {
    const d = createDesign(C16);
    const base = addRootPanel(d, 0, 0, 120, 90);
    const tray = addTray(d, base, 50)!;
    setBoxSize(d, tray, { w: 120, d: 90, h: 50 }, 'inside');
    solve(d);
    setBoxLid(d, tray, 'hinged');
    solve(d);

    const lidPanel = d.panels[rolesOf(d).get('lid')!]!;
    expect(lidPanel).toBeTruthy();

    // Mount a small rotating number dial on top of the lid
    const dial = addRootPanel(d, 300, 0, 36, 36);
    solve(d);
    const spin = addSpinMotion(d, lidPanel.id, dial, {
      at: { x: lidPanel.w / 2, y: lidPanel.h / 2 },
      moverAt: { x: 18, y: 18 },
      fastener: 'splitPin',
    })!;
    expect(motionIssues(d)).toEqual([]);

    const scope = scopeBox(d, tray)!;
    expect(scope.attachedMotions).toEqual([spin.id]);
    expect(scope.attachedMechPanels.has(dial)).toBe(true);
    expect(scope.canReplaceInPlace).toBe(true);

    // Swap to another FEFCO lidded carton (`trayLid` / `hingedTray` / `rollEndMailer`): dial & SpinMotion survive cleanly!
    const prev = previewLayout(d, 'workshop', 'trayLid', { sizeAs: 'inside' });
    if (!prev.ok) throw new Error(`Expected preview ok, got ${prev.reason}: ${prev.affected.join(',')}`);
    expect(prev.ok).toBe(true);
    if (prev.ok) {
      const nextMotors = Object.values(prev.result.motions ?? {});
      expect(nextMotors).toHaveLength(1);
      expect(prev.result.panels[dial]).toBeDefined();
      expect(prev.result.panels[dial].mate?.anchor.panelId).toBe(nextMotors[0].anchorId);
      expect(motionIssues(prev.result)).toEqual([]);

      // Commits identically via store.commitLayoutPreview
      const st = useStore.getState();
      st.replaceDesign(d);
      expect(st.commitLayoutPreview(prev)).toBe(true);
      expect(Object.keys(useStore.getState().design.motions ?? {})).toHaveLength(1);
    }
  });

  it('withholds an incompatible swap (style without lid anchor) with `dl.block.motionObstacle`', () => {
    const d = createDesign(C16);
    const base = addRootPanel(d, 0, 0, 120, 90);
    const tray = addTray(d, base, 50)!;
    setBoxSize(d, tray, { w: 120, d: 90, h: 50 }, 'inside');
    solve(d);
    setBoxLid(d, tray, 'hinged');
    solve(d);
    const lidPanel = d.panels[rolesOf(d).get('lid')!]!;

    const dial = addRootPanel(d, 300, 0, 36, 36);
    solve(d);
    addSpinMotion(d, lidPanel.id, dial, { fastener: 'splitPin' });

    // Open tray (`rolledTray` FEFCO 0422) has NO lid!
    const prev = previewLayout(d, 'workshop', 'rolledTray', { sizeAs: 'inside' });
    expect(prev.ok).toBe(false);
    if (!prev.ok) {
      expect(prev.reason).toBe('dl.block.motionObstacle');
    }
  });

  it('performs subgraph-only replacement preserving an unrelated second tray and loose board with collision-free IDs', () => {
    const d = createDesign(PLY);
    const base1 = addRootPanel(d, 0, 0, 120, 80);
    const tray1 = addTray(d, base1, 50)!;
    setBoxSize(d, tray1, { w: 120, d: 80, h: 50 }, 'inside');
    solve(d);

    const base2 = addRootPanel(d, 400, 0, 100, 70);
    const tray2 = addTray(d, base2, 35)!;
    const loose = addRootPanel(d, 0, 260, 45, 30);
    solve(d);

    // Default replace still protects unrelated trays (L0 behavior intact)
    const defaultBlocked = previewLayout(d, 'workshop', 'openTray', { trayId: tray1, sizeAs: 'inside' });
    expect(defaultBlocked.ok).toBe(false);
    if (!defaultBlocked.ok) expect(defaultBlocked.reason).toBe('dl.block.otherBox');

    // Explicit subgraphReplace: true replaces only tray1 while preserving tray2 & loose board untouched
    const sub = previewLayout(d, 'workshop', 'openTray', { trayId: tray1, sizeAs: 'inside', subgraphReplace: true });
    expect(sub.ok).toBe(true);
    if (sub.ok) {
      expect(sub.result.trays[tray2]).toBeDefined();
      expect(sub.result.panels[base2]?.w).toBe(100);
      expect(sub.result.panels[loose]?.w).toBe(45);
      expect(sub.result.panels[loose]?.h).toBe(30);
      // Every panel in order exists uniquely
      expect(new Set(sub.result.order).size).toBe(sub.result.order.length);
    }
  });
});
