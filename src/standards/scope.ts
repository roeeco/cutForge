// What the library holds (the owner, 6 December 2026): containers (boxes, cartons, trays, mailers), sleeves, divider
// sets and displays. Sheets, wraps and channels (FEFCO 01), pads, cushioning inserts with end tubes, U liners, corner
// guards and display headers are left out: not listed, and not planned. The Workshop structures that make some of them
// (the insert's profiles, the folded strip's rows, the flat card) stay; only the library leaves them out.

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(4, '0'));

/** pacxio's codes the library leaves out (bare FEFCO codes). */
export const OUT_OF_SCOPE: ReadonlySet<string> = new Set([
  // 01: the roll, flat sheets, angles, U channels, the fanfold
  '0100', '0110', '0111', '0112', '0113', '0119', '0121', '0122', '0123', '0129', '0130',
  // 09: pad strip and pad, inserts with end tubes (cushions), pads with folded edges, the U liner, folded pads
  '0900', '0901', ...range(940, 948), '0949', '0950', '0951', '0965', '0966', '0967',
  // corner guards
  ...range(970, 976),
  // display headers (a sign, not a stand)
  '0880', '0881', '0882',
]);

/** Is this bare code one the library holds or plans? */
export const inScope = (code: string) => !OUT_OF_SCOPE.has(code.replace(/^FEFCO /, '').slice(0, 4));
