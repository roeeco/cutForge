// The plywood list reordered (PLYWOOD_PRESETS_PLAN.md §6, P1): seven groups in order, cards that take others in as
// kinds, every card of today still reachable, and the card and corrugated lists as they were.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, restructure, templateById } from '../src/templates/registry';
import { CATALOGUE, recognise, siblingsOf, entryGroupKey, entryLabel, plyCardOf, plyCatalogue, sentenceCandidates, sentenceEntries } from '../src/templates/catalogue';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;
const P = defaults(templateById('box')!);

describe('the plywood list (P1)', () => {
  it('places every catalogue card that plywood makes; none is left under More', { timeout: 300_000 }, () => {
    const entries = sentenceEntries(PLY, P);
    const groups = entries.map((v) => entryGroupKey(v));
    expect(groups).not.toContain('style.group.more');
    // the groups in order, each once
    const order = groups.filter((g, i) => g !== groups[i - 1]);
    expect(order).toEqual(['ply.group.everyday', 'ply.group.gift', 'ply.group.bent', 'ply.group.crates', 'ply.group.desk', 'ply.group.shelves', 'ply.group.games']);
    // 46 once the four new designs are built (Basket and Wavy planter are, P3), down from 62; 47 with the arched-lid
    // box (plan 5d), a card of its own in the bent group
    expect(entries.length).toBeGreaterThanOrEqual(42);
    expect(entries.length).toBeLessThanOrEqual(47);
  });

  it('every variant plywood listed before is still a kind on some plywood card', { timeout: 300_000 }, () => {
    const listed = new Set(sentenceCandidates(PLY, P).map((c) => c.v.id));
    const before = CATALOGUE.flatMap((c) => c.variants.map((v) => v.id));
    for (const id of before) if (!listed.has(id)) continue;
    for (const id of listed) expect(plyCardOf(id), id).not.toBeNull();
    // and each variant is on one plywood card only
    const seen = new Map<string, string>();
    for (const g of plyCatalogue()) for (const c of g.cards) for (const v of c.variants) {
      expect(seen.get(v.id), `${v.id} on ${seen.get(v.id)} and ${c.id}`).toBeUndefined();
      seen.set(v.id, c.id);
    }
  });

  it('a merged card shows its kinds: the organiser takes the scoop tray, the crate is its own card', () => {
    expect(plyCardOf('scoopTray')?.card.id).toBe('organiser');
    expect(plyCardOf('crate')?.card.id).toBe('crate');
    expect(plyCardOf('crate')?.group).toBe('crates');
    expect(plyCardOf('box')?.card.variants.some((v) => v.id === 'crate')).toBe(false);
    expect(plyCardOf('penCup')?.card.id).toBe('penHolder');
    expect(plyCardOf('roundBox')?.card.id).toBe('bentWall');
    expect(plyCardOf('diceBox')?.card.id).toBe('hingedBox');
  });

  it('the list names a merged card by its own word, its kinds under it', { timeout: 300_000 }, () => {
    const entries = sentenceEntries(PLY, P, 'box');
    const org = entries.find((v) => plyCardOf(String(v).replace(/^style:/, ''))?.card.id === 'organiser' || String(v) === 'organiser');
    expect(org).toBeDefined();
    const lab = entryLabel(org!, 'box');
    expect(lab.card).toBe('card.organiser.word');
    expect(lab.kinds!.length).toBeGreaterThan(2);
  });

  it('card keeps the catalogue groups', { timeout: 300_000 }, () => {
    const groups = sentenceEntries(CARD, P).map((v) => entryGroupKey(v));
    expect(groups.every((g) => g.startsWith('style.group.'))).toBe(true);
    expect(groups[0]).toBe('style.group.boxes');
  });

  it("a merged card's Kind switch reaches its kinds on other structures, and switching builds them", { timeout: 300_000 }, () => {
    const org = templateById('dividerTray')!;
    const d = generate(org, PLY, defaults(org));
    const sib = siblingsOf(d);
    const ids = sib.map((s) => s.v.id);
    expect(ids).toContain('dividerTray');
    expect(ids).toContain('scoopTray');
    const scoop = sib.find((s) => s.v.id === 'scoopTray')!;
    expect(scoop.id).toBe('scoopTray');
    const r = restructure({ ...d, name: 'Mine' }, scoop.id, scoop.params);
    expect(r.design.template?.id).toBe('scoopTray');
    expect(r.design.name).toBe('Mine');
    expect(r.design.id).toBe(d.id);
    expect(recognise(r.design)?.v.id).toBe('scoopTray');
    expect(r.lost).toEqual([]);
    // on card, the switch stays within the structure
    const box = templateById('box')!;
    const c = generate(box, CARD, defaults(box));
    expect(siblingsOf(c).every((s) => s.id === 'box')).toBe(true);
  });

  it("the open box's kinds on plywood leave the crate to its own card", { timeout: 300_000 }, () => {
    const box = templateById('box')!;
    const d = generate(box, PLY, defaults(box));
    const ids = siblingsOf(d).map((s) => s.v.id);
    expect(ids).not.toContain('crate');
    expect(ids).toContain('frontOpen');
  });
});
