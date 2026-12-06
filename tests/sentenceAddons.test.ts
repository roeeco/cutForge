// Every word a sentence can add (an add-on, `ParamDef.addon`) is said by a clause, `sen.add.<word>`, in English and
// Hebrew: the key is built at run time, so the dictionaries' type does not check it (the hang tab's was missing).
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../src/templates/registry';
import { en } from '../src/i18n/en';
import { he } from '../src/i18n/he';

describe("the sentence's added words", () => {
  it('every add-on word has its clause in English and Hebrew', () => {
    const missing: string[] = [];
    for (const t of TEMPLATES)
      for (const p of t.params)
        if (p.addon && p.key !== 'spacesBy') {
          // a word whose clause depends on its value (the platform's holes): each value's
          const keys = p.clause && p.type === 'choice' ? p.options.filter((o) => o.value !== p.addon!.off).map((o) => p.clause!(o.value, {})) : [`sen.add.${p.key}`];
          for (const k of keys)
            for (const [lang, dict] of [['en', en], ['he', he]] as const) if (!(dict as Record<string, string>)[k]) missing.push(`${t.id}.${p.key}: ${k} (${lang})`);
        }
    expect(missing).toEqual([]);
  });
});
