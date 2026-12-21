// BATTLZ arena renderer: steps the deterministic engine in real time and draws the box, the bots, sparks and hazards.
// Seeking re-runs the fight from the first step (a whole fight takes a few milliseconds), so every frame is exact.
(function (root) {
  'use strict';
  const S = root.BZSIM, BOT = root.BZBOT;
  const INK = '#141414', RED = '#FF4A26', PAPER = '#FBF9F3', FLOOR = '#EFEADF';
  const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); };

  function Arena(canvas, opt) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.o = Object.assign({ speed: 1, follow: false, hud: true, loop: false, labels: true }, opt || {});
    this.speed = this.o.speed; this.playing = false; this.fx = []; this.shake = 0; this.cam = { x: 500, y: 500, z: 1 }; this.listeners = {}; this.acc = 0; this.last = 0; this.eventsSeen = 0;
    this.meta = new Map(); this.resize(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null; if (ro) ro.observe(canvas);
    this.raf = this.raf.bind(this); this.visible = true;
    if (typeof IntersectionObserver !== 'undefined') new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible && this.playing) this.kick(); }, { rootMargin: '120px' }).observe(canvas);
  }
  const A = Arena.prototype;
  A.on = function (k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); return this; };
  A.emit = function (k, v) { (this.listeners[k] || []).forEach(f => f(v)); };
  A.resize = function () { const r = this.cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); const w = Math.max(10, Math.round(r.width * d)), h = Math.max(10, Math.round(r.height * d)); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } this.dpr = d; if (this.f && !this.playing) this.draw(); };
  A.load = function (spec) { // spec: { seed, bots: [{id, name, symbol, c, w, k, parts}] }
    this.spec = spec; this.meta.clear(); spec.bots.forEach(b => this.meta.set(String(b.id), { label: b.symbol ? '$' + b.symbol : (b.name || String(b.id).slice(0, 6)), color: b.color || BOT.colorOf(b.id), name: b.name || '' }));
    this.reset(); this.emit('load', this); return this; };
  A.reset = function () { this.f = new S.Fight({ seed: this.spec.seed, bots: this.spec.bots, events: true }); this.fx = []; this.eventsSeen = 0; this.shake = 0; this.done = false; this.slowT = 0; this.kc = null; this.cam = { x: 500, y: 500, z: 1 }; this.emit('tick', this); this.draw(); };
  A.seek = function (step) { step = Math.max(0, step | 0); if (step < this.f.step) this.reset(); this.slowT = 0; this.hold = 0; while (!this.f.over && this.f.step < step) this.f.tick(); this.eventsSeen = this.f.events.length; this.fx = []; this.emit('seek', this); this.emit('tick', this); this.draw(); };
  A.play = function () { if (!this.f) return; if (this.f.over) this.reset(); this.playing = true; this.kick(); this.emit('play', this); };
  A.pause = function () { this.playing = false; this.emit('pause', this); };
  A.kick = function () { if (!this.rafId) { this.last = performance.now(); this.rafId = requestAnimationFrame(this.raf); } };
  A.raf = function (now) {
    this.rafId = 0; const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.playing && this.visible && document.visibilityState !== 'hidden') {
      if (this.hold > 0) { this.hold -= dt; this.draw(); this.rafId = requestAnimationFrame(this.raf); return; }
      if (this.slowT > 0) this.slowT -= dt;
      this.acc += dt * this.speed * (this.slowT > 0 ? 0.22 : 1) * S.HZ; let n = 0;
      while (this.acc >= 1 && !this.f.over && n < 600) { this.f.tick(); this.acc -= 1; n++; }
      if (this.acc > 4) this.acc = 0;
      this.consume(); this.stepFx(dt); this.draw(); this.emit('tick', this);
      if (this.f.over && !this.done) { this.done = true; this.emit('end', this); if (this.o.loop) setTimeout(() => this.emit('loop', this), 3200); }
      if (this.f.over && this.fx.length === 0 && !this.o.loop) { this.playing = false; this.emit('pause', this); }
    }
    if (this.playing && this.visible) this.rafId = requestAnimationFrame(this.raf);
  };
  A.consume = function () {
    const ev = this.f.events; for (; this.eventsSeen < ev.length; this.eventsSeen++) {
      const e = ev[this.eventsSeen], t = e.t >= 0 ? this.f.b[e.t] : null, a = e.a >= 0 ? this.f.b[e.a] : null;
      if (e.k === 'hit' && t && a) { const nx = t.x - a.x, ny = t.y - a.y, l = Math.hypot(nx, ny) || 1, px = a.x + nx / l * a.st.r, py = a.y + ny / l * a.st.r; const big = e.d > 7 || e.x;
        for (let i = 0; i < (big ? 9 : 4); i++) { const ang = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.2, sp = 160 + Math.random() * (big ? 420 : 200); this.fx.push({ k: 'spark', x: px, y: py, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.25 + Math.random() * 0.25, t: 0 }); }
        if (big) { this.shake = Math.min(14, this.shake + e.d * 0.9); this.fx.push({ k: 'ring', x: px, y: py, life: 0.35, t: 0, r: 8 + e.d * 2 }); } }
      if (e.k === 'flip' && t) this.fx.push({ k: 'text', x: t.x, y: t.y - t.st.r - 18, s: 'FLIP', life: 0.9, t: 0 });
      if ((e.k === 'ko' || e.k === 'pit' || e.k === 'count') && t) { this.shake = 12; for (let i = 0; i < 14; i++) { const ang = Math.random() * 6.283, sp = 60 + Math.random() * 260; this.fx.push({ k: 'bit', x: t.x, y: t.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.7 + Math.random() * 0.6, t: 0, a: Math.random() * 6, va: (Math.random() - 0.5) * 18 }); }
        this.fx.push({ k: 'stamp', x: t.x, y: t.y, s: e.k === 'ko' ? 'KO' : e.k === 'pit' ? 'PIT' : 'OUT', life: 1.4, t: 0 }); if (this.o.killcam && !this.f.over) { this.slowT = 1.1; this.kc = { x: t.x, y: t.y }; } this.emit('out', { e, bot: t, by: a }); }
      if (e.k === 'righted' && t) this.fx.push({ k: 'text', x: t.x, y: t.y - t.st.r - 18, s: 'BACK UP', life: 0.9, t: 0 });
      if (e.k === 'win' || e.k === 'judges') this.emit('winner', { e, bot: this.f.b[e.a] });
    }
  };
  A.stepFx = function (dt) { this.shake *= Math.pow(0.04, dt); for (const p of this.fx) { p.t += dt; if (p.vx != null) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; } if (p.va) p.a += p.va * dt; } this.fx = this.fx.filter(p => p.t < p.life); };
  A.view = function () { // world -> screen: fit the 1000 box, or follow the bots still standing
    const W = this.cv.width, H = this.cv.height, pad = 26 * this.dpr, base = Math.min((W - pad * 2) / 1000, (H - pad * 2) / 1000);
    let tx = 500, ty = 500, tz = 1;
    if (this.slowT > 0 && this.kc) { tx = this.kc.x; ty = this.kc.y; tz = 1.9; }
    else if (this.o.follow && this.f) { const al = this.f.b.filter(b => b.alive); if (al.length) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; al.forEach(b => { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y); });
      tx = (x0 + x1) / 2; ty = (y0 + y1) / 2; tz = Math.min(2.4, Math.max(1, 1000 / (Math.max(x1 - x0, y1 - y0) + 320))); } }
    const k = this.slowT > 0 ? 0.12 : 0.06; this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; this.cam.z += (tz - this.cam.z) * k;
    const z = base * this.cam.z; let ox = W / 2 - this.cam.x * z, oy = H / 2 - this.cam.y * z;
    if (this.cam.z <= 1.02 && !(this.slowT > 0)) { ox = (W - 1000 * z) / 2; oy = (H - 1000 * z) / 2; }
    return { z, ox, oy };
  };
  A.draw = function () {
    const c = this.ctx, W = this.cv.width, H = this.cv.height, f = this.f; if (!f) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
    const v = this.view(), sh = this.shake > 0.3 ? this.shake * this.dpr : 0;
    c.setTransform(v.z, 0, 0, v.z, v.ox + (sh ? (Math.random() - 0.5) * sh : 0), v.oy + (sh ? (Math.random() - 0.5) * sh : 0));
    const px = 1 / v.z; // one screen pixel in world units
    // floor
    c.fillStyle = FLOOR; c.fillRect(0, 0, 1000, 1000);
    c.lineWidth = px; for (let i = 0; i <= 1000; i += 25) { c.strokeStyle = i % 125 === 0 ? 'rgba(20,20,20,.12)' : 'rgba(20,20,20,.05)'; c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 1000); c.moveTo(0, i); c.lineTo(1000, i); c.stroke(); }
    // the live floor closing in
    if (f.ring > 0) { const s = f.safe; c.save(); c.beginPath(); c.rect(0, 0, 1000, 1000); c.rect(500 - s, 500 - s, 2 * s, 2 * s); c.clip('evenodd'); c.fillStyle = 'rgba(255,74,38,.10)'; c.fillRect(0, 0, 1000, 1000);
      c.strokeStyle = 'rgba(255,74,38,.38)'; c.lineWidth = 3; for (let i = -1000; i < 1000; i += 26) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 1000, 1000); c.stroke(); } c.restore();
      c.strokeStyle = RED; c.lineWidth = 2.4; c.setLineDash([12, 8]); c.strokeRect(500 - s, 500 - s, 2 * s, 2 * s); c.setLineDash([]); }
    // the pit
    const ph = S.PIT_HALF, po = f.pitOpen; c.strokeStyle = INK; c.lineWidth = 2; c.strokeRect(500 - ph, 500 - ph, ph * 2, ph * 2);
    if (po > 0) { c.fillStyle = '#1b1a18'; c.fillRect(500 - ph * po, 500 - ph, ph * 2 * po, ph * 2); c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1.2; for (let i = 0; i < 6; i++) { c.strokeRect(500 - ph * po + i * 6, 500 - ph + i * 6, Math.max(0, ph * 2 * po - i * 12), ph * 2 - i * 12); } }
    const dw = ph * (1 - po); c.fillStyle = PAPER; c.strokeStyle = INK; c.lineWidth = 2; // two doors retract into the sides
    if (dw > 0.5) { c.fillRect(500 - ph, 500 - ph, dw, ph * 2); c.strokeRect(500 - ph, 500 - ph, dw, ph * 2); c.fillRect(500 + ph - dw, 500 - ph, dw, ph * 2); c.strokeRect(500 + ph - dw, 500 - ph, dw, ph * 2); }
    if (po === 0) { c.strokeStyle = 'rgba(20,20,20,.35)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(500, 500 - ph); c.lineTo(500, 500 + ph); c.stroke(); c.font = '600 13px Mono, monospace'; c.fillStyle = 'rgba(20,20,20,.45)'; c.textAlign = 'center'; c.fillText('PIT · ' + fmt(S.PIT_AT), 500, 500 + 4); }
    // walls with a hazard band
    c.save(); c.beginPath(); c.rect(-30, -30, 1060, 1060); c.rect(0, 0, 1000, 1000); c.clip('evenodd'); c.fillStyle = INK; c.fillRect(-30, -30, 1060, 1060); c.strokeStyle = '#F2C230'; c.lineWidth = 9; for (let i = -1100; i < 1100; i += 34) { c.beginPath(); c.moveTo(i, -30); c.lineTo(i + 1060, 1030); c.stroke(); } c.restore();
    c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(0, 0, 1000, 1000);
    // kill saws
    const spin = f.t * 9; S.SAWS.forEach(s => { c.save(); c.translate(s.x, s.y); c.rotate(spin); c.beginPath(); for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2, r = i % 2 ? S.SAW_R + 9 : S.SAW_R + 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fillStyle = '#d9d4c7'; c.fill(); c.lineWidth = 2.2; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(0, 0, 6, 0, 6.283); c.fillStyle = INK; c.fill(); c.restore(); });
    // bots: shadows of the dead first, then the living
    const order = f.b.slice().sort((p, q) => (p.alive - q.alive) || (p.air - q.air));
    for (const b of order) {
      const m = this.meta.get(b.id) || {}; if (!b.alive && b.out && b.out.cause === 'PIT') { const age = f.t - b.out.t; if (age < 1.2) { c.save(); c.globalAlpha = Math.max(0, 1 - age / 1.2); c.translate(b.x, b.y); c.scale(1 - age * 0.7, 1 - age * 0.7); c.translate(-b.x, -b.y); BOT.top(c, this.botView(b, m), { ink: INK, paper: PAPER }); c.restore(); } continue; }
      BOT.top(c, this.botView(b, m), { ink: INK, paper: PAPER });
    }
    // labels, HP, counts
    if (this.o.labels) { c.textAlign = 'center'; for (const b of f.b) { if (!b.alive) continue; const m = this.meta.get(b.id) || {}, r = b.st.r, y = b.y - r - 12 - (b.air > 0 ? 10 : 0), w = Math.max(34, r * 2.2), hp = Math.max(0, b.hp / b.st.hpMax);
      c.fillStyle = 'rgba(20,20,20,.18)'; c.fillRect(b.x - w / 2, y, w, 4.5); c.fillStyle = hp > 0.5 ? INK : hp > 0.25 ? '#B5541C' : RED; c.fillRect(b.x - w / 2, y, w * hp, 4.5);
      c.font = `600 ${Math.max(11, 13 * px * this.dpr)}px Mono, monospace`; c.fillStyle = INK; c.fillText(m.label || '', b.x, y - 5);
      if (!b.up && !b.st.invertible && b.air <= 0) { c.fillStyle = RED; c.font = `700 ${Math.max(12, 15 * px * this.dpr)}px Mono, monospace`; c.fillText('COUNT ' + Math.min(10, Math.ceil(b.count)), b.x, b.y + r + 22); } } }
    // effects
    for (const p of this.fx) { const k = 1 - p.t / p.life;
      if (p.k === 'spark') { c.strokeStyle = `rgba(255,74,38,${k})`; c.lineWidth = 2.2; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); c.stroke(); }
      else if (p.k === 'ring') { c.strokeStyle = `rgba(20,20,20,${k * 0.8})`; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, p.r + (1 - k) * 40, 0, 6.283); c.stroke(); }
      else if (p.k === 'bit') { c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = `rgba(20,20,20,${k})`; c.fillRect(-4, -2, 8, 4); c.restore(); }
      else if (p.k === 'text') { c.font = '700 16px Mono, monospace'; c.fillStyle = `rgba(255,74,38,${k})`; c.textAlign = 'center'; c.fillText(p.s, p.x, p.y - (1 - k) * 18); }
      else if (p.k === 'stamp') { const s = 1 + Math.max(0, 0.35 - p.t) * 3; c.save(); c.translate(p.x, p.y); c.rotate(-0.18); c.scale(s, s); c.globalAlpha = Math.min(1, k * 2); c.strokeStyle = RED; c.lineWidth = 4; c.strokeRect(-34, -17, 68, 34); c.font = '800 24px Mono, monospace'; c.fillStyle = RED; c.textAlign = 'center'; c.fillText(p.s, 0, 9); c.restore(); } }
    c.setTransform(1, 0, 0, 1, 0, 0);
  };
  A.botView = function (b, m) { return { x: b.x, y: b.y, hx: b.hx, hy: b.hy, r: b.st.r, c: b.sp.c, w: b.sp.w, color: m.color, up: b.up, air: b.air, airMax: b.airMax, flash: b.flash, alive: b.alive, spin: b.spin, swing: b.swing, charge: b.charge, walk: b.x * 0.05 + b.y * 0.05 }; };
  A.time = function () { return this.f ? this.f.t : 0; };
  A.standing = function () { return this.f ? this.f.b.filter(b => b.alive).length : 0; };
  A.label = function (id) { const m = this.meta.get(String(id)); return m ? m.label : String(id).slice(0, 6); };
  root.BZArena = Arena; root.BZArena.fmt = fmt;
})(typeof self !== 'undefined' ? self : this);
