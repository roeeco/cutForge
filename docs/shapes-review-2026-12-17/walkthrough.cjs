// S0 walkthrough: ten forms built through the UI as a student would, actions counted, end states shot.
// usage: node s0.cjs <lang en|he> <device laptop|tablet> <outdir>
const { chromium, devices } = require('playwright');
const fs = require('fs');
const [lang = 'en', device = 'laptop', out = 'shots/s0'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

const FORMS = {
  house: { make: 'boards', steps: [['tile', 'box'], ['num', 'shape-w', 120], ['num', 'shape-h', 80], ['num', 'shape-d', 100], ['tile', 'roof'], ['num', 'shape-w', 120], ['num', 'shape-d', 100], ['esc'], ['tile', 'box'], ['num', 'shape-w', 30], ['num', 'shape-h', 50], ['num', 'shape-d', 20], ['num', 'shape-x-field', 0], ['num', 'shape-z-field', 50], ['click', 'shape-hole'], ['pickAll'], ['key', 'Control+g']] },
  rocket: { make: 'fold', steps: [['tile', 'cylinder'], ['num', 'shape-w', 60], ['num', 'shape-h', 140], ['num', 'shape-d', 60], ['tile', 'cone'], ['num', 'shape-w', 60], ['num', 'shape-h', 60], ['num', 'shape-d', 60], ['esc'], ['tile', 'wedge'], ['num', 'shape-w', 10], ['num', 'shape-h', 50], ['num', 'shape-d', 40], ['num', 'shape-x-field', 0], ['num', 'shape-z-field', 45], ['pickAll'], ['key', 'Control+g']] },
  mug: { make: 'waffle', steps: [['tile', 'cylinder'], ['num', 'shape-w', 90], ['num', 'shape-h', 100], ['num', 'shape-d', 90], ['esc'], ['tile', 'cylinder'], ['num', 'shape-w', 76], ['num', 'shape-h', 100], ['num', 'shape-d', 76], ['num', 'shape-x-field', 0], ['num', 'shape-z-field', 0], ['num', 'shape-lift-field', 8], ['click', 'shape-hole'], ['esc'], ['tile', 'torus'], ['note', 'a handle needs the torus stood on its side: no field turns it, only the ring on the stage'], ['pickAll'], ['key', 'Control+g']] },
  lamp: { make: 'boards', steps: [['tile', 'cylinder'], ['num', 'shape-w', 120], ['num', 'shape-h', 15], ['num', 'shape-d', 120], ['tile', 'cylinder'], ['num', 'shape-w', 16], ['num', 'shape-h', 160], ['num', 'shape-d', 16], ['tile', 'cone'], ['num', 'shape-w', 140], ['num', 'shape-h', 90], ['num', 'shape-d', 140], ['pickAll'], ['key', 'Control+g']] },
  pawn: { make: 'waffle', steps: [['tile', 'cylinder'], ['num', 'shape-w', 70], ['num', 'shape-h', 20], ['num', 'shape-d', 70], ['tile', 'cone'], ['num', 'shape-w', 50], ['num', 'shape-h', 80], ['num', 'shape-d', 50], ['tile', 'sphere'], ['num', 'shape-w', 40], ['pickAll'], ['key', 'Control+g']] },
  plate: { make: 'boards', steps: [['tile', 'box'], ['num', 'shape-w', 200], ['num', 'shape-h', 10], ['num', 'shape-d', 60], ['note', 'no text shape in Shapes: a name needs the boards Workshop after Make']] },
  dog: { make: 'waffle', steps: [['tile', 'box'], ['num', 'shape-w', 120], ['num', 'shape-h', 50], ['num', 'shape-d', 50], ['num', 'shape-lift-field', 40], ['esc'], ['tile', 'cylinder'], ['num', 'shape-w', 14], ['num', 'shape-h', 45], ['num', 'shape-d', 14], ['num', 'shape-x-field', -45], ['num', 'shape-z-field', 15], ['key', 'Control+d'], ['num', 'shape-z-field', -15], ['key', 'Control+d'], ['num', 'shape-x-field', 45], ['key', 'Control+d'], ['num', 'shape-z-field', 15], ['esc'], ['tile', 'sphere'], ['num', 'shape-w', 50], ['num', 'shape-x-field', 70], ['num', 'shape-z-field', 0], ['num', 'shape-lift-field', 75], ['pickAll'], ['key', 'Control+g']] },
  table: { make: 'boards', steps: [['tile', 'box'], ['num', 'shape-w', 160], ['num', 'shape-h', 10], ['num', 'shape-d', 100], ['num', 'shape-lift-field', 70], ['esc'], ['tile', 'box'], ['num', 'shape-w', 10], ['num', 'shape-h', 70], ['num', 'shape-d', 10], ['num', 'shape-x-field', -70], ['num', 'shape-z-field', -40], ['key', 'Control+d'], ['num', 'shape-x-field', 70], ['key', 'Control+d'], ['num', 'shape-z-field', 40], ['key', 'Control+d'], ['num', 'shape-x-field', -70], ['pickAll'], ['key', 'Control+g']] },
  snowman: { make: 'waffle', steps: [['tile', 'sphere'], ['num', 'shape-w', 100], ['tile', 'sphere'], ['num', 'shape-w', 70], ['tile', 'sphere'], ['num', 'shape-w', 45], ['pickAll'], ['key', 'Control+g']] },
  box: { make: 'fold', steps: [['tile', 'box'], ['num', 'shape-w', 100], ['num', 'shape-h', 60], ['num', 'shape-d', 80]] },
};

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const report = [];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(FORMS);
  for (const name of only) {
    const f = FORMS[name];
    const ctx = await b.newContext(device === 'tablet' ? { ...devices['iPad (gen 7) landscape'] } : { viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((l) => localStorage.setItem('cutforge.lang', l), lang);
    await p.goto('http://localhost:5199/');
    let actions = 0, notes = [];
    const act = () => actions++;
    try {
      await p.getByTestId('mat-card-0.5').click().catch(() => p.getByTestId('mat-ply-3').click());
      act();
      if (name === 'house' || name === 'lamp' || name === 'plate' || name === 'table') { /* plywood for boards */ }
      await p.getByTestId('tpl-shapes').click();
      act();
      await p.getByTestId('sculpt-loading').waitFor({ state: 'hidden', timeout: 30000 });
      const t0 = Date.now();
      for (const [k, a, v] of f.steps) {
        if (k === 'tile') {
          if (!(await p.getByTestId(`shape-tile-${a}`).isVisible())) {
            if (await p.getByTestId('first-shape').isVisible().catch(() => false)) notes.push('first-shape prompt shown');
            await p.getByTestId('sculpt-tool-shapes').click(); act();
          }
          await p.getByTestId(`shape-tile-${a}`).click(); act();
        } else if (k === 'num') {
          const el = p.getByTestId(a);
          if (!(await el.isVisible().catch(() => false))) { notes.push(`field ${a} not on the card`); continue; }
          await el.fill(String(v)); await el.press('Enter'); act();
        } else if (k === 'click') {
          const el = p.getByTestId(a);
          if (!(await el.isVisible().catch(() => false))) { notes.push(`${a} not visible`); continue; }
          await el.click(); act();
        } else if (k === 'esc') { await p.keyboard.press('Escape'); act(); }
        else if (k === 'key') { await p.keyboard.press(a); act(); }
        else if (k === 'note') notes.push(a);
        else if (k === 'pickAll') {
          // keyboard only: Ctrl+A (no button, not in the hint). Click the stage first so the canvas has focus.
          await p.keyboard.press('Escape');
          await p.keyboard.press('Control+a'); act();
          const n = await p.evaluate(() => window.__cutforge.store.getState().design.sculpt.order.length);
          const got = await p.evaluate(() => (window.__cutforge.store.getState().selection?.ids ?? []).length);
          if (got !== n) notes.push(`Ctrl+A selected ${got} of ${n}`);
        }
        await p.waitForTimeout(250);
        if (process.env.TRACE) console.log(k, a, v, await p.evaluate(() => { const s = window.__cutforge.store.getState(); return JSON.stringify({ outcome: s.design.outcome ?? null, stage: s.sculpt.stage, n: s.design.sculpt?.order.length, sel: s.selection?.ids ?? null, focus: document.activeElement?.getAttribute('data-testid') }); }));
      }
      const hint = await p.getByTestId('sculpt-hint').innerText().catch(() => '');
      const overlap = await p.getByTestId('overlap-note').innerText().catch(() => '');
      await p.screenshot({ path: `${out}/${name}-shapes.png` });
      const buildMs = Date.now() - t0;
      const mk = p.getByTestId(`make-${f.make}`);
      if (await mk.isEnabled().catch(() => false)) {
        await mk.click(); act(); await p.waitForTimeout(800);
        if (await p.getByTestId('app-dialog-ok').isVisible().catch(() => false)) { notes.push('asked: ' + (await p.getByTestId('app-dialog').getAttribute('aria-label'))); await p.getByTestId('app-dialog-ok').click(); act(); }
        await p.waitForTimeout(3500);
      }
      else notes.push(`make-${f.make} not available`);
      await p.screenshot({ path: `${out}/${name}-made.png` });
      const issues = await p.evaluate(async () => {
        const { validate } = await import('/src/model/validate.ts'); const d = window.__cutforge.store.getState().design;
        return validate(d).map((i) => i.key);
      });
      report.push({ name, make: f.make, actions, buildMs, hint, overlap, issues: [...new Set(issues)], notes, errors: errs });
    } catch (e) {
      report.push({ name, actions, failed: String(e).slice(0, 300), notes, errors: errs });
      await p.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => {});
    }
    await ctx.close();
  }
  fs.writeFileSync(`${out}/report-${lang}-${device}.json`, JSON.stringify(report, null, 1));
  for (const r of report) console.log(JSON.stringify(r));
  await b.close();
})();
