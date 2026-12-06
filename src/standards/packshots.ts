// Packshots of the library's packages (STANDARD_LIBRARY_PLAN.md L3): pictures the owner makes of each package, shown on
// its card and its family's tile in place of the drawn one. Each package has a number for good (a new package takes the
// next one; a number is never reused), and its picture is `src/assets/packshots/NNN.webp` (or .png, .jpg), three
// digits. A package with no picture is drawn as before. STANDARD_PACKSHOTS.md lists the numbers and a prompt for each.

/** The packages' numbers, in the table's order when they were given. */
export const PACKSHOT_NO: Record<string, number> = {
  'ecma-a20-20-03-01': 1,
  'ecma-a20-20-01-01': 2,
  'ecma-a20-21-01-01': 3,
  'ecma-a20-21-03-01': 4,
  'ecma-a20-01-03-00': 5,
  'ecma-a55-20-03-01': 6,
  'ecma-a55-21-03-01': 7,
  'ecma-a55-01-03-00': 8,
  'ecma-a60-20-00-01': 9,
  'ecma-a01-01-00-00': 10,
  'ecma-a01-20-00-01': 11,
  'ecma-a01-20-00-03': 12,
  'ecma-a01-21-00-01': 13,
  'ecma-a01-21-00-03': 14,
  'ecma-a20-01-01-00': 15,
  'ecma-a20-20-01-03': 16,
  'ecma-a20-21-01-03': 17,
  'ecma-a20-20-03-03': 18,
  'ecma-a20-21-03-03': 19,
  'ecma-a55-01-01-00': 20,
  'ecma-a55-20-01-01': 21,
  'ecma-a55-20-01-03': 22,
  'ecma-a55-21-01-01': 23,
  'ecma-a55-21-01-03': 24,
  'ecma-a55-20-03-03': 25,
  'ecma-a55-21-03-03': 26,
  'ecma-a60-01-00-00': 27,
  'ecma-a60-20-00-03': 28,
  'ecma-a60-21-00-01': 29,
  'ecma-a60-21-00-03': 30,
  'fefco-0200': 31,
  'fefco-0201': 32,
  'fefco-0202': 33,
  'fefco-0203': 34,
  'fefco-0210': 35,
  'fefco-0211': 36,
  'fefco-0212': 37,
  'fefco-0215': 38,
  'fefco-0216': 39,
  'fefco-0221': 40,
  'fefco-0240': 41,
  'fefco-0711': 42,
  'fefco-0330': 43,
  'fefco-0422': 44,
  'fefco-0427': 45,
  'fefco-0501': 46,
  'fefco-0933': 47,
  'fefco-0951': 48,
  'fefco-0970': 49,
  'tuckMailer': 50,
  'lockMailer': 51,
  'tearMailer': 52,
  'sealed': 53,
  'windowCarton': 54,
  'gable': 55,
  'trayLid': 56,
  'hingedTray': 57,
  'openTray': 58,
  'lockTray': 59,
  'drawerBox': 60,
  'rolledDrawer': 61,
  'bellyBand': 62,
  'counterDisplay': 63,
  'headerCard': 64,
  'flatCard': 65,
  'insertPlatform': 66,
  'zProfile': 67,
  'accordionPad': 68,
  // L7
  'fefco-0930': 69,
  'fefco-0110': 70,
  'fefco-0111': 71,
  'fefco-0112': 72,
  'fefco-0113': 73,
  'fefco-0119': 74,
  'fefco-0121': 75,
  'fefco-0122': 76,
  'fefco-0123': 77,
  'fefco-0129': 78,
  'fefco-0900': 79,
  'fefco-0901': 80,
  'fefco-0902': 81,
  'fefco-0903': 82,
  'fefco-0904': 83,
  'fefco-0905': 84,
  'fefco-0906': 85,
  'fefco-0907': 86,
  'fefco-0908': 87,
  'fefco-0909': 88,
  'fefco-0910': 89,
  'fefco-0949': 90,
  'fefco-0952': 91,
  'fefco-0953': 92,
  'fefco-0752': 93,
  'fefco-0880': 94,
};

const files = import.meta.glob('../assets/packshots/*.{webp,png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const byNo = new Map<number, string>();
for (const [path, url] of Object.entries(files)) {
  const m = /\/(\d{3})\.\w+$/.exec(path);
  if (m) byNo.set(Number(m[1]), url);
}

/** A package's number as its file is named (*007*). */
export const packshotName = (n: number) => String(n).padStart(3, '0');

/** The URL of a package's packshot, or null when there is none yet. */
export const packshotOf = (id: string): string | null => {
  const n = PACKSHOT_NO[id];
  return n ? byNo.get(n) ?? null : null;
};
