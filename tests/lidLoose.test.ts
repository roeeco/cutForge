// DIELINE_DNA_PLAN.md D4 item 4: a lid folded over its box that only rests on it, with no flap to hold it, is said
// (*Nothing holds this lid shut*, advice), and its fix gives it a tuck flap.
import { describe, expect, it } from 'vitest';
import { addRootPanel, addTray, autoConnect, createDesign, growPanel, setClosure, setEnding, setPanelSize, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { closureOf, sealOf } from '../src/model/closures';
import { validate } from '../src/model/validate';
import { blocking, canFix, fixIssue } from '../src/easy/fix';
import { fixLabel } from '../src/easy/fixPreview';
import { translate } from '../src/i18n';
import { defaults, generate, templateById } from '../src/templates/registry';

const [CARD, CORR16, , PLY] = MATERIALS;

/** A tray and a lid folded off its back wall's top, reaching its front wall. */
function lidded(m: typeof CARD) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 120, 80);
  addTray(d, base, 50);
  autoConnect(d);
  const back = Object.values(d.connections).find((c) => c.grown && c.a.panelId === base && c.a.edge === 'e2')!.b.panelId;
  const g = growPanel(d, back, 'e2', { height: 60, angle: 90, dir: 'up', kind: 'fold' })!;
  solve(d);
  const L = d.panels[g.panelId];
  // as deep as the front wall's inside face (as tests/closures.test.ts sizes it)
  let s = sealOf(d, L.id);
  for (const h of [40, 60, 70, 76, 78, 80]) {
    if (s) break;
    L.h = h;
    s = sealOf(d, L.id);
  }
  setPanelSize(d, L.id, undefined, s!.yIn);
  autoConnect(d);
  expect(sealOf(d, L.id)).toBeTruthy();
  if (m.kind !== 'plywood') expect(validate(d).filter(blocking)).toEqual([]);
  return { d, lid: L.id };
}
const loose = (d: ReturnType<typeof lidded>['d']) => validate(d).filter((i) => i.key === 'val.lidLoose');

describe('a lid nothing holds shut (val.lidLoose)', () => {
  for (const m of [CARD, CORR16]) {
    it(`${m.id}: a tuck lid is held; one that only rests is said, as advice, and its fix gives it a tuck flap`, () => {
      const { d, lid } = lidded(m);
      expect(loose(d)).toEqual([]);
      setClosure(d, lid, { style: 'rest' });
      solve(d);
      const [i] = loose(d);
      expect(i).toMatchObject({ target: { kind: 'panel', id: lid } });
      expect(blocking(i)).toBe(false);
      expect(canFix(i)).toBe(true);
      expect(translate('en', fixLabel(i))).toBe('Give it a tuck flap');
      expect(translate('en', i.key, { panel: 'Lid' })).toMatch(/^Nothing holds this lid shut/);
      expect(fixIssue(d, i)).toBe(true);
      expect(loose(d)).toEqual([]);
      expect(['tuck', 'tab']).toContain(closureOf(d, lid).style);
    });
  }

  it('a lid that rests but has a flap on a free edge is held by it', () => {
    const { d, lid } = lidded(CARD);
    setClosure(d, lid, { style: 'rest' });
    solve(d);
    expect(setEnding(d, lid, 'e1', 'tuck') || setEnding(d, lid, 'e3', 'tuck')).toBeTruthy();
    solve(d);
    expect(loose(d)).toEqual([]);
  });

  it('a folder box (FEFCO 0443, 0444): its end walls rest against the front, held by the lid; nothing is said', () => {
    const fb = templateById('folderBox')!;
    for (const hinge of ['back', 'front']) for (const m of [CARD, CORR16]) expect(loose(generate(fb, m, { ...defaults(fb), hinge }))).toEqual([]);
  });

  it('plywood: a lid resting on its box is how plywood lids close, and is not said', () => {
    const { d } = lidded(PLY);
    expect(loose(d)).toEqual([]);
  });
});
