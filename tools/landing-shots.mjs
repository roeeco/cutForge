// Takes the phone landing page's pictures of the full app (public/landing, shown by src/phone/landing): each mode on a
// computer's screen, 1280 × 800, in both languages, as WebP. Take them again when the app's look changes. Needs the
// dev server running.
//
//   node tools/landing-shots.mjs [--url http://localhost:5199] [--out public/landing] [--only automata,popup] [--lang en,he] [--quality 0.8]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const url = arg('url', 'http://localhost:5199');
const out = arg('out', 'public/landing');
const only = arg('only')?.split(',');
const langs = arg('lang', 'en,he').split(',');
const quality = Number(arg('quality', '0.8'));

const store = (page, fn, a) => page.evaluate(fn, a);
/** A box from its own words, open in the Workshop. */
const box = async (page, params, { mat = 'ply-3', view = '3d', prefs = {} } = {}) => {
  await store(page, async ([p, mt, v, pr]) => {
    const r = await import('/src/templates/registry.ts');
    const m = await import('/src/model/materials.ts');
    const s = window.__cutforge.store;
    const def = r.templateById('box');
    s.getState().replaceDesign(r.generate(def, m.MATERIALS.find((x) => x.id === mt), { ...r.defaults(def), ...p }), false);
    s.getState().enterBlank();
    s.getState().setPrefs(pr);
    if (v !== '3d') s.getState().setView(v);
  }, [params, mat, view, prefs]);
  await page.waitForTimeout(3500);
};
const PENCILS = { width: 210, depth: 150, height: 60, spacesBy: 'count', nx: 3, ny: 2 };

const shots = {
  workshop: (page) => box(page, PENCILS),
  shapes: async (page) => {
    await page.getByTestId('tpl-shapes').click();
    await page.getByTestId('sculpt-loading').waitFor({ state: 'hidden', timeout: 30_000 });
    await store(page, async () => {
      const { addShape, primitiveShape } = await import('/src/sculpt/ops.ts');
      const st = window.__cutforge.store.getState();
      st.apply((d) => void addShape(d, primitiveShape('sphere', { x: 0, z: 0, w: 130, d: 130 }, 130)));
      st.select(null);
    });
    await page.getByTestId('make-open').click();
    await page.getByTestId('make-waffle').click();
    await page.getByTestId('waffle-ok').waitFor({ timeout: 30_000 });
    await page.getByTestId('slice-finish').getByRole('button').first().click();
    await page.getByTestId('windows-ring').click();
    await page.waitForTimeout(3000);
  },
  standards: async (page) => {
    await page.getByTestId('start-standards').click();
    await page.getByTestId('std-search').waitFor();
    await page.waitForTimeout(4500);
  },
  popup: async (page) => {
    await store(page, () => void (location.hash = '#/popup'));
    await page.getByRole('button', { name: /Skip tutorial|דילוג/ }).click({ timeout: 20_000 });
    await page.getByRole('button', { name: /Try Mountain cabin|לנסות את הבקתה/ }).click();
    await page.waitForTimeout(3500);
  },
  automata: async (page) => {
    await store(page, () => {
      localStorage.setItem('cutforge.automata.v1-guide', '1');
      location.hash = '#/automata';
    });
    await page.locator('#ws .part').first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1500);
  },
  // the hero's own box, flat: the page's net (src/phone/landing/fold.ts) lies exactly over this one
  net: (page) => box(page, { width: 160, depth: 110, height: 50, lid: 'hinged' }, { mat: 'corr-1.6', view: '2d', prefs: { planMode: 'nets', netPreview: false } }),
};

mkdirSync(out, { recursive: true });
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ executablePath, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;
/** Where the net lies in its picture (the box round its red cut lines), as fractions of the screen: x, y, width, height. */
const netAt = {};
const take = async (lang, name) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1.5,
    storageState: { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [{ name: 'cutforge.growTour', value: 'foldable plywood' }, { name: 'cutforge.lang', value: lang }] }] },
  });
  const page = await context.newPage();
  try {
    await page.goto(url);
    await page.getByTestId('start-go').waitFor({ timeout: 40_000 });
    await shots[name](page);
    const png = (await page.screenshot()).toString('base64');
    const webp = await page.evaluate(async ([b, q]) => {
      const im = new Image();
      im.src = `data:image/png;base64,${b}`;
      await im.decode();
      const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height });
      c.getContext('2d').drawImage(im, 0, 0);
      return c.toDataURL('image/webp', q);
    }, [png, quality]);
    if (name === 'net')
      netAt[lang] = await page.evaluate(() => {
        // (the largest red outline drawn: the net's own cut path, as it stands on the screen)
        const all = [...document.querySelectorAll('.net-view svg path, .plan2d svg path, svg path')].map((x) => [x, x.getBoundingClientRect()]).filter(([x]) => /229, 50, 45|255, 0, 0/.test(getComputedStyle(x).stroke));
        const r = all.sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0]?.[1];
        return r ? [r.x / innerWidth, r.y / innerHeight, r.width / innerWidth, r.height / innerHeight].map((v) => +v.toFixed(5)) : null;
      });
    const bytes = Buffer.from(webp.split(',')[1], 'base64');
    writeFileSync(join(out, `${name}-${lang}.webp`), bytes);
    console.log(`${name}-${lang}.webp ${Math.round(bytes.length / 1024)} KB`);
  } catch (e) {
    failed++;
    console.error(`${name}-${lang}: ${String(e.message).split('\n')[0]}`);
  }
  await context.close();
};
const names = Object.keys(shots).filter((n) => !only || only.includes(n));
for (const lang of langs) await Promise.all(names.map((n) => take(lang, n)));
if (netAt.en && netAt.he) writeFileSync('src/phone/landing/netAt.json', `${JSON.stringify(netAt)}\n`);
if ('en' in netAt || 'he' in netAt) console.log('net at', JSON.stringify(netAt));
await browser.close();
process.exit(failed ? 1 : 0);
