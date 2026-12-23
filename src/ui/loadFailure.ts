// A part of the app that could not be fetched, told apart from a design that cannot be drawn. Each release names its
// files anew, so a tab left open across one asks for a file that is no longer there (or the network is down): nothing
// is wrong with the design, and only loading the page again helps (`React.lazy` keeps a failed fetch for good).

/** The browsers' own words for a failed `import()` (Chrome, Firefox, Safari; and Vite's for a part's styles). */
const FAILED = [/dynamically imported module/i, /importing a module script failed/i, /unable to preload css/i, /is not a valid javascript mime type/i];

export function isLoadFailure(e: unknown): boolean {
  const m = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return FAILED.some((r) => r.test(m));
}
