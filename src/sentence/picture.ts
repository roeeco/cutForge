// A design's small picture for a choice card: the design the words build, drawn once and kept (the last 300).
import type { MaterialProfile } from '../model/types';
import type { TemplateDef } from '../templates/types';
import { builtFor } from '../templates/structures/box';
import { designPicture } from '../views/picture';
import type { Value } from './resolve';

const pics = new Map<string, string | null>();
export function picture(def: TemplateDef, m: MaterialProfile, p: Record<string, Value>, w = 96, h = 64): string | null {
  const key = JSON.stringify([def.id, m.id, m.thickness, p, w]);
  if (!pics.has(key)) {
    let src: string | null = null;
    try {
      // a tray in the list holds a few sweets, so it reads as what it is for
      src = designPicture(builtFor(def, m, p), w, h, { prop: def.id === 'tray' ? 'sweets' : undefined });
    } catch {
      src = null;
    }
    if (pics.size > 300) pics.delete(pics.keys().next().value!);
    pics.set(key, src);
  }
  return pics.get(key) ?? null;
}

