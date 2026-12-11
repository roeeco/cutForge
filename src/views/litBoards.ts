// The boards a word is about, lit on a stage with the rest faded (the phone's stage and the desktop's spec card).
import type { Design } from '../model/types';
import { partRoles } from '../model/names';

/** A word's roles (`affects`) to the boards' roles on the built design. */
const ROLE: Record<string, string[]> = { base: ['base'], walls: ['body'], dividers: ['divider'], lid: ['lid', 'tuck'] };

/** The boards with these roles (`affects`), or null for none (nothing lit). */
export function litBoards(d: Design, affects: string[]): ReadonlySet<string> | null {
  if (!affects.length) return null;
  const want = new Set(affects.flatMap((a) => ROLE[a] ?? [a]));
  const roles = partRoles(d);
  const out = new Set<string>();
  for (const id of d.order) if (want.has(roles.get(id) ?? '')) out.add(id);
  return out.size ? out : null;
}
