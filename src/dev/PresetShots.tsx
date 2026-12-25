// The presets' pictures from the app's own 3D look (development only: `?presetshots`). The page draws one design at a
// time in the welcome screen's preview (`Preview3D`, bare: no floor grid, a see-through background, its soft shadow
// kept), and `tools/render-presets.mjs` drives it through `window.__presetShots`:
//   list(matId)       every card the welcome screen lists on that board, the kinds its Kind switch can show (a word
//                     away, and a word away from those), Guided's things and the missions, each with its file name
//   joints(matId)     the joint menu's pictures: each kind that board makes, on a small pair of boards
//   motions(matId)    *Make it move*'s pictures: each way a board can move, its frames side by side in one file
//   shot(matId, key, quality, steps)  that one, as a 420 × 280 WebP data URL (quality 0 to 1, 0.9 unless said;
//                     steps: how many levels of see-through it keeps, all unless said)
// Each preset is drawn at its own sizes (its structure's defaults, a variant's or a style's own), as the owner asked
// (19 December 2026), not at the words the welcome screen starts from. A carton with a bottom (a snap lock, a crash
// lock, a tuck from either panel, flaps) is drawn twice side by side, from above and from below, so kinds that differ
// only underneath show how they fold.
import { useEffect, useState } from 'react';
import { Preview3D, type Apart } from '../views/Preview3D';
import { profileById } from '../model/boards';
import type { Design } from '../model/types';
import type { Params } from '../templates/types';
import { defaults, generate, templateById } from '../templates/registry';
import { catalogueMissions, entryChoice, guidedCan, guidedEntries, plyCardOf, CATALOGUE, sentenceEntries, siblingsOf, variantOfValue, variantOfWords, type Card } from '../templates/catalogue';
import { styleById } from '../templates/styles';
import { guidedDesign } from '../templates/guidedDesigns';
import { startMission } from '../easy/missions';
import { jointShots, type JointShot } from './jointDesigns';
import { FRAMES, motionShots, type MotionShot } from './motionDesigns';

const W = 420, H = 280, SCALE = 2;

/** `key` as `presetManifest.ts` names it, `file` as `public/presets/<material>/` does. */
type Item = { key: string; file: string };

/** The joint menu's pictures, by material and key: the view and how far its boards are drawn apart. */
const jointLook = new Map<string, JointShot>();

/** The movements' pictures, by material and key. */
const films = new Map<string, MotionShot>();

/** The designs `list` found, by material and key, for `shot` to draw. */
const made = new Map<string, () => Design>();

type View = readonly [number, number, number];
type Shown = { d: Design; view: View; half: boolean; shadow: number; apart?: Apart; trial?: Record<string, number> };
const ABOVE: View = [1, 1, 1], BELOW: View = [1, -2, 1];

let setShown: ((s: Shown | null) => void) | null = null;
let drawn: (() => void) | null = null;

/** The welcome screen's first words (an open box at its defaults), as the list is worked out from. */
const firstWords = () => defaults(templateById('box')!);

function list(matId: string): Item[] {
  const m = profileById(matId)!;
  const p = firstWords();
  const out: Item[] = [];
  const add = (key: string, file: string, build: () => Design) => {
    if (made.has(`${matId}|${key}`)) return;
    made.set(`${matId}|${key}`, build);
    out.push({ key, file });
  };
  const kinds: Design[] = [];
  const cards = new Map<string, Card>();
  const tryMake = (id: string, params: Params): Design | null => {
    try {
      return generate(templateById(id)!, m, params);
    } catch {
      return null;
    }
  };
  for (const value of sentenceEntries(m, p)) {
    const at = variantOfValue(value);
    const first = entryChoice(value, m, p);
    if (!at || !first) continue;
    // its own sizes: the structure's defaults, with the variant's own (a style's own sizes are its choice's)
    const c = entryChoice(value, m, { ...defaults(templateById(first.id)!), ...(at.v.own ?? {}) }) ?? first;
    const d = tryMake(c.id, c.params);
    if (!d) continue;
    add(at.card.id, `${at.card.id}.webp`, () => d);
    kinds.push(d);
    cards.set(at.card.id, at.card);
    const ply = m.kind === 'plywood' ? plyCardOf(at.v.id) : null;
    if (ply) cards.set(ply.card.id, ply.card);
  }
  // the kinds the Kind switch shows, from each card's design and then from each kind's own (two words away)
  for (let round = 0; round < 2; round++) {
    const next: Design[] = [];
    for (const d of kinds.splice(0)) {
      for (const s of siblingsOf(d)) {
        if (made.has(`${matId}|v:${s.v.id}`)) continue;
        const k = tryMake(s.id, s.params);
        if (!k) continue;
        add(`v:${s.v.id}`, `sub-${s.v.id}.webp`, () => k);
        next.push(k);
      }
    }
    kinds.push(...next);
  }
  // (and the cards whose kinds are on a structure those designs are: on 4 mm board a box with flaps is a carton, its
  // Kind switch the tuck carton's, whose card that board does not list)
  const structures = new Set([...made.values()].map((b) => b().template?.id));
  for (const card of CATALOGUE) if (card.variants.some((v) => v.structure && structures.has(v.structure))) cards.set(card.id, card);
  // and every other kind of those cards, as the Kind switch shows it once the words come to it (a mailer's rolled
  // walls), at its own sizes; a kind this board makes as another is left out
  for (const card of cards.values()) {
    for (const v of card.variants) {
      if (v.solid || v.sentence === false || made.has(`${matId}|v:${v.id}`)) continue;
      const structure = v.structure ?? (v.style ? styleById(v.style)?.structure : undefined);
      const def = structure ? templateById(structure) : undefined;
      if (!def) continue;
      const value = v.style ? `style:${v.style}` : def.id;
      const base = { ...defaults(def), ...(v.words ?? {}), ...(v.own ?? {}) };
      const its = (p: Params) => {
        const c = entryChoice(value, m, p);
        return c && c.id === def.id && variantOfWords(def, c.params)?.v.id === v.id ? tryMake(c.id, c.params) : null;
      };
      let k = its(base);
      // a structure's plain kind whose defaults are a named style (a carton at its defaults is the snap-lock tuck
      // carton): the nearest words that are none, one word changed, the last words first (a carton's bottom before
      // its top)
      if (!k && !v.style)
        for (const q of [...def.params].reverse()) {
          if (q.type !== 'choice' || !q.options) continue;
          for (const o of q.options) if (!k && String(o.value) !== String(base[q.key])) k = its({ ...base, [q.key]: o.value });
          if (k) break;
        }
      // and one no words make (every envelope's flaps are a named style; it is a design changed by hand): the plain
      // structure at its defaults
      if (!k && !v.style && !v.words) {
        const c = entryChoice(def.id, m, base);
        if (c && c.id === def.id) k = tryMake(c.id, c.params);
      }
      if (k) add(`v:${v.id}`, `sub-${v.id}.webp`, () => k!);
    }
  }
  // a card that plywood lists as another card's kind (the front-open box, in the open box) is still named by its own
  // card where the sentence shows the design it is: its first kind's picture
  for (const card of CATALOGUE) {
    const first = card.variants[0];
    const k = first && made.get(`${matId}|v:${first.id}`);
    if (k) add(card.id, `${card.id}.webp`, k);
  }
  // Guided's things and the missions
  for (const { v, g } of guidedEntries()) if (guidedCan(v, g, m)) add(`guided:${g.id}`, `guided-${g.id}.webp`, () => guidedDesign(v, g, m)!);
  for (const ms of catalogueMissions()) if (ms.materials.includes(m.kind)) add(`mission:${ms.id}`, `mission-${ms.id}.webp`, () => startMission(ms, m));
  return out;
}

/** Every joint kind that board makes, each on a small pair of boards (the joint menu's pictures: `jointDesigns.ts`). */
function joints(matId: string): Item[] {
  return Object.entries(jointShots(profileById(matId)!)).map(([k, j]) => {
    made.set(`${matId}|joint:${k}`, () => j.d);
    jointLook.set(`${matId}|joint:${k}`, j);
    return { key: `joint:${k}`, file: `${k}.webp` };
  });
}

function motions(matId: string): Item[] {
  return Object.entries(motionShots(profileById(matId)!)).map(([k, f]) => {
    made.set(`${matId}|motion:${k}`, () => f.d);
    films.set(`${matId}|motion:${k}`, f);
    return { key: `motion:${k}`, file: `${k}.webp` };
  });
}

/** A movement's frames, half a picture's size each (`.film` in styles.css plays them). */
async function film(f: MotionShot, quality: number, steps: number, shadow: number): Promise<string | null> {
  const one = document.createElement('canvas'), all = document.createElement('canvas');
  one.width = W;
  one.height = H;
  const w = W * 0.6, h = H * 0.6;
  all.width = w * FRAMES;
  all.height = h;
  const g = one.getContext('2d')!, to = all.getContext('2d')!;
  to.imageSmoothingQuality = 'high';
  for (let i = 0; i < FRAMES; i++) {
    g.clearRect(0, 0, W, H);
    if (!(await draw({ d: f.d, view: f.view, half: false, shadow, trial: { [f.id]: f.at(i) } }, g, 0, W))) return null;
    if (steps > 1) lighten(g, steps);
    to.drawImage(one, i * w, 0, w, h);
  }
  return all.toDataURL('image/webp', quality);
}

/** Is this a carton with a bottom that closes (its kinds differ underneath: a snap lock, a crash lock, a tuck from either panel)? */
function hasBottom(d: Design): boolean {
  const t = d.template;
  return !!t && t.id === 'carton' && !!t.params.bottom && t.params.bottom !== 'open';
}

async function draw(s: Shown, into: CanvasRenderingContext2D, x: number, w: number): Promise<boolean> {
  const done = new Promise<void>((r) => (drawn = r));
  setShown!(s);
  await done;
  // the soft shadow settles over a few frames
  for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => setTimeout(r, 250));
  const gl = document.querySelector<HTMLCanvasElement>('.preset-shot canvas');
  if (!gl) return false;
  into.drawImage(gl, x, 0, w, H);
  return true;
}

async function shot(matId: string, key: string, quality = 0.9, steps = 0, shadow = 1): Promise<string | null> {
  const build = made.get(`${matId}|${key}`);
  if (!build || !setShown) return null;
  const moving = films.get(`${matId}|${key}`);
  if (moving) return film(moving, quality, steps, shadow);
  const d = build();
  if (!d) return null;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const two = hasBottom(d);
  const joint = jointLook.get(`${matId}|${key}`);
  if (!(await draw({ d, view: joint?.view ?? ABOVE, half: two, shadow, apart: joint?.apart }, g, 0, two ? W / 2 : W))) return null;
  if (two && !(await draw({ d, view: BELOW, half: true, shadow }, g, W / 2, W / 2))) return null;
  if (steps > 1) lighten(g, steps);
  return c.toDataURL('image/webp', quality);
}

/**
 * Fewer steps of see-through (`steps` levels, the faintest dropped): the soft shadow and the edges' smoothing are most
 * of a picture's bytes, kept as they are (WebP keeps transparency without loss), and a few steps look the same small.
 */
function lighten(g: CanvasRenderingContext2D, steps: number) {
  const img = g.getImageData(0, 0, W, H), px = img.data, k = 255 / (steps - 1);
  for (let i = 3; i < px.length; i += 4) px[i] = px[i] < k / 2 ? 0 : Math.round(Math.round(px[i] / k) * k);
  g.putImageData(img, 0, 0);
}

(window as unknown as { __presetShots: unknown }).__presetShots = { list, joints, motions, shot };

export function PresetShots() {
  const [s, setS] = useState<Shown | null>(null);
  useEffect(() => {
    setShown = setS;
    return () => void (setShown = null);
  }, []);
  useEffect(() => {
    if (s) requestAnimationFrame(() => requestAnimationFrame(() => drawn?.()));
  }, [s]);
  const w = (s?.half ? W / 2 : W) * SCALE;
  return (
    <div className="preset-shot" style={{ width: w, height: H * SCALE, background: 'transparent' }} data-ready={!!setShown}>
      <Preview3D design={s?.d ?? null} bare dpr={1} view={s?.view ?? ABOVE} shadow={s?.shadow ?? 1} apart={s?.apart} trial={s?.trial} />
    </div>
  );
}
