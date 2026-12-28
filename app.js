'use strict';
// The screen. engine.js calculates, art.js draws, kit.js has the shared parts.
const ITEMS = [
  ['hand'], ['erase'], ['stone', { t: 'stone' }], ['glass', { t: 'glass' }], ['dust', { t: 'dust' }], ['torch', { t: 'torch' }], ['repeater', { t: 'repeater' }], ['comparator', { t: 'comparator' }],
  ['lever', { t: 'lever' }], ['button', { t: 'button' }], ['woodButton', { t: 'button', wood: true }], ['lamp', { t: 'lamp' }], ['rblock', { t: 'rblock' }], ['barrel', { t: 'barrel', level: 8 }], ['observer', { t: 'observer' }], ['target', { t: 'target' }],
];
const HANGS = ['torch', 'lever', 'button'], SIZE = [32, 8, 24], SPEEDS = [1, 2, 5, 10, 20], NONE = '';
let world = new World(...SIZE), item = 'hand', layer = 0, playing = true, speed = recall('speed', 10), spin = 0;
let turned = 1, hang = -1; // turned: way a repeater points; hang: -1 stands on the floor, 0 to 3 hangs and points that way
let view = null, cursor = null, hover = null, undone = [], done = [], message = null, tracked = new Set(), history = [], quiet = 0, dirty = 2, tableRows = null, odd = {};

// ---------- names ----------
const nameOf = (c) => (c.t === 'button' && c.wood ? t('woodButton') : c.t === 'inert' || c.n ? c.n.replace(/^minecraft:|\[.*$/g, '').replaceAll('_', ' ') : t(c.t));
let labels = new Map();
function relabel() {
  labels = new Map();
  let a = 0, b = 0, q = 0;
  for (const k of world.find('lever', 'button', 'lamp')) {
    const c = world.at(k);
    labels.set(k, c.label || (c.t === 'lamp' ? `${t('lampShort')}${++q}` : c.t === 'lever' ? (a < 26 ? String.fromCharCode(65 + a++) : `A${++a}`) : `${t('buttonShort')}${++b}`));
  }
  for (const [k, c] of world.cells) if (!labels.has(k) && c.label) labels.set(k, c.label);
}
const labelOf = (k) => { if (labels.has(k)) return labels.get(k); const [x, y, z] = world.pos(k); return `${nameOf(world.at(k))} ${x},${z}${y ? `,${y}` : ''}`; };
const say = (...m) => { message = m[0] ? m : null; $('status').textContent = message ? t(...message) : ''; };

// ---------- changing the circuit ----------
function snapshot() { done.push(world.clone()); if (done.length > 40) done.shift(); undone = []; }
function restore(from, to) {
  if (!from.length) return;
  to.push(world.clone());
  world = from.pop();
  layer = Math.min(layer, world.h - 1);
  edited(true);
}
function edited(fresh) {
  for (const k of tracked) if (!world.at(k)) tracked.delete(k);
  if (cursor && !world.inside(...cursor)) cursor = null;
  if (fresh) history = [];
  relabel();
  record();
  autosave();
  refresh();
}
let saving = null;
const autosave = () => { clearTimeout(saving); saving = setTimeout(() => remember('circuit', Format.toJson(world)), 400); };
function start0(size, cells, notice) {
  snapshot();
  const [w, h, d] = size.map((n, i) => Math.min(Format.MAX, Math.max(SIZE[i], n + (i === 1 ? 2 : 6))));
  const dx = Math.floor((w - size[0]) / 2), dz = Math.floor((d - size[2]) / 2);
  world = new World(w, h, d).load(cells.map(([x, y, z, c]) => [x + dx, y, z + dz, c]));
  tracked = new Set();
  layer = 0;
  cursor = null;
  item = 'hand';
  fit();
  edited(true);
  say(...notice);
}
// What the chosen block looks like when placed now.
function chosen() {
  const c = ITEMS.find(([id]) => id === item)[1];
  if (!c) return null;
  const n = { ...c };
  if (DIODE[n.t] || n.t === 'observer') n.f = OPP[turned]; else if (HANGS.includes(n.t) && hang >= 0) n.f = hang;
  return World.fresh(n);
}
const alike = (a, b) => a && a.t === b.t && a.f === b.f && !!a.wood === !!b.wood;
function place(x, y, z, drag) {
  const c = chosen(), old = world.get(x, y, z);
  if (!world.inside(x, y, z) || !c) return;
  if (alike(old, c)) { if (!drag) use(x, y, z); return; }
  let prop = false;
  if (!world.supported(x, y, z, c)) {
    if (c.f !== undefined && HANGS.includes(c.t)) return say('needsWall');
    if (world.get(x, y - 1, z)) return say('needsFloor');
    prop = true;
  }
  if (!drag) snapshot();
  if (prop) world.set(x, y - 1, z, { t: 'stone' });
  world.set(x, y, z, c);
  say(prop ? 'propped' : NONE);
  edited();
}
function erase(x, y, z, drag) {
  if (!world.at(world.key(x, y, z)) || !world.inside(x, y, z)) return;
  if (!drag) snapshot();
  const broke = world.set(x, y, z, null).length;
  say(broke ? 'broke' : NONE, { n: broke });
  edited();
}
function use(x, y, z) {
  if (world.use(x, y, z)) { say(NONE); record(); autosave(); refresh(); }
}
function act(x, z, drag, wipe) {
  cursor = [x, layer, z];
  if (wipe || item === 'erase') erase(x, layer, z, drag);
  else if (item === 'hand') { if (!drag) use(x, layer, z); } else place(x, layer, z, drag);
  refresh();
}
function rotate() {
  if (HANGS.includes(ITEMS.find(([id]) => id === item)[1]?.t)) hang = hang === 3 ? -1 : hang + 1;
  else turned = item === 'observer' ? (turned + 1) % 6 : (turned + 1) % 4;
  refresh();
}
function choose(id) { item = id; if (id !== 'observer' && turned > 3) turned = 1; refresh(); }

// ---------- time ----------
const traced = () => [...new Set([...world.find('lever', 'button'), ...world.find('lamp'), ...[...tracked].sort((a, b) => a - b)])];
function record() {
  const last = history.at(-1), values = new Map(traced().map((k) => [k, world.level(k)]));
  if (last?.tick === world.tick) last.values = values; else history.push({ tick: world.tick, values });
  if (history.length > 1200) history.shift();
  quiet = 0;
}
function advance() {
  const busy = world.step();
  // Nothing happens: the clock goes on, but the diagram waits.
  if (busy || world.pending.size) record(); else if (quiet++ < 4) { const q = quiet; record(); quiet = q; }
  if (busy || world.pending.size || quiet < 5) refresh(); else dirty ||= 1; // at rest only the clock changes
}
let due = 0;
function frame(now) {
  if (playing) {
    if (now - due > 1000) due = now;
    for (let i = 0; now >= due && i < 5; i++) { advance(); due += 1000 / speed; }
  }
  if (dirty) { const all = dirty === 2; dirty = 0; if (all) paint(); else { paintPlan(); paintTick(); } }
  requestAnimationFrame(frame);
}
const refresh = () => { dirty = 2; };

// ---------- the field ----------
const plan = $('plan');
function canvas(c) {
  const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}
function fit() {
  const w = plan.clientWidth, h = plan.clientHeight, at = [...world.cells.keys()].map((k) => world.pos(k));
  const xs = at.map((p) => p[0]), zs = at.map((p) => p[2]), least = (l, d) => l.reduce((a, b) => Math.min(a, b), d), most = (l, d) => l.reduce((a, b) => Math.max(a, b), d);
  const [x0, x1, z0, z1] = at.length ? [least(xs, 1e9) - 1, most(xs, 0) + 2, least(zs, 1e9) - 1, most(zs, 0) + 2] : [world.w / 2 - 8, world.w / 2 + 8, world.d / 2 - 5, world.d / 2 + 5];
  const size = Math.max(4, Math.min(64, Math.floor(Math.min(w / (x1 - x0), (h - 90) / (z1 - z0)))));
  view = { size, x: w / 2 - (x0 + x1) / 2 * size, y: h / 2 - (z0 + z1) / 2 * size };
  refresh();
}
function zoom(factor, px = plan.clientWidth / 2, py = plan.clientHeight / 2) {
  const size = Math.max(4, Math.min(96, view.size * factor)), f = size / view.size;
  view = { size, x: px - (px - view.x) * f, y: py - (py - view.y) * f };
  refresh();
}
const shown = (c, x, y, z) => (c.t === 'repeater' ? { ...c, locked: world.locked(x, y, z, c) } : c);
function paintPlan() {
  const [g, w, h] = canvas(plan), css = getComputedStyle(document.documentElement), S = view.size;
  const px = (x) => Math.round(view.x + x * S), py = (z) => Math.round(view.y + z * S);
  g.fillStyle = css.getPropertyValue('--wall');
  g.fillRect(0, 0, w, h);
  g.fillStyle = css.getPropertyValue('--floor');
  g.fillRect(px(0), py(0), px(world.w) - px(0), py(world.d) - py(0));
  const x0 = Math.max(0, Math.floor(-view.x / S)), x1 = Math.min(world.w, Math.ceil((w - view.x) / S)), z0 = Math.max(0, Math.floor(-view.y / S)), z1 = Math.min(world.d, Math.ceil((h - view.y) / S));
  if (S >= 9) {
    g.fillStyle = css.getPropertyValue('--line');
    for (let x = x0; x <= x1; x++) g.fillRect(px(x), py(z0), 1, py(z1) - py(z0));
    for (let z = z0; z <= z1; z++) g.fillRect(px(x0), py(z), px(x1) - px(x0), 1);
  }
  for (const y of [layer - 1, layer]) {
    if (y < 0) continue;
    g.globalAlpha = y < layer ? .38 : 1;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const c = world.get(x, y, z); if (c) Art.top(g, shown(c, x, y, z), px(x), py(z), px(x + 1) - px(x), S >= 24 && y === layer); }
  }
  g.globalAlpha = 1;
  if (S >= 20) {
    g.font = `700 ${Math.min(14, S * .3)}px 'Segoe UI', system-ui, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'top';
    for (const [k, name] of labels) {
      const [x, y, z] = world.pos(k);
      if (y !== layer) continue;
      const tw = g.measureText(name).width + 6, th = Math.min(17, S * .42);
      g.fillStyle = '#22242ae0'; g.fillRect(px(x), py(z), tw, th);
      g.fillStyle = '#fff'; g.fillText(name, px(x) + 3, py(z) + 1);
    }
  }
  const c = hover && item !== 'hand' ? chosen() : null;
  if (c && !world.get(hover[0], layer, hover[1])) { g.globalAlpha = .6; Art.top(g, c.t === 'dust' ? { ...c, s: [1, 1, 1, 1] } : c, px(hover[0]), py(hover[1]), S, false); g.globalAlpha = 1; }
  const frameAt = (x, z, color, width) => { g.strokeStyle = '#000'; g.lineWidth = width + 2; g.strokeRect(px(x), py(z), S, S); g.strokeStyle = color; g.lineWidth = width; g.strokeRect(px(x), py(z), S, S); };
  if (hover) frameAt(hover[0], hover[1], '#fff', 1);
  if (cursor && cursor[1] === layer) frameAt(cursor[0], cursor[2], '#ffcf5c', 3);
  plan.setAttribute('aria-label', t('planLabel', { layer: layer + 1, n: world.cells.size }));
}

const cellAt = (e) => { const b = plan.getBoundingClientRect(), x = Math.floor((e.clientX - b.left - view.x) / view.size), z = Math.floor((e.clientY - b.top - view.y) / view.size); return world.inside(x, layer, z) ? [x, z] : null; };
const touches = new Map();
let press = null, pinch = null;
plan.addEventListener('pointerdown', (e) => {
  plan.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) { press = null; pinch = null; return; }
  const cell = cellAt(e);
  if (e.button === 1) e.preventDefault();
  press = { x: e.clientX, y: e.clientY, cell, button: e.button, moved: false, pan: e.button === 1 || !cell || (item === 'hand' && e.button === 0), last: cell?.join() };
  if (!press.pan && cell && e.pointerType !== 'touch') { press.placed = true; act(...cell, false, e.button === 2); }
});
plan.addEventListener('pointermove', (e) => {
  hover = e.pointerType === 'touch' ? null : cellAt(e);
  const before = touches.get(e.pointerId);
  dirty ||= 1;
  if (!before) return;
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    const [a, b] = [...touches.values()], box = plan.getBoundingClientRect(), now = { x: (a[0] + b[0]) / 2 - box.left, y: (a[1] + b[1]) / 2 - box.top, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
    if (pinch) { view.x += now.x - pinch.x; view.y += now.y - pinch.y; zoom(now.d / pinch.d, now.x, now.y); }
    pinch = now;
    return;
  }
  if (!press) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press.moved = true;
  if (press.pan) { if (press.moved) { view.x += e.clientX - before[0]; view.y += e.clientY - before[1]; } return; }
  const cell = cellAt(e);
  if (!cell || !press.moved || cell.join() === press.last) return;
  // Dragging draws a line, but only with blocks that you use in rows.
  if (!(press.button === 2 || ['erase', 'stone', 'glass', 'dust'].includes(item))) return;
  if (!press.placed && press.cell) { act(...press.cell, false, false); press.placed = true; }
  press.last = cell.join();
  act(...cell, true, press.button === 2);
});
const release = (e) => {
  const lone = touches.size === 1;
  touches.delete(e.pointerId);
  pinch = null;
  if (press && lone && e.type === 'pointerup' && !press.moved && !press.placed && press.cell && press.button !== 1) act(...press.cell, false, press.button === 2);
  press = null;
};
plan.addEventListener('pointerup', release);
plan.addEventListener('pointercancel', release);
plan.addEventListener('pointerleave', () => { hover = null; dirty ||= 1; });
plan.addEventListener('contextmenu', (e) => e.preventDefault());
plan.addEventListener('wheel', (e) => { e.preventDefault(); const b = plan.getBoundingClientRect(); zoom(2 ** (-Math.sign(e.deltaY) * .25), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
plan.addEventListener('keydown', (e) => {
  const way = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
  if (way >= 0) {
    const [x, , z] = cursor || [Math.floor(world.w / 2), layer, Math.floor(world.d / 2)], n = cursor ? [x + DX[way], z + DZ[way]] : [x, z];
    if (world.inside(n[0], layer, n[1])) cursor = [n[0], layer, n[1]];
    const px = view.x + cursor[0] * view.size, py = view.y + cursor[2] * view.size; // keep it in sight
    view.x += Math.max(0, 10 - px) - Math.max(0, px + view.size + 10 - plan.clientWidth);
    view.y += Math.max(0, 10 - py) - Math.max(0, py + view.size + 10 - plan.clientHeight);
  } else if (e.key === 'Enter' && cursor) act(cursor[0], cursor[2]);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && cursor) act(cursor[0], cursor[2], false, true);
  else return;
  e.preventDefault();
  refresh();
});
addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea') || document.querySelector('dialog[open]') || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) { if (k === 'z') { if (e.shiftKey) restore(undone, done); else restore(done, undone); } else if (k === 'y') restore(undone, done); else return; } else if (k === ' ' && !e.target.matches('button, summary')) $('play').click();
  else if (k === '.') $('step').click();
  else if (k === 'r') rotate();
  else if (k === 'pageup') toLayer(layer + 1);
  else if (k === 'pagedown') toLayer(layer - 1);
  else return;
  e.preventDefault();
});
function toLayer(n) { layer = Math.max(0, Math.min(world.h - 1, n)); if (cursor) cursor = [cursor[0], layer, cursor[2]]; refresh(); }

// ---------- panels ----------
function buildSlots() {
  $('slots').setAttribute('aria-label', t('blocks'));
  $('slots').replaceChildren(...ITEMS.map(([id, c]) => {
    const pic = el('canvas', { width: 64, height: 64 }), g = pic.getContext('2d');
    if (c) Art.top(g, { ...World.fresh({ ...c, ...((DIODE[c.t] || c.t === 'observer') && { f: 3 }) }), ...(c.t === 'dust' && { p: 13 }) }, 0, 0, 64, false);
    else {
      g.lineWidth = 6; g.strokeStyle = '#232428'; g.fillStyle = '#fff'; g.lineJoin = 'round';
      g.beginPath();
      if (id === 'hand') { [[16, 8], [16, 50], [27, 41], [35, 58], [44, 53], [36, 37], [50, 36]].forEach((p) => g.lineTo(...p)); g.closePath(); } else { g.translate(32, 32); g.rotate(Math.PI / 4); g.fillStyle = '#e79a92'; g.rect(-12, -24, 24, 48); }
      g.stroke(); g.fill();
      if (id === 'erase') { g.fillStyle = '#f7f7f4'; g.fillRect(-12, -24, 24, 28); }
    }
    const b = el('button', { type: 'button', className: 'slot', title: t(id) }, pic);
    b.dataset.item = id;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', t(id));
    b.onclick = () => choose(id);
    b.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      choose(ITEMS[(ITEMS.findIndex(([i]) => i === id) + step + ITEMS.length) % ITEMS.length][0]);
      paintPanels();
      document.querySelector('.slot[aria-checked=true]').focus();
    };
    return b;
  }));
}
function explain([x, y, z]) {
  const c = world.get(x, y, z), way = (d) => t('ways').split(',')[d];
  if (!c) return t('emptyText');
  const from = () => [0, 1, 2, 3, 4, 5].filter((d) => world.signal(x + DX[d], y + DY[d], z + DZ[d], d) > 0).map(way).join(', ');
  switch (c.t) {
    case 'dust': {
      const to = c.s.map((s, d) => s && way(d)).filter(Boolean).join(', ');
      return `${t(c.p ? 'dustOn' : 'dustOff', { p: c.p })}\n${to ? t('pointsTo', { to }) : t('dustDot')}`;
    }
    case 'stone': case 'target': case 'barrel': {
      const all = world.carried(x, y, z), hard = world.carried(x, y, z, false);
      return `${c.t === 'barrel' ? `${t('barrelText', { p: c.level })}\n` : ''}${hard ? t('hard', { p: hard }) : all ? t('soft', { p: all }) : t('unpowered')}`;
    }
    case 'torch': return t(c.burnt ? 'torchBurnt' : c.on ? 'torchOn' : 'torchOff');
    case 'repeater': return `${t('repeaterText', { d: c.delay, s: num(c.delay / 10, 1) })}\n${t(world.locked(x, y, z, c) ? 'isLocked' : c.on ? 'isOn' : 'isOff')}`;
    case 'comparator': return `${t(c.sub ? 'subtracts' : 'compares')}\n${t('comparatorText', { a: world.rear(x, y, z, c), b: world.sides(x, y, z, c), out: c.out })}`;
    case 'lamp': return c.on ? t('lampOn', { from: from() || '-' }) : t('isOff');
    case 'lever': return t(c.on ? 'isOn' : 'isOff');
    case 'button': return `${t('buttonText', { d: c.wood ? 15 : 10, s: num(c.wood ? 1.5 : 1, 1) })}\n${t(c.on ? 'isOn' : 'isOff')}`;
    case 'observer': return `${t('observerText', { to: way(c.f) })}\n${t(c.on ? 'isOn' : 'isOff')}`;
    case 'inert': return t('inertText');
    default: return t(`${c.t}Text`);
  }
}
const paintTick = () => { $('tick').textContent = t('tick', { n: num(world.tick), s: num(world.tick / 10, 1) }); };
let infoFor = null;
function paintPanels() {
  for (const b of $('slots').children) { const on = b.dataset.item === item; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
  const kind = ITEMS.find(([id]) => id === item)[1]?.t, ways = t('ways').split(','), turns = DIODE[kind] || kind === 'observer', hangs = HANGS.includes(kind);
  $('item').textContent = t(item) + (turns ? `, ${t('toWay', { way: ways[turned] })}` : hangs ? `, ${hang < 0 ? t('standing') : t('hanging', { way: ways[OPP[hang]] })}` : '');
  $('turn').disabled = !turns && !hangs;
  $('layer').textContent = t('layer', { n: layer + 1, of: world.h });
  $('up').disabled = layer >= world.h - 1;
  $('down').disabled = !layer;
  $('undo').disabled = !done.length;
  $('redo').disabled = !undone.length;
  $('clear').disabled = $('save').disabled = !world.cells.size;
  $('play').textContent = t(playing ? 'pause' : 'play');
  $('step').disabled = playing;
  paintTick();

  const c = cursor && world.get(...cursor), k = cursor && world.key(...cursor);
  $('infoName').textContent = cursor ? (c ? nameOf(c) : t('air')) : t('startTitle');
  $('infoText').textContent = cursor ? explain(cursor) : t('startText');
  $('edit').hidden = !c || ['stone', 'glass', 'inert', 'rblock'].includes(c.t);
  if (c) {
    $('levelRow').hidden = c.t !== 'barrel';
    $('levelNow').textContent = c.level;
    const always = ['lever', 'button', 'lamp'].includes(c.t);
    $('track').checked = always || tracked.has(k);
    $('track').disabled = always;
    if (infoFor !== c) { $('name').value = c.label || ''; $('name').placeholder = labels.get(k) || ''; $('level').value = c.level ?? 0; }
  }
  infoFor = c;
  const count = new Map();
  for (const x of world.cells.values()) count.set(nameOf(x), (count.get(nameOf(x)) || 0) + 1);
  const key = [...count].join();
  if ($('needed').dataset.key !== key) { $('needed').dataset.key = key; $('needed').replaceChildren(...[...count].sort((a, b) => b[1] - a[1]).map(([n, v]) => el('li', {}, el('span', {}, n), el('span', {}, num(v))))); }
}
function paintScope() {
  const [g, w, h] = canvas($('scope')), rows = traced(), left = 92;
  $('scope').setAttribute('aria-label', t('scopeLabel', { n: rows.length }));
  g.font = "14px 'Segoe UI', system-ui, sans-serif";
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  if (!rows.length) { g.fillText(t('scopeEmpty'), 14, h / 2); return; }
  const H = Math.max(13, Math.min(30, (h - 18) / rows.length)), fits = Math.floor((h - 18) / H), step = 9, n = Math.floor((w - left - 40) / step), part = history.slice(-n);
  rows.slice(0, fits).forEach((k, i) => {
    const y = i * H + 4, base = y + H - 5, tall = H - 9;
    g.fillStyle = '#fff'; g.fillText(labelOf(k), 8, y + H / 2, left - 14);
    g.strokeStyle = '#4b4e57'; g.lineWidth = 1; g.beginPath(); g.moveTo(left, base + .5); g.lineTo(left + part.length * step, base + .5); g.stroke();
    part.forEach((s, j) => { const v = s.values.get(k) || 0; if (v) { g.fillStyle = Art.dust(v); g.fillRect(left + j * step, base - tall * v / 15, step, tall * v / 15); } });
    const now = world.level(k);
    g.fillStyle = now ? '#ffcf5c' : '#c3c5cc'; g.fillText(now, left + part.length * step + 8, y + H / 2);
  });
  // Every tenth tick, and a dashed line where the diagram waited.
  part.forEach((s, j) => {
    const x = left + j * step + .5, jump = j && s.tick - part[j - 1].tick > 1;
    if (s.tick % 10 === 0) { g.fillStyle = '#ffffff30'; g.fillRect(x, 0, 1, h - 15); g.fillStyle = '#c3c5cc'; g.fillText(s.tick, x + 2, h - 8); }
    if (jump) { g.strokeStyle = '#ffcf5c'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - 15); g.stroke(); g.setLineDash([]); }
  });
  if (rows.length > fits) { g.fillStyle = '#ffcf5c'; g.fillText(t('more', { n: rows.length - fits }), 8, h - 8); }
}
function paint() {
  if (!view) fit();
  paintPlan();
  const [g, w, h] = canvas($('iso'));
  Art.iso(g, world, w, h, spin, world.cells.size ? layer : null);
  $('iso').setAttribute('aria-label', t('isoLabel'));
  paintPanels();
  paintScope();
}

// ---------- truth table ----------
function showTable() {
  const inputs = world.find('lever'), outputs = world.find('lamp');
  tableRows = null;
  $('tableHead').replaceChildren();
  $('tableBody').replaceChildren();
  $('tableSave').hidden = true;
  if (!inputs.length || !outputs.length) $('tableText').textContent = t('tableNone');
  else if (inputs.length > 6) $('tableText').textContent = t('tableMany', { n: inputs.length });
  else {
    const rows = world.truthTable(inputs, outputs), names = [...inputs, ...outputs].map(labelOf);
    const note = (r) => (r.busy ? t('rowBusy') : r.past ? t('rowPast') : t('rowTicks', { n: r.ticks }));
    tableRows = [[...names, t('noteHead')], ...rows.map((r) => [...r.in, ...(r.busy ? outputs.map(() => '?') : r.out.map((v) => +(v > 0))), note(r)])];
    $('tableText').textContent = t(rows.some((r) => r.past) ? 'tablePast' : 'tableIntro');
    $('tableHead').replaceChildren(el('tr', {}, ...tableRows[0].map((n) => el('th', { scope: 'col' }, n))));
    $('tableBody').replaceChildren(...tableRows.slice(1).map((r) => el('tr', {}, ...r.map((v, i) => el('td', { className: i < inputs.length ? 'in' : i === r.length - 1 ? 'note' : v === 1 ? 'on' : '' }, String(v))))));
    $('tableSave').hidden = false;
  }
  $('tableBox').showModal();
}

// ---------- files ----------
async function open(file) {
  try {
    if (file.size > 30e6) throw new Error('too big');
    const r = await Format.read(new Uint8Array(await file.arrayBuffer()));
    odd = r.odd;
    const names = Object.entries(odd).sort((a, b) => b[1] - a[1]), n = names.reduce((s, [, v]) => s + v, 0);
    start0(r.size, r.cells, n ? ['openedOdd', { name: file.name, n, list: names.slice(0, 6).map(([id, v]) => `${id.replaceAll('_', ' ')} (${v})`).join(', ') }] : ['opened', { name: file.name }]);
  } catch (e) { say(e.message === 'too big' ? 'tooBig' : 'bad', { name: file.name }); }
}
$('files').onchange = (e) => { const [f] = e.target.files; e.target.value = ''; if (f) open(f); };
const carries = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (carries(e)) { e.preventDefault(); $('hint').hidden = false; } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('hint').hidden = true; });
addEventListener('drop', (e) => { if (!carries(e)) return; e.preventDefault(); $('hint').hidden = true; const [f] = e.dataTransfer.files; if (f) open(f); });

// ---------- buttons ----------
$('examples').onchange = (e) => {
  const x = EXAMPLES.find((v) => v.id === e.target.value);
  e.target.value = '';
  if (!x) return;
  const cells = Format.parse(x.map), size = [0, 1, 2].map((a) => Math.max(...cells.map((c) => c[a])) + 1);
  start0(size, cells, [`ex_${x.id}_text`]);
  if (x.id !== 'burnout') { world.settle(20); history = []; }
  if (x.id === 'burnout') world.find('torch').forEach((k) => tracked.add(k));
  if (x.id === 'subtract') world.find('dust', 'comparator').slice(0, 4).forEach((k) => tracked.add(k));
  record();
};
$('turn').onclick = rotate;
$('up').onclick = () => toLayer(layer + 1);
$('down').onclick = () => toLayer(layer - 1);
$('zoomIn').onclick = () => zoom(1.25);
$('zoomOut').onclick = () => zoom(.8);
$('fit').onclick = fit;
$('undo').onclick = () => restore(done, undone);
$('redo').onclick = () => restore(undone, done);
$('spin').onclick = () => { spin = (spin + 1) % 4; refresh(); };
$('play').onclick = () => { playing = !playing; refresh(); };
$('step').onclick = () => { if (!playing) { advance(); refresh(); } };
$('speed').onchange = () => { speed = +$('speed').value; remember('speed', speed); };
$('table').onclick = showTable;
$('tableSave').onclick = () => download(t('tableFile'), Kit.toCsv(tableRows, lang));
$('level').oninput = () => { world.fill(...cursor, +$('level').value); record(); autosave(); refresh(); };
$('name').oninput = () => { const c = world.get(...cursor), v = $('name').value.trim(); if (v) c.label = v; else delete c.label; relabel(); autosave(); refresh(); };
$('track').onchange = () => { const k = world.key(...cursor); if ($('track').checked) tracked.add(k); else tracked.delete(k); record(); refresh(); };
$('save').onclick = () => $('saveBox').showModal();
$('saveJson').onclick = () => { download('redstone.json', Format.toJson(world), 'application/json'); $('saveBox').close(); };
$('saveSchem').onclick = async () => { download('redstone.schem', await Format.pipe(Format.schem(world), new CompressionStream('gzip')), 'application/octet-stream'); $('saveBox').close(); };

function render() { // called at the start and after a change of language
  buildSlots();
  $('examples').replaceChildren(el('option', { value: '' }, t('pick')), ...EXAMPLES.map((x) => el('option', { value: x.id }, t(`ex_${x.id}`))));
  $('speed').replaceChildren(...SPEEDS.map((s) => el('option', { value: s }, t(s === 10 ? 'speedGame' : 'speedOther', { n: s }))));
  $('speed').value = speed;
  $('controls').replaceChildren(...t0('controls').map((x) => el('li', {}, x)));
  $('sources').replaceChildren(...SOURCE_LINKS.map(([name, href]) => el('li', {}, el('a', { href, target: '_blank', rel: 'noreferrer' }, name))));
  for (const id of ['up', 'down', 'zoomIn', 'zoomOut']) { $(id).setAttribute('aria-label', t(`${id}Label`)); $(id).title = t(`${id}Label`); }
  infoFor = null;
  relabel();
  say(...(message || [NONE]));
  refresh();
}
const t0 = (key) => TEXT[lang][key];

try { // the circuit of last time, or the first example
  const kept = recall('circuit'), j = kept && Format.fromJson(kept);
  if (j?.cells.length) world = new World(...j.size).load(j.cells);
  else { const cells = Format.parse(EXAMPLES.find((x) => x.id === 'xor').map); world.load(cells.map(([x, y, z, c]) => [x + 11, y, z + 9, c])); world.settle(20); }
} catch { world = new World(...SIZE); }
start();
$('clear').onclick = () => { snapshot(); world = new World(...SIZE); cursor = null; layer = 0; fit(); edited(true); say('cleared'); };
record();
new ResizeObserver(refresh).observe(plan);
document.fonts?.ready.then(refresh);
requestAnimationFrame((now) => { due = now; frame(now); });
