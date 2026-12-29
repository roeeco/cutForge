// The owner, 29 December 2026: Joints starts open in the design settings, also for a browser that saved every section's
// state when only one was touched; a viewer who closes it keeps it closed.
import { expect, it } from 'vitest';
import { defaultPrefs } from '../src/store/store';

it('a saved "Joints closed" from before is dropped once, and kept from then on', () => {
  const old = { mode: 'workshop', sections: { template: true, joints: false, material: false, snapping: true, 'quick.base.lid': true } };
  const p = defaultPrefs(JSON.stringify(old));
  expect(p.sections).toEqual({ template: true, material: false, snapping: true, 'quick.base.lid': true });
  const closed = defaultPrefs(JSON.stringify({ ...p, sections: { ...p.sections, joints: false } }));
  expect(closed.sections?.joints).toBe(false);
  expect(defaultPrefs(null).sections).toBeUndefined();
});
