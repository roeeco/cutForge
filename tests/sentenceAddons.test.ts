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
        if (p.addon && p.key !== 'spacesBy')
          for (const [lang, dict] of [['en', en], ['he', he]] as const) if (!(dict as Record<string, string>)[`sen.add.${p.key}`]) missing.push(`${t.id}.${p.key} (${lang})`);
    expect(missing).toEqual([]);
  });
});
