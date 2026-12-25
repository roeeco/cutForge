// The joint menu's pictures and words: one for every kind a joint can be given, on every kind of board.
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { connectionsFor, MATERIALS } from '../src/model/materials';
import { seamKinds } from '../src/model/seams';
import { JOINT_SHOTS, jointShot, jointWords } from '../src/ui/JointMenu';
import { en } from '../src/i18n/en';
import { he } from '../src/i18n/he';
import type { ConnectionKind, MaterialKind } from '../src/model/types';

/** Every kind the editor offers on a board: grown at some angle, or on a seam where two boards meet. */
const offered = (m: (typeof MATERIALS)[number]) => new Set<ConnectionKind>([...[45, 90, 120].flatMap((a) => connectionsFor(m, a)), ...(['corner', 'face', 'cross', 'laminate'] as const).flatMap((s) => seamKinds(m, s))]);

describe('the joint menu', () => {
  it('has a picture of every kind offered on every board, and lists the files there are', () => {
    for (const m of MATERIALS) for (const k of offered(m)) expect(jointShot(m.kind, k), `${m.id} ${k}`).not.toBeNull();
    for (const [kind, ks] of Object.entries(JOINT_SHOTS) as [MaterialKind, readonly ConnectionKind[]][]) {
      expect(readdirSync(`public/joints/${kind}`).sort()).toEqual(ks.map((k) => `${k}.webp`).sort());
      for (const k of ks) expect(existsSync(`public/${jointShot(kind, k)}`)).toBe(true);
    }
  });
  it('says what each is good for and what it costs, in both languages', () => {
    for (const m of MATERIALS)
      for (const k of [...offered(m), 'key' as const]) {
        const w = jointWords(m.kind, k)!;
        for (const key of [w.pro, w.con]) for (const cat of [en, he] as Record<string, string>[]) expect(cat[key], key).toBeTruthy();
      }
    expect(jointWords('plywood', 'fold')).not.toEqual(jointWords('card', 'fold'));
    expect(jointWords('card', 'closure')).toBeNull();
  });
});
