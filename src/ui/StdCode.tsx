// The standard a design is, as a small line (STANDARD_LIBRARY_PLAN.md L4): *FEFCO 0427 · Roll-end mailer* while its
// words are that package, *Based on FEFCO 0427* once a hand edit took its settings away; nothing otherwise.
import { useMemo } from 'react';
import { useStore, useT } from '../store/store';
import { standardOf } from '../standards/name';
import { stdText } from '../standards/entries';

export function StdCode({ className = '' }: { className?: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const std = useMemo(() => standardOf(d), [d]);
  if (!std) return null;
  return (
    <p className={`std-line ${className}`.trim()} data-testid="std-line" data-holds={std.holds ? 'yes' : 'no'}>
      {std.holds ? (
        <>
          <span className="std-code" dir="ltr">
            {std.code}
          </span>{' '}
          {stdText(t, std.name, std.vars)}
        </>
      ) : (
        t('std.basedOn', { code: std.code })
      )}
    </p>
  );
}
