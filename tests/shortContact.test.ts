// "Touch but are not joined": said where a joint is missing, and not where two boards joined to the same third one meet
// at its corner over no more than their own thickness (a header standing up off a box's back wall).
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, createDesign, growPanel, setCustomHeight, setPanelSize, solve } from '../src/model/ops';
import { toWorld } from '../src/model/frame';
import { validate } from '../src/model/validate';
import type { Design } from '../src/model/types';

const said = (d: Design) => validate(d).map((i) => i.key).filter((k) => k.startsWith('val.notJoined'));
const corr = (id: string) => MATERIALS.find((x) => x.id === id)!;
const wallAt = (d: Design, base: string, edge: string) => Object.values(d.connections).find((c) => c.grown && c.a.panelId === base && c.a.edge === edge)!.b.panelId;

function box(m: (typeof MATERIALS)[number]) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 120, 80);
  addTray(d, base, 40);
  return { d, base };
}

describe('boards that touch over a short stretch', () => {
  for (const m of MATERIALS.filter((x) => x.kind !== 'plywood'))
    it(`a header off any wall says nothing: ${m.id}`, () => {
      for (const e of ['e0', 'e1', 'e2', 'e3']) {
        const { d, base } = box(m);
        expect(growPanel(d, wallAt(d, base, e), 'e2', { height: 35, angle: 180, dir: 'up', kind: 'fold' })).toBeTruthy();
        solve(d);
        expect(said(d), e).toEqual([]);
      }
    });

  it('a loose board that touches a wall over as little still says so', () => {
    const { d, base } = box(corr('corr-4'));
    // a board of its own standing on the corner of the back wall and nothing else
    const wall = d.panels[wallAt(d, base, 'e2')], loose = addRootPanel(d, 0, 0, 60, 60);
    solve(d);
    d.panels[loose].frame = { ...wall.frame, o: toWorld(wall.frame, wall.w - 5, wall.h) };
    expect(validate(d).filter((i) => i.key.startsWith('val.notJoined') && i.pair?.includes(loose)).length).toBeGreaterThan(0);
  });

  it('a side wall raised into the header is still reported', () => {
    const { d, base } = box(corr('corr-1.6'));
    const back = wallAt(d, base, 'e2'), side = wallAt(d, base, 'e1');
    growPanel(d, back, 'e2', { height: 35, angle: 180, dir: 'up', kind: 'fold' });
    setCustomHeight(d, side, true);
    setPanelSize(d, side, d.panels[side].w, d.panels[side].h + 6);
    solve(d);
    expect(d.panels[side].h).toBeGreaterThan(d.panels[back].h + 5);
    expect(validate(d).map((i) => i.key)).toContain('val.overlap');
  });
});
