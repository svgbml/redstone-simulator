'use strict';
// Reading and writing circuits: short text (examples and tests), JSON, Sponge .schem and .litematic.
if (typeof require !== 'undefined' && typeof World === 'undefined') require('./engine.js');

const Format = {
  // ---------- short text ----------
  // Layers from bottom to top, separated by a line with ---. One token per block:
  // . empty   # stone   G glass   + dust   o dust as a dot   * torch (*e hangs on the block to its west)
  // >2 repeater to the east with delay 2 (also < ^ v)   c> comparator   s> subtracting comparator
  // L lever   B stone button   W wooden button   O lamp   X redstone block   T target   V7 barrel with signal 7   Ee observer looking east
  parse(text) {
    const cells = [], way = { n: 0, e: 1, s: 2, w: 3, u: 4, d: 5 }, flow = { '^': 0, '>': 1, v: 2, '<': 3 };
    const layers = text.split(/^\s*---\s*$/m).map((l) => l.split('\n').map((r) => r.trim()).filter(Boolean).map((r) => r.split(/\s+/)));
    layers.forEach((rows, y) => rows.forEach((row, z) => row.forEach((tok, x) => {
      if (tok === '.') return;
      const [a, b] = tok;
      let c;
      if (a in flow) c = { t: 'repeater', f: OPP[flow[a]], delay: +b || 1 };
      else if ((a === 'c' || a === 's') && b in flow) c = { t: 'comparator', f: OPP[flow[b]], sub: a === 's' };
      else if (a === 'V') c = { t: 'barrel', level: +tok.slice(1) || 0 };
      else {
        const t = { '#': 'stone', G: 'glass', '+': 'dust', o: 'dust', '*': 'torch', L: 'lever', B: 'button', W: 'button', O: 'lamp', X: 'rblock', T: 'target', E: 'observer' }[a];
        if (!t) throw new Error(`token ${tok}`);
        c = { t, ...(b in way && { f: way[b] }), ...(a === 'o' && { dot: true }), ...(a === 'W' && { wood: true }) };
      }
      cells.push([x, y, z, c]);
    })));
    return cells;
  },
  world(text, w = 32, h = 8, d = 24, x0 = 0, z0 = 0) {
    return new World(w, h, d).load(Format.parse(text).map(([x, y, z, c]) => [x + x0, y, z + z0, c]));
  },
  list(world) { return [...world.cells].map(([k, c]) => [...world.pos(k), c]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]); },

  // ---------- JSON ----------
  toJson(world) {
    return JSON.stringify({ redstone: 1, size: [world.w, world.h, world.d], blocks: Format.list(world).map(([x, y, z, { s, burnt, ...c }]) => [x, y, z, c]) });
  },
  fromJson(text) {
    const j = JSON.parse(text), int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
    if (j?.redstone !== 1 || !Array.isArray(j.blocks) || !Array.isArray(j.size) || !j.size.every((n) => int(n, 1, Format.MAX))) throw new Error('not a circuit');
    const cells = j.blocks.map(([x, y, z, c]) => {
      if (![x, y, z].every((n) => int(n, 0, Format.MAX)) || !c || !Object.hasOwn(BLOCKS, c.t)) throw new Error('unknown block');
      const n = { t: c.t }, flat = ['repeater', 'comparator'].includes(c.t);
      if (flat || c.t === 'observer' || c.f !== undefined) { if (!int(c.f, 0, flat ? 3 : 5)) throw new Error('direction'); n.f = c.f; }
      for (const b of ['on', 'sub', 'dot', 'wood']) if (c[b] !== undefined) n[b] = !!c[b];
      for (const [b, lo, hi] of [['p', 0, 15], ['out', 0, 15], ['level', 0, 15], ['delay', 1, 4]]) if (c[b] !== undefined) { if (!int(c[b], lo, hi)) throw new Error(b); n[b] = c[b]; }
      for (const b of ['label', 'n']) if (typeof c[b] === 'string') n[b] = c[b].slice(0, 200);
      return [x, y, z, n];
    });
    return { size: j.size, cells, odd: {} };
  },
  MAX: 256,

  // ---------- block names of Minecraft ----------
  FACES: ['north', 'east', 'south', 'west', 'up', 'down'],
  name(c, locked) {
    const F = Format.FACES, put = (id, p) => `minecraft:${id}[${Object.entries(p).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join(',')}]`;
    const hang = () => (c.f === undefined ? { face: 'floor', facing: 'north' } : c.f === 5 ? { face: 'ceiling', facing: 'north' } : { face: 'wall', facing: F[c.f] });
    switch (c.t) {
      case 'stone': return c.n || 'minecraft:stone';
      case 'glass': return c.n || 'minecraft:glass';
      case 'inert': return c.n;
      case 'lamp': return put('redstone_lamp', { lit: c.on });
      case 'target': return put('target', { power: 0 });
      case 'rblock': return 'minecraft:redstone_block';
      case 'barrel': return put('barrel', { facing: 'up', open: false });
      case 'observer': return put('observer', { facing: F[c.f], powered: c.on });
      case 'dust': return put('redstone_wire', { ...Object.fromEntries(c.s.map((v, i) => [F[i], ['none', 'side', 'up'][v]])), power: c.p });
      case 'torch': return c.f === undefined ? put('redstone_torch', { lit: c.on }) : put('redstone_wall_torch', { facing: F[c.f], lit: c.on });
      case 'repeater': return put('repeater', { delay: c.delay, facing: F[c.f], locked, powered: c.on });
      case 'comparator': return put('comparator', { facing: F[c.f], mode: c.sub ? 'subtract' : 'compare', powered: c.out > 0 });
      case 'lever': return put('lever', { ...hang(), powered: c.on });
      case 'button': return put(c.wood ? 'oak_button' : 'stone_button', { ...hang(), powered: c.on });
    }
  },
  // Turns a block of Minecraft into a cell. known = false: it takes up space here, but does nothing.
  cell(full) {
    const [, id, props = ''] = /^(?:minecraft:)?([^[]+)(?:\[(.*)\])?$/.exec(full) || [];
    if (!id) return { c: null, known: false };
    if (/^(cave_|void_)?air$/.test(id)) return { c: null, known: true };
    const p = Object.fromEntries(props.split(',').filter(Boolean).map((s) => s.split('='))), f = Format.FACES.indexOf(p.facing), on = p.powered === 'true';
    const ok = (c) => ({ c, known: true });
    const hang = () => (p.face === 'floor' ? {} : { f: p.face === 'ceiling' ? 5 : Math.max(f, 0) });
    const flat = f >= 0 && f < 4 ? f : 0;
    if (id === 'redstone_wire') return ok({ t: 'dust', p: Math.min(15, +p.power || 0), dot: ['north', 'east', 'south', 'west'].every((k) => (p[k] ?? 'none') === 'none') });
    if (id === 'redstone_torch') return ok({ t: 'torch', on: p.lit !== 'false' });
    if (id === 'redstone_wall_torch') return ok({ t: 'torch', on: p.lit !== 'false', f: flat });
    if (id === 'repeater') return ok({ t: 'repeater', f: flat, delay: Math.min(4, Math.max(1, +p.delay || 1)), on });
    if (id === 'comparator') return ok({ t: 'comparator', f: flat, sub: p.mode === 'subtract' });
    if (id === 'lever') return ok({ t: 'lever', on, ...hang() });
    if (/_button$/.test(id)) return ok({ t: 'button', on, wood: !/stone/.test(id), ...hang() });
    if (id === 'redstone_lamp') return ok({ t: 'lamp', on: p.lit === 'true' });
    if (id === 'redstone_block') return ok({ t: 'rblock' });
    if (id === 'target') return ok({ t: 'target' });
    if (id === 'observer') return ok({ t: 'observer', f: Math.max(f, 0), on });
    if (id === 'barrel') return ok({ t: 'barrel' });
    if (/_slab$/.test(id)) return ok({ t: p.type === 'double' ? 'stone' : p.type === 'top' ? 'glass' : 'inert', n: full });
    if (/glass$|^glowstone$|^sea_lantern$/.test(id)) return ok({ t: 'glass', n: full });
    if (/^(.*_(wool|concrete|planks|terracotta|log|wood|ore|bricks)|stone|smooth_stone|cobblestone|bricks|dirt|grass_block|andesite|diorite|granite|deepslate|bedrock|netherrack|obsidian|sandstone|terracotta|(iron|gold|diamond|emerald|lapis|coal|quartz|copper|netherite)_block)$/.test(id)) return ok({ t: 'stone', n: full });
    return { c: { t: 'inert', n: full }, known: false };
  },

  // ---------- NBT ----------
  nbt(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = new TextDecoder();
    let i = 0;
    const len = (size) => { const n = v.getInt32(i); i += 4; if (n < 0 || n * size > bytes.length - i) throw new Error('NBT length'); return n; };
    const str = () => { const n = v.getUint16(i); i += 2; const s = text.decode(bytes.subarray(i, i + n)); i += n; return s; };
    const read = (type, depth) => {
      if (depth > 64) throw new Error('NBT depth');
      let r;
      switch (type) {
        case 1: return v.getInt8(i++);
        case 2: r = v.getInt16(i); i += 2; return r;
        case 3: r = v.getInt32(i); i += 4; return r;
        case 4: r = v.getBigInt64(i); i += 8; return r;
        case 5: r = v.getFloat32(i); i += 4; return r;
        case 6: r = v.getFloat64(i); i += 8; return r;
        case 7: { const n = len(1); r = bytes.subarray(i, i + n); i += n; return r; }
        case 8: return str();
        case 9: { const kind = v.getUint8(i++), n = len(kind ? 1 : 0); return Array.from({ length: kind ? n : 0 }, () => read(kind, depth + 1)); }
        case 10: { r = Object.create(null); for (let k; (k = v.getUint8(i++));) { const name = str(); r[name] = read(k, depth + 1); } return r; }
        case 11: return Array.from({ length: len(4) }, () => { const n = v.getInt32(i); i += 4; return n; });
        case 12: return Array.from({ length: len(8) }, () => { const n = v.getBigUint64(i); i += 8; return n; });
        default: throw new Error('NBT type');
      }
    };
    if (v.getUint8(i++) !== 10) throw new Error('NBT root');
    const root = str(), value = read(10, 0);
    return root === '' && value.Schematic ? value.Schematic : value;
  },
  // Values are [type, value]: 1 byte, 2 short, 3 int, 7 bytes, 8 text, 9 list of compounds, 10 compound, 11 ints.
  writeNbt(name, compound) {
    const out = [], enc = new TextEncoder();
    const int = (n, size) => { for (let s = size - 1; s >= 0; s--) out.push(n >> (8 * s) & 255); };
    const str = (s) => { const b = enc.encode(s); int(b.length, 2); for (const x of b) out.push(x); };
    const body = {
      1: (n) => int(n, 1), 2: (n) => int(n, 2), 3: (n) => int(n, 4), 7: (b) => { int(b.length, 4); for (const x of b) out.push(x & 255); }, 8: str,
      9: (l) => { int(10, 1); int(l.length, 4); l.forEach(body[10]); },
      10: (o) => { for (const [k, [type, val]] of Object.entries(o)) { out.push(type); str(k); body[type](val); } out.push(0); },
      11: (l) => { int(l.length, 4); l.forEach((n) => int(n, 4)); },
    };
    out.push(10); str(name); body[10](compound);
    return Uint8Array.from(out);
  },
  async pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); },

  // ---------- .schem (Sponge version 2, for WorldEdit and Litematica) ----------
  // Items needed in a barrel (27 slots of 64) for a comparator signal.
  items(level) { return level < 1 ? 0 : level === 1 ? 1 : Math.ceil((level - 1) / 14 * 1728); },
  barrelLevel(items) {
    const full = (items || []).reduce((n, i) => n + Number(i.Count ?? i.count ?? 1) / 64, 0);
    return full ? Math.min(15, 1 + Math.floor(full / 27 * 14)) : 0;
  },
  schem(world) {
    let list = Format.list(world);
    if (!list.length) throw new Error('empty');
    // The endless floor is not a block of the circuit: add stone where something stands on it.
    list = [...list.filter(([, y, , c]) => y === 0 && c.t !== 'inert' && BLOCKS[c.t].needs && (c.f === undefined || DIODE[c.t])).map(([x, , z]) => [x, -1, z, { t: 'stone' }]), ...list];
    const lo = [0, 1, 2].map((a) => Math.min(...list.map((e) => e[a]))), size = [0, 1, 2].map((a) => Math.max(...list.map((e) => e[a])) - lo[a] + 1);
    const palette = { 'minecraft:air': 0 }, data = new Array(size[0] * size[1] * size[2]).fill(0), extra = [];
    for (const [x, y, z, c] of list) {
      const p = [x - lo[0], y - lo[1], z - lo[2]];
      data[(p[1] * size[2] + p[2]) * size[0] + p[0]] = palette[Format.name(c, c.t === 'repeater' && world.locked(x, y, z))] ??= Object.keys(palette).length;
      if (c.t === 'comparator') extra.push({ Pos: [11, p], Id: [8, 'minecraft:comparator'], OutputSignal: [3, c.out] });
      if (c.t === 'barrel') {
        const Items = [];
        for (let n = Format.items(c.level), slot = 0; n > 0; n -= 64) Items.push({ Slot: [1, slot++], id: [8, 'minecraft:redstone'], Count: [1, Math.min(64, n)] });
        extra.push({ Pos: [11, p], Id: [8, 'minecraft:barrel'], Items: [9, Items] });
      }
    }
    const bytes = [];
    for (let n of data) { for (; n > 127; n >>>= 7) bytes.push(n & 127 | 128); bytes.push(n); }
    return Format.writeNbt('Schematic', {
      Version: [3, 2], DataVersion: [3, 3700], Width: [2, size[0]], Height: [2, size[1]], Length: [2, size[2]], Offset: [11, [0, 0, 0]],
      PaletteMax: [3, Object.keys(palette).length], Palette: [10, Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [3, v]]))],
      BlockData: [7, bytes], BlockEntities: [9, extra], Entities: [9, []], Metadata: [10, { WEOffsetX: [3, 0], WEOffsetY: [3, 0], WEOffsetZ: [3, 0] }],
    });
  },
  fromNbt(root) {
    const found = [], extra = new Map(), at = (p) => p.join();
    const check = (size) => { if (!size.every((n) => n >= 1 && n <= Format.MAX) || size[0] * size[1] * size[2] > 4e6) throw new Error('too big'); };
    if (root.Regions) { // Litematica
      for (const r of Object.values(root.Regions)) {
        const S = r.Size, P = r.Position, dim = [S.x, S.y, S.z], size = dim.map(Math.abs);
        check(size);
        const low = [P.x, P.y, P.z].map((p, i) => (dim[i] < 0 ? p + dim[i] + 1 : p));
        const names = r.BlockStatePalette.map((b) => b.Name + (b.Properties ? `[${Object.entries(b.Properties).map((e) => e.join('=')).join(',')}]` : ''));
        const bits = Math.max(2, Math.ceil(Math.log2(names.length))), mask = (1n << BigInt(bits)) - 1n, words = r.BlockStates;
        for (let i = 0, n = size[0] * size[1] * size[2]; i < n; i++) {
          const bit = i * bits, w = bit >> 6, off = bit & 63;
          let v = words[w] >> BigInt(off);
          if (off + bits > 64) v |= words[w + 1] << BigInt(64 - off);
          const x = i % size[0], z = (i - x) / size[0] % size[2], y = Math.floor(i / (size[0] * size[2]));
          found.push([low[0] + x, low[1] + y, low[2] + z, names[Number(v & mask)]]);
        }
        for (const e of r.TileEntities || []) extra.set(at([low[0] + e.x, low[1] + e.y, low[2] + e.z]), e);
      }
    } else { // Sponge, version 2 or 3
      const box = root.Version === 3 ? root.Blocks : root, size = [root.Width, root.Height, root.Length].map((n) => n & 0xffff), data = box?.BlockData ?? box?.Data;
      if (!data || !box.Palette) throw new Error('no blocks');
      check(size);
      const names = [];
      for (const [k, v] of Object.entries(box.Palette)) names[v] = k;
      let i = 0;
      for (let n = 0; i < data.length; n++) {
        let v = 0, shift = 0, b;
        do { b = data[i++]; v |= (b & 127) << shift; shift += 7; } while (b & 128 && i < data.length);
        const x = n % size[0], z = (n - x) / size[0] % size[2], y = Math.floor(n / (size[0] * size[2]));
        found.push([x, y, z, names[v]]);
      }
      for (const e of box.BlockEntities || []) extra.set(at(e.Pos), e.Data ?? e);
    }
    const odd = {}, seen = new Map(), cells = [];
    for (const [x, y, z, name] of found) {
      if (name === undefined) throw new Error('palette');
      if (!seen.has(name)) seen.set(name, Format.cell(name));
      const { c, known } = seen.get(name);
      if (!known) { const id = name.replace(/^minecraft:|\[.*$/g, ''); odd[id] = (odd[id] || 0) + 1; }
      if (!c) continue;
      const more = c.t === 'barrel' || c.t === 'comparator' ? extra.get(at([x, y, z])) : null;
      cells.push([x, y, z, { ...c, ...(c.t === 'barrel' && { level: Format.barrelLevel(more?.Items) }), ...(c.t === 'comparator' && { out: Math.max(0, Math.min(15, Number(more?.OutputSignal) || 0)) }) }]);
    }
    if (!cells.length) throw new Error('empty');
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const e of cells) { lo = lo.map((n, a) => Math.min(n, e[a])); hi = hi.map((n, a) => Math.max(n, e[a])); }
    const size = hi.map((n, a) => n - lo[a] + 1);
    check(size);
    return { size, cells: cells.map(([x, y, z, c]) => [x - lo[0], y - lo[1], z - lo[2], c]), odd };
  },
  // Any file this program can open.
  async read(bytes) {
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) return Format.fromNbt(Format.nbt(await Format.pipe(bytes, new DecompressionStream('gzip'))));
    if (bytes[0] === 10) return Format.fromNbt(Format.nbt(bytes));
    return Format.fromJson(new TextDecoder().decode(bytes));
  },
};
globalThis.Format = Format;
if (typeof module !== 'undefined') module.exports = Format;
