// Card on the 3D stage is coloured by its part in the box (after pacxio's preview): `partRoles` names each board's.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { partRoles } from '../src/model/names';
import { stageColors } from '../src/views/palette';

const CARD = MATERIALS[0], CORR = MATERIALS[1];
const make = (id: string, m = CARD) => {
  const t = templateById(id)!;
  return generate(t, m, defaults(t));
};

describe('a board’s part in its box', () => {
  it('a box: its base, its walls; an organiser’s dividers', () => {
    expect(Object.fromEntries(partRoles(make('box')))).toEqual({ 't:base': 'base', 't:wall-e0': 'body', 't:wall-e1': 'body', 't:wall-e2': 'body', 't:wall-e3': 'body' });
    const org = partRoles(make('organiser'));
    expect([...org].filter(([, r]) => r === 'divider').map(([id]) => id)).toEqual(['t:divX1', 't:divX2', 't:divY1']);
  });

  it('a carton’s top and a mailer’s lid are lids, the mailer’s tuck a tuck', () => {
    expect(partRoles(make('carton')).get('t:tray1/top')).toBe('lid');
    const m = partRoles(make('mailer'));
    expect([m.get('t:lid'), m.get('t:tuck'), m.get('t:front')]).toEqual(['lid', 'tuck', 'body']);
  });

  it('is worked out once for each design', () => {
    const d = make('box');
    expect(partRoles(d)).toBe(partRoles(d));
  });

  it('colours card by it, and corrugated by its material alone', () => {
    const d = make('box');
    const base = stageColors(d, 't:base', 0, 'base').face, wall = stageColors(d, 't:wall-e0', 0, 'body').face;
    expect(base.g).toBeGreaterThan(base.r);
    expect(wall.r).toBeGreaterThan(wall.b);
    const c = make('box', CORR);
    expect(stageColors(c, 't:base', 0, 'base').face.getHex()).toBe(stageColors(c, 't:base', 0, 'body').face.getHex());
  });
});
