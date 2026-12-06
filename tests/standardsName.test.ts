// STANDARD_LIBRARY_PLAN.md L4: the code stays with the design while its words are that package; after a hand edit
// took its settings away, *Based on* the code; the export's size line carries the code while it holds.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { stdById } from '../src/standards/entries';
import { buildStd } from '../src/standards/build';
import { heldCode, standardOf } from '../src/standards/name';
import { detachTemplate } from '../src/templates/detach';
import { regenerate } from '../src/templates/registry';
import { annotations } from '../src/export/annotate';
import { pieceCopies } from '../src/model/pack';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const CORR = MATERIALS.find((m) => m.id === 'corr-1.6')!;

describe('the code stays with the design', () => {
  it('a library mailer names FEFCO 0427 while its words hold', () => {
    const d = buildStd(stdById('fefco-0427')!, CORR)!;
    expect(standardOf(d)).toEqual({ code: 'FEFCO 0427', name: 'style.rollEndMailer', holds: true });
    expect(heldCode(d)).toBe('FEFCO 0427');
  });
  it('the same words on card are no FEFCO code; an ECMA carton on card says its own', () => {
    const d = buildStd(stdById('ecma-a20-20-03-01')!, CARD)!;
    expect(standardOf(d)?.code).toBe('ECMA A20.20.03.01');
    // a reverse tuck on corrugated is FEFCO 0211 (decision 4)
    expect(standardOf(buildStd(stdById('fefco-0211')!, CORR)!)?.code).toBe('FEFCO 0211');
  });
  it('a setting that makes it another package names that one, or none', () => {
    const d = buildStd(stdById('fefco-0427')!, CORR)!;
    const r = regenerate(d, { ...d.template!.params, lid: 'none' });
    expect(standardOf(r.design)?.code).toBe('FEFCO 0422');
    const s = regenerate(d, { ...d.template!.params, lid: 'liftoff', double: 'none' });
    expect(standardOf(s.design)).toBeNull();
  });
  it('after a hand edit took its settings away: based on the code', () => {
    const d = buildStd(stdById('fefco-0427')!, CORR)!;
    detachTemplate(d);
    expect(standardOf(d)).toEqual({ code: 'FEFCO 0427', name: 'style.rollEndMailer', holds: false });
    expect(heldCode(d)).toBeNull();
  });
  it("the export's size line carries the code while it holds", () => {
    const d = buildStd(stdById('fefco-0427')!, CORR)!;
    const c = pieceCopies(d)[0];
    expect(annotations(d, c, (id) => id).find((a) => a.kind === 'size')!.text.startsWith('FEFCO 0427 · ')).toBe(true);
    detachTemplate(d);
    expect(annotations(d, c, (id) => id).find((a) => a.kind === 'size')!.text.startsWith('FEFCO')).toBe(false);
  });
});
