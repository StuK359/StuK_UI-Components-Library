/* ============================================================
   ORBIT / HUD-KIT  —  UI component pack
   v1.0.0 · needs hud-kit.js 2.5+ (HUD.kit) · load after it

   Twenty-seven UI components for dense dashboard walls — tuners,
   tapes, VU stacks, faders, scopes, eye diagrams, flow fields, automata —
   plus <hud-instrument>, the framed-panel component that carries a
   headline value, LOW / HIGH, a trend, side meters and page tabs around
   any other component.

   Every element is built on the kit's own base element through
   HUD.kit().define, so each one keeps the kit contracts unchanged:
     · one animated scalar (el.value → spring → el.v), one quantum
     · data-signal="none|live": accent ink only once real data arrives
     · warn / crit thresholds → data-state
     · shared dual clock, viewport gating, compare-first DOM writes
     · NaN-safe push(); text written with textContent only
   New here: a second ink, --hud-cue (cyan by default), for cursors,
   scales and markers — the accent stays the claim that data is live.

   Each mark draws its own one-line header (label · reading). Add `bare`
   to drop it — <hud-instrument> does that for the mark it frames.
   ============================================================ */
(function (global) {
  'use strict';
  if (!global.HUD || typeof global.HUD.kit !== 'function') {
    if (global.console) global.console.error('hud-components.js: load hud-kit.js 2.5 or later first');
    return;
  }
  var K = global.HUD.kit();
  var define = K.define, Base = K.Base, A = K.A, T = K.T, S = K.S;
  var clamp = K.clamp, lerp = K.lerp, P = K.P, n2 = K.n2, pad = K.pad, num = K.num;
  var rng = K.rng, arcPath = K.arcPath, poly = K.poly, clock = K.clock;
  var doc = global.document;
  var NS = K.NS, XH = 'http://www.w3.org/1999/xhtml';
  var HB = 9;                                   // header band, user units
  var TAU = Math.PI * 2;
  var basePush = Base.prototype.push;

  /* ---------- helpers ---------- */
  function nice(x) {
    var p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  }
  function smoothPath(pts) {
    if (pts.length < 3) return poly(pts);
    var d = 'M' + n2(pts[0][0]) + ' ' + n2(pts[0][1]);
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += 'Q' + n2(pts[i][0]) + ' ' + n2(pts[i][1]) + ' ' + n2(mx) + ' ' + n2(my);
    }
    var l = pts[pts.length - 1];
    return d + 'L' + n2(l[0]) + ' ' + n2(l[1]);
  }
  function rectD(x, y, w, h) { return 'M' + n2(x) + ' ' + n2(y) + 'h' + n2(w) + 'v' + n2(h) + 'h' + n2(-w) + 'z'; }
  function intAttr(el, k, d, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(num(el.getAttribute(k), d)))); }
  function colourOf(el, prop) {
    var raw = global.getComputedStyle(el).getPropertyValue(prop).trim() || '#E8A93D';
    var c = colourOf.cv || (colourOf.cv = doc.createElement('canvas').getContext('2d'));
    c.fillStyle = '#000'; c.fillStyle = raw;
    var s = c.fillStyle, m;
    if (s[0] === '#') return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    m = /(\d+)\D+(\d+)\D+(\d+)/.exec(s);
    return m ? [+m[1], +m[2], +m[3]] : [232, 169, 61];
  }

  /* ---------- G(): define() plus the one-line header ----------
     The viewBox carries a HB-unit header band at the top. `bare` crops it
     away (the viewBox moves, the drawing does not), so a mark looks the
     same inside a hud-instrument as it does standing alone. */
  function G(name, spec) {
    var b = spec.build, r = spec.render, caption = spec.caption;
    spec.attrs = (spec.attrs || []).concat(['bare']);
    if (!spec.readout) spec.readout = function () {
      return (this.v * this.max).toFixed(this.dp) + (this.unit ? ' ' + this.unit : '');
    };
    spec.build = function () {
      var vb = (this.size ? this.size() : this.viewBox.split(' ').slice(2).map(Number));
      this.W = vb[0]; this.H = vb[1];
      var bare = this.hasAttribute('bare') && this.getAttribute('bare') !== 'off';
      A(this.svg, 'viewBox', bare ? '0 ' + HB + ' ' + this.W + ' ' + (this.H - HB) : '0 0 ' + this.W + ' ' + this.H);
      if (this.size) this.style.setProperty('--hud-ratio', this.W + ' / ' + (this.H - (bare ? HB : 0)));
      this.dp = this.max >= 10 ? 1 : 2;
      if (this.semantics === 'meter') this.quantum = this.q(this.dp);
      this.hv = null;
      if (!bare) {
        this.txt(0, 5.6, this.label || caption, 'lit');
        this.hv = this.txt(this.W, 5.6, '', 'lit', 'end');
        this.el('path', { d: 'M0 7.6H' + this.W, class: 'hud-hair', opacity: 0.7 });
      }
      b.call(this);
    };
    spec.render = function (t, dt) {
      r.call(this, t, dt || 0);
      if (this.hv) T(this.hv, this.readout());
      if (this.semantics === 'meter') this.syncState();
    };
    return define(name, spec);
  }

  /* ---------- multi-channel marks ----------
     setLevels([0..1, …]) drives each channel directly and counts as live
     data (its mean becomes the element's value). Without it the channels
     fan out around `value`, which is honest about being one number. */
  function channels(spec) {
    spec.setLevels = function (arr) {
      if (!Array.isArray(arr)) { this._levels = null; return this; }
      this._levels = arr.map(function (x) { x = num(x, 0); return clamp(x); });
      if (this._levels.length) {
        var m = this._levels.reduce(function (a, b) { return a + b; }, 0) / this._levels.length;
        this.push(m);
      }
      return this;
    };
    spec.level = function (c, t) {
      var L = this._levels;
      if (L && L.length) return L[c % L.length];
      var ph = c * 1.913, sp = 0.31 + (c % 5) * 0.137;
      return clamp(this.v * (0.74 + 0.26 * Math.sin(t * sp + ph)) + 0.07 * Math.sin(t * 1.7 * sp + ph * 2) + 0.04 * Math.sin(c * 2.3));
    };
    spec.props = spec.props || {};
    spec.props.levels = {
      get: function () { return this._levels ? this._levels.slice() : null; },
      set: function (a) { this.setLevels(a); }
    };
    return spec;
  }

  /* a push() that also counts rows, for marks that draw per sample */
  function counted(spec) {
    var after = spec.onSample;
    spec.push = function (v, quiet) {
      var ok = this._up && isFinite(num(v, NaN));
      basePush.call(this, v, quiet);
      if (ok) { this._pend = (this._pend || 0) + 1; if (after) after.call(this, clamp(num(v, 0))); }
      return this;
    };
    return spec;
  }

  /* ============================================================
     SCALES
     ============================================================ */

  /* DIAL — a radio band scale. value → cursor; `from` / `to` set the
     printed range (default 0 … max). */
  G('hud-tuner', {
    viewBox: '0 0 160 44', caption: 'DIAL', attrs: ['from', 'to'],
    build: function () {
      var f = num(this.getAttribute('from'), 0), to = num(this.getAttribute('to'), this.max === 1 ? 100 : this.max);
      if (!(to > f)) to = f + 1;
      this.f = f; this.to = to; this.dp = 1;
      this.quantum = 0.1 / (to - f);   // the cursor lands on the printed tenth
      for (var i = 0; i <= 39; i++) {
        var x = 2 + i * 4, maj = i % 5 === 0;
        this.el('path', { d: 'M' + x + ' ' + (maj ? 11 : 14.5) + 'V28', class: 'hud-cue', opacity: maj ? 0.9 : 0.5 });
      }
      this.el('path', { d: 'M0 29.5H160', class: 'hud-dim' });
      var ticks = '';
      for (var j = 0; j <= 80; j++) ticks += 'M' + n2(j * 2) + ' 29.5V' + (j % 5 ? 31 : 32.5);
      this.el('path', { d: ticks, class: 'hud-dim' });
      for (var k = 0; k < 9; k++) {
        var px = 4 + this.rand() * 152;
        this.el('rect', { x: n2(px), y: 25, width: 1.2, height: 4, class: 'hud-fill-d' });
      }
      for (var m = 0; m < 7; m++) {
        var u = (m + 0.5) / 7;
        var lv = f + u * (to - f);
        this.txt(n2(2 + u * 156), 40, (to - f) >= 20 ? String(Math.round(lv)) : lv.toFixed(1), 'lit', 'middle');
      }
      this.cur = this.el('rect', { y: 10, width: 2, height: 23, class: 'hud-fill', opacity: 0.85 });
      this.capN = this.el('rect', { y: 9.4, width: 5, height: 2.2, class: 'hud-fill' });
    },
    render: function () {
      var x = 2 + this.v * 156;
      A(this.cur, 'x', n2(x - 1));
      A(this.capN, 'x', n2(x - 2.5));
    },
    readout: function () {
      return (this.f + this.v * (this.to - this.f)).toFixed(1) + (this.unit ? ' ' + this.unit : '');
    }
  });

  /* ALTITUDE — a vertical tape that scrolls under a fixed pointer.
     `span` = units visible (default max / 5). */
  G('hud-tape', {
    viewBox: '0 0 64 120', caption: 'ALTITUDE', attrs: ['span'],
    build: function () {
      this.yc = 66;
      var defs = this.el('defs', {}), id = 'hudTape' + this.uid;
      var cp = this.el('clipPath', { id: id }, defs);
      this.el('rect', { x: 0, y: 11, width: 64, height: 107 }, cp);
      this.el('path', { d: 'M32 11V118', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      var g = this.el('g', { 'clip-path': 'url(#' + id + ')' });
      this.maj = []; this.min = [];
      for (var i = 0; i < 12; i++) {
        this.maj.push({
          l: this.el('path', { class: 'hud-cue' }, g),
          r: this.el('path', { class: 'hud-cue' }, g),
          t: (function (self) { var t = doc.createElementNS(NS, 'text'); t.setAttribute('class', 'hud-t lit'); t.setAttribute('text-anchor', 'middle'); g.appendChild(t); return t; })(this)
        });
        this.min.push(this.el('path', { class: 'hud-cue', opacity: 0.45 }, g));
      }
      this.el('rect', { x: 2, y: this.yc - 4.5, width: 60, height: 9, class: 'hud-fill-d', opacity: 0.35 });
      this.el('path', { d: 'M2 ' + this.yc + 'H17M47 ' + this.yc + 'H62', class: 'hud-signal' });
      this.el('rect', { x: 17, y: this.yc - 4.5, width: 30, height: 9, style: 'fill:var(--hud-void)', class: 'hud-hair' });
      this.box = this.txt(32, this.yc + 1.6, '', 'lit', 'middle');
    },
    render: function () {
      var max = this.max, u = this.v * max;
      var span = num(this.getAttribute('span'), max / 5) || 1;
      var step = nice(span / 6), ppu = 100 / span, yc = this.yc;
      var first = Math.floor((u - span * 0.6) / step) * step;
      var dp = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
      for (var i = 0; i < 12; i++) {
        var val = first + i * step, y = yc - (val - u) * ppu, m = this.maj[i];
        var show = val >= -1e-9 && val <= max + 1e-9 && Math.abs(y - yc) > 6.5;
        A(m.l, 'd', 'M4 ' + n2(y) + 'H20'); A(m.r, 'd', 'M44 ' + n2(y) + 'H60');
        A(m.t, 'y', n2(y + 1.5)); A(m.t, 'x', 32); T(m.t, val.toFixed(dp));
        var inR = val >= -1e-9 && val <= max + 1e-9 ? 1 : 0;
        A(m.l, 'opacity', inR); A(m.r, 'opacity', inR);
        A(m.t, 'opacity', show ? 1 : 0);
        var ym = y - step * ppu / 2;
        A(this.min[i], 'd', 'M4 ' + n2(ym) + 'H11M53 ' + n2(ym) + 'H60');
      }
      T(this.box, u.toFixed(this.dp));
    }
  });

  /* ============================================================
     LEVELS
     ============================================================ */

  /* BAND — spectrum bins in place, peak-hold caps, envelope line.
     setLevels(bins) draws a real spectrum (any length, resampled to 40);
     without it the bins are a moving envelope scaled by `value`. */
  G('hud-spectrum', channels({
    viewBox: '0 0 160 70', caption: 'BAND', renderHz: 30,
    build: function () {
      for (var i = 1; i < 4; i++) this.el('path', { d: 'M0 ' + (12 + i * 13) + 'H160', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.bars = []; this.caps = []; this.pk = []; this.jr = rng(this.uid * 433); this.jit = []; this._jt = 0;
      for (var j = 0; j < 40; j++) {
        this.bars.push(this.el('rect', { x: n2(j * 4 + 0.6), width: 2.8, class: 'hud-fill', opacity: 0.82 }));
        this.caps.push(this.el('rect', { x: n2(j * 4 + 0.3), width: 3.4, height: 0.9, class: 'hud-cue-f' }));
        this.pk.push(0); this.jit.push(0);
      }
      this.env = this.el('path', { class: 'hud-stroke', opacity: 0.5 });
      this.dots = this.el('path', { class: 'hud-cue', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
      this.el('path', { d: 'M0 65H160', class: 'hud-hair' });
    },
    bin: function (i, t) {
      var L = this._levels;
      if (L && L.length) return L[Math.min(L.length - 1, Math.floor(i / 40 * L.length))];
      var u = i / 39;
      var e = 0.55 * Math.exp(-Math.pow((u - 0.28 - 0.08 * Math.sin(t * 0.21)) / 0.16, 2))
            + 0.75 * Math.exp(-Math.pow((u - 0.72 + 0.06 * Math.sin(t * 0.17)) / 0.13, 2)) + 0.18;
      return clamp(e * (0.35 + this.v) + this.jit[i]);
    },
    render: function (t, dt) {
      if (t - this._jt > 0.07 || t < this._jt) { this._jt = t; for (var k = 0; k < 40; k++) this.jit[k] = (this.jr() - 0.5) * 0.22; }
      var pts = [], dd = '';
      for (var i = 0; i < 40; i++) {
        var v = this.bin(i, t), h = Math.max(0.6, v * 50);
        A(this.bars[i], 'y', n2(64.5 - h)); A(this.bars[i], 'height', n2(h));
        this.pk[i] = Math.max(v, this.pk[i] - dt * 0.35);
        A(this.caps[i], 'y', n2(63.4 - this.pk[i] * 50));
        pts.push([i * 4 + 2, 64.5 - h]);
        if (i % 3 === 1) dd += 'M' + (i * 4 + 2) + ' ' + n2(64.5 - h) + 'h0.01';
      }
      A(this.env, 'd', poly(pts));
      A(this.dots, 'd', dd);
    }
  }));

  /* LEVEL — a stack of segmented VU columns with peak hold */
  G('hud-vu', channels({
    viewBox: '0 0 100 112', caption: 'LEVEL', attrs: ['channels'], renderHz: 30,
    build: function () {
      var nC = this.nC = intAttr(this, 'channels', 10, 1, 24), rows = this.rows = 24;
      var pitch = 100 / nC; this.segs = []; this.pk = []; this.pks = [];
      for (var c = 0; c < nC; c++) {
        var col = [];
        for (var r = 0; r < rows; r++) col.push(this.el('rect', { x: n2(c * pitch + pitch * 0.15), y: n2(106 - (r + 1) * 3.95 + 0.5), width: n2(pitch * 0.7), height: 3, class: 'hud-fill' }));
        this.segs.push(col); this.pk.push(0);
        this.pks.push(this.el('rect', { x: n2(c * pitch + pitch * 0.1), width: n2(pitch * 0.8), height: 1.1, class: 'hud-cue-f' }));
      }
      this.ref = this.el('path', { d: 'M0 ' + n2(106 - this.warn * rows * 3.95) + 'H100', class: 'hud-cue', 'stroke-dasharray': '3 2', opacity: 0.7 });
    },
    render: function (t, dt) {
      var live = this._sig !== 'none', rows = this.rows;
      for (var c = 0; c < this.nC; c++) {
        var L = this.level(c, t), lit = Math.round(L * rows);
        for (var r = 0; r < rows; r++) {
          var on = r < lit, h = (r + 1) / rows;
          S(this.segs[c][r], 'fill', on ? (live ? (h > this.crit ? 'var(--hud-crit)' : h > this.warn ? 'var(--hud-warn)' : 'var(--hud-halo)') : '') : 'var(--hud-line)');
        }
        this.pk[c] = Math.max(L, this.pk[c] - (dt || 0) * 0.22);
        A(this.pks[c], 'y', n2(106 - this.pk[c] * rows * 3.95 - 1));
      }
    }
  }));

  /* FADER — mixer strips; the knob rides each channel's level */
  G('hud-faders', channels({
    viewBox: '0 0 100 80', caption: 'FADER', attrs: ['channels'],
    build: function () {
      var nC = this.nC = intAttr(this, 'channels', 8, 1, 16), pitch = 100 / nC;
      this.ch = [];
      for (var c = 0; c < nC; c++) {
        var x = c * pitch + pitch / 2, ticks = '';
        for (var k = 0; k <= 10; k++) ticks += 'M' + n2(x + 2) + ' ' + n2(15 + k * 5.8) + 'h' + (k % 5 ? 1.2 : 2.4);
        this.el('path', { d: ticks, class: 'hud-cue', opacity: 0.6 });
        this.el('path', { d: 'M' + n2(x) + ' 14V75', class: 'hud-hair' });
        this.ch.push({
          x: x,
          fill: this.el('path', { class: 'hud-signal', 'stroke-width': 1.4 }),
          knob: this.el('rect', { x: n2(x - 2.6), width: 5.2, height: 2.4, class: 'hud-fill' })
        });
      }
      this.el('path', { d: 'M0 ' + n2(75 - this.warn * 60) + 'H100', class: 'hud-hair', 'stroke-dasharray': '2 2' });
    },
    render: function (t) {
      for (var c = 0; c < this.nC; c++) {
        var L = this.level(c, t * 0.55), y = 75 - L * 60, h = this.ch[c];
        A(h.fill, 'd', 'M' + n2(h.x) + ' 75V' + n2(y));
        A(h.knob, 'y', n2(y - 1.2));
      }
    }
  }));

  /* MANIFOLD — horizontal channel bars, a cue tick per channel, and a
     WINDOW strip that fills with the value */
  G('hud-manifold', channels({
    viewBox: '0 0 160 72', caption: 'MANIFOLD', attrs: ['rows'],
    build: function () {
      var n = this.nR = intAttr(this, 'rows', 9, 1, 16), pitch = 48 / n;
      for (var g = 1; g < 5; g++) this.el('path', { d: 'M' + g * 32 + ' 11V60', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.rw = []; this.pk = [];
      for (var r = 0; r < n; r++) {
        var y = 13 + r * pitch + pitch / 2;
        this.el('path', { d: 'M0 ' + n2(y) + 'H160', class: 'hud-hair', opacity: 0.5 });
        this.rw.push({
          y: y,
          bar: this.el('path', { class: 'hud-signal', 'stroke-width': 1.8 }),
          cap: this.el('rect', { y: n2(y - 1.7), width: 1.2, height: 3.4, class: 'hud-fill' }),
          tick: this.el('rect', { y: n2(y - 1.4), width: 0.9, height: 2.8, class: 'hud-cue-f' })
        });
        this.pk.push(0);
      }
      this.txt(0, 68, 'WINDOW', '');
      this.win = [];
      for (var w = 0; w < 24; w++) this.win.push(this.el('rect', { x: n2(30 + w * 5.4), y: 64.6, width: 4.4, height: 3.6, class: 'hud-fill' }));
    },
    render: function (t, dt) {
      for (var r = 0; r < this.nR; r++) {
        var L = this.level(r, t * 0.7), x = L * 158, h = this.rw[r];
        A(h.bar, 'd', 'M0 ' + n2(h.y) + 'H' + n2(x));
        A(h.cap, 'x', n2(x));
        this.pk[r] = Math.max(L, this.pk[r] - dt * 0.05);
        A(h.tick, 'x', n2(Math.min(159, this.pk[r] * 158 + 3)));
      }
      var lit = Math.round(this.v * 24);
      for (var w = 0; w < 24; w++) {
        S(this.win[w], 'fill', w < lit ? (w === lit - 1 ? 'var(--hud-cue)' : '') : 'var(--hud-line)');
        A(this.win[w], 'opacity', w < lit ? (w === lit - 1 ? 1 : 0.75) : 0.6);
      }
    }
  }));

  /* TRIM — a bank of rotary knobs (cols × rows) */
  G('hud-knobs', channels({
    viewBox: '0 0 120 31', caption: 'TRIM', attrs: ['cols', 'rows'],
    size: function () {
      this.cols = intAttr(this, 'cols', 6, 1, 12); this.rowsN = intAttr(this, 'rows', 1, 1, 6);
      return [this.cols * 20, HB + this.rowsN * 20 + 2];
    },
    build: function () {
      this.kn = [];
      for (var r = 0; r < this.rowsN; r++) for (var c = 0; c < this.cols; c++) {
        var cx = 10 + c * 20, cy = HB + 11 + r * 20, ticks = '';
        for (var k = 0; k < 18; k++) {
          var a = 135 + k * 15;
          ticks += poly([P(cx, cy, 6.3, a), P(cx, cy, k % 3 ? 7.3 : 8.1, a)]);
        }
        this.el('path', { d: ticks, class: 'hud-cue', opacity: 0.75 });
        this.el('circle', { cx: cx, cy: cy, r: 8.6, class: 'hud-cue', opacity: 0.55 });
        this.el('circle', { cx: cx, cy: cy, r: 5.2, class: 'hud-hair' });
        this.kn.push({ cx: cx, cy: cy, p: this.el('path', { class: 'hud-signal', 'stroke-width': 1.5, 'stroke-linecap': 'round' }) });
        this.el('circle', { cx: cx, cy: cy, r: 1, class: 'hud-cue-f' });
      }
    },
    render: function (t) {
      for (var i = 0; i < this.kn.length; i++) {
        var k = this.kn[i], a = 135 + this.level(i, t * 0.5) * 270;
        A(k.p, 'd', poly([P(k.cx, k.cy, 1.6, a), P(k.cx, k.cy, 5.8, a)]));
      }
    }
  }));

  /* RELAY — an LED bank. value = fraction lit, or setBits([...]) */
  G('hud-relay', {
    viewBox: '0 0 160 30', caption: 'RELAY', attrs: ['count'],
    props: {
      bits: {
        get: function () { return this._bits ? this._bits.slice() : null; },
        set: function (b) { this.setBits(b); }
      }
    },
    setBits: function (b) {
      if (typeof b === 'number' && isFinite(b)) { var a = []; for (var i = 0; i < 32; i++) a.push((b >>> i) & 1); b = a; }
      if (!Array.isArray(b)) { this._bits = null; return this; }
      this._bits = b.map(function (x) { return x ? 1 : 0; });
      var n = this.n || 24, on = 0;
      for (var j = 0; j < n; j++) on += this._bits[j] || 0;
      this.push(on / n);
      return this;
    },
    build: function () {
      var n = this.n = intAttr(this, 'count', 24, 4, 48), pitch = 160 / n;
      this.quantum = 1 / n;
      var r = rng(this.uid * 7349), perm = [];
      for (var i = 0; i < n; i++) perm.push(i);
      for (var j = n - 1; j > 0; j--) { var k = Math.floor(r() * (j + 1)), tmp = perm[j]; perm[j] = perm[k]; perm[k] = tmp; }
      this.perm = perm; this.led = [];
      var grp = n % 4 === 0 ? 4 : n % 3 === 0 ? 3 : 2;
      for (var g = 0; g * grp < n; g++) {
        var x0 = g * grp * pitch + 1, x1 = Math.min(n, (g + 1) * grp) * pitch - 1;
        this.txt(n2(x0), 15.5, String(g), 'lit');
        this.el('path', { d: 'M' + n2(x0) + ' 27.5V28.6H' + n2(x1) + 'V27.5', class: 'hud-hair' });
      }
      for (var l = 0; l < n; l++) this.led.push(this.el('circle', { cx: n2(l * pitch + pitch / 2), cy: 22.5, r: n2(Math.min(2, pitch * 0.32)), class: 'hud-fill' }));
    },
    render: function (t) {
      var n = this.n, lit = Math.round(this.v * n), scan = Math.floor(t * 6) % n, live = this._sig !== 'none';
      for (var i = 0; i < n; i++) {
        var on = this._bits ? !!this._bits[i] : this.perm[i] < lit;
        S(this.led[i], 'fill', i === scan ? 'var(--hud-cue)' : on ? (live ? 'var(--hud-halo)' : '') : 'var(--hud-line)');
      }
    },
    readout: function () { return pad(Math.round(this.v * this.n), 2) + ' / ' + this.n + ' CH'; }
  });

  /* ============================================================
     TRACES
     ============================================================ */

  /* REFLECT — a mirrored amplitude strip with a playhead */
  G('hud-wave', {
    viewBox: '0 0 160 52', caption: 'REFLECT', defaultCap: 80,
    build: function () {
      this.el('path', { d: 'M0 31.5H160', class: 'hud-hair' });
      this.bars = [];
      for (var i = 0; i < 80; i++) this.bars.push(this.el('rect', { x: n2(i * 2 + 0.35), width: 1.3, class: 'hud-fill' }));
      this.head = this.el('path', { class: 'hud-cue', 'stroke-width': 1.2 });
      this.flag = this.el('path', { class: 'hud-cue-f' });
    },
    render: function (t) {
      var s = this.series, n = s.length, ph = (t * 14) % 160;
      for (var i = 0; i < 80; i++) {
        var v = s[n - 80 + i] || 0, h = Math.max(0.4, v * 17), x = i * 2;
        A(this.bars[i], 'y', n2(31.5 - h)); A(this.bars[i], 'height', n2(h * 2));
        A(this.bars[i], 'opacity', x < ph ? 0.95 : 0.4);
      }
      A(this.head, 'd', 'M' + n2(ph) + ' 12V51');
      A(this.flag, 'd', 'M' + n2(ph - 2.4) + ' 11h4.8l-2.4 3z');
    }
  });

  /* CARRIER — persistence oscilloscope: the live trace plus fading ghosts */
  G('hud-scope', {
    viewBox: '0 0 160 60', caption: 'CARRIER', defaultCap: 48,
    build: function () {
      for (var i = 1; i < 8; i++) this.el('path', { d: 'M' + i * 20 + ' 11V59', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      for (var j = 1; j < 4; j++) this.el('path', { d: 'M0 ' + (11 + j * 12) + 'H160', class: j === 2 ? 'hud-cue' : 'hud-hair', 'stroke-dasharray': j === 2 ? '2 2' : '1 2', opacity: j === 2 ? 0.55 : 1 });
      this.ghost = [];
      for (var g = 0; g < 3; g++) this.ghost.push(this.el('path', { class: 'hud-dim', opacity: [0.7, 0.45, 0.25][g] }));
      this.line = this.el('path', { class: 'hud-signal' });
      this.el('path', { d: 'M6 11V59', class: 'hud-cue' });
      this.ring = this.el('circle', { cx: 6, r: 2.4, class: 'hud-cue' });
      this.tip = this.el('circle', { r: 1.8, class: 'hud-fill' });
      this.hist = []; this._snap = 0;
    },
    render: function (t) {
      var s = this.series, n = s.length, pts = [];
      for (var i = 0; i < n; i++) pts.push([i / (n - 1) * 160, 55 - s[i] * 40]);
      var d = smoothPath(pts);
      A(this.line, 'd', d);
      if (t - this._snap > 0.32 || t < this._snap) { this._snap = t; this.hist.unshift(d); this.hist.length = Math.min(this.hist.length, 3); }
      for (var g = 0; g < 3; g++) A(this.ghost[g], 'd', this.hist[g] || '');
      var k = Math.max(0, Math.round(6 / 160 * (n - 1)));
      A(this.ring, 'cy', n2(pts[k][1]));
      A(this.tip, 'cx', 160); A(this.tip, 'cy', n2(55 - this.v * 40));
    }
  });

  /* CHIRP — a scrolling spectrogram (canvas, one row per sample) under a
     cue cursor. Value = where the energy sits across the band. */
  G('hud-waterfall', counted({
    viewBox: '0 0 160 70', caption: 'CHIRP', defaultCap: 60,
    build: function () {
      var fo = this.el('foreignObject', { x: 0, y: 11, width: 160, height: 50 });
      var cv = this.cv = doc.createElementNS(XH, 'canvas');
      cv.width = 320; cv.height = 100;
      cv.setAttribute('style', 'width:100%;height:100%;display:block');
      fo.appendChild(cv);
      this.ctx = cv.getContext('2d');
      this.el('rect', { x: 0, y: 11, width: 160, height: 50, class: 'hud-hair' });
      var ticks = '';
      for (var i = 0; i <= 10; i++) ticks += 'M' + i * 16 + ' 62V' + (i % 5 ? 64 : 66);
      this.el('path', { d: ticks, class: 'hud-hair' });
      this.cur = this.el('path', { class: 'hud-cue', 'stroke-width': 1.2 });
      this.capN = this.el('rect', { y: 9.6, width: 4, height: 2.2, class: 'hud-cue-f' });
      this._col = null; this._colAt = -9; this._pend = 0;
      this.wr = rng(this.uid * 911);
      /* draw the seeded history so a paused page still reads as data */
      for (var r = 0; r < this.series.length; r++) this.row(this.series[r]);
    },
    row: function (v) {
      var c = this._col || (this._col = colourOf(this, this._sig === 'none' ? '--hud-halo-dim' : '--hud-halo'));
      var ctx = this.ctx, W = 320, H = 100;
      ctx.globalCompositeOperation = 'copy';          // a self-copy must replace, not composite
      ctx.drawImage(this.cv, 0, 0, W, H - 2, 0, 2, W, H - 2);
      ctx.globalCompositeOperation = 'source-over';
      var img = ctx.createImageData(W, 2), d = img.data, r = this.wr;
      var c1 = v * W, c2 = ((v * 1.9 + 0.13) % 1) * W;
      for (var x = 0; x < W; x++) {
        var e1 = (x - c1) / 9, e2 = (x - c2) / 14;
        var a = 0.02 + r() * r() * 0.22 + Math.exp(-e1 * e1) * 0.95 + Math.exp(-e2 * e2) * 0.32;
        a = a > 1 ? 1 : a;
        for (var y = 0; y < 2; y++) {
          var o = (y * W + x) * 4;
          d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = Math.round(a * 235);
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    render: function (t) {
      if (t - this._colAt > 1 || t < this._colAt) { this._colAt = t; this._col = null; }
      var k = Math.min(this._pend || 0, 6);
      this._pend = 0;
      var s = this.series;
      for (var i = k; i > 0; i--) this.row(s[s.length - i]);
      var x = this.v * 160;
      A(this.cur, 'd', 'M' + n2(x) + ' 11V63');
      A(this.capN, 'x', n2(x - 2));
    }
  }));

  /* APERTURE — an eye diagram. value = how open the eye is. */
  G('hud-eye', {
    viewBox: '0 0 160 60', caption: 'APERTURE', renderHz: 30,
    build: function () {
      for (var i = 1; i < 8; i++) this.el('path', { d: 'M' + i * 20 + ' 11V59', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.el('path', { d: 'M0 35H160', class: 'hud-cue', 'stroke-dasharray': '1 2', opacity: 0.6 });
      this.tr = []; this.r = rng(this.uid * 313);
      for (var k = 0; k < 12; k++) {
        this.tr.push({ node: this.el('path', { class: k === 0 ? 'hud-signal' : 'hud-dim', opacity: k === 0 ? 0.95 : 0.55 }), b: null });
        this.roll(this.tr[k]);
      }
      this.beam = this.el('path', { class: 'hud-cue', 'stroke-width': 1.2 });
      this._next = 0;
    },
    roll: function (tr) {
      var r = this.r;
      tr.b = [r() > 0.5, r() > 0.5, r() > 0.5]; tr.n = [r() - 0.5, r() - 0.5, r() - 0.5]; tr.j = [r() - 0.5, r() - 0.5];
    },
    render: function (t) {
      if (t > this._next || t < this._next - 1) { this._next = t + 0.05; this.roll(this.tr[1 + Math.floor(this.r() * 11)]); }
      var open = 0.3 + 0.7 * this.v, noise = (1 - this.v), lo = 99, hi = -99;
      for (var k = 0; k < 12; k++) {
        var tr = this.tr[k], pts = [];
        for (var x = 0; x <= 160; x += 4) {
          var seg = x < 40 ? 0 : x < 120 ? 1 : 2, y;
          var lv = function (i) { return 35 + (tr.b[i] ? -1 : 1) * 20 * open + tr.n[i] * noise * 8; };
          var e0 = 40 + tr.j[0] * noise * 12, e1 = 120 + tr.j[1] * noise * 12, w = 44;
          if (Math.abs(x - e0) < w / 2) { var u = (x - e0) / w + 0.5; y = lerp(lv(0), lv(1), 0.5 - 0.5 * Math.cos(u * Math.PI)); }
          else if (Math.abs(x - e1) < w / 2) { var u2 = (x - e1) / w + 0.5; y = lerp(lv(1), lv(2), 0.5 - 0.5 * Math.cos(u2 * Math.PI)); }
          else y = lv(seg);
          pts.push([x, y]);
          if (x === 80) { if (tr.b[1]) hi = Math.max(hi, y); else lo = Math.min(lo, y); }
        }
        A(tr.node, 'd', poly(pts));
      }
      if (hi < -90) hi = 35 - 4; if (lo > 90) lo = 35 + 4;
      var a = Math.min(hi, lo), b = Math.max(hi, lo);
      A(this.beam, 'd', 'M80 ' + n2(a) + 'V' + n2(b) + 'M77.5 ' + n2(a) + 'h5M77.5 ' + n2(b) + 'h5');
    }
  });

  /* PHASE — Lissajous figures; value = phase offset (0…1 → 0…180°) */
  G('hud-lissajous', {
    viewBox: '0 0 100 100', caption: 'PHASE',
    build: function () {
      this.el('circle', { cx: 50, cy: 55, r: 40, class: 'hud-hair' });
      this.el('circle', { cx: 50, cy: 55, r: 26, class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.el('path', { d: 'M10 55H90M50 15V95', class: 'hud-cue', 'stroke-dasharray': '1 2', opacity: 0.6 });
      this.c3 = this.el('path', { class: 'hud-dim', opacity: 0.55 });
      this.c2 = this.el('path', { class: 'hud-cue' });
      this.c1 = this.el('path', { class: 'hud-signal' });
    },
    render: function (t) {
      var d = this.v * Math.PI, a = [], b = [], c = [];
      for (var i = 0; i <= 96; i++) {
        var th = i / 96 * TAU;
        a.push([50 + 38 * Math.sin(th + d), 55 + 38 * Math.sin(th)]);
        b.push([50 + 34 * Math.sin(th + d + Math.PI / 2 + Math.sin(t * 0.3) * 0.2), 55 + 30 * Math.sin(th)]);
        c.push([50 + 36 * Math.sin(2 * th + d * 0.5 + t * 0.25), 55 + 36 * Math.sin(3 * th)]);
      }
      A(this.c1, 'd', poly(a) + 'Z'); A(this.c2, 'd', poly(b) + 'Z'); A(this.c3, 'd', poly(c) + 'Z');
    },
    readout: function () {
      return this.max === 1 ? (this.v * 180).toFixed(1) + '°' : (this.v * this.max).toFixed(this.dp) + (this.unit ? ' ' + this.unit : '');
    }
  });

  /* RIDGE — the recent history as stacked ridgelines in perspective */
  G('hud-ridge', {
    viewBox: '0 0 160 70', caption: 'RIDGE', defaultCap: 64, renderHz: 30,
    build: function () {
      this.L = 14; this.ln = [];
      for (var k = 0; k < this.L; k++) {
        var front = k === this.L - 1, d = (this.L - 1 - k) / (this.L - 1);
        this.ln.push(this.el('path', { class: front ? 'hud-signal' : 'hud-dim', opacity: n2(front ? 1 : 0.25 + 0.75 * (1 - d)) }));
      }
      this.drops = this.el('path', { class: 'hud-cue', 'stroke-dasharray': '1 1.5', opacity: 0.55 });
      this.el('path', { d: 'M0 67H160', class: 'hud-hair' });
    },
    render: function (t) {
      var s = this.series, n = s.length, L = this.L, front = null;
      for (var k = 0; k < L; k++) {
        var d = (L - 1 - k) / (L - 1), idx = n - 1 - (L - 1 - k) * 4;
        var amp = (k === L - 1 ? this.v : (s[idx] || 0)) * 30 * (1 - d * 0.3);
        var yb = 44 + k * 1.6, w = 150 - d * 56, c1 = 0.46 + 0.1 * Math.sin(t * 0.2 + k * 0.15), c2 = 0.7 + 0.06 * Math.sin(t * 0.33 - k * 0.2);
        var pts = [];
        for (var i = 0; i <= 40; i++) {
          var u = i / 40, e1 = (u - c1) / 0.17, e2 = (u - c2) / 0.09;
          var h = amp * (Math.exp(-e1 * e1) + 0.55 * Math.exp(-e2 * e2)) + 1.2 * Math.sin(u * 19 + k);
          pts.push([80 + (u - 0.5) * w, yb - h]);
        }
        A(this.ln[k], 'd', poly(pts));
        if (k === L - 1) front = pts;
      }
      var dd = '';
      [10, 20, 30].forEach(function (i) { dd += 'M' + n2(front[i][0]) + ' ' + n2(front[i][1]) + 'V67'; });
      A(this.drops, 'd', dd);
    }
  });

  /* ============================================================
     FIELDS
     ============================================================ */

  /* SHEAR — streamlines rolled up by drifting vortices; value = shear */
  G('hud-flow', {
    viewBox: '0 0 160 70', caption: 'SHEAR', renderHz: 30,
    build: function () {
      var defs = this.el('defs', {}), id = 'hudFlow' + this.uid;
      this.el('rect', { x: 0, y: 11, width: 160, height: 58 }, this.el('clipPath', { id: id }, defs));
      this.el('path', { d: 'M0 40H160', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      var g = this.el('g', { 'clip-path': 'url(#' + id + ')' });
      this.lines = [];
      for (var i = 0; i < 12; i++) {
        var cue = i === 5 || i === 8;
        var p = doc.createElementNS(NS, 'path');
        p.setAttribute('class', cue ? 'hud-cue' : 'hud-dim'); p.setAttribute('opacity', cue ? '0.9' : '0.8');
        g.appendChild(p); this.lines.push(p);
      }
      this.vx = [];
      for (var v = 0; v < 3; v++) this.vx.push(this.el('circle', { r: 1.6, class: 'hud-cue' }));
    },
    render: function (t) {
      var str = 1.2 + this.v * 5.5, sig2 = 150, vs = [];
      for (var k = 0; k < 3; k++) vs.push([((t * 7 + k * 62) % 190) - 15, 40 + 5 * Math.sin(k * 2.1 + t * 0.3)]);
      for (var i = 0; i < 12; i++) {
        var y0 = 14 + i * 4.6, pts = [];
        for (var x0 = -6; x0 <= 166; x0 += 2.5) {
          var x = x0, y = y0;
          for (var j = 0; j < 3; j++) {
            var dx = x - vs[j][0], dy = y - vs[j][1], f = str * Math.exp(-(dx * dx + dy * dy) / sig2);
            var c = Math.cos(f), sn = Math.sin(f);
            x = vs[j][0] + dx * c - dy * sn; y = vs[j][1] + dx * sn + dy * c;
          }
          pts.push([x, y]);
        }
        A(this.lines[i], 'd', poly(pts));
      }
      for (var m = 0; m < 3; m++) { A(this.vx[m], 'cx', n2(vs[m][0])); A(this.vx[m], 'cy', n2(vs[m][1])); }
    }
  });

  /* SPINDLE — a twisted, pinched wireframe tube turning on its axis;
     value = twist */
  G('hud-spindle', {
    viewBox: '0 0 100 100', caption: 'SPINDLE', renderHz: 30,
    build: function () {
      this.el('circle', { cx: 50, cy: 55, r: 41, class: 'hud-hair' });
      this.wire = this.el('path', { class: 'hud-dim', opacity: 0.85 });
      this.trace = this.el('path', { class: 'hud-cue', 'stroke-width': 1.4 });
    },
    render: function (t) {
      var tw = this.v * Math.PI * 1.6, al = t * 0.55, ca = Math.cos(al), sa = Math.sin(al);
      var tl = 0.38, ct = Math.cos(tl), st = Math.sin(tl);
      function pt(u, th) {
        var r = 6 + 11 * u * u + 1.5 * Math.sin(3 * th + t * 0.8) * u * u;
        var a = th + tw * u, X = u * 34, Y = r * Math.cos(a), Z = r * Math.sin(a);
        var Y2 = Y * ca - Z * sa, Z2 = Y * sa + Z * ca;
        var X3 = X * ct + Z2 * st;
        return [50 + X3, 55 + Y2];
      }
      var d = '', i, j, pts;
      for (i = 0; i <= 10; i++) {
        pts = []; var u = -1 + i / 5;
        for (j = 0; j <= 24; j++) pts.push(pt(u, j / 24 * TAU));
        d += poly(pts);
      }
      for (j = 0; j < 12; j++) {
        pts = []; var th = j / 12 * TAU;
        for (i = 0; i <= 20; i++) pts.push(pt(-1 + i / 10, th));
        d += poly(pts);
      }
      A(this.wire, 'd', d);
      var a1 = [], a2 = [];
      for (i = 0; i <= 30; i++) { var uu = -1 + i / 15; a1.push(pt(uu, -al)); a2.push(pt(uu, Math.PI - al)); }
      A(this.trace, 'd', smoothPath(a1.concat(a2.reverse())) + 'Z');
    }
  });

  /* CALDERA — a cratered body turning under a tick ring, with tracked
     sites. Decorative (role="img"). */
  G('hud-planet', {
    viewBox: '0 0 100 100', caption: 'CALDERA', semantics: 'img', renderHz: 30,
    build: function () {
      var defs = this.el('defs', {}), gid = 'hudPl' + this.uid;
      var gr = this.el('radialGradient', { id: gid, cx: '0.36', cy: '0.34', r: '0.75' }, defs);
      this.el('stop', { offset: '0', 'stop-color': 'var(--hud-halo)', 'stop-opacity': '0.55' }, gr);
      this.el('stop', { offset: '0.7', 'stop-color': 'var(--hud-halo-dim)', 'stop-opacity': '0.45' }, gr);
      this.el('stop', { offset: '1', 'stop-color': 'var(--hud-void)', 'stop-opacity': '0.9' }, gr);
      var ticks = '';
      for (var i = 0; i < 72; i++) ticks += poly([P(50, 55, 37.5, i * 5), P(50, 55, i % 6 ? 39 : 40.5, i * 5)]);
      this.el('path', { d: ticks, class: 'hud-cue', opacity: 0.7 });
      this.el('circle', { cx: 50, cy: 55, r: 34, style: 'fill:url(#' + gid + ')', class: 'hud-dim' });
      var r = rng(this.uid * 1193);
      this.cr = [];
      for (var c = 0; c < 44; c++) {
        this.cr.push({ lon: r() * TAU, lat: Math.asin(r() * 2 - 1) * 0.92, s: 0.8 + Math.pow(r(), 2.2) * 5,
          node: this.el('ellipse', { style: 'fill:var(--hud-void);fill-opacity:0.4', class: 'hud-dim' }) });
      }
      this.sites = [];
      for (var k = 0; k < 3; k++) {
        this.sites.push({ lon: r() * TAU, lat: (r() - 0.5) * 1.2, cue: k === 0,
          ring: this.el('circle', { r: k === 0 ? 2.6 : 1.8, class: k === 0 ? 'hud-cue' : 'hud-signal' }),
          tag: k === 0 ? this.txt(0, 0, 'P' + k, 'cue') : null });
      }
      this.el('circle', { cx: 50, cy: 55, r: 34, class: 'hud-dim' });
    },
    proj: function (lon, lat, rot) {
      var l = lon + rot, cz = Math.cos(lat) * Math.cos(l);
      return [50 + 34 * Math.cos(lat) * Math.sin(l), 55 - 34 * Math.sin(lat), cz];
    },
    render: function (t) {
      var rot = t * 0.12;
      this._rot = rot;
      for (var i = 0; i < this.cr.length; i++) {
        var c = this.cr[i], p = this.proj(c.lon, c.lat, rot);
        if (p[2] < 0.08) { A(c.node, 'opacity', 0); continue; }
        var ang = Math.atan2(p[1] - 55, p[0] - 50) * 180 / Math.PI;
        A(c.node, 'opacity', n2(Math.min(1, p[2] * 2)));
        A(c.node, 'cx', n2(p[0])); A(c.node, 'cy', n2(p[1]));
        A(c.node, 'rx', n2(c.s * p[2])); A(c.node, 'ry', n2(c.s));
        A(c.node, 'transform', 'rotate(' + n2(ang) + ' ' + n2(p[0]) + ' ' + n2(p[1]) + ')');
      }
      for (var k = 0; k < this.sites.length; k++) {
        var s = this.sites[k], q = this.proj(s.lon, s.lat, rot), vis = q[2] > 0.05 ? 1 : 0;
        A(s.ring, 'cx', n2(q[0])); A(s.ring, 'cy', n2(q[1])); A(s.ring, 'opacity', vis);
        if (s.tag) { A(s.tag, 'x', n2(q[0] - 9)); A(s.tag, 'y', n2(q[1] + 1.5)); A(s.tag, 'opacity', vis); }
      }
    },
    readout: function () { return pad(Math.floor(((this._rot || 0) * 180 / Math.PI) % 360), 3) + '°'; }
  });

  /* COLONY — a 1-D cellular automaton scrolling upward, with a population
     histogram. `rule` (0–255, default 90) and `rate` (generations / s). */
  G('hud-automaton', {
    viewBox: '0 0 160 70', caption: 'COLONY', semantics: 'img', attrs: ['rule', 'rate'], hot: ['rate'],
    build: function () {
      this.cols = 64; this.rows = 26; this.rule = intAttr(this, 'rule', 90, 0, 255);
      this.r = rng(this.uid * 4099); this.grid = []; this.gens = 0; this._acc = 0;
      var row = [];
      for (var c = 0; c < this.cols; c++) row.push(0);
      row[10] = row[33] = row[52] = 1;
      this.grid.push(row);
      for (var i = 1; i < this.rows; i++) this.grid.push(this.next(this.grid[i - 1]));
      this.cells = this.el('path', { class: 'hud-fill', opacity: 0.85 });
      this.hist = this.el('path', { class: 'hud-fill-d' });
      this.el('path', { d: 'M131 12V64', class: 'hud-hair' });
      this.hx = this.el('path', { class: 'hud-cue', 'stroke-width': 1 });
      this.dirty = true;
    },
    next: function (row) {
      var n = this.cols, out = [], rule = this.rule, live = 0;
      for (var c = 0; c < n; c++) {
        var k = (row[(c + n - 1) % n] << 2) | (row[c] << 1) | row[(c + 1) % n];
        var v = (rule >> k) & 1; out.push(v); live += v;
      }
      if (live === 0 || live > n * 0.7 || this.r() > 0.985) out[Math.floor(this.r() * n)] ^= 1;
      return out;
    },
    render: function (t, dt) {
      var rate = num(this.getAttribute('rate'), 8);
      this._acc += (dt || 0) * rate;
      var steps = 0;
      while (this._acc >= 1 && steps < 8) {
        this._acc -= 1; steps++; this.gens++;
        /* every 40 generations the colony is re-seeded sparse, so the rule
           keeps drawing its figures instead of settling into noise */
        var nx = this.next(this.grid[this.grid.length - 1]);
        if (this.gens % 40 === 0) {
          for (var z = 0; z < this.cols; z++) nx[z] = 0;
          for (var q = 1 + Math.floor(this.r() * 3); q > 0; q--) nx[Math.floor(this.r() * this.cols)] = 1;
        }
        this.grid.push(nx);
        this.grid.shift();
      }
      if (steps || this.dirty) {
        this.dirty = false;
        var d = '', h = '';
        for (var y = 0; y < this.rows; y++) {
          var row = this.grid[y], pop = 0, yy = 12 + y * 2;
          for (var x = 0; x < this.cols; x++) if (row[x]) { d += rectD(2 + x * 2, yy, 1.6, 1.6); pop++; }
          if (pop) h += rectD(133, yy, Math.max(0.6, pop / this.cols * 26), 1.6);
        }
        A(this.cells, 'd', d); A(this.hist, 'd', h);
      }
      var vx = 2 + ((Math.floor(t * 3) % this.cols) * 2) + 0.8;
      A(this.hx, 'd', 'M0 50.8H158M' + n2(vx) + ' 11V65');
    },
    readout: function () { return pad(this.gens % 1000, 2) + ' GEN'; }
  });

  /* ============================================================
     LOGIC
     ============================================================ */

  /* CONTACT — ladder logic: rungs of contacts and a coil, energised when
     every contact in series is closed; a PLC scan line sweeps them */
  G('hud-ladder', {
    viewBox: '0 0 160 70', caption: 'CONTACT', semantics: 'img', attrs: ['rungs'],
    build: function () {
      var n = this.nR = intAttr(this, 'rungs', 7, 2, 12), r = rng(this.uid * 271);
      this.el('path', { d: 'M3 11V67', class: 'hud-cue' });
      this.scan = this.el('path', { class: 'hud-cue', opacity: 0.5 });
      this.rung = []; this.on = 0;
      for (var i = 0; i < n; i++) {
        var y = 14 + i * (50 / (n - 1)), cs = [], m = 3 + Math.floor(r() * 3), used = {};
        this.el('path', { d: 'M3 ' + n2(y) + 'H147', class: 'hud-hair' });
        var hot = this.el('path', { d: 'M3 ' + n2(y) + 'H147', class: 'hud-signal', 'stroke-width': 1.1 });
        for (var j = 0; j < m; j++) {
          var slot; do { slot = 1 + Math.floor(r() * 8); } while (used[slot]); used[slot] = 1;
          var x = 6 + slot * 15.5, nc = r() > 0.6;
          this.el('rect', { x: n2(x - 1.6), y: n2(y - 2.2), width: 3.2, height: 4.4, fill: 'var(--hud-panel)' });
          this.el('path', { d: 'M' + n2(x - 1) + ' ' + n2(y - 2.2) + 'v4.4M' + n2(x + 1) + ' ' + n2(y - 2.2) + 'v4.4' + (nc ? 'M' + n2(x - 2) + ' ' + n2(y + 2.4) + 'l4 -4.8' : ''), class: 'hud-stroke', opacity: 0.75 });
          cs.push({ nc: nc, f: 0.2 + r() * 0.6, ph: r() * TAU, th: (r() - 0.5) * 0.9,
            lamp: this.el('rect', { x: n2(x - 0.9), y: n2(y - 0.9), width: 1.8, height: 1.8, class: 'hud-cue-f' }) });
        }
        if (r() > 0.55) {
          var bx = 6 + (1 + Math.floor(r() * 4)) * 15.5;
          this.el('path', { d: 'M' + n2(bx - 4) + ' ' + n2(y) + 'v3h' + n2(15.5 * 2) + 'v-3', class: 'hud-hair' });
        }
        this.el('path', { d: 'M147 ' + n2(y) + 'H153', class: 'hud-hair' });
        this.rung.push({ cs: cs, hot: hot, coil: this.el('circle', { cx: 155, cy: n2(y), r: 2.1, class: 'hud-stroke' }) });
      }
    },
    render: function (t) {
      var on = 0;
      for (var i = 0; i < this.nR; i++) {
        var R = this.rung[i], ok = true;
        for (var j = 0; j < R.cs.length; j++) {
          var c = R.cs[j], input = Math.sin(t * c.f + c.ph) > c.th, closed = c.nc ? !input : input;
          A(c.lamp, 'opacity', closed ? 1 : 0);
          if (!closed) ok = false;
        }
        A(R.hot, 'opacity', ok ? 1 : 0);
        S(R.coil, 'fill', ok ? 'var(--hud-cue)' : '');
        if (ok) on++;
      }
      this.on = on;
      var x = 3 + (t * 45) % 144;
      A(this.scan, 'd', 'M' + n2(x) + ' 11V67');
    },
    readout: function () { return pad(this.on, 2) + ' ST'; }
  });

  /* PULSE — a step sequencer with a playhead (`bpm`, 16ths) */
  G('hud-steps', {
    viewBox: '0 0 160 70', caption: 'PULSE', semantics: 'img', attrs: ['bpm', 'cols', 'rows'], hot: ['bpm'],
    build: function () {
      var C = this.C = intAttr(this, 'cols', 16, 4, 32), R = this.R = intAttr(this, 'rows', 6, 1, 12);
      var pw = 160 / C, ph = 56 / R, r = rng(this.uid * 6151);
      this.cell = []; this.pat = [];
      for (var y = 0; y < R; y++) {
        var dens = 0.12 + r() * 0.3, row = [], prow = [];
        for (var x = 0; x < C; x++) {
          prow.push(r() < dens ? 1 : 0);
          row.push(this.el('rect', { x: n2(x * pw + 0.6), y: n2(12 + y * ph + 0.6), width: n2(pw - 1.2), height: n2(ph - 1.2) }));
        }
        this.cell.push(row); this.pat.push(prow);
      }
      this.head = this.el('rect', { y: 11.5, width: n2(pw), height: n2(ph * R + 1), class: 'hud-cue', 'stroke-width': 1.2 });
      this.pw = pw; this.r = r; this.step = -1; this.bar = 0;
    },
    render: function (t) {
      var bpm = num(this.getAttribute('bpm'), 120);
      var st = Math.floor(t * bpm / 60 * 4), s = st % this.C;
      if (st < 0) s = 0;
      if (Math.floor(st / this.C) !== this.bar) {               // mutate one cell per bar
        this.bar = Math.floor(st / this.C);
        var ry = Math.floor(this.r() * this.R), rx = Math.floor(this.r() * this.C);
        this.pat[ry][rx] ^= 1;
      }
      this.step = s;
      for (var y = 0; y < this.R; y++) for (var x = 0; x < this.C; x++) {
        var on = this.pat[y][x], hit = x === s;
        A(this.cell[y][x], 'class', on ? (hit ? 'hud-fill' : 'hud-fill-d') : 'hud-cue-f');
        A(this.cell[y][x], 'opacity', on ? (hit ? 1 : 0.85) : (hit ? 0.42 : 0.16));
      }
      A(this.head, 'x', n2(s * this.pw));
    },
    readout: function () { return pad(Math.max(0, this.step) + 1, 2) + ' ST'; }
  });

  /* ARCHIVE — fragment map: rows of written / free / flagged blocks
     arriving at the top, a scan band moving down */
  G('hud-archive', {
    viewBox: '0 0 160 50', caption: 'ARCHIVE', semantics: 'img',
    build: function () {
      this.nR = 10; this.r = rng(this.uid * 523); this.rowsD = []; this.lines = 0;
      for (var i = 0; i < this.nR; i++) this.rowsD.push(this.mk());
      this.band = this.el('rect', { x: 0, width: 160, height: 3.6, class: 'hud-cue-f', opacity: 0.14 });
      this.p = [this.el('path', { class: 'hud-fill-d', opacity: 0.75 }), this.el('path', { class: 'hud-fill', opacity: 0.9 }), this.el('path', { class: 'hud-cue-f' })];
      this._shift = 0; this.dirty = true;
    },
    mk: function () {
      var r = this.r, x = r() * 6, out = [];
      while (x < 158) {
        var w = 1.5 + Math.pow(r(), 1.7) * 13, k = r();
        out.push([x, Math.min(w, 158 - x), k > 0.94 ? 2 : k > 0.6 ? 1 : 0]);
        x += w + 1 + r() * 5;
      }
      return out;
    },
    render: function (t) {
      if (t - this._shift > 0.7 || t < this._shift) {
        this._shift = t; this.rowsD.pop(); this.rowsD.unshift(this.mk()); this.lines++; this.dirty = true;
      }
      if (this.dirty) {
        this.dirty = false;
        var d = ['', '', ''];
        for (var i = 0; i < this.nR; i++) {
          var y = 12 + i * 3.7;
          this.rowsD[i].forEach(function (b) { d[b[2]] += rectD(b[0], y, b[1], 2.4); });
        }
        for (var k = 0; k < 3; k++) A(this.p[k], 'd', d[k]);
      }
      A(this.band, 'y', n2(11.5 + (Math.floor(t * 7) % this.nR) * 3.7));
    },
    readout: function () { return pad(this.lines % 100, 2) + ' LN'; }
  });

  /* ============================================================
     ATTITUDE + POLAR
     ============================================================ */

  /* ROLL — an attitude indicator. roll = (value − 0.5) · 2 · range°
     (`range`, default 60). `pitch` (degrees, default 0) moves the
     horizon. */
  G('hud-horizon', {
    viewBox: '0 0 100 100', caption: 'ROLL', attrs: ['range', 'pitch'], hot: ['pitch', 'range'],
    build: function () {
      var cx = 50, cy = 56, R = 38, defs = this.el('defs', {}), id = 'hudHz' + this.uid;
      this.el('circle', { cx: cx, cy: cy, r: R - 1 }, this.el('clipPath', { id: id }, defs));
      var g = this.el('g', { 'clip-path': 'url(#' + id + ')' });
      this.sky = doc.createElementNS(NS, 'g'); g.appendChild(this.sky);
      var gnd = doc.createElementNS(NS, 'rect');
      gnd.setAttribute('x', -20); gnd.setAttribute('y', cy); gnd.setAttribute('width', 140); gnd.setAttribute('height', 80);
      gnd.setAttribute('class', 'hud-cue-f'); gnd.setAttribute('opacity', '0.3');
      this.sky.appendChild(gnd);
      var hz = doc.createElementNS(NS, 'path');
      hz.setAttribute('d', 'M-20 ' + cy + 'H120'); hz.setAttribute('class', 'hud-cue'); hz.setAttribute('stroke-width', '1.3');
      this.sky.appendChild(hz);
      [-20, -10, 10, 20].forEach(function (p) {
        var l = doc.createElementNS(NS, 'path'), w = Math.abs(p) === 10 ? 10 : 16;
        l.setAttribute('d', 'M' + (cx - w) + ' ' + (cy - p * 0.9) + 'H' + (cx + w));
        l.setAttribute('class', 'hud-cue'); l.setAttribute('opacity', '0.75');
        this.sky.appendChild(l);
      }, this);
      this.el('circle', { cx: cx, cy: cy, r: R, class: 'hud-cue' });
      var t = '';
      for (var a = -60; a <= 60; a += 10) t += poly([P(cx, cy, R, -90 + a), P(cx, cy, R - (a % 30 ? 3 : 5), -90 + a)]);
      this.el('path', { d: t, class: 'hud-cue' });
      this.ptr = this.el('path', { class: 'hud-fill' });
      this.el('path', { d: 'M' + (cx - 22) + ' ' + cy + 'H' + (cx - 7) + 'M' + (cx + 7) + ' ' + cy + 'H' + (cx + 22), class: 'hud-signal', 'stroke-width': 2.4 });
      this.el('circle', { cx: cx, cy: cy, r: 1.6, class: 'hud-fill' });
      this.cx = cx; this.cy = cy; this.R = R;
    },
    roll: function () { return (this.v - 0.5) * 2 * num(this.getAttribute('range'), 60); },
    render: function () {
      var roll = this.roll(), pitch = clamp(num(this.getAttribute('pitch'), 0), -30, 30);
      A(this.sky, 'transform', 'rotate(' + n2(-roll) + ' ' + this.cx + ' ' + this.cy + ') translate(0 ' + n2(pitch * 0.9) + ')');
      var a = -90 - roll, tip = P(this.cx, this.cy, this.R - 6, a), l = P(this.cx, this.cy, this.R - 1.5, a - 3), r = P(this.cx, this.cy, this.R - 1.5, a + 3);
      A(this.ptr, 'd', poly([tip, l, r]) + 'Z');
    },
    readout: function () { var r = this.roll(); return (r >= 0 ? '+' : '') + r.toFixed(1) + '°'; }
  });

  /* AZIMUTH — compass rose; heading = value · 360° */
  G('hud-compass', {
    viewBox: '0 0 100 100', caption: 'AZIMUTH',
    build: function () {
      var cx = 50, cy = 56, R = 38;
      this.quantum = 0.1 / 360;
      this.el('circle', { cx: cx, cy: cy, r: R, class: 'hud-cue' });
      this.el('circle', { cx: cx, cy: cy, r: 22, class: 'hud-hair', 'stroke-dasharray': '1 2' });
      var t = '';
      for (var i = 0; i < 72; i++) t += poly([P(cx, cy, R, i * 5), P(cx, cy, R - (i % 6 ? 2 : 4.5), i * 5)]);
      this.el('path', { d: t, class: 'hud-cue' });
      ['N', 'E', 'S', 'W'].forEach(function (s, k) { var p = P(cx, cy, R - 9, -90 + k * 90); this.txt(n2(p[0]), n2(p[1] + 1.6), s, 'lit', 'middle'); }, this);
      this.el('path', { d: 'M' + (cx - R) + ' ' + cy + 'H' + (cx + R) + 'M' + cx + ' ' + (cy - R) + 'V' + (cy + R), class: 'hud-hair', opacity: 0.6 });
      this.wedge = this.el('path', { class: 'hud-fill', opacity: 0.18 });
      this.needle = this.el('path', { class: 'hud-signal', 'stroke-width': 1.6 });
      this.tgt = this.el('circle', { r: 2.4, class: 'hud-cue' });
      this.el('circle', { cx: cx, cy: cy, r: 1.5, class: 'hud-fill' });
      this.cx = cx; this.cy = cy; this.R = R;
    },
    render: function (t) {
      var h = this.v * 360 - 90, cx = this.cx, cy = this.cy;
      var p0 = P(cx, cy, 34, h - 14), p1 = P(cx, cy, 34, h + 14);
      A(this.wedge, 'd', 'M' + cx + ' ' + cy + 'L' + n2(p0[0]) + ' ' + n2(p0[1]) + 'A34 34 0 0 1 ' + n2(p1[0]) + ' ' + n2(p1[1]) + 'Z');
      A(this.needle, 'd', poly([[cx, cy], P(cx, cy, 35, h)]));
      var tp = P(cx, cy, 26, h + 9 + 6 * Math.sin(t * 0.7));
      A(this.tgt, 'cx', n2(tp[0])); A(this.tgt, 'cy', n2(tp[1]));
    },
    readout: function () { return (this.v * 360).toFixed(1) + '°'; }
  });

  /* BEARING — polar scatter: every sample lands on its bearing
     (value · 360°) at a random range, aging out */
  G('hud-polar', counted({
    viewBox: '0 0 100 100', caption: 'BEARING', defaultCap: 120,
    build: function () {
      var cx = 50, cy = 56;
      this.quantum = 0.1 / 360;
      [38, 28, 18, 8].forEach(function (r) { this.el('circle', { cx: cx, cy: cy, r: r, class: 'hud-hair' }); }, this);
      for (var i = 0; i < 12; i++) this.el('path', { d: poly([P(cx, cy, 8, i * 30), P(cx, cy, 38, i * 30)]), class: 'hud-hair', 'stroke-dasharray': '1 2', opacity: 0.7 });
      var t = '';
      for (var k = 0; k < 36; k++) t += poly([P(cx, cy, 38, k * 10), P(cx, cy, 40, k * 10)]);
      this.el('path', { d: t, class: 'hud-cue', opacity: 0.8 });
      this.dots = []; this.pts = []; this.rr = rng(this.uid * 787);
      for (var d = 0; d < 120; d++) this.dots.push(this.el('circle', { r: 0.9, class: 'hud-fill-d' }));
      this.beam = this.el('path', { class: 'hud-cue', 'stroke-width': 1.1 });
      this.ring = this.el('circle', { r: 2.6, class: 'hud-cue' });
      for (var s = 0; s < this.series.length; s++) this.onSample(this.series[s]);
      this.cx = cx; this.cy = cy;
    },
    onSample: function (v) {
      if (!this.rr) return;
      var r = this.rr;
      this.pts.push([v * 360 - 90 + (r() - 0.5) * 14, 5 + Math.pow(r(), 0.7) * 32]);
      while (this.pts.length > 120) this.pts.shift();
    },
    render: function () {
      var n = this.pts.length, cx = this.cx, cy = this.cy;
      for (var i = 0; i < 120; i++) {
        var p = this.pts[i], dot = this.dots[i];
        if (!p) { A(dot, 'opacity', 0); continue; }
        var age = (n - 1 - i) / 120, q = P(cx, cy, p[1], p[0]);
        A(dot, 'cx', n2(q[0])); A(dot, 'cy', n2(q[1]));
        A(dot, 'class', age < 0.06 ? 'hud-fill' : 'hud-fill-d');
        A(dot, 'opacity', n2(1 - age * 0.8));
      }
      var a = this.v * 360 - 90, e = P(cx, cy, 38, a), rp = P(cx, cy, 30, a);
      A(this.beam, 'd', poly([[cx, cy], e]));
      A(this.ring, 'cx', n2(rp[0])); A(this.ring, 'cy', n2(rp[1]));
      this._pend = 0;
    },
    readout: function () { return (this.v * 360).toFixed(1) + '°'; }
  }));

  /* RESERVE — concentric rings: value (accent), running mean (cue),
     window high (inner) */
  G('hud-rings', {
    viewBox: '0 0 100 100', caption: 'RESERVE', defaultCap: 90,
    build: function () {
      var cx = 50, cy = 56, t = '';
      for (var i = 0; i < 60; i++) t += poly([P(cx, cy, 38, i * 6), P(cx, cy, i % 5 ? 39.5 : 41, i * 6)]);
      this.el('path', { d: t, class: 'hud-cue', opacity: 0.7 });
      [33, 25, 17].forEach(function (r) { this.el('circle', { cx: cx, cy: cy, r: r, class: 'hud-dim', 'stroke-width': 4, opacity: 0.22 }); }, this);
      this.el('path', { d: 'M' + (cx - 12) + ' ' + cy + 'H' + (cx + 12) + 'M' + cx + ' ' + (cy - 12) + 'V' + (cy + 12), class: 'hud-hair' });
      this.el('circle', { cx: cx, cy: cy, r: 9, class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.a = this.el('path', { class: 'hud-signal', 'stroke-width': 4 });
      this.b = this.el('path', { class: 'hud-cue', 'stroke-width': 4 });
      this.c = this.el('path', { class: 'hud-signal', 'stroke-width': 2.4, opacity: 0.7 });
      this.tip = this.el('circle', { r: 1.6, class: 'hud-fill' });
      this.cx = cx; this.cy = cy;
    },
    render: function () {
      var s = this.series, sum = 0, hi = 0;
      for (var i = 0; i < s.length; i++) { sum += s[i]; if (s[i] > hi) hi = s[i]; }
      var avg = s.length ? sum / s.length : 0, cx = this.cx, cy = this.cy;
      var arc = function (r, v) { return arcPath(cx, cy, r, -90, -90 + Math.max(0.2, Math.min(359.8, v * 360))); };
      A(this.a, 'd', arc(33, this.v)); A(this.b, 'd', arc(25, avg)); A(this.c, 'd', arc(17, hi));
      var tp = P(cx, cy, 33, -90 + this.v * 360);
      A(this.tip, 'cx', n2(tp[0])); A(this.tip, 'cy', n2(tp[1]));
    }
  });

  /* RANK — the window sorted ascending; the cue bar is where the live
     value currently ranks */
  G('hud-rank', {
    viewBox: '0 0 160 70', caption: 'RANK', defaultCap: 32,
    build: function () {
      for (var i = 1; i < 4; i++) this.el('path', { d: 'M0 ' + (12 + i * 13) + 'H160', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.bars = [];
      for (var j = 0; j < 32; j++) this.bars.push(this.el('rect', { x: n2(1 + j * 4.95), width: 3.6 }));
      this.mark = this.el('rect', { y: 11, width: 3.6, height: 1.6, class: 'hud-cue-f' });
      this.el('path', { d: 'M0 65H160', class: 'hud-hair' });
      this.rk = 0;
    },
    render: function () {
      var s = this.series.slice(-32).sort(function (a, b) { return a - b; }), n = s.length, v = this._value, rk = 0;
      while (rk < n - 1 && s[rk] < v) rk++;
      this.rk = rk;
      for (var i = 0; i < 32; i++) {
        var h = Math.max(0.6, (s[i] || 0) * 50), b = this.bars[i];
        A(b, 'y', n2(64.5 - h)); A(b, 'height', n2(h));
        A(b, 'class', i === rk ? 'hud-cue-f' : i > rk ? 'hud-fill-d' : 'hud-fill');
        A(b, 'opacity', i === rk ? 1 : n2(0.45 + 0.55 * i / 31));
      }
      A(this.mark, 'x', n2(1 + rk * 4.95));
    },
    readout: function () { return pad(this.rk + 1, 2) + ' IDX'; }
  });

  /* ROUTE — a waypoint track over the window; turning points ringed */
  G('hud-route', {
    viewBox: '0 0 160 60', caption: 'ROUTE', defaultCap: 96,
    build: function () {
      for (var i = 0; i < 12; i++) this.el('path', { d: 'M' + n2(6 + i * 148 / 11) + ' 11V58', class: 'hud-hair', 'stroke-dasharray': '1 2' });
      this.el('path', { d: 'M0 34.5H160', class: 'hud-cue', 'stroke-dasharray': '1 2', opacity: 0.5 });
      this.drop = this.el('path', { class: 'hud-dim', 'stroke-dasharray': '1 1.5', opacity: 0.5 });
      this.line = this.el('path', { class: 'hud-cue' });
      this.wp = [];
      for (var k = 0; k < 12; k++) this.wp.push({ ring: this.el('circle', { r: 2.6, class: 'hud-signal' }), dot: this.el('rect', { width: 1.8, height: 1.8 }) });
    },
    render: function () {
      var s = this.series, n = s.length, pts = [], vals = [];
      for (var k = 0; k < 12; k++) {
        var sum = 0, c = 0;
        for (var j = 0; j < 8; j++) { var x = s[k * 8 + j]; if (x !== undefined) { sum += x; c++; } }
        var v = k === 11 ? this.v : (c ? sum / c : 0);
        vals.push(v); pts.push([6 + k * 148 / 11, 55 - v * 42]);
      }
      A(this.line, 'd', poly(pts));
      var dd = '';
      for (var i = 0; i < 12; i++) {
        var w = this.wp[i], p = pts[i];
        var turn = i > 0 && i < 11 && ((vals[i] > vals[i - 1] && vals[i] > vals[i + 1]) || (vals[i] < vals[i - 1] && vals[i] < vals[i + 1]));
        A(w.ring, 'cx', n2(p[0])); A(w.ring, 'cy', n2(p[1])); A(w.ring, 'opacity', turn || i === 11 ? 1 : 0);
        A(w.dot, 'x', n2(p[0] - 0.9)); A(w.dot, 'y', n2(p[1] - 0.9));
        A(w.dot, 'class', turn || i === 11 ? 'hud-fill' : 'hud-fill-d');
        dd += 'M' + n2(p[0]) + ' ' + n2(p[1]) + 'V58';
      }
      A(this.drop, 'd', dd);
    }
  });

  /* ============================================================
     FRAME — <hud-instrument>
     A panel that reads one value and frames one mark: headline value,
     LOW / HIGH over the window, a LAST-n-s trend with a reference code,
     optional MIN / MAX side meters, page tabs and a REF rail.
     Values pushed into the frame are relayed to the mark inside it
     (relay="off" to stop that); the mark's own header is dropped.
     ============================================================ */
  function sv(parent, vb, cls) {
    var s = doc.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', vb); s.setAttribute('preserveAspectRatio', 'none');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    if (cls) s.setAttribute('class', cls);
    parent.appendChild(s);
    return s;
  }
  function sn(parent, tag, attrs) {
    var n = doc.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    parent.appendChild(n);
    return n;
  }
  function span(parent, cls, text) {
    var s = doc.createElement('span');
    if (cls) s.className = cls;
    if (text != null) s.textContent = text;
    parent.appendChild(s);
    return s;
  }

  define('hud-instrument', {
    dom: true, defaultCap: 90,
    attrs: ['code', 'foot', 'sides', 'page', 'tabs', 'relay'], hot: ['page', 'relay'],
    push: function (v, quiet) {
      basePush.call(this, v, quiet);
      if (this._up && this.getAttribute('relay') !== 'off' && isFinite(num(v, NaN))) {
        for (var c = this.firstElementChild; c; c = c.nextElementSibling) {
          if (c.__gi || typeof c.push !== 'function') continue;
          c.push(v, quiet);
        }
      }
      return this;
    },
    build: function () {
      this.dp = this.max >= 10 ? 1 : 2;
      this.quantum = this.q(this.dp);
      var self = this;
      /* the framed mark drops its own header and reads in the frame's
         units: relayed values are normalised, so the scale has to match */
      var inherit = ['max', 'unit', 'warn', 'crit'];
      for (var c = this.firstElementChild; c; c = c.nextElementSibling) {
        if (c.__gi || !/^HUD-/.test(c.tagName)) continue;
        if (!c.hasAttribute('bare')) c.setAttribute('bare', '');
        for (var ia = 0; ia < inherit.length; ia++) {
          var key = inherit[ia];
          if (this.hasAttribute(key) && !c.hasAttribute(key)) c.setAttribute(key, this.getAttribute(key));
        }
      }
      var own = function (n) { n.__gi = 1; return n; };

      var head = own(this.node('div', { class: 'gi-head' }, null, this.firstChild));
      var main = span(head, 'gi-cell gi-main');
      span(main, 'k', this.label || 'CHANNEL');
      var row = span(main, 'gi-row');
      this.vN = span(row, 'v'); span(row, 'u', this.unit);
      var lo = span(head, 'gi-cell'); span(lo, 'k', 'LOW'); this.loN = span(lo, 'v');
      var hi = span(head, 'gi-cell'); span(hi, 'k', 'HIGH'); this.hiN = span(hi, 'v');
      var tr = span(head, 'gi-cell gi-trend');
      var kr = span(tr, 'k gi-krow');
      this.winN = span(kr, '', '');
      span(kr, 'gi-code', this.getAttribute('code') || ('R-' + (100 + Math.floor(this.rand() * 900))));
      var ts = sv(tr, '0 0 100 16', 'gi-spark');
      var tk = '';
      for (var i = 0; i <= 20; i++) tk += 'M' + (i * 5) + ' 16V' + (i % 5 ? 14 : 12.5);
      sn(ts, 'path', { d: tk, class: 'hud-hair' });
      this.spk = sn(ts, 'path', { class: 'hud-stroke', opacity: '0.85' });
      this.spd = sn(ts, 'rect', { width: 2.4, height: 2.4, class: 'hud-cue-f' });

      this.sides = this.hasAttribute('sides') && this.getAttribute('sides') !== 'off';
      if (this.sides) {
        this.side = ['l', 'r'].map(function (k) {
          var box = own(self.node('div', { class: 'gi-side gi-' + k }));
          span(box, 'k', k === 'l' ? 'MIN' : 'MAX');
          var s = sv(box, '0 0 10 100', 'gi-meter'), segs = [];
          for (var j = 0; j < 22; j++) segs.push(sn(s, 'rect', { x: 2, y: 100 - (j + 1) * 4.5 + 0.6, width: 6, height: 3.2 }));
          var tick = sn(s, 'rect', { x: k === 'l' ? 0 : 7.5, width: 2.5, height: 1.4, class: 'hud-fill' });
          return { segs: segs, tick: tick };
        });
      }

      var foot = this.getAttribute('foot') || 'tabs';
      this.tabsN = [];
      if (foot !== 'none') {
        var ft = own(this.node('div', { class: 'gi-foot' }));
        if (foot === 'window') {
          span(ft, 'k', 'WINDOW');
          var ws = sv(ft, '0 0 100 6', 'gi-rail');
          this.win = [];
          for (var w = 0; w < 20; w++) this.win.push(sn(ws, 'rect', { x: w * 5 + 0.5, y: 0.5, width: 4, height: 5 }));
        } else {
          var nt = intAttr(this, 'tabs', 6, 1, 12);
          for (var b = 1; b <= nt; b++) {
            var btn = doc.createElement('button');
            btn.type = 'button'; btn.className = 'gi-tab'; btn.textContent = String(b);
            btn.setAttribute('aria-pressed', 'false');
            ft.appendChild(btn); this.tabsN.push(btn);
          }
          ft.addEventListener('click', function (e) {
            var bt = e.target.closest && e.target.closest('.gi-tab');
            if (!bt) return;
            var pg = self.tabsN.indexOf(bt) + 1;
            self.setAttribute('page', String(pg));
            self.dispatchEvent(new CustomEvent('page', { bubbles: true, detail: { page: pg } }));
          });
          span(ft, 'k', 'REF');
          var rs = sv(ft, '0 0 100 8', 'gi-rail');
          sn(rs, 'path', { d: 'M0 4H100', class: 'hud-dim' });
          var rt = '';
          for (var q = 0; q <= 10; q++) rt += 'M' + q * 10 + ' 5V7';
          sn(rs, 'path', { d: rt, class: 'hud-hair' });
          sn(rs, 'rect', { x: n2(this.warn * 100 - 0.8), y: 0.5, width: 1.6, height: 7, class: 'hud-fill' });
        }
      }
    },
    render: function (t) {
      var s = this.series, n = s.length, lo = 1, hi = 0, sum = 0;
      for (var i = 0; i < n; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; sum += s[i]; }
      var m = this.max, dp = this.dp;
      T(this.vN, (this.v * m).toFixed(dp));
      T(this.loN, (lo * m).toFixed(dp));
      T(this.hiN, (hi * m).toFixed(dp));
      T(this.winN, 'LAST ' + Math.max(1, Math.round(n / clock.sampleHz)) + 's');
      var pts = [];
      for (var k = 0; k < n; k++) pts.push([k / Math.max(1, n - 1) * 98, 11 - s[k] * 10]);
      A(this.spk, 'd', poly(pts));
      A(this.spd, 'x', 97.6); A(this.spd, 'y', n2(11 - this.v * 10 - 1.2));
      var live = this._sig !== 'none';
      if (this.sides) {
        var lv = [this.v, n ? sum / n : 0], tk = [lo, hi];
        for (var sd = 0; sd < 2; sd++) {
          var lit = Math.round(lv[sd] * 22), S2 = this.side[sd];
          for (var j = 0; j < 22; j++) S(S2.segs[j], 'fill', j < lit ? (live ? 'var(--hud-cue)' : 'var(--hud-cue-dim)') : 'var(--hud-line)');
          A(S2.tick, 'y', n2(100 - tk[sd] * 99 - 0.7));
        }
      }
      if (this.tabsN.length) {
        var pg = parseInt(this.getAttribute('page'), 10);
        if (!(pg >= 1)) pg = Math.floor(t / 4) % this.tabsN.length + 1;
        for (var b = 0; b < this.tabsN.length; b++) A(this.tabsN[b], 'aria-pressed', b === pg - 1 ? 'true' : 'false');
      }
      if (this.win) {
        var wl = Math.round(this.v * 20);
        for (var w = 0; w < 20; w++) S(this.win[w], 'fill', w < wl ? (w >= wl - 2 ? 'var(--hud-cue)' : (live ? 'var(--hud-halo)' : 'var(--hud-halo-dim)')) : 'var(--hud-line)');
      }
      this.syncState();
    }
  });

  global.HUD.components = {
    version: '1.0.0',
    elements: ['hud-tuner', 'hud-tape', 'hud-spectrum', 'hud-vu', 'hud-faders', 'hud-manifold', 'hud-knobs', 'hud-relay',
      'hud-wave', 'hud-scope', 'hud-waterfall', 'hud-eye', 'hud-lissajous', 'hud-ridge',
      'hud-flow', 'hud-spindle', 'hud-planet', 'hud-automaton',
      'hud-ladder', 'hud-steps', 'hud-archive',
      'hud-horizon', 'hud-compass', 'hud-polar', 'hud-rings', 'hud-rank', 'hud-route', 'hud-instrument'],
    themes: ['amber', 'phosphor', 'whiteout', 'neon', 'sodium', 'signal', 'lamp', 'paper']
  };
})(window);
