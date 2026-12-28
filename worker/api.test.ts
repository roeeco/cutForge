import { describe, expect, it } from 'vitest';
import worker, { LIMITS, wasmTyped } from './index';
import { testEnv } from './testenv';
import { DESIGN_BUDGET, overBudget, senderKey, textUpTo } from './limits';
import { addRootPanel, createDesign, growPanel } from '../src/model/ops';
import { serializeProject } from '../src/model/serialize';
import { prepareExport } from '../src/export/prepare';
import { sheetToSvg } from '../src/export/svg';

const base = 'https://cutforge.test';
function call(env: any, path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(init.cookie ? { cookie: init.cookie } : {}) };
  return worker.fetch(new Request(base + path, { ...init, headers }), env);
}
async function login(env: any) {
  const r = await call(env, '/api/teacher/login', { method: 'POST', body: JSON.stringify({ key: 'teacher-secret-key' }) });
  expect(r.status).toBe(200);
  return r.headers.get('set-cookie')!.split(';')[0];
}
function project(w = 80) {
  const d = createDesign();
  const b = addRootPanel(d, 0, 0, w, 60);
  growPanel(d, b, 0, { height: 30, angle: 90, dir: 'up', kind: 'finger' });
  d.name = 'Box';
  return { text: serializeProject(d), preview: sheetToSvg(prepareExport(d).sheets[0]) };
}
const submit = (env: any, code: string, body: object) => call(env, `/api/class/${code}/submit`, { method: 'POST', body: JSON.stringify(body) });

describe('teacher auth', () => {
  it('refuses a wrong key and unauthenticated teacher calls', async () => {
    const { env } = testEnv();
    expect((await call(env, '/api/teacher/login', { method: 'POST', body: JSON.stringify({ key: 'nope' }) })).status).toBe(401);
    expect((await call(env, '/api/teacher/classes')).status).toBe(401);
    expect((await call(env, '/api/teacher/classes', { cookie: 'cf_teacher=123.abc' })).status).toBe(401);
    const cookie = await login(env);
    expect((await call(env, '/api/teacher/classes', { cookie })).status).toBe(200);
  });
});

describe('class submissions', () => {
  it('counts the pieces the app cuts (an optimised dieline has its own), and its own count for a number that is none', async () => {
    const { env } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'A' }) })).json();
    const p = project();
    const count = async (pieces: unknown, deviceId: string) => {
      expect((await submit(env, cls.code, { displayName: 'A', deviceId, title: deviceId, project: p.text, preview: p.preview, pieces })).status).toBe(201);
      const list = await (await call(env, `/api/teacher/classes/${cls.id}/submissions`, { cookie })).json();
      return list.find((x: { title: string }) => x.title === deviceId).pieceCount;
    };
    expect(await count(1, 'dev-aaaaaaaa')).toBe(1);
    expect(await count(-4, 'dev-bbbbbbbb')).toBe(2);
    expect(await count('many', 'dev-cccccccc')).toBe(2);
  });

  it('student submits with a class code; the teacher sees it, opens the files, marks it cut', async () => {
    const { env, files } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'Grade 8B' }) })).json();
    expect(cls.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const info = await (await call(env, `/api/class/${cls.code.toLowerCase()}`)).json();
    expect(info).toMatchObject({ name: 'Grade 8B', open: true });
    const p = project();
    const r = await submit(env, cls.code, { displayName: 'נועה', deviceId: 'dev-aaaaaaaa', title: 'Box', project: p.text, preview: p.preview });
    expect(r.status).toBe(201);
    expect(files.map.size).toBe(2);
    const list = await (await call(env, `/api/teacher/classes/${cls.id}/submissions`, { cookie })).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ displayName: 'נועה', title: 'Box', materialId: 'ply-3', materialKind: 'plywood', thickness: 3000, pieceCount: 2, status: 'new' });
    expect(list[0].projectKey).toBeUndefined();
    const proj = await (await call(env, `/api/teacher/submissions/${list[0].id}/project`, { cookie })).text();
    expect(proj).toBe(p.text);
    const prev = await call(env, `/api/teacher/submissions/${list[0].id}/preview`, { cookie });
    expect(prev.headers.get('content-type')).toBe('image/svg+xml');
    expect((await call(env, '/api/teacher/submissions/status', { method: 'POST', cookie, body: JSON.stringify({ ids: [list[0].id], status: 'cut' }) })).status).toBe(200);
    expect((await (await call(env, `/api/teacher/classes/${cls.id}/submissions`, { cookie })).json())[0].status).toBe('cut');
  });

  it('a resubmission replaces the previous one from the same device; history is kept', async () => {
    const { env } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'A' }) })).json();
    for (const w of [80, 90]) {
      const p = project(w);
      expect((await submit(env, cls.code, { displayName: 'Dan', deviceId: 'dev-bbbbbbbb', title: `v${w}`, project: p.text, preview: p.preview })).status).toBe(201);
    }
    const p = project();
    await submit(env, cls.code, { displayName: 'Maya', deviceId: 'dev-cccccccc', title: 'x', project: p.text, preview: p.preview });
    const cur = await (await call(env, `/api/teacher/classes/${cls.id}/submissions`, { cookie })).json();
    expect(cur.map((s: any) => s.title).sort()).toEqual(['v90', 'x']);
    const all = await (await call(env, `/api/teacher/classes/${cls.id}/submissions?history=1`, { cookie })).json();
    expect(all).toHaveLength(3);
  });

  it('refuses closed classes, unknown codes, malformed or oversized files, and floods', async () => {
    const { env } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'A' }) })).json();
    const p = project();
    const ok = { displayName: 'A', deviceId: 'dev-dddddddd', title: 't', project: p.text, preview: p.preview };
    expect((await submit(env, 'ZZZZZZ', ok)).status).toBe(404);
    expect((await submit(env, cls.code, { ...ok, project: '{"hello":1}' })).status).toBe(400);
    expect((await submit(env, cls.code, { ...ok, preview: '<svg onload="x()">' })).status).toBe(400);
    // a project file that parses but is damaged (a board corner with no x, a coordinate of 1e308): refused (BUGFIX_PLAN B3)
    const damaged = (f: (d: any) => void) => {
      const j = JSON.parse(p.text);
      f(j.design);
      return JSON.stringify(j);
    };
    const root = (d: any) => d.panels[d.order[0]];
    expect((await submit(env, cls.code, { ...ok, project: damaged((d) => delete root(d).sketch.pts[1].x) })).status).toBe(400);
    expect((await submit(env, cls.code, { ...ok, project: damaged((d) => (root(d).sketch.pts[1].x = 1e308)) })).status).toBe(400);
    expect((await submit(env, cls.code, { ...ok, project: 'x'.repeat(LIMITS.projectBytes + 10) })).status).toBe(413);
    expect((await submit(env, cls.code, { ...ok, displayName: '' })).status).toBe(400);
    for (let i = 0; i < LIMITS.perDevicePer10Min; i++) expect((await submit(env, cls.code, ok)).status).toBe(201);
    expect((await submit(env, cls.code, ok)).status).toBe(429);
    await call(env, `/api/teacher/classes/${cls.id}`, { method: 'PATCH', cookie, body: JSON.stringify({ open: false }) });
    expect((await submit(env, cls.code, { ...ok, deviceId: 'dev-eeeeeeee' })).status).toBe(403);
  });

  it('a class can start in Guided (milestone 105), locked or not; an unknown level is ignored', async () => {
    const { env } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'G' }) })).json();
    await call(env, `/api/teacher/classes/${cls.id}`, { method: 'PATCH', cookie, body: JSON.stringify({ mode: 'guided', modeLocked: true }) });
    const info = await (await call(env, `/api/class/${cls.code}`)).json();
    expect(info.mode).toBe('guided');
    expect(info.modeLocked).toBe(true);
    await call(env, `/api/teacher/classes/${cls.id}`, { method: 'PATCH', cookie, body: JSON.stringify({ mode: 'expert' }) });
    expect((await (await call(env, `/api/class/${cls.code}`)).json()).mode).toBe('guided');
  });

  it('class material profile is returned to students; deleting a class removes its files', async () => {
    const { env, files } = testEnv();
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'A' }) })).json();
    const mat = { id: 'ply-3-custom', kind: 'plywood', nameKey: 'mat.ply3', thickness: 2.9, kerf: 0.12, clearance: 0.1, foldAllowance: 0, sheetW: 600, sheetH: 400, grain: 'x' };
    await call(env, `/api/teacher/classes/${cls.id}`, { method: 'PATCH', cookie, body: JSON.stringify({ material: mat }) });
    expect((await (await call(env, `/api/class/${cls.code}`)).json()).material).toEqual(mat);
    const patch = (material: unknown) => call(env, `/api/teacher/classes/${cls.id}`, { method: 'PATCH', cookie, body: JSON.stringify({ material }) });
    expect((await patch({ ...mat, nameKey: 'A'.repeat(6000) })).status).toBe(400);
    expect((await patch({ ...mat, thickness: -1 })).status).toBe(400);
    expect((await (await call(env, `/api/class/${cls.code}`)).json()).material).toEqual(mat);
    expect((await patch({ ...mat, measurementHistory: [{ stock: 'test' }] })).status).toBe(200);
    expect((await (await call(env, `/api/class/${cls.code}`)).json()).material).toEqual(mat);
    const p = project();
    await submit(env, cls.code, { displayName: 'A', deviceId: 'dev-ffffffff', title: 't', project: p.text, preview: p.preview });
    expect(files.map.size).toBe(2);
    expect((await call(env, `/api/teacher/classes/${cls.id}`, { method: 'DELETE', cookie })).status).toBe(200);
    expect(files.map.size).toBe(0);
    expect(await (await call(env, '/api/teacher/classes', { cookie })).json()).toEqual([]);
  });
});

describe('site password', () => {
  const form = (pw: string, next = '/') => ({ method: 'POST', body: new URLSearchParams({ password: pw, next }) });
  const raw = (env: any, path: string, init: RequestInit & { cookie?: string } = {}) =>
    worker.fetch(new Request(base + path, { ...init, headers: init.cookie ? { cookie: init.cookie } : {} }), env);

  it('leaves the site open when no password is set', async () => {
    const { env } = testEnv();
    expect((await call(env, '/api/class/ABCDEF')).status).toBe(404);
  });

  it('asks for the password, then lets the browser in with a signed cookie', async () => {
    const { env } = testEnv();
    const assets: string[] = [];
    env.SITE_PASSWORD = 'class-pass';
    env.ASSETS = { fetch: async (r: Request) => (assets.push(new URL(r.url).pathname), new Response('app')) } as any;
    // app files and the API are both closed
    const page = await raw(env, '/some/page?x=1');
    expect(page.status).toBe(401);
    const html = await page.text();
    expect(html).toContain('name="password"');
    expect(html).toContain('value="/some/page?x=1"');
    expect((await raw(env, '/api/class/ABCDEF')).status).toBe(401);
    expect(assets).toEqual([]);
    // wrong password
    expect((await raw(env, '/__login', form('nope'))).status).toBe(401);
    // right password: back to where the student was going, never off-site
    const ok = await raw(env, '/__login', form('class-pass', '/some/page?x=1'));
    expect(ok.status).toBe(303);
    expect(ok.headers.get('location')).toBe('/some/page?x=1');
    expect((await raw(env, '/__login', form('class-pass', '//evil.example'))).headers.get('location')).toBe('/');
    const cookie = ok.headers.get('set-cookie')!.split(';')[0];
    expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax; Path=\/; Max-Age=\d+; Secure/);
    expect(await (await raw(env, '/', { cookie })).text()).toBe('app');
    expect((await raw(env, '/api/class/ABCDEF', { cookie })).status).toBe(404);
    // a forged cookie, or one from before a password change, is refused
    expect((await raw(env, '/', { cookie: 'cf_site=99999999999999.abc' })).status).toBe(401);
    env.SITE_PASSWORD = 'new-pass';
    expect((await raw(env, '/', { cookie })).status).toBe(401);
  });
});

// The attacks of the security audit of 28 December 2026, each kept as a test.
describe('limits on what one sender may do', () => {
  /** Cloudflare's rate limiter, counting for ever: so many tries per sender. */
  const limiter = (limit: number) => {
    const n = new Map<string, number>();
    return { limit: async ({ key }: { key: string }) => ((n.set(key, (n.get(key) ?? 0) + 1), { success: n.get(key)! <= limit })) };
  };
  const from = (ip: string) => ({ 'cf-connecting-ip': ip });
  const newClass = async (env: any) => {
    const cookie = await login(env);
    const cls = await (await call(env, '/api/teacher/classes', { method: 'POST', cookie, body: JSON.stringify({ name: 'A' }) })).json();
    return { cookie, cls, list: async (history = false) => (await call(env, `/api/teacher/classes/${cls.id}/submissions${history ? '?history=1' : ''}`, { cookie })).json() };
  };
  const p = project();
  const work = (deviceId: string, more: object = {}) => ({ displayName: 'A', deviceId, title: 't', project: p.text, preview: p.preview, ...more });
  const changed = (f: (d: any, board: any) => void) => {
    const j = JSON.parse(p.text);
    f(j.design, j.design.panels[j.design.order[0]]);
    return JSON.stringify(j);
  };
  const hole = (id: string, more: object = {}) => ({ id, shape: 'circle', op: 'cut', cx: 40, cy: 30, w: 1, h: 1, r: 0, ...more });

  it('the site password: past the limit even the right one is refused, for that sender only', async () => {
    const { env } = testEnv();
    Object.assign(env, { SITE_PASSWORD: 'class-pass', SITE_LOGIN_LIMIT: limiter(3) });
    const go = (password: string, ip: string) => worker.fetch(new Request(base + '/__login', { method: 'POST', headers: from(ip), body: new URLSearchParams({ password, next: '/' }) }), env);
    const tries = await Promise.all(['a', 'b', 'c', 'd'].map((x) => go(x, '1.1.1.1')));
    expect(tries.map((r) => r.status)).toEqual([401, 401, 401, 429]);
    const right = await go('class-pass', '1.1.1.1');
    expect(right.status).toBe(429);
    expect(right.headers.get('set-cookie')).toBeNull();
    expect(right.headers.get('retry-after')).toBe('60');
    expect(await right.text()).toContain('Too many tries');
    expect((await go('class-pass', '2.2.2.2')).status).toBe(303);
  });

  it("the teacher's key: past the limit even the right one is refused, for that sender only", async () => {
    const { env } = testEnv();
    (env as any).TEACHER_LOGIN_LIMIT = limiter(3);
    const go = (key: string, ip: string) => worker.fetch(new Request(base + '/api/teacher/login', { method: 'POST', headers: from(ip), body: JSON.stringify({ key }) }), env);
    for (let i = 0; i < 3; i++) expect((await go(`k${i}`, '1.1.1.1')).status).toBe(401);
    const right = await go('teacher-secret-key', '1.1.1.1');
    expect([right.status, right.headers.get('set-cookie')]).toEqual([429, null]);
    expect((await go('teacher-secret-key', '2.2.2.2')).status).toBe(200);
  });

  it('one sender with a new device id each time is stopped', async () => {
    const { env } = testEnv();
    const { cls } = await newClass(env);
    (env as any).SUBMIT_LIMIT = limiter(4);
    const go = (i: number, ip: string) => worker.fetch(new Request(`${base}/api/class/${cls.code}/submit`, { method: 'POST', headers: from(ip), body: JSON.stringify(work(`dev-rotate${i}`)) }), env);
    const got = [];
    for (let i = 0; i < 6; i++) got.push((await go(i, '1.1.1.1')).status);
    expect(got).toEqual([201, 201, 201, 201, 429, 429]);
    expect((await go(9, '2.2.2.2')).status).toBe(201);
  });

  it('designs sent at the same moment do not pass the counts together, and one stays current', async () => {
    const { env, files } = testEnv();
    const { cls, list } = await newClass(env);
    const all = await Promise.all(Array.from({ length: 20 }, () => submit(env, cls.code, work('dev-atonce00'))));
    expect(all.filter((r) => r.status === 201)).toHaveLength(LIMITS.perDevicePer10Min);
    expect(all.filter((r) => r.status === 429)).toHaveLength(20 - LIMITS.perDevicePer10Min);
    expect(files.map.size).toBe(2 * LIMITS.perDevicePer10Min); // nothing stored for the refused
    expect(await list()).toHaveLength(1);
    expect(await list(true)).toHaveLength(LIMITS.perDevicePer10Min);
  });

  it('a class takes no more than its own count, whoever sends', async () => {
    const { env } = testEnv();
    const { cls } = await newClass(env);
    const was = LIMITS.perClassPer10Min;
    LIMITS.perClassPer10Min = 5;
    try {
      const all = await Promise.all(Array.from({ length: 12 }, (_, i) => submit(env, cls.code, work(`dev-many${String(i).padStart(4, '0')}`))));
      expect(all.filter((r) => r.status === 201)).toHaveLength(5);
    } finally {
      LIMITS.perClassPer10Min = was;
    }
  });

  it('files that cannot be stored leave no row, and the work sent before stays current', async () => {
    const { env } = testEnv();
    const { cls, list } = await newClass(env);
    expect((await submit(env, cls.code, work('dev-storage0', { title: 'first' }))).status).toBe(201);
    const put = env.FILES.put;
    (env.FILES as any).put = async () => { throw new Error('R2 is down'); };
    expect((await submit(env, cls.code, work('dev-storage0', { title: 'second' }))).status).toBe(500);
    env.FILES.put = put;
    expect((await list(true)).map((s: any) => [s.title, s.superseded])).toEqual([['first', false]]);
  });

  it('a small file that asks for thousands of shapes is refused at once (3 kB took 43 s)', async () => {
    const { env, files } = testEnv();
    const { cls } = await newClass(env);
    const bomb = changed((_, b) => { for (let i = 0; i < 10; i++) b.details.push(hole(`q${i}`, { cx: 40 + i / 10, array: { nx: 100, ny: 100, dx: 0.7, dy: 0.5 } })); });
    const t = Date.now();
    const r = await submit(env, cls.code, work('dev-bomb0000', { project: bomb }));
    expect([r.status, await r.json()]).toEqual([413, { error: 'tooLarge' }]);
    expect(Date.now() - t).toBeLessThan(1000);
    expect(files.map.size).toBe(0);
  });

  it('never solves a design: one that hangs the solver is stored at once', async () => {
    const { env } = testEnv();
    const { cls } = await newClass(env);
    // 2,401 Adds in a grid: under the count of shapes, minutes of outline booleans
    const slow = changed((_, b) => b.details.push(hole('q', { op: 'add', cy: 60, w: 9, h: 9, array: { nx: 49, ny: 49, dx: 9.3, dy: 9.1 } })));
    const t = Date.now();
    expect((await submit(env, cls.code, work('dev-slow0000', { project: slow }))).status).toBe(201);
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it('counts repeats, outline points, letters and boards; a real design is far below', () => {
    expect(overBudget(p.text)).toBe(false);
    expect(overBudget(changed((_, b) => b.details.push(hole('q', { array: { nx: 50, ny: 50, dx: 1, dy: 1 } }))))).toBe(false);
    expect(overBudget(changed((_, b) => b.details.push(hole('q', { array: { nx: 51, ny: 50, dx: 1, dy: 1 } }))))).toBe(true);
    const ring = Array.from({ length: 1000 }, (_, i) => ({ x: Math.cos(i) / 2, y: Math.sin(i) / 2 }));
    expect(overBudget(changed((_, b) => b.details.push(hole('q', { shape: 'path', path: { polys: [ring] }, array: { nx: 20, ny: 20, dx: 1, dy: 1 } }))))).toBe(true);
    expect(overBudget(changed((_, b) => b.details.push(hole('q', { shape: 'text', text: { value: 'a'.repeat(DESIGN_BUDGET.textChars + 1), font: 'x', size: 5 } }))))).toBe(true);
    expect(overBudget(changed((d) => { for (let i = 0; i <= DESIGN_BUDGET.boards; i++) d.panels[`z${i}`] = {}; }))).toBe(true);
    for (const odd of ['null', '[]', '{"design":null}', '{"design":{"panels":[null,{"details":[null,3]}]}}', 'not json']) expect(overBudget(odd)).toBe(false);
  });

  it('stops reading a body past its limit, with or without a stated length', async () => {
    let sent = 0;
    const endless = new ReadableStream({ pull: (c) => { sent += 1000; c.enqueue(new Uint8Array(1000).fill(97)); } });
    expect(await textUpTo(new Request(base, { method: 'POST', body: endless, duplex: 'half' } as any), 5000)).toBeNull();
    expect(sent).toBeLessThan(20_000);
    expect(await textUpTo(new Request(base, { method: 'POST', body: 'שלום' }), 8)).toBe('שלום');
    expect(await textUpTo(new Request(base, { method: 'POST', body: 'שלום' }), 7)).toBeNull();
  });

  it('an IPv6 sender counts by its /64', () => {
    const key = (ip: string) => senderKey(new Request(base, { headers: from(ip) }));
    expect(key('2001:db8:1:2:aaaa::1')).toBe(key('2001:0db8:0001:0002:ffff:1:2:3'));
    expect(key('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(key('2001:db8:1:3::1')).not.toBe(key('2001:db8:1:2::1'));
    expect(key('1.2.3.4')).toBe('1.2.3.4');
  });

  it('after signing in, a path that a browser reads as another site goes to the front page', async () => {
    const { env } = testEnv();
    env.SITE_PASSWORD = 'pw';
    const to = async (next: string) => (await worker.fetch(new Request(base + '/__login', { method: 'POST', body: new URLSearchParams({ password: 'pw', next }) }), env)).headers.get('location');
    for (const bad of ['/\\evil.example', '/\t/evil.example', '/\n/evil.example', '//evil.example', '/.//evil.example', 'https://evil.example', '/x/../__login', '']) expect(await to(bad)).toBe('/');
    expect(await to('/a/b?class=ABC234&x=1')).toBe('/a/b?class=ABC234&x=1');
    expect(await to('/a\nb')).toBe('/ab');
  });

  it('a malformed cookie is no cookie, not an error', async () => {
    const { env } = testEnv();
    expect((await call(env, '/api/teacher/classes', { cookie: 'cf_teacher=%' })).status).toBe(401);
    env.SITE_PASSWORD = 'pw';
    expect((await call(env, '/', { cookie: 'cf_site=%' })).status).toBe(401);
  });
});

describe('the shape kernel', () => {
  it('serves its WASM as application/wasm (milestone 120)', () => {
    const r = wasmTyped(new URL('https://x/assets/manifold-abc.wasm'), new Response('x', { headers: { 'content-type': 'application/octet-stream' } }));
    expect(r.headers.get('content-type')).toBe('application/wasm');
    const js = new Response('x', { headers: { 'content-type': 'text/javascript' } });
    expect(wasmTyped(new URL('https://x/assets/a.js'), js)).toBe(js);
  });
});
