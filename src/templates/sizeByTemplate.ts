// A box made from a template, resized in the Workshop (the bug hunt, 7 December 2026): its size fields stretched the
// boards by hand, so whatever the template had worked out from its sizes stayed as it was: a console's sloping panel
// came off its side walls, a coffin's and a heart's walls no longer met, an inner plate or ramp stood where the old
// walls were. A template that has the size as a setting is made again from its settings instead, as its settings card
// would make it, so everything it works out follows. Only when that gives exactly the size asked (and the other two as
// they were, and nothing worse); otherwise the edit is made by hand, as before.
import type { Design } from '../model/types';
import { boxSize, type BoxDims, type SizeAs } from '../model/boxSize';
import { validate } from '../model/validate';
import { choose } from '../sentence/resolve';
import { mainTray } from './structures/box';
import { isRectSketch } from '../model/edges';
import { regenerate, templateById } from './registry';

const DIMS: (keyof BoxDims)[] = ['w', 'd', 'h'];
/** The settings that may state each size, in the order tried (a coffin's length and width, a round box's size). */
const KEYS: Record<keyof BoxDims, string[]> = { w: ['width', 'length', 'size', 'diameter'], d: ['depth', 'width', 'length', 'size', 'diameter'], h: ['height'] };
const TOL = 0.05;

const issueKeys = (d: Design) => validate(d).map((i) => `${i.key}:${i.target.id}`);

/**
 * `edited`: the design as the hand edit leaves it (`before` resized by its field). If `before` is still its template's
 * and the edit changed one of its main box's sizes, the design made again from its settings with that size, when it
 * comes out at the edited size and the other two as they were; or, where the hand edit would break the box or only
 * stretch a shaped base, with the others as the template makes them for it (a heart's depth follows its width). Else
 * null.
 */
export function sizeByTemplate(before: Design, edited: Design): Design | null {
  const tpl = before.template && templateById(before.template.id);
  if (!tpl || !before.template) return null;
  const tray = mainTray(before);
  if (!tray || !edited.trays?.[tray]) return null;
  const as: SizeAs = before.sizeAs ?? 'outside';
  const was = boxSize(before, tray, as), want = boxSize(edited, tray, as);
  if (!was || !want) return null;
  const moved = DIMS.filter((k) => Math.abs(want[k] - was[k]) > TOL);
  // one size; or a shaped box's width and depth, stretched together by the hand edit (its width is the one asked)
  const shaped = moved.length === 2 && !moved.includes('h');
  if (moved.length !== 1 && !shaped) return null;
  const k = moved[0];
  // a base drawn as a shape (a heart, a round-ended box), which a hand edit only stretches
  const base = before.panels[before.trays[tray].baseId];
  const shapedBase = base?.sketch.kind === 'poly' && !isRectSketch(base);
  const params = before.template.params;
  const before0 = new Set(issueKeys(before));
  const clean = (d: Design) => issueKeys(d).every((x) => before0.has(x));
  const keys = KEYS[k].filter((key) => {
    const p = tpl.params.find((x) => x.key === key);
    return p && (p.type === 'number' || p.type === 'int') && Number.isFinite(Number(params[key]));
  });
  const attempt = (key: string, strict: boolean): Design | null => {
    // the setting moves as the size does (a setting stated inside or outside, a step or two to land on it exactly);
    // each next step by the rate the last one showed (a round-ended box's width moves its outside by about half as much)
    let last = Number(params[key]), lastGot = was[k];
    let guess = last + (want[k] - was[k]);
    for (let i = 0; i < 4; i++) {
      const c = choose(tpl, before.material, params, key, guess);
      if ('refused' in c) return null;
      // only the size: a change that moved other settings with it is not this edit
      if (c.changes.length) return null;
      const r = regenerate(before, c.params);
      if (r.lost.length) return null;
      const d = r.design;
      if (before.sizeAs) d.sizeAs = before.sizeAs;
      else delete d.sizeAs;
      const t2 = mainTray(d);
      const got = t2 ? boxSize(d, t2, as) : null;
      if (!got) return null;
      // the others as they were; loosely, those the hand edit kept (and a shaped board's other way across, which its
      // template draws with it: a heart as deep as it is wide)
      if (!DIMS.every((q) => q === k || (!strict && (moved.includes(q) || (shapedBase && q !== 'h'))) || Math.abs(got[q] - was[q]) <= TOL)) return null;
      if (Math.abs(got[k] - want[k]) <= TOL) return clean(d) ? d : null;
      // the setting did not move this size at all: not its setting
      if (Math.abs(got[k] - was[k]) <= TOL) return null;
      const rate = (got[k] - lastGot) / (guess - last);
      last = guess;
      lastGot = got[k];
      guess += (want[k] - got[k]) / (Number.isFinite(rate) && rate > 0.1 && rate < 10 ? rate : 1);
    }
    return null;
  };
  if (!shaped)
    for (const key of keys) {
      const d = attempt(key, true);
      if (d) return d;
    }
  if (clean(edited) && !shapedBase) return null;
  for (const key of keys) {
    const d = attempt(key, false);
    if (d) return d;
  }
  return null;
}
