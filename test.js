// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'engine', 'format', 'examples', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- the rules of the game ----------
const make = (map) => { const w = Format.world(map); w.settle(200); return w; };
const watch = (w, k, n) => { let s = ''; for (let i = 0; i < n; i++) { s += w.level(k) ? 1 : 0; w.step(); } return s; };
const at = (w, x, y, z) => w.get(x, y, z);

test('dust loses 1 per block and reaches 15 blocks', () => {
  const w = make('X ' + '+ '.repeat(17));
  assert.deepEqual(w.find('dust').map((k) => w.at(k).p), [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0]);
});
test('dust powers what it points at; a plus points everywhere, a dot nowhere', () => {
  assert.equal(at(make('. O .\nX + +\n. O .'), 1, 0, 0).on, false);
  const w = make('. O .\n* + O\n. O .');
  assert.deepEqual([at(w, 1, 0, 0).on, at(w, 2, 0, 1).on], [false, true]);
  const plus = make('. O .\nO + O\n---\n. . .\n. . .'); // lone dust on the floor, powered through nothing
  assert.deepEqual(at(plus, 1, 0, 1).s, [1, 1, 1, 1]);
  assert.ok(plus.use(1, 0, 1));
  assert.deepEqual(at(plus, 1, 0, 1).s, [0, 0, 0, 0]);
});
test('a solid block cuts dust that climbs, glass does not', () => {
  const up = (roof) => at(make(`X + # .\n---\n. ${roof} + O`), 3, 1, 0)?.on;
  assert.equal(up('.'), true);
  assert.equal(up('#'), false);
  assert.equal(up('G'), true);
});
test('dust comes down from stone but not from glass', () => {
  for (const [block, p] of [['#', 14], ['G', 0]]) {
    const w = make(`. ${block} +\n---\nX + .`); // redstone block beside the upper dust
    assert.equal(at(w, 2, 0, 0).p, p, block);
  }
});
test('a block powered by dust alone does not power other dust, one powered by a repeater does', () => {
  assert.equal(at(make('X + # +'), 3, 0, 0).p, 0);
  assert.equal(at(make('X + # O'), 3, 0, 0).on, true);
  assert.equal(at(make('X >1 # +'), 3, 0, 0).p, 15);
});
test('a torch powers the block above it strongly and not the block it is on', () => {
  const w = make('* .\n---\n# +');
  assert.equal(w.carried(0, 1, 0, false), 15);
  assert.equal(at(make('# *e'), 1, 0, 0).on, true);
  assert.equal(at(make('X G *e'), 2, 0, 0).on, true, 'glass does not conduct, so the torch stays on');
});
test('repeater: delays of 1 to 4 ticks, and short pulses become as long as the delay', () => {
  for (const d of [1, 2, 3, 4]) {
    const w = make(`L >${d} O`);
    w.use(0, 0, 0);
    assert.equal(watch(w, 2, 6), '0'.repeat(d) + '1'.repeat(6 - d));
  }
  const w = make('L >4 +');
  w.use(0, 0, 0); w.step(); w.use(0, 0, 0);
  assert.equal(watch(w, 2, 12), '000111100000');
});
test('repeater: locks from the side, by a repeater or a comparator but not by dust', () => {
  for (const [lock, locked] of [['^1', true], ['c^', true], ['+', false]]) {
    const w = make(`L >1 O\n. ${lock} .\n. X .`);
    assert.equal(w.locked(1, 0, 0), locked, lock);
    w.use(0, 0, 0); w.settle();
    assert.equal(at(w, 2, 0, 0).on, !locked, lock);
  }
});
test('comparator: compare and subtract, dust at the side counts, and it takes 1 tick', () => {
  for (let a = 0; a <= 15; a++) for (const b of [0, 5, 15]) {
    assert.equal(at(make(`V${a} c> .\n. c^ .\n. V${b} .`), 1, 0, 0).out, b > a ? 0 : a, `${a} compare ${b}`);
    assert.equal(at(make(`V${a} s> .\n. c^ .\n. V${b} .`), 1, 0, 0).out, Math.max(0, a - b), `${a} minus ${b}`);
  }
  assert.equal(at(make('V9 s> .\n+ + .\nX . .'), 1, 0, 0).out, 0);
  assert.equal(at(make('V9 s> .\n. X .'), 1, 0, 0).out, 0);
  const w = make('L c> +');
  w.use(0, 0, 0);
  assert.equal(watch(w, 2, 4), '0111');
});
test('comparator: reads a barrel through a block, unless that block carries 15', () => {
  assert.equal(at(make('V6 # c> .'), 2, 0, 0).out, 6);
  assert.equal(at(make('V6 G c> .'), 2, 0, 0).out, 0);
  assert.equal(at(make('. Ln . .\nV6 # c> .'), 2, 0, 1).out, 6);
  const w = make('. Ln . .\nV6 # c> .');
  w.use(1, 0, 0); w.settle();
  assert.equal(at(w, 2, 0, 1).out, 15);
});
test('lamp: on at once, off after 2 ticks. Buttons: 10 and 15 ticks', () => {
  const w = make('L O');
  w.use(0, 0, 0);
  assert.equal(at(w, 1, 0, 0).on, true);
  w.use(0, 0, 0);
  assert.equal(watch(w, 1, 4), '1100');
  for (const [b, n] of [['B', 10], ['W', 15]]) { const v = make(`${b} +`); v.use(0, 0, 0); assert.equal(watch(v, 1, 20), '1'.repeat(n) + '0'.repeat(20 - n)); }
});
test('observer: one pulse of 1 tick for every change', () => {
  const w = make('L + Ew +');
  w.use(0, 0, 0);
  assert.equal(watch(w, 3, 5), '01000');
  w.use(0, 0, 0);
  assert.equal(watch(w, 3, 5), '01000');
});
test('torch burns out after switching off 8 times within 30 ticks', () => {
  const w = Format.world(EXAMPLES.find((e) => e.id === 'burnout').map), k = w.find('torch')[0];
  assert.equal(watch(w, k, 40), '10'.repeat(8) + '0'.repeat(24));
  assert.equal(w.at(k).burnt, true);
  w.set(0, 0, 0, { t: 'glass' }); // a change next to it, long after
  w.settle();
  assert.equal(w.at(k)?.on, true);
});
test('things break when their support goes, one after the other', () => {
  const w = make('. # .\n---\n. + .\n---\n. . .');
  w.set(1, 0, 0, null);
  assert.equal(w.cells.size, 0);
});

// ---------- whole circuits ----------
test('examples: truth tables', () => {
  for (const e of EXAMPLES.filter((x) => x.check)) {
    const rows = Format.world(e.map).truthTable();
    assert.equal(rows.map((r) => (r.busy || r.past ? '?' : +(r.out[0] > 0))).join(''), e.check, e.id);
  }
});
test('the truth table reports memory and circuits that never rest', () => {
  assert.deepEqual(Format.world(EXAMPLES.find((e) => e.id === 'hold').map).truthTable().map((r) => r.past), [false, true, false, true]);
  assert.deepEqual(Format.world(EXAMPLES.find((e) => e.id === 'clock').map).truthTable().map((r) => r.busy), [true, false]);
});
test('clock: 5 ticks on, 5 ticks off. Memory: the lamps keep their state', () => {
  const c = Format.world(EXAMPLES.find((e) => e.id === 'clock').map);
  for (let i = 0; i < 40; i++) c.step();
  assert.match(watch(c, c.find('torch')[0], 30), /^1*0{5}1{5}0{5}1{5}/);
  const w = make(EXAMPLES.find((e) => e.id === 'latch').map), lamps = () => w.find('lamp').map((k) => +w.at(k).on).join('');
  w.use(0, 0, 0); w.settle(); assert.equal(lamps(), '01');
  w.use(6, 0, 2); w.settle(); assert.equal(lamps(), '10');
});

// Random circuits, repeatable. Every block must agree with its inputs once the circuit is quiet,
// also after building, breaking and switching.
const random = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function consistent(w, name) {
  for (const [k, c] of w.cells) {
    const p = w.pos(k), where = `${name} ${c.t} ${p}`;
    if (c.t === 'dust') { assert.equal(c.p, w.dustPower(...p), where); assert.deepEqual(c.s, w.shape(...p), where); }
    if (c.t === 'torch' && !c.burnt && !(w.toggles.get(k)?.length >= 8)) assert.equal(c.on, !w.torchOff(...p, c), where);
    if (c.t === 'repeater' && !w.locked(...p, c)) assert.equal(c.on, w.rear(...p, c) > 0, where);
    if (c.t === 'comparator') assert.equal(c.out, w.compare(...p, c), where);
    if (c.t === 'lamp') assert.equal(c.on, w.received(...p) > 0, where);
    if (c.t !== 'inert') assert.ok(w.supported(...p, c), where);
  }
}
const POOL = [{ t: 'stone' }, { t: 'stone' }, { t: 'glass' }, { t: 'dust' }, { t: 'dust' }, { t: 'dust' }, { t: 'dust' }, { t: 'torch' }, { t: 'repeater' }, { t: 'comparator' }, { t: 'lever' }, { t: 'lamp' }, { t: 'rblock' }, { t: 'barrel' }, { t: 'observer' }, { t: 'target' }];
function scramble(r) {
  const w = new World(7, 3, 7), n = (m) => Math.floor(r() * m);
  for (let i = 0; i < 110; i++) {
    const c = { ...POOL[n(POOL.length)] }, p = [n(7), n(3), n(7)];
    if (DIODE[c.t]) { c.f = n(4); c.delay = 1 + n(4); c.sub = r() < .5; }
    if (c.t === 'observer') c.f = n(6);
    if (c.t === 'barrel') c.level = n(16);
    if (['torch', 'lever'].includes(c.t) && r() < .4) c.f = n(4);
    if (r() < .12) w.set(...p, null); else if (w.supported(...p, World.fresh(c))) w.set(...p, c);
    if (r() < .3) w.use(n(7), n(3), n(7));
    if (r() < .3) w.step();
  }
  return w;
}
test('600 random circuits: everything agrees with its inputs once quiet', () => {
  let quiet = 0;
  for (let s = 1; s <= 600; s++) {
    const w = scramble(random(s));
    for (const [k, c] of w.cells) if (c.t === 'dust') assert.equal(c.p, w.dustPower(...w.pos(k)), `seed ${s}`);
    if (w.settle(300)) { quiet++; consistent(w, `seed ${s}`); }
  }
  assert.ok(quiet > 200, `${quiet} became quiet`);
});

// ---------- files ----------
const plain = (cells) => cells.map(([x, y, z, c]) => [x, y, z, Format.name(World.fresh({ ...c, s: [0, 0, 0, 0] }))]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
test('JSON: comes back the same, and damaged files are refused', () => {
  for (const e of EXAMPLES) {
    const w = make(e.map), j = Format.fromJson(Format.toJson(w)), v = new World(...j.size).load(j.cells);
    assert.deepEqual(JSON.parse(Format.toJson(v)), JSON.parse(Format.toJson(w)), e.id);
  }
  for (const bad of ['{}', 'x', '{"redstone":1,"size":[9,9,9],"blocks":[[0,0,0,{"t":"constructor"}]]}', '{"redstone":1,"size":[1e9,9,9],"blocks":[]}', '{"redstone":1,"size":[9,9,9],"blocks":[[0,0,0,{"t":"repeater","f":7}]]}']) assert.throws(() => Format.fromJson(bad), bad);
});
test('.schem: random circuits come back with the same blocks and barrel signals', async () => {
  for (let s = 1; s <= 60; s++) {
    const w = scramble(random(s));
    const back = await Format.read(await Format.pipe(Format.schem(w), new CompressionStream('gzip')));
    assert.deepEqual(back.odd, {});
    const own = Format.list(w), needsFloor = own.some(([, y, , c]) => y === 0 && BLOCKS[c.t].needs && (c.f === undefined || DIODE[c.t]));
    const lo = [0, 1, 2].map((a) => Math.min(...own.map((c) => c[a])));
    const kept = back.cells.filter(([, y]) => !needsFloor || y > 0).map(([x, y, z, c]) => [x + lo[0], y + lo[1] - needsFloor, z + lo[2], c]);
    assert.deepEqual(plain(kept), plain(own), `seed ${s}`);
    assert.deepEqual(kept.filter((c) => c[3].t === 'barrel').map((c) => c[3].level).sort(), own.filter((c) => c[3].t === 'barrel').map((c) => c[3].level).sort());
  }
});
test('unknown blocks stay in place and are counted', () => {
  assert.deepEqual(Format.cell('minecraft:sticky_piston[extended=false,facing=up]'), { c: { t: 'inert', n: 'minecraft:sticky_piston[extended=false,facing=up]' }, known: false });
  assert.equal(Format.cell('minecraft:red_wool').c.t, 'stone');
  assert.equal(Format.cell('minecraft:oak_slab[type=top]').c.t, 'glass');
  assert.equal(Format.cell('minecraft:glowstone').c.t, 'glass');
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
