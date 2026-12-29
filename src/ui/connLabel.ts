// What a joint kind is called for one connection: a tray's rounded corner in
// one piece reads "One piece", a plywood fold "Living hinge" (milestones 63,
// 64); every other kind its own name.
import type { Connection, ConnectionKind, Design } from '../model/types';
import { matOf } from '../model/materials';
import { slottableCorner } from '../model/slotCorners';
import type { MsgKey } from '../i18n';

/** A kind's name in a box's *Corners* list: a corner's half-lap is two walls slotted together. */
export const cornerKindKey = (kind: ConnectionKind): MsgKey => (kind === 'halflap' ? 'conn.slitslot' : (`conn.${kind}` as MsgKey));
/** The same, in a word or two. */
export const cornerKindShort = (kind: ConnectionKind): MsgKey => (kind === 'halflap' ? 'conn.short.slitslot' : (`conn.short.${kind}` as MsgKey));

/** A joint that is, or can be, a slit-slotted corner of a box (its half-lap is called by that name). */
export const slitCorner = (d: Design, c: Partial<Connection>): boolean => !!c.b && !!slottableCorner(d, c as Connection);

export function connKindKey(d: Design, c: Pick<Connection, 'a' | 'wing'> & Partial<Connection>, kind: ConnectionKind): MsgKey {
  if (kind === 'halflap' && slitCorner(d, c)) return cornerKindKey(kind);
  if (kind === 'fold' && c.wing) return 'conn.wingFold';
  if (kind === 'fold' && d.panels[c.a.panelId] && matOf(d, c.a.panelId).kind === 'plywood') return 'bend.hinge';
  return `conn.${kind}` as MsgKey;
}

/** Why a made model's joint is what it is (ONE_FRAME_PLAN.md U4), as one line under its kind; null when it has none to say. */
export function jointWhy(c: Pick<Connection, 'why'>): MsgKey | null {
  return c.why?.startsWith('joint.why.') ? (c.why as MsgKey) : null;
}
