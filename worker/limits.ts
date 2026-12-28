// What one sender may ask of the server: how often (Cloudflare's rate limiter), how many bytes, and how
// large a design. The server never solves a design (`readProject`), so a file cannot keep it busy; the count of
// shapes is for whoever opens the file.

/** Attempts per sender per minute are set in wrangler.toml (`[[ratelimits]]`). */
export type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };

/**
 * Who is asking, for counting: the address Cloudflare saw (a sender cannot set it). An IPv6 sender has a whole
 * /64 to pick addresses from, so those count as one.
 */
export function senderKey(req: Request): string {
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/** May this sender try again now? Open when the limiter is not bound (unit tests) or fails: it never locks everyone out. */
export async function allowed(limiter: Limiter | undefined, req: Request): Promise<boolean> {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: senderKey(req) })).success;
  } catch (e) {
    console.error('rate limiter', e);
    return true;
  }
}

/** A request's text, or null once it passes `max` bytes: the rest is never read, whatever length it claims. */
export async function textUpTo(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null;
  if (!req.body) return '';
  const reader = (req.body as ReadableStream<Uint8Array>).getReader();
  const dec = new TextDecoder();
  let out = '', n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + dec.decode();
    n += value.byteLength;
    if (n > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    out += dec.decode(value, { stream: true });
  }
}

/**
 * The most a submitted design may hold. Solving it, in the teacher's browser, takes time with shapes × outline
 * points, and a repeated shape makes thousands from a few bytes (3 kB took 43 s). The largest designs in the
 * tests hold 11 shapes.
 */
export const DESIGN_BUDGET = { boards: 400, joints: 2_000, shapes: 2_500, points: 250_000, textChars: 5_000 };
/** Outline points counted for a shape with no path of its own (a circle's flattened outline). */
const PLAIN_POINTS = 64;

const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' ? (v as Record<string, any>) : {});
const count = (v: unknown) => (typeof v === 'number' && v > 1 ? v : 1);

/** Is a design larger than any student makes? Only counts; whether the file is sound is `parseProject`'s. */
export function overBudget(text: string): boolean {
  let design: Record<string, any>;
  try {
    design = obj(obj(JSON.parse(text)).design);
  } catch {
    return false; // not a project at all: parseProject says so
  }
  const B = DESIGN_BUDGET;
  const boards = Object.values(obj(design.panels));
  if (boards.length > B.boards || Object.keys(obj(design.connections)).length > B.joints) return true;
  let shapes = 0, points = 0, chars = 0;
  for (const b of boards) {
    const details = obj(b).details;
    if (!Array.isArray(details)) continue;
    for (const raw of details) {
      const dt = obj(raw), copies = count(obj(dt.array).nx) * count(obj(dt.array).ny);
      const polys = obj(dt.path).polys;
      const own = Array.isArray(polys) ? polys.reduce((n: number, r: unknown) => n + (Array.isArray(r) ? r.length : 0), 0) : 0;
      const value = obj(dt.text).value;
      shapes += copies;
      points += copies * Math.max(PLAIN_POINTS, own);
      if (typeof value === 'string') chars += copies * value.length;
      if (shapes > B.shapes || points > B.points || chars > B.textChars) return true;
    }
  }
  return false;
}
