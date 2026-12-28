'use strict';
// Redstone of Minecraft Java Edition, without a screen.
// One step here is one redstone tick: 2 game ticks, 0.1 second.
// Directions: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x), 4 up, 5 down.
// A cell is a plain object: { t: type, f: direction, ... }. Directions are stored as Minecraft stores them,
// so a repeater or comparator has f pointing at its INPUT, and an observer at the block it watches.
const DX = [0, 1, 0, -1, 0, 0], DY = [0, 0, 0, 0, 1, -1], DZ = [-1, 0, 1, 0, 0, 0], OPP = [2, 3, 0, 1, 5, 4];
const FLOOR = Object.freeze({ t: 'stone' });

// solid: conducts power and cuts dust. top: something can stand on it.
const BLOCKS = {
  stone: { solid: true, top: true }, glass: { top: true }, lamp: { solid: true, top: true }, target: { solid: true, top: true },
  barrel: { solid: true, top: true }, rblock: { top: true }, observer: { top: true }, inert: {},
  dust: { needs: true }, repeater: { needs: true }, comparator: { needs: true }, torch: { needs: true }, lever: { needs: true }, button: { needs: true },
};
const DIODE = { repeater: true, comparator: true };
const SOURCES = { dust: true, torch: true, lever: true, button: true, rblock: true, target: true, comparator: true };

class World {
  constructor(w = 32, h = 8, d = 24) {
    Object.assign(this, { w, h, d, tick: 0, seq: 0, cells: new Map(), pending: new Map(), toggles: new Map(), burnout: true });
  }
  key(x, y, z) { return (y * this.d + z) * this.w + x; }
  inside(x, y, z) { return x >= 0 && z >= 0 && y >= 0 && x < this.w && z < this.d && y < this.h; }
  // Under layer 0 lies an endless stone floor.
  get(x, y, z) { return y === -1 ? FLOOR : this.inside(x, y, z) ? this.cells.get(this.key(x, y, z)) : undefined; }
  at(k) { return this.cells.get(k); }
  pos(k) { const x = k % this.w, r = (k - x) / this.w, z = r % this.d; return [x, (r - z) / this.d, z]; }
  solid(x, y, z) { const c = this.get(x, y, z); return !!c && !!BLOCKS[c.t].solid; }
  clone() {
    const n = new World(this.w, this.h, this.d);
    for (const [k, c] of this.cells) n.cells.set(k, { ...c, ...(c.s && { s: [...c.s] }) });
    for (const [k, e] of this.pending) n.pending.set(k, { ...e });
    for (const [k, l] of this.toggles) n.toggles.set(k, [...l]);
    n.tick = this.tick; n.seq = this.seq; n.burnout = this.burnout;
    return n;
  }

  // ---------- power ----------
  // d is the direction from the block that asks to the block at x, y, z.
  weak(x, y, z, d, dust = true) {
    const c = this.get(x, y, z);
    if (!c) return 0;
    switch (c.t) {
      case 'rblock': return 15;
      case 'lever': case 'button': return c.on ? 15 : 0;
      case 'torch': return c.on && d !== (c.f ?? 4) ? 15 : 0;
      case 'repeater': return c.on && c.f === d ? 15 : 0;
      case 'comparator': return c.f === d ? c.out : 0;
      case 'observer': return c.on && c.f === d ? 15 : 0;
      case 'dust': return !dust || d === 5 ? 0 : d === 4 ? c.p : c.s[OPP[d]] ? c.p : 0;
      default: return 0;
    }
  }
  strong(x, y, z, d, dust = true) {
    const c = this.get(x, y, z);
    if (!c) return 0;
    switch (c.t) {
      case 'lever': case 'button': return c.on && d === (c.f ?? 4) ? 15 : 0;
      case 'torch': return c.on && d === 5 ? 15 : 0;
      case 'repeater': case 'comparator': case 'observer': case 'dust': return this.weak(x, y, z, d, dust);
      default: return 0;
    }
  }
  // What a solid block carries, from all six sides.
  carried(x, y, z, dust = true) {
    let p = 0;
    for (let d = 0; d < 6 && p < 15; d++) p = Math.max(p, this.strong(x + DX[d], y + DY[d], z + DZ[d], d, dust));
    return p;
  }
  signal(x, y, z, d, dust = true) {
    return this.solid(x, y, z) ? this.carried(x, y, z, dust) : this.weak(x, y, z, d, dust);
  }
  received(x, y, z, dust = true) {
    let p = 0;
    for (let d = 0; d < 6 && p < 15; d++) p = Math.max(p, this.signal(x + DX[d], y + DY[d], z + DZ[d], d, dust));
    return p;
  }

  // ---------- dust ----------
  connects(x, y, z, d) {
    const c = this.get(x, y, z);
    if (!c) return false;
    if (c.t === 'repeater') return c.f === d || c.f === OPP[d];
    if (c.t === 'observer') return c.f === d;
    return !!SOURCES[c.t];
  }
  isDust(x, y, z) { return this.get(x, y, z)?.t === 'dust'; }
  // Sides of a dust: 0 nothing, 1 connected, 2 connected and climbing the block next to it.
  shape(x, y, z) {
    const c = this.get(x, y, z), s = [0, 0, 0, 0], open = !this.solid(x, y + 1, z);
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d];
      if (open && this.isDust(nx, y + 1, nz)) s[d] = 2;
      else if (this.connects(nx, y, nz, d) || (!this.solid(nx, y, nz) && this.isDust(nx, y - 1, nz))) s[d] = 1;
    }
    const ns = s[0] || s[2], ew = s[1] || s[3];
    if (!ns && !ew) { if (!c.dot) s.fill(1); } else {
      c.dot = false;
      if (!ew) { s[0] ||= 1; s[2] ||= 1; }
      if (!ns) { s[1] ||= 1; s[3] ||= 1; }
    }
    return s;
  }
  // Every dust that a dust can read from (back = false) or that can read from it (back = true).
  // Dust climbs glass, but does not come down from it.
  links(x, y, z, back, visit) {
    const roofed = this.solid(x, y + 1, z);
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d], wall = this.solid(nx, y, nz);
      if (this.isDust(nx, y, nz)) visit(this.key(nx, y, nz));
      if (this.isDust(nx, y + 1, nz) && !roofed && (wall || back)) visit(this.key(nx, y + 1, nz));
      if (this.isDust(nx, y - 1, nz) && !wall && (!back || this.solid(x, y - 1, z))) visit(this.key(nx, y - 1, nz));
    }
  }
  dustPower(x, y, z) {
    let p = this.received(x, y, z, false);
    this.links(x, y, z, false, (k) => { p = Math.max(p, this.at(k).p - 1); });
    return p;
  }
  // Works out a whole network at once, then tells the neighbours of every dust that changed.
  settleDust(start) {
    const seen = new Map([[start, 0]]), steps = Array.from({ length: 16 }, () => []);
    for (const k of seen.keys()) {
      const [x, y, z] = this.pos(k), p = this.received(x, y, z, false);
      seen.set(k, p);
      steps[p].push(k);
      const add = (n) => { if (!seen.has(n)) seen.set(n, 0); };
      this.links(x, y, z, false, add);
      this.links(x, y, z, true, add);
    }
    for (let p = 15; p > 1; p--) for (const k of steps[p]) {
      if (seen.get(k) !== p) continue;
      this.links(...this.pos(k), true, (n) => { if (seen.get(n) < p - 1) { seen.set(n, p - 1); steps[p - 1].push(n); } });
    }
    const changed = [];
    for (const [k, p] of seen) if (this.at(k).p !== p) { this.at(k).p = p; changed.push(k); }
    for (const k of changed) this.seen(k);
    for (const k of changed) this.wake(...this.pos(k), true);
  }

  // ---------- inputs of repeaters and comparators ----------
  rear(x, y, z, c) {
    const nx = x + DX[c.f], nz = z + DZ[c.f], n = this.get(nx, y, nz);
    let p = this.signal(nx, y, nz, c.f);
    if (n?.t === 'dust') p = Math.max(p, n.p);
    if (c.t === 'comparator') {
      const behind = this.get(nx + DX[c.f], y, nz + DZ[c.f]);
      if (n?.t === 'barrel') p = n.level;
      else if (p < 15 && this.solid(nx, y, nz) && behind?.t === 'barrel') p = behind.level;
    }
    return p;
  }
  side(x, y, z, c, d) {
    const nx = x + DX[d], nz = z + DZ[d], n = this.get(nx, y, nz);
    if (!n) return 0;
    if (c.t === 'repeater') return DIODE[n.t] ? this.strong(nx, y, nz, d) : 0;
    return n.t === 'rblock' ? 15 : n.t === 'dust' ? n.p : this.strong(nx, y, nz, d);
  }
  sides(x, y, z, c) { return Math.max(this.side(x, y, z, c, (c.f + 1) % 4), this.side(x, y, z, c, (c.f + 3) % 4)); }
  locked(x, y, z, c = this.get(x, y, z)) { return this.sides(x, y, z, c) > 0; }
  compare(x, y, z, c) {
    const a = this.rear(x, y, z, c), b = this.sides(x, y, z, c);
    return b > a ? 0 : c.sub ? a - b : a;
  }
  // A repeater or comparator that points into the side or back of another one goes first.
  first(x, y, z, c) {
    const o = OPP[c.f], n = this.get(x + DX[o], y, z + DZ[o]);
    return !!n && !!DIODE[n.t] && n.f !== o;
  }
  torchOff(x, y, z, c) { const d = c.f === undefined ? 5 : OPP[c.f]; return this.signal(x + DX[d], y + DY[d], z + DZ[d], d) > 0; }

  // ---------- updates ----------
  schedule(k, delay, priority = 0) {
    if (!this.pending.has(k)) this.pending.set(k, { due: this.tick + delay, priority, seq: this.seq++ });
  }
  update(x, y, z) {
    const c = this.get(x, y, z);
    if (!c || c === FLOOR) return;
    const k = this.key(x, y, z);
    if (c.t === 'dust') { if (this.dustPower(x, y, z) !== c.p) this.settleDust(k); }
    else if (c.t === 'torch') { if (c.on === this.torchOff(x, y, z, c)) this.schedule(k, 1); }
    else if (c.t === 'repeater') {
      if (!this.locked(x, y, z, c) && c.on !== this.rear(x, y, z, c) > 0) this.schedule(k, c.delay, this.first(x, y, z, c) ? -3 : c.on ? -2 : -1);
    } else if (c.t === 'comparator') {
      if (this.compare(x, y, z, c) !== c.out) this.schedule(k, 1, this.first(x, y, z, c) ? -1 : 0);
    } else if (c.t === 'lamp') {
      const lit = this.received(x, y, z) > 0;
      if (lit && !c.on) { c.on = true; this.seen(k); } else if (!lit && c.on) this.schedule(k, 2);
    }
  }
  // Updates the six neighbours, and with far also the neighbours of those.
  wake(x, y, z, far) {
    for (let d = 0; d < 6; d++) {
      const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
      this.update(nx, ny, nz);
      if (far) for (let e = 0; e < 6; e++) if (e !== OPP[d]) this.update(nx + DX[e], ny + DY[e], nz + DZ[e]);
    }
  }
  // The block changed how it looks: observers that watch it get a pulse.
  seen(k) {
    const [x, y, z] = this.pos(k);
    for (let d = 0; d < 6; d++) {
      const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d], n = this.get(nx, ny, nz);
      if (n?.t === 'observer' && n.f === OPP[d] && !n.on) this.schedule(this.key(nx, ny, nz), 1);
    }
  }
  changed(k) { this.seen(k); this.wake(...this.pos(k), true); }

  // ---------- time ----------
  run(k) {
    const c = this.at(k), [x, y, z] = this.pos(k);
    if (!c) return;
    if (c.t === 'torch') {
      const off = this.torchOff(x, y, z, c), log = (this.toggles.get(k) || []).filter((when) => this.tick - when <= 30);
      if (c.on && off) {
        c.on = false;
        log.push(this.tick);
        this.toggles.set(k, log);
        this.changed(k);
        c.burnt = this.burnout && log.length >= 8;
        if (c.burnt) this.schedule(k, 80);
      } else if (!c.on && !off && !(this.burnout && log.length >= 8)) { c.on = true; c.burnt = false; this.changed(k); }
    } else if (c.t === 'repeater') {
      if (this.locked(x, y, z, c)) return;
      const on = this.rear(x, y, z, c) > 0;
      if (c.on && !on) { c.on = false; this.changed(k); }
      else if (!c.on) { c.on = true; this.changed(k); if (!on) this.schedule(k, c.delay, -2); } // short pulses become as long as the delay
    } else if (c.t === 'comparator') {
      const out = this.compare(x, y, z, c), flip = out > 0 !== c.out > 0;
      if (out === c.out) return;
      c.out = out;
      if (flip) this.seen(k);
      this.wake(x, y, z, true);
    } else if (c.t === 'observer') {
      c.on = !c.on;
      if (c.on) this.schedule(k, 1);
      this.changed(k);
    } else if (c.t === 'lamp') {
      if (c.on && !this.received(x, y, z)) { c.on = false; this.seen(k); }
    } else if (c.t === 'button' && c.on) { c.on = false; this.changed(k); }
  }
  step() {
    this.tick++;
    const due = [...this.pending].filter(([, e]) => e.due <= this.tick).sort(([, a], [, b]) => a.priority - b.priority || a.seq - b.seq);
    for (const [k, e] of due) if (this.pending.get(k) === e) { this.pending.delete(k); this.run(k); }
    return due.length;
  }
  // Runs until nothing is waiting any more. False if the circuit is still busy after max ticks.
  settle(max = 400) {
    for (let i = 0; i < max; i++) { if (!this.pending.size) return true; this.step(); }
    return !this.pending.size;
  }

  // ---------- building ----------
  // Where the block hangs or stands on.
  base(x, y, z, c) { const d = c.f === undefined || !['torch', 'lever', 'button'].includes(c.t) ? 5 : OPP[c.f]; return [x + DX[d], y + DY[d], z + DZ[d], d]; }
  supported(x, y, z, c) {
    if (!BLOCKS[c.t].needs) return true;
    const [bx, by, bz] = this.base(x, y, z, c), b = this.get(bx, by, bz);
    return !!b && !!BLOCKS[b.t].top;
  }
  static fresh(c) {
    const n = { ...c };
    if (['torch'].includes(n.t)) n.on ??= true;
    if (['lever', 'button', 'repeater', 'lamp', 'observer'].includes(n.t)) n.on ??= false;
    if (n.t === 'repeater') n.delay ??= 1;
    if (n.t === 'comparator') { n.out ??= 0; n.sub ??= false; }
    if (n.t === 'barrel') n.level ??= 0;
    if (n.t === 'button') n.wood ??= false;
    if (n.t === 'dust') { n.p ??= 0; n.s ??= [1, 1, 1, 1]; n.dot ??= false; }
    return n;
  }
  // Places a block, or removes one with null. Things that lose their support break, as in the game.
  // Returns the keys of what broke.
  set(x, y, z, cell) {
    if (!this.inside(x, y, z)) return [];
    const k = this.key(x, y, z), broke = [];
    this.pending.delete(k);
    this.toggles.delete(k);
    if (cell) this.cells.set(k, World.fresh(cell)); else this.cells.delete(k);
    for (let d = 0; d < 6; d++) {
      const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d], n = this.get(nx, ny, nz);
      if (n && n !== FLOOR && !this.supported(nx, ny, nz, n)) broke.push(this.key(nx, ny, nz), ...this.set(nx, ny, nz, null));
    }
    this.refresh(x, y, z);
    this.seen(k);
    return broke;
  }
  // After building: new dust shapes, and an update for everything close by.
  refresh(x, y, z) {
    const near = [];
    for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 3) near.push([x + dx, y + dy, z + dz]);
    const turned = near.filter((p) => this.isDust(...p) && this.reshape(...p));
    for (const p of near) this.update(...p);
    for (const p of turned) this.wake(...p, true);
  }
  reshape(x, y, z) {
    const c = this.get(x, y, z), s = this.shape(x, y, z), same = s.every((v, i) => v === c.s[i]);
    c.s = s;
    if (!same) this.seen(this.key(x, y, z));
    return !same;
  }
  // Fills the world with [x, y, z, cell] at once, for files and examples. Keeps the state the cells have.
  load(list) {
    for (const [x, y, z, c] of list) if (this.inside(x, y, z)) this.cells.set(this.key(x, y, z), World.fresh(c));
    for (const [k, c] of this.cells) if (c.t === 'dust') c.s = this.shape(...this.pos(k));
    for (const k of [...this.cells.keys()]) this.update(...this.pos(k));
    for (const [k, c] of this.cells) if ((c.t === 'button' || c.t === 'observer') && c.on) this.schedule(k, c.t === 'observer' ? 1 : c.wood ? 15 : 10);
    return this;
  }
  // The right mouse button in the game. Returns false if the block does nothing.
  use(x, y, z) {
    const c = this.get(x, y, z), k = this.key(x, y, z);
    if (!c || c === FLOOR) return false;
    if (c.t === 'lever') { c.on = !c.on; this.changed(k); }
    else if (c.t === 'button') { if (!c.on) { c.on = true; this.schedule(k, c.wood ? 15 : 10); this.changed(k); } }
    else if (c.t === 'repeater') { c.delay = c.delay % 4 + 1; this.seen(k); this.update(x, y, z); }
    else if (c.t === 'comparator') { c.sub = !c.sub; this.seen(k); this.pending.delete(k); this.run(k); }
    else if (c.t === 'barrel') this.fill(x, y, z, (c.level + 1) % 16);
    else if (c.t === 'dust') {
      if (!c.dot && ![0, 1, 2, 3].every((d) => c.s[d] === 1)) return false; // only a dot or a plus can be switched
      c.dot = !c.dot;
      if (!this.reshape(x, y, z)) return false;
      this.wake(x, y, z, true);
    } else return false;
    return true;
  }
  fill(x, y, z, level) {
    this.get(x, y, z).level = level;
    this.wake(x, y, z, true); // reaches comparators next to it and behind one solid block
  }

  // ---------- questions ----------
  find(...types) { return [...this.cells].filter(([, c]) => types.includes(c.t)).map(([k]) => k).sort((a, b) => a - b); }
  // How strong a cell is now, 0 to 15.
  level(k) {
    const c = this.at(k);
    if (!c) return 0;
    switch (c.t) {
      case 'dust': return c.p;
      case 'comparator': return c.out;
      case 'rblock': return 15;
      case 'lever': case 'button': case 'torch': case 'repeater': case 'lamp': case 'observer': return c.on ? 15 : 0;
      case 'barrel': return c.level;
      default: return BLOCKS[c.t].solid ? this.carried(...this.pos(k)) : 0;
    }
  }
  // Tries every combination of the levers. Every combination also runs in the opposite order;
  // a result that then differs depends on what happened before, as in a latch.
  truthTable(inputs = this.find('lever'), outputs = this.find('lamp'), max = 400) {
    const n = inputs.length, rows = Array.from({ length: 2 ** n }, (_, i) => ({ in: inputs.map((_, b) => i >> (n - 1 - b) & 1) }));
    const walk = (order, field) => {
      const w = this.clone();
      for (const i of order) {
        w.toggles.clear(); // switching this fast must not burn out torches
        inputs.forEach((k, b) => { if (w.at(k).on !== !!rows[i].in[b]) w.use(...w.pos(k)); });
        const start = w.tick, stable = w.settle(max);
        rows[i][field] = stable ? { ticks: w.tick - start, out: outputs.map((k) => w.level(k)) } : null;
      }
    };
    const order = rows.map((_, i) => i);
    walk(order, 'a');
    walk([...order].reverse(), 'b');
    return rows.map(({ in: input, a, b }) => ({
      in: input, busy: !a || !b, out: a && b ? a.out : null,
      past: !!a && !!b && a.out.some((v, i) => v !== b.out[i]), ticks: a && b ? Math.max(a.ticks, b.ticks) : null,
    }));
  }
}
Object.assign(globalThis, { World, BLOCKS, DIODE, DX, DY, DZ, OPP });
if (typeof module !== 'undefined') module.exports = { World, BLOCKS };
