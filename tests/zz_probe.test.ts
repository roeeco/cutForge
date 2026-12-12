import { it } from 'vitest';
import { profileById } from '../src/model/boards';
import { appendFileSync, readFileSync } from 'fs';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { recordOf } from '../src/templates/records';
import { crossWhy } from '../src/model/seams';
import { tOf } from '../src/model/materials';
const LOG = '/tmp/claude-0/s/499426447943/scratchpad/log.txt';
it('probe', { timeout: 600000 }, () => {
  const cases = JSON.parse(readFileSync('/tmp/claude-0/s/499426447943/scratchpad/cases.json', 'utf8')) as [string, string, Record<string, unknown>][];
  for (const [tpl, mat, p] of cases) {
    const T = templateById(tpl)!, m = (MATERIALS.find((x) => x.id === mat) ?? profileById(mat))!;
    const P = { ...defaults(T), ...p } as any;
    try {
      const d = generate(T, m, P);
      const v = validate(d);
      const acc = T.accepts ? T.accepts(m, P) : null;
      if (process.env.WHY) { const ids = d.order; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const w = crossWhy(d.panels[ids[i]], d.panels[ids[j]], tOf(d, ids[i]), tOf(d, ids[j])); appendFileSync(LOG, `  why ${d.panels[ids[i]].name}-${d.panels[ids[j]].name}: ${w}\n`); } }
      appendFileSync(LOG, `${tpl} ${mat} ${JSON.stringify(p)} panels=${Object.keys(d.panels).length} accepts=${acc} rec=${JSON.stringify(recordOf(d))} issues=${JSON.stringify(v.map((i) => [i.key, (i as any).panel ?? '', (i as any).vars ?? '']))}\n`);
    } catch (e) { appendFileSync(LOG, `${tpl} ${mat} ${JSON.stringify(p)} THREW ${String(e).slice(0, 300)}\n`); }
  }
});
