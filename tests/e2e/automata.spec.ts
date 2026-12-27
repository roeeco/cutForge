import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('automata: from the welcome screen, gears that mesh and turn, a cut file, and the design kept', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('start-automata').click();
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.locator('#file > summary').click();
  await page.getByRole('button', { name: 'New design' }).click();
  const parts = page.locator('#ws .part');
  await expect(parts).toHaveCount(0);

  const board = (await page.locator('#ws').boundingBox())!;
  const drag = async (name: string, x: number, y: number, group = 'Wheels') => {
    const tab = page.locator('#rail').getByRole('button', { name: group });
    if ((await tab.getAttribute('aria-expanded')) !== 'true') await tab.click();
    const b = (await page.locator('#lib').getByRole('button', { name, exact: true }).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(board.x + x, board.y + y, { steps: 8 });
    await page.mouse.up();
  };
  const cx = board.width / 2, cy = board.height / 2;
  await drag('Gear', cx - 80, cy);
  await drag('Gear', cx + 70, cy);
  await expect(parts).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Gear G2' })).toBeVisible();
  // the second gear can go up to a hole off the exact place: it goes to where it meshes
  await drag('Hand crank', cx - 80, cy, 'Drive');
  await expect(page.locator('#status')).toHaveText('Ready to cut');
  await page.getByRole('button', { name: 'Play or stop' }).click();
  await expect.poll(() => page.locator('#turn').inputValue()).not.toBe('0');

  // a part of one's own: an outline in the sketcher, with its axle hole moved off the middle
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByTestId('sk-axle').waitFor();
  await page.locator('.sk-rail .sk-shape-wrap > button').click();
  await page.getByTestId('sk-shape-menu').getByText('Circle', { exact: true }).click();
  await page.keyboard.press('v');
  const hole = (await page.getByTestId('sk-axle').boundingBox())!;
  await page.mouse.move(hole.x + hole.width / 2, hole.y + hole.height / 2);
  await page.mouse.down();
  await page.mouse.move(hole.x + hole.width / 2 + 60, hole.y + hole.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await page.getByTestId('sk-axle').boundingBox())!.x).toBeGreaterThan(hole.x + 40);
  await page.getByRole('button', { name: 'Put it on the board' }).click();
  await expect(page.getByRole('heading', { name: 'Drawn part Q1' })).toBeVisible();
  await page.locator('#undo').click();
  await expect(parts).toHaveCount(3);

  await page.getByRole('button', { name: 'Download for laser' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save SVG' }).click();
  const svg = readFileSync((await (await file).path())!, 'utf8');
  expect(svg).toContain('mm"');
  expect(svg).not.toMatch(/NaN|undefined/);
  await page.locator('.au-steps').getByRole('button', { name: 'Build' }).click();

  // the other language keeps the design and what can be undone
  await page.locator('#more > summary').click();
  await page.locator('#langs').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(parts).toHaveCount(3);
  await page.locator('#undo').click();
  await expect(parts).toHaveCount(2);
  await page.reload();
  await expect(parts).toHaveCount(2);
});

test('automata: three bars joined hole to hole make a four-bar; saved to a file, opened again, and on the welcome screen', async ({ page }) => {
  await page.goto('/#/automata');
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.locator('#file > summary').click();
  await expect(page.locator('#file button').first()).toHaveText('New design');
  await page.locator('#file button').first().click();
  const parts = page.locator('#ws .part');
  await expect(parts).toHaveCount(0);
  const at = async (sel: string) => { const b = (await page.locator(sel).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  const pull = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(to[0] + 9, to[1] + 9, { steps: 4 });
    await page.mouse.move(...to, { steps: 4 });
    await page.mouse.up();
  };
  const [cx, cy] = await at('#ws .board');
  const add = async (group: string, name: string, x: number, y: number) => {
    const tab = page.locator('#rail').getByRole('button', { name: group });
    if ((await tab.getAttribute('aria-expanded')) !== 'true') await tab.click();
    const b = (await page.locator('#lib').getByRole('button', { name, exact: true }).boundingBox())!;
    await pull([b.x + b.width / 2, b.y + b.height / 2], [x, y]);
  };
  const hole = (n: number) => at(`#ov [data-h=h${n}]`);
  // a short bar and a long one, standing on their axles; the short one's axle gets the crank
  await add('Arms', 'Bar', cx - 100, cy + 60);
  const a = await hole(0);
  await pull(await hole(2), [a[0], a[1] - 45]);
  const top = await hole(2);
  await add('Arms', 'Bar', cx + 100, cy + 60);
  const c = await hole(0);
  await pull(await hole(2), [c[0], c[1] - 105]);
  const end = await hole(2);
  // the third: one end dragged onto the long bar, the other joined from the menu of its hole
  await add('Arms', 'Bar', cx - 60, cy - 110);
  await pull(await hole(2), end);
  await page.mouse.click(...(await hole(0)));
  await page.locator('#hole').getByRole('button', { name: 'Joined' }).click();
  await page.mouse.click(...top);
  await expect(page.locator('#insp .holes [aria-pressed=true]')).toHaveText(['Joined', 'Free', 'Joined']);
  await add('Drive', 'Hand crank', ...a);
  await expect(page.locator('#status')).toHaveText('Ready to cut');
  await expect(page.locator('#ly-0')).toHaveAttribute('aria-pressed', 'true'); // behind the board

  await page.locator('#file > summary').click();
  await page.locator('#name').fill('Walking legs');
  await page.locator('#name').press('Enter');
  const file = page.waitForEvent('download');
  await page.locator('#save').click();
  const path = (await (await file).path())!;
  expect(JSON.parse(readFileSync(path, 'utf8')).parts.filter((p: { type: string }) => p.type === 'bar')).toHaveLength(3);
  await page.locator('#file > summary').click();
  await page.locator('#file button').first().click();
  await expect(parts).toHaveCount(0);
  await page.locator('#openf').setInputFiles(path);
  await expect(parts).toHaveCount(4);
  await expect(page.locator('#status')).toHaveText('Ready to cut');

  // both the design and the opened copy are on the welcome screen, with a picture; one is deleted, brought back, opened
  await page.locator('#brand').click();
  const cards = page.getByTestId('my-automata').locator('.lib-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator('img')).toHaveAttribute('src', /^data:image/);
  await cards.first().getByRole('button', { name: /Delete/ }).click();
  await expect(cards).toHaveCount(1);
  await page.getByTestId('my-automata').getByRole('button', { name: 'Restore' }).click();
  await expect(cards).toHaveCount(2);
  await cards.last().locator('.lib-open').click();
  await expect(parts).toHaveCount(4);
  await expect(page.locator('#dname')).toHaveText('Walking legs');
});

test('automata: the view moves by the middle button, a two-finger click or the Hand, never by a plain drag on a part', async ({ page }) => {
  await page.goto('/#/automata');
  await page.getByRole('button', { name: 'Not now' }).click();
  const view = () => page.locator('#w').getAttribute('transform');
  const drag = async (from: readonly [number, number], button: 'left' | 'middle' | 'right') => {
    await page.mouse.move(...from);
    await page.mouse.down({ button });
    await page.mouse.move(from[0], from[1] - 60, { steps: 4 });
    await page.mouse.up({ button });
  };
  if (await page.locator('#play').getAttribute('class').then((c) => c?.includes('on'))) await page.locator('#play').click();
  const b = (await page.locator('#ws .part').first().boundingBox())!;
  const part = [b.x + b.width / 2, b.y + b.height / 2] as const;
  const design = () => page.evaluate(() => JSON.parse(localStorage.getItem('cutforge.automata.v1')!).parts.map((p: { gx: number; gy: number }) => [p.gx, p.gy]));
  const was = await design();
  for (const button of ['middle', 'right'] as const) {
    const v = await view();
    await drag(part, button);
    expect(await view(), button).not.toBe(v);
  }
  await page.locator('#pan').click();
  await expect(page.locator('#pan')).toHaveAttribute('aria-pressed', 'true');
  const v = await view();
  await drag([part[0], part[1] - 120], 'left');
  expect(await view()).not.toBe(v);
  expect(await design()).toEqual(was);
  await page.keyboard.press('h');
  await expect(page.locator('#pan')).toHaveAttribute('aria-pressed', 'false');

  // the sketcher: a plain drag leaves the view alone, the Hand and the two buttons move it
  await page.locator('#draw').click();
  const canvas = page.getByTestId('sketch-canvas');
  await expect(canvas).toBeVisible();
  const box = () => canvas.getAttribute('viewBox');
  const at = [700, 600] as const;
  const b0 = await box();
  await drag(at, 'left');
  expect(await box()).toBe(b0);
  await drag(at, 'middle');
  const b1 = await box();
  expect(b1).not.toBe(b0);
  await drag(at, 'right');
  const b2 = await box();
  expect(b2).not.toBe(b1);
  await page.getByTestId('sk-tool-pan').click();
  await drag(at, 'left');
  expect(await box()).not.toBe(b2);
});
