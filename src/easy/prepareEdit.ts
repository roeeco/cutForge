// Pure edit settlement and validation pipeline (L1): extracted from store.ts so previews and commits execute the
// exact same settle -> solve/guard -> checkEdit sequence without store writes, dialogs, or microtasks.
import type { Design } from '../model/types';
import type { Issue } from '../model/validate';
import { settle } from '../model/derived';
import { autoConnect, solve } from '../model/ops';
import { isSculpture, restack } from '../sculpt/ops';
import { keepsCuttable, type Mode } from './features';
import { quickGuard, type GuardNote } from './guard';
import { checkEdit } from './afterEdit';

export type PreparedEdit = {
  design: Design;
  mended: Issue[];
  broke: Issue[];
  boxed: string[];
  cut: string[];
  guardNote: GuardNote | null;
};

/** Settle a draft after mutation (sculpt restack, solve + autoConnect or Quick build guardrails), with no side effects. */
export function settleEdit(before: Design, edited: Design, mode: Mode): { design: Design; guardNote: GuardNote | null } {
  let guardNote: GuardNote | null = null;
  const design = settle(edited, (d) => {
    if (isSculpture(d) && d.sculpt) restack(d.sculpt);
    if (isSculpture(d) && !d.outcome) return;
    if (!keepsCuttable(mode)) {
      solve(d);
      autoConnect(d);
      return;
    }
    const note = quickGuard(before, d);
    if (note) guardNote = note;
  });
  return { design, guardNote };
}

/** Run the full pure edit pipeline (settle + checkEdit repairs/blocking issues) and return the frozen result. */
export function prepareEdit(before: Design, edited: Design, mode: Mode): PreparedEdit {
  const { design: settled, guardNote } = settleEdit(before, edited, mode);
  if (!settled.order.length || (isSculpture(settled) && !settled.outcome)) {
    return { design: settled, mended: [], broke: [], boxed: [], cut: [], guardNote };
  }
  const c = checkEdit(before, settled);
  return { design: c.design, mended: c.mended, broke: c.broke, boxed: c.boxed, cut: c.cut, guardNote };
}
