// The library's coverage for the owner (STANDARD_LIBRARY_PLAN.md L2; development only: `?standards`): all of pacxio's
// codes, each *listed* or *not yet* with the reason and the milestone that plans it, and the counts by series. Not
// linked for students; the words are the owner's, in English.
import { useMemo, useState } from 'react';
import { coverage, notYet, PACXIO } from '../standards/coverage';
import { bareCode, STD_ENTRIES, stdText } from '../standards/entries';
import { useT } from '../store/store';

export function StandardsDev() {
  const t = useT();
  const [only, setOnly] = useState<'all' | 'listed' | 'not'>('all');
  const cov = useMemo(coverage, []);
  const byCode = useMemo(() => new Map(STD_ENTRIES.filter((e) => e.code).map((e) => [bareCode(e)!, e])), []);
  const rows = PACXIO.codes.filter((r) => only === 'all' || (only === 'listed') === byCode.has(r.code));
  const pct = (a: number, b: number) => `${a} of ${b} (${Math.round((100 * a) / b)}%)`;
  return (
    <div className="std-dev" data-testid="standards-dev" data-rows={PACXIO.codes.length} data-listed={cov.listed} style={{ padding: 20, fontSize: 13 }}>
      <h1 style={{ fontSize: 20 }}>{`Standard packages: ${pct(cov.listed, cov.total)} of pacxio's codes listed`}</h1>
      <p>{`ECMA ${pct(cov.ecma.listed, cov.ecma.total)} · FEFCO ${pct(cov.fefco.listed, cov.fefco.total)} · pacxio ${PACXIO.source} at ${PACXIO.commit} (${PACXIO.license}) · ${STD_ENTRIES.length} packages in the library · ${cov.outOfScope.length} codes out of scope, not counted`}</p>
      <table style={{ borderCollapse: 'collapse', marginBottom: 16 }} data-testid="standards-dev-series">
        <tbody>
          {Object.entries(cov.bySeries).map(([s, c]) => (
            <tr key={s} data-series={s} data-total={c.total} data-listed={c.listed}>
              <td style={{ paddingInlineEnd: 12 }}>{s}</td>
              <td style={{ paddingInlineEnd: 12 }}>{PACXIO.series[s] ?? ''}</td>
              <td>{`${c.listed} / ${c.total}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {(['all', 'listed', 'not'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} style={{ marginInlineEnd: 6 }} data-testid={`standards-dev-${k}`}>
            {k === 'all' ? 'All' : k === 'listed' ? 'Listed' : 'Not yet'}
          </button>
        ))}
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <tbody>
          {rows.map((r) => {
            const e = byCode.get(r.code);
            const n = e ? null : notYet(r);
            return (
              <tr key={r.code} data-code={r.code} data-listed={e ? 'yes' : 'no'} style={{ borderTop: '1px solid #ddd', background: e ? '#eef8f1' : undefined }}>
                <td style={{ padding: '3px 8px', whiteSpace: 'nowrap', fontWeight: 600 }} dir="ltr">{`${r.catalogue} ${r.code}`}</td>
                <td style={{ padding: '3px 8px' }}>{r.table}</td>
                <td style={{ padding: '3px 8px' }}>{e ? `listed: ${stdText(t, e.name, e.vars)}` : n!.milestone === 'out' ? n!.why : `not yet (${n!.milestone}): ${n!.why}`}</td>
                <td style={{ padding: '3px 8px', color: '#666' }}>{r.desc}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
