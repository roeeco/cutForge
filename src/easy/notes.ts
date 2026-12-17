// Warnings that do not stop a cut (shown as notes, not as things to fix). Its own module so the
// template structures can ask for it without importing the fixes (which import the templates).
// milestone 184: a board split with puzzle keys (asked for) is a note
// a flap that comes in as the box closes lying behind a window (a tuck inside the front wall, dust flaps under the
// lid): it shows through it, as a glued one would, but nothing holds it there and the box still cuts and closes
// a lid that only rests on its box, with no flap to hold it (DIELINE_DNA_PLAN.md D4 item 4): it opens if the box tips
export const NOTE_KEYS = new Set(['val.split', 'val.bevel', 'val.keyed', 'val.dustCovers', 'val.lidLoose', 'val.motionClearance']);
