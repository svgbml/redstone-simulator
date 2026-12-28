// node look.js    (needs Playwright, which is not part of the tool)
// Opens the finished program in a real browser, builds and uses a circuit there, and saves pictures in shots/.
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const assert = require('node:assert');
const TOOL = require('./tool.js');
const page0 = `file://${__dirname}/dist/${TOOL.file}`, problems = [];
async function opened(browser, options, name) {
  const context = await browser.newContext(options);
  await context.route(/^https?:/, (r) => r.abort()); // no real requests during a test
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
  await page.goto(page0);
  await page.waitForTimeout(300);
  return page;
}
async function pictures(browser, name, options) {
  const page = await opened(browser, options, name);
  const shot = async (part) => {
    await page.waitForTimeout(250);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) problems.push(`${name} ${part}: ${over} px too wide`);
    await page.screenshot({ path: `${__dirname}/shots/${name}-${part}.png`, fullPage: name.includes('phone') });
  };
  await shot('start');
  await page.selectOption('#examples', 'lock');
  await page.click('#table');
  await shot('table');
  await page.keyboard.press('Escape');
  await page.click('#help');
  await shot('help');
}
// Builds lever, dust, block with torch and lamp by hand and checks what the program calculates.
async function build(browser) {
  const page = await opened(browser, { locale: 'en-GB', viewport: { width: 1360, height: 840 }, acceptDownloads: true }, 'build');
  const cell = (x, z) => page.evaluate(([a, b]) => { const r = plan.getBoundingClientRect(); return [r.left + view.x + (a + .5) * view.size, r.top + view.y + (b + .5) * view.size]; }, [x, z]);
  const click = async (x, z, button = 'left') => { const p = await cell(x, z); await page.mouse.click(...p, { button }); };
  const pick = (id) => page.click(`[data-item=${id}]`);
  const state = (x, y, z) => page.evaluate((p) => { const c = world.get(...p); return c ? { ...c } : null; }, [x, y, z]);
  await page.click('#clear');
  await pick('lever'); await click(10, 12);
  await pick('dust');
  await page.mouse.move(...await cell(11, 12)); await page.mouse.down(); await page.mouse.move(...await cell(12, 12), { steps: 3 }); await page.mouse.move(...await cell(13, 12), { steps: 3 }); await page.mouse.up();
  await pick('stone'); await click(14, 12);
  await pick('torch'); await page.keyboard.press('r'); await page.keyboard.press('r');
  await click(15, 12);
  await pick('lamp'); await click(16, 12);
  await page.waitForTimeout(400);
  assert.equal((await state(16, 0, 12)).on, true);
  await pick('hand'); await click(10, 12);
  await page.waitForTimeout(600);
  assert.deepEqual([(await state(13, 0, 12)).p, (await state(15, 0, 12)).on, (await state(16, 0, 12)).on], [13, false, false]);
  await click(14, 12, 'right'); // the torch loses its block
  assert.equal(await state(15, 0, 12), null);
  await page.keyboard.press('Control+z');
  assert.equal((await state(15, 0, 12)).t, 'torch');
  // Layer 2: a stone comes under dust, and a wall torch needs a wall.
  await page.click('#up'); await pick('dust'); await click(10, 14);
  assert.equal((await state(10, 0, 14)).t, 'stone');
  await pick('torch'); await click(14, 9);
  assert.equal(await state(14, 1, 9), null);
  // Keyboard only.
  await page.click('#down'); await pick('repeater');
  await page.focus('#plan'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  const at = await page.evaluate(() => cursor);
  assert.equal((await state(...at))?.t, 'repeater');
  await page.keyboard.press('Delete');
  assert.equal(await state(...at), null);
  // Pause and single steps.
  await page.click('#play');
  const tick = () => page.evaluate(() => world.tick), before = await tick();
  await page.click('#step');
  assert.equal(await tick(), before + 1);
  await page.waitForTimeout(300);
  assert.equal(await tick(), before + 1);
  // Save, clear and open again; and what was built is still there after closing.
  const same = () => page.evaluate(() => Format.list(world).map(([x, y, z, c]) => c.t).join());
  const built = await same();
  for (const [id, name] of [['saveJson', 'redstone.json'], ['saveSchem', 'redstone.schem']]) {
    await page.click('#save');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click(`#${id}`)]);
    assert.equal(d.suggestedFilename(), name);
    const path = `${__dirname}/shots/${name}`;
    await d.saveAs(path);
    await page.click('#clear');
    await page.setInputFiles('#files', path);
    await page.waitForFunction(() => world.cells.size > 0);
    if (id === 'saveJson') assert.equal(await same(), built);
  }
  const now = await same();
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForTimeout(300);
  assert.equal(await same(), now);
  await page.setInputFiles('#files', { name: 'nothing.schem', mimeType: 'x', buffer: Buffer.from('nothing') });
  await page.waitForFunction(() => /nothing\.schem/.test(document.getElementById('status').textContent));
  // The biggest world, so that slowness shows.
  const ms = await page.evaluate(() => { const cells = []; for (let x = 0; x < 100; x++) for (let z = 0; z < 100; z++) cells.push([x, 0, z, { t: z % 2 ? 'stone' : x % 16 ? 'dust' : 'repeater', ...(x % 16 ? {} : { f: 3 }) }]); start0([100, 1, 100], cells, ['opened', { name: 'x' }]); paint(); const s = performance.now(); for (let i = 0; i < 5; i++) paint(); return (performance.now() - s) / 5; });
  console.log(`10,000 blocks: ${ms.toFixed(0)} ms per drawing`);
}
(async () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  fs.mkdirSync(`${__dirname}/shots`, { recursive: true });
  const browser = await chromium.launch();
  const wide = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, { defaultBrowserType, ...phone } = devices['Pixel 7'];
  const jobs = [build(browser), pictures(browser, 'nl-light', { ...wide, locale: 'nl-NL', colorScheme: 'light' }), pictures(browser, 'en-dark', { ...wide, locale: 'en-GB', colorScheme: 'dark' }), pictures(browser, 'nl-phone', { ...phone, locale: 'nl-NL' })];
  for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') problems.push(r.reason.stack);
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'No problems. Now look at the pictures in shots/.');
  process.exitCode = problems.length ? 1 : 0;
})();
