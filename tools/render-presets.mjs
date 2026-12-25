// Renders the presets' pictures from the app's own 3D look (the welcome screen's preview, bare), 420 × 280 WebP with a
// see-through background. Needs the dev server running; drives `?presetshots` (src/dev/PresetShots.tsx).
//
//   node tools/render-presets.mjs --url http://localhost:5199 --mat card-0.5 --out /tmp/shots [--keys openBox,v:hexLid] [--quality 0.9] [--steps 16] [--shadow 1] [--channel chrome]
//
// Without --keys it renders every card the welcome screen lists on that board, the kinds its Kind switch shows,
// Guided's things and the missions. Files are named as public/presets names them: a card `<cardId>.webp`, a kind
// `sub-<variantId>.webp`, `guided-<id>.webp`, `mission-<id>.webp`.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const url = arg('url', 'http://localhost:5199');
const mats = arg('mat', 'card-0.5,corr-1.6,corr-4,ply-3').split(',');
const out = arg('out');
const keys = arg('keys')?.split(',');
const quality = Number(arg('quality', '0.9'));
// levels of see-through kept (0: all); fewer make far lighter files, the shadow being most of the bytes
const steps = Number(arg('steps', '0'));
// how dark the floor's soft shadow is (0: none): the shadow is most of a picture's bytes
const shadow = Number(arg('shadow', '1'));
// the joint menu's pictures instead (public/joints): --joints --mat card-0.5,corr-4,ply-3 --out public/joints
// or *Make it move*'s (public/motion): --motion --mat card-0.5,corr-4,ply-3 --out public/motion
const set = process.argv.includes('--joints') ? 'joints' : process.argv.includes('--motion') ? 'motions' : 'list';
if (!out) {
  console.error('--out <folder> is required');
  process.exit(1);
}

// the installed Chrome by default (--channel chromium for Playwright's own, once downloaded)
const channel = arg('channel', 'chrome');
const executablePath = process.env.PW_CHROMIUM_PATH;
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : { channel: channel === 'chromium' ? undefined : channel }), args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
await page.goto(`${url}/?presetshots`);
await page.waitForFunction(() => !!window.__presetShots && document.querySelector('.preset-shot canvas'));
let n = 0;
for (const mat of mats) {
  const dir = join(out, mat);
  mkdirSync(dir, { recursive: true });
  const items = await page.evaluate(([m, j]) => window.__presetShots[j](m), [mat, set]);
  for (const it of items) {
    if (keys && !keys.includes(it.key)) continue;
    const data = await page.evaluate(([m, k, q, a, sh]) => window.__presetShots.shot(m, k, q, a, sh), [mat, it.key, quality, steps, shadow]);
    if (!data) {
      console.warn(`${mat} ${it.key}: not drawn`);
      continue;
    }
    const file = it.file;
    writeFileSync(join(dir, file), Buffer.from(data.split(',')[1], 'base64'));
    n++;
    console.log(`${mat}/${file}`);
  }
}
await browser.close();
console.log(`${n} pictures`);
