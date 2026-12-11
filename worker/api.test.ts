import { describe, expect, it } from 'vitest';
import worker, { LIMITS, wasmTyped } from './index';
import { testEnv } from './testenv';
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

describe('the shape kernel', () => {
  it('serves its WASM as application/wasm (milestone 120)', () => {
    const r = wasmTyped(new URL('https://x/assets/manifold-abc.wasm'), new Response('x', { headers: { 'content-type': 'application/octet-stream' } }));
    expect(r.headers.get('content-type')).toBe('application/wasm');
    const js = new Response('x', { headers: { 'content-type': 'text/javascript' } });
    expect(wasmTyped(new URL('https://x/assets/a.js'), js)).toBe(js);
  });
});

describe('send to laser', () => {
  const laserEnv = (fail = false) => {
    const { env } = testEnv();
    const sent: any[] = [];
    Object.assign(env, { LASER_TO: 'laser@school.test', LASER_FROM: 'cutforge@site.test', EMAIL: { send: async (m: any) => (fail ? Promise.reject(new Error('down')) : void sent.push(m)) } });
    return { env, sent };
  };
  const laser = (env: any, b: object) => call(env, '/api/laser', { method: 'POST', body: JSON.stringify(b) });
  const ok = () => {
    const p = project();
    return { creator: 'נועה', project: 'Pencil box', deviceId: 'dev-laser001', design: p.text, files: [{ name: 'Box-ply3-nominal.svg', svg: p.preview }] };
  };

  it('is off until the mail binding, the address and the sender are set; the address never reaches the app', async () => {
    const { env } = testEnv();
    expect(await (await call(env, '/api/laser')).json()).toEqual({ on: false });
    expect((await laser(env, ok())).status).toBe(503);
    const on = laserEnv().env;
    const r = await call(on, '/api/laser');
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ on: true });
    expect(text).not.toContain('laser@school.test');
  });

  it('mails the cut files and the project to the laser room, with who made it and what it is', async () => {
    const { env, sent } = laserEnv();
    const r = await laser(env, ok());
    expect(r.status).toBe(201);
    expect(JSON.stringify(await r.json())).not.toContain('laser@school.test');
    expect(sent).toHaveLength(1);
    const m = sent[0];
    expect(m.to).toBe('laser@school.test');
    expect(m.from.email).toBe('cutforge@site.test');
    expect(m.subject).toBe('CutForge · Pencil box · נועה');
    expect(m.text).toContain('נועה');
    expect(m.text).toContain('Pencil box');
    expect(m.attachments.map((a: any) => a.filename)).toEqual(['Box-ply3-nominal.svg', 'נועה - Pencil box.cutforge.json']);
    const svg = new TextDecoder().decode(Uint8Array.from(atob(m.attachments[0].content), (c) => c.charCodeAt(0)));
    expect(svg).toBe(ok().files[0].svg);
  });

  it('refuses a missing name, a file that is not a cut file, a damaged project, floods, and says when the mail failed', async () => {
    const { env, sent } = laserEnv();
    expect((await laser(env, { ...ok(), creator: ' ' })).status).toBe(400);
    expect((await laser(env, { ...ok(), project: '' })).status).toBe(400);
    expect((await laser(env, { ...ok(), files: [{ name: 'x.svg', svg: '<svg onload="x()"/>' }] })).status).toBe(400);
    expect((await laser(env, { ...ok(), files: [{ name: 'x.svg', svg: 'hello' }] })).status).toBe(400);
    expect((await laser(env, { ...ok(), files: [] })).status).toBe(400);
    expect((await laser(env, { ...ok(), design: '{"hello":1}' })).status).toBe(400);
    // a subject cannot be broken into extra headers
    expect((await laser(env, { ...ok(), project: 'A\r\nBcc: x@y.z' })).status).toBe(201);
    expect(sent.at(-1).subject).not.toMatch(/[\r\n]/);
    for (let i = 1; i < LIMITS.laserPerDevicePer10Min; i++) expect((await laser(env, ok())).status).toBe(201);
    expect((await laser(env, ok())).status).toBe(429);
    const down = laserEnv(true).env;
    expect((await laser(down, ok())).status).toBe(502);
  });
});
