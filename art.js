'use strict';
// Draws blocks in units of 1/16 block, seen from above (Art.top) and from the corner (Art.iso). All own drawings.
const Art = {
  dust(p) { const a = p ? [118, 14, 8] : [74, 12, 9], b = [255, 58, 30], f = p / 15; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f))})`; },
  COLORS: { stone: '#8c9097', glass: '#bfe3ec', lamp: '#6d4526', lampOn: '#ffcf5c', target: '#ece4dc', barrel: '#9c7442', rblock: '#b3190c', observer: '#5d6066', inert: '#7f6f8f' },
  // Own colour for wool, concrete and the like from an opened file.
  tint(c) {
    const m = c.n && /(?:^|:)(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)_/.exec(c.n);
    return m ? { white: '#d9dcdc', orange: '#d9792b', magenta: '#a94fa1', light_blue: '#5fa9cf', yellow: '#dcb63a', lime: '#7bb53a', pink: '#dc8fa8', gray: '#565b60', light_gray: '#989a96', cyan: '#2f8b92', purple: '#71419b', blue: '#3f4b9a', brown: '#755034', green: '#58702e', red: '#99352f', black: '#2f2f35' }[m[1]] : null;
  },
  solidColor(c) { return Art.tint(c) || (c.t === 'lamp' && c.on ? Art.COLORS.lampOn : Art.COLORS[c.t]); },
  // Turns the drawing so that north (up) becomes direction d.
  turn(g, d, draw) { g.save(); g.translate(8, 8); g.rotate(d * Math.PI / 2); g.translate(-8, -8); draw(); g.restore(); },
  top(g, c, x, y, size, showNumber) {
    g.save();
    g.translate(x, y);
    g.scale(size / 16, size / 16);
    const r = (col, a, b, w, h) => { g.fillStyle = col; g.fillRect(a, b, w, h); };
    const cube = (col) => { r(col, 0, 0, 16, 16); r('#ffffff38', 0, 0, 16, 1); r('#ffffff38', 0, 0, 1, 16); r('#0000003a', 0, 15, 16, 1); r('#0000003a', 15, 0, 1, 16); };
    const plate = () => { r('#d3d4d4', 1, 1, 14, 14); r('#75777b', 1, 14, 14, 1); r('#75777b', 14, 1, 1, 14); };
    const knob = (on, a, b) => { r('#3b1410', a - 1, b - 1, 4, 4); r(on ? '#ff4a2b' : '#6b1a12', a, b, 2, 2); if (on) r('#ffd9a8', a, b, 1, 1); };
    switch (c.t) {
      case 'stone': cube(Art.solidColor(c)); r('#0000001c', 3, 4, 4, 1); r('#0000001c', 9, 10, 4, 1); r('#ffffff2a', 8, 5, 3, 1); r('#ffffff2a', 3, 11, 3, 1); break;
      case 'glass': r('#cdebf2a8', 0, 0, 16, 16); g.strokeStyle = '#4f7f8d'; g.strokeRect(.5, .5, 15, 15); r('#ffffffd8', 3, 3, 2, 5); r('#ffffffd8', 5, 3, 2, 2); break;
      case 'inert': cube(Art.solidColor(c)); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(4, 4); g.lineTo(12, 12); g.moveTo(12, 4); g.lineTo(4, 12); g.stroke(); break;
      case 'lamp': cube(c.on ? '#e59a2c' : '#5b3a21'); r(c.on ? '#ffd873' : '#8a5a34', 3, 3, 10, 10); r(c.on ? '#fff6cf' : '#6d4526', 6, 3, 4, 10); r(c.on ? '#fff6cf' : '#6d4526', 3, 6, 10, 4); break;
      case 'rblock': cube('#b3190c'); r('#e8371f', 3, 3, 4, 4); r('#e8371f', 9, 9, 4, 4); r('#7f0f07', 9, 3, 4, 4); r('#7f0f07', 3, 9, 4, 4); break;
      case 'target': cube('#ece4dc'); r('#d4402f', 3, 3, 10, 10); r('#ece4dc', 5, 5, 6, 6); r('#d4402f', 7, 7, 2, 2); break;
      case 'barrel': cube('#9c7442'); r('#6d4d28', 2, 2, 12, 12); r('#b98b52', 3, 3, 10, 10); break;
      case 'observer':
        cube('#5d6066');
        if (c.f > 3) { r('#2c2e33', 4, 4, 8, 8); r(c.on ? '#ff4a2b' : '#8a1a10', 6, 6, 4, 4); } else Art.turn(g, c.f, () => { r('#c9cbcc', 2, 1, 12, 4); r('#24262b', 4, 2, 2, 2); r('#24262b', 10, 2, 2, 2); r('#c9cbcc', 7, 6, 2, 5); r(c.on ? '#ff4a2b' : '#6b1a12', 6, 12, 4, 3); });
        break;
      case 'dust': {
        const col = Art.dust(c.p);
        if (c.p) { g.shadowColor = '#ff3a1e'; g.shadowBlur = c.p / 15 * size / 5; }
        c.s.forEach((s, d) => { if (s) Art.turn(g, d, () => { r(col, 6.5, 0, 3, 8); g.shadowBlur = 0; if (s === 2) { r('#fff', 7.25, .5, 1.5, 3); } }); });
        r(col, 5, 5, 6, 6);
        g.shadowBlur = 0;
        break;
      }
      case 'torch': {
        const lit = c.on, head = (a, b) => { if (lit) { g.shadowColor = '#ff5a2a'; g.shadowBlur = size / 4; } r(lit ? '#ff4a2b' : '#5a130c', a - 2.5, b - 2.5, 5, 5); g.shadowBlur = 0; r(lit ? '#ffe0b0' : '#7d2a20', a - 1, b - 1, 2, 2); };
        if (c.f === undefined) { r('#7a5a35', 6, 6, 5.5, 5.5); head(8, 8); } else Art.turn(g, c.f, () => { r('#7a5a35', 7, 7, 2, 9); head(8, 6.5); });
        if (c.burnt) { g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(3, 3); g.lineTo(13, 13); g.stroke(); }
        break;
      }
      case 'repeater':
        plate();
        Art.turn(g, OPP[c.f], () => {
          r(c.on ? '#ff4a2b' : '#7c1c13', 7, 3, 2, 11);
          knob(c.on, 7, 3);
          if (c.locked) { r('#2b2d31', 2, 5 + c.delay * 2, 12, 2); } else knob(c.on, 7, 5 + c.delay * 2);
        });
        break;
      case 'comparator':
        plate();
        Art.turn(g, OPP[c.f], () => { r(c.out ? '#ff4a2b' : '#7c1c13', 7, 4, 2, 7); r(c.out ? '#ff4a2b' : '#7c1c13', 4, 9, 8, 2); knob(c.out > 0, 4, 11); knob(c.out > 0, 10, 11); knob(c.sub, 7, 3); });
        break;
      case 'lever': {
        const at = c.f === undefined || c.f === 5 ? 0 : c.f;
        Art.turn(g, at, () => { const y0 = c.f === undefined ? 4 : 12; r('#6d7075', 5, y0, 6, c.f === undefined ? 8 : 4); r('#7a5a35', 7, c.on ? 2 : 8, 2, 6); r(c.on ? '#ff4a2b' : '#4b3722', 6, c.on ? 1 : 12, 4, 3); });
        break;
      }
      case 'button': {
        const col = c.wood ? '#a57b48' : '#7d8087', at = c.f === undefined || c.f === 5 ? 0 : c.f;
        Art.turn(g, at, () => { const y0 = c.f === undefined ? 6 : 12, h = c.on ? 3 : 4; r('#0000005c', 4, y0 + 1, 9, 4); r(col, 4, y0, 8, h); r(c.on ? '#ff4a2b' : '#ffffff55', 4, y0, 8, 1); });
        break;
      }
    }
    const n = c.t === 'dust' ? c.p : c.t === 'comparator' ? c.out : c.t === 'barrel' ? c.level : null;
    if (showNumber && n !== null && (n || c.t !== 'dust')) {
      g.font = "800 7px 'Segoe UI', system-ui, sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.strokeStyle = '#1b0503';
      g.strokeText(n, 8, 8.5);
      g.fillStyle = '#fff';
      g.fillText(n, 8, 8.5);
    }
    g.restore();
  },
  // The whole circuit from the corner. spin 0 to 3 turns the view.
  iso(g, world, width, height, spin, current) {
    g.clearRect(0, 0, width, height);
    if (!world.cells.size) return;
    const R = [([x, z]) => [x, z], ([x, z]) => [-z, x], ([x, z]) => [-x, -z], ([x, z]) => [z, -x]][spin];
    const list = [];
    let a = [Infinity, Infinity], b = [-Infinity, -Infinity];
    for (const [k, c] of world.cells) {
      const [x, y, z] = world.pos(k), [u, v] = R([x, z]), sx = u - v, sy = (u + v) / 2 - y;
      list.push([u, y, v, c]);
      a = [Math.min(a[0], sx - 1), Math.min(a[1], sy - 1.3)];
      b = [Math.max(b[0], sx + 1), Math.max(b[1], sy + 1)];
    }
    list.sort((p, q) => p[0] + p[2] + p[1] - q[0] - q[2] - q[1] || p[1] - q[1]);
    const s = Math.min((width - 16) / (b[0] - a[0]), (height - 16) / (b[1] - a[1]), 26);
    g.save();
    g.translate(width / 2 - (a[0] + b[0]) / 2 * s, height / 2 - (a[1] + b[1]) / 2 * s);
    // A point in the block: u and v over the floor, h up.
    const at = (u, h, v) => [(u - v) * s, ((u + v) / 2 - h) * s];
    const face = (col, ...pts) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(...p))); g.closePath(); g.fill(); };
    const box = (col, u, h, v, w, t, d) => { // smallest corner and size
      face(col, [u, h + t, v], [u + w, h + t, v], [u + w, h + t, v + d], [u, h + t, v + d]);
      for (const [shade, q] of [['#0000003d', [[u, h, v + d], [u + w, h, v + d], [u + w, h + t, v + d], [u, h + t, v + d]]], ['#00000070', [[u + w, h, v], [u + w, h, v + d], [u + w, h + t, v + d], [u + w, h + t, v]]]]) { face(col, ...q); face(shade, ...q); }
    };
    for (const [cu, y, cv, c] of list) {
      const u = cu - .5, v = cv - .5;
      g.globalAlpha = current !== null && y > current ? .55 : 1;
      if (BLOCKS[c.t].solid || ['rblock', 'observer', 'inert'].includes(c.t)) box(Art.solidColor(c), u, y, v, 1, 1, 1);
      else if (c.t === 'glass') { g.globalAlpha *= .45; box(Art.solidColor(c), u, y, v, 1, 1, 1); }
      else if (c.t === 'dust') {
        const col = Art.dust(c.p);
        box(col, u + .35, y, v + .35, .3, .04, .3);
        c.s.forEach((side, d) => {
          if (!side) return;
          const [du, dv] = R([DX[d], DZ[d]]);
          face(col, ...[[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([w, l]) => [cu + du * l * .5 + dv * w * .1, y + .03, cv + dv * l * .5 + du * w * .1]));
        });
      } else if (DIODE[c.t]) {
        const on = c.on || c.out > 0, [du, dv] = R([DX[OPP[c.f]], DZ[OPP[c.f]]]), red = on ? '#ff4a2b' : '#7c1c13';
        box('#cfd0d0', u + .04, y, v + .04, .92, .13, .92);
        face(red, ...[[-.08, -.35], [.08, -.35], [.08, .2], [-.08, .2]].map(([w, l]) => [cu + du * l + dv * w, y + .14, cv + dv * l + du * w]));
        box(red, cu + du * .32 - .08, y + .13, cv + dv * .32 - .08, .16, .3, .16);
      } else if (c.t === 'torch' || c.t === 'lever' || c.t === 'button') {
        const wall = c.f !== undefined && c.f < 4, [du, dv] = wall ? R([DX[OPP[c.f]], DZ[OPP[c.f]]]) : [0, 0], h = wall ? .25 : 0, pu = cu + du * .36, pv = cv + dv * .36;
        if (c.t === 'torch') { box('#7a5a35', pu - .07, y + h, pv - .07, .14, .5, .14); box(c.on ? '#ff5a35' : '#5a130c', pu - .11, y + h + .45, pv - .11, .22, .2, .22); }
        else if (c.t === 'lever') { box('#6d7075', pu - .18, y + h, pv - .18, .36, .18, .36); box(c.on ? '#ff5a35' : '#7a5a35', pu - .06, y + h + .18, pv - .06, .12, .45, .12); }
        else box(c.on ? '#ff5a35' : c.wood ? '#a57b48' : '#7d8087', pu - .2, y + h, pv - .2, .4, .12, .4);
      }
    }
    g.restore();
  },
};
