// BATTLZ arena engine, v1.
// Deterministic: the same seed and the same roster give the same fight on every machine, server or browser.
// It uses only + - * / and Math.sqrt (correctly rounded everywhere). No Math.sin, cos, atan2, pow, exp or random:
// those can differ in the last bit between engines, and one bit is enough to change a winner.
// Fixed 60 Hz steps, a seeded sfc32 generator, a 1000 x 1000 box, three minutes, last one standing.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BZSIM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = 1, HZ = 60, DT = 1 / HZ, ARENA = 1000, C = ARENA / 2;
  const FIGHT_S = 180, PIT_AT = 45, PIT_OPEN_S = 1.5, PIT_HALF = 72, RING_AT = 120, RING_END = 168, RING_MIN = 190, COUNT_S = 10;
  const PI = 3.141592653589793, HALF_PI = PI / 2;

  // ------------------------------------------------------------ deterministic math
  function wrap(x) { while (x > PI) x -= 2 * PI; while (x < -PI) x += 2 * PI; return x; }
  function dsin(x) { x = wrap(x); if (x > HALF_PI) x = PI - x; else if (x < -HALF_PI) x = -PI - x;
    const q = x * x; return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156)))))); }
  function dcos(x) { return dsin(x + HALF_PI); }
  function datan(z) { // |z| <= 1, halve the angle twice, then a short series
    let k = 1; for (let i = 0; i < 2; i++) { z = z / (1 + Math.sqrt(1 + z * z)); k *= 2; }
    const q = z * z; let s = 0, p = z; for (let n = 1; n <= 15; n += 2) { s += ((n >> 1) & 1 ? -p : p) / n; p *= q; } return s * k; }
  function datan2(y, x) {
    if (x === 0 && y === 0) return 0; const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
    let a = ax >= ay ? datan(ay / ax) : HALF_PI - datan(ax / ay); if (x < 0) a = PI - a; return y < 0 ? -a : a; }
  const hyp = (x, y) => Math.sqrt(x * x + y * y);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ------------------------------------------------------------ seeded randomness
  function cyrb128(str) { let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let i = 0, k; i < str.length; i++) { k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179); }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1; return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0]; }
  function sfc32(a, b, c, d) { return function () { a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0;
    t = (t + d) | 0; c = (c + t) | 0; return (t >>> 0) / 4294967296; }; }
  function rng(seed) { const s = cyrb128('battlz:v' + VERSION + ':' + seed); const r = sfc32(s[0], s[1], s[2], s[3]); for (let i = 0; i < 12; i++) r(); return r; }

  // ------------------------------------------------------------ the parts list
  // Drive trains. size/mass/hp are multipliers on the weight class; armor is the share of damage the shell stops.
  const CHASSIS = [
    { id: '2wd', name: '2WD', full: 'Two-wheel drive', speed: 1.08, accel: 1.05, turn: 1.18, grip: 0.95, mass: 1.0, hp: 1.0, armor: 0.04, stable: 0.0, size: 1.0,
      note: 'Light and quick to turn. The classic beetleweight layout: two drive wheels, the weapon up front.' },
    { id: '4wd', name: '4WD', full: 'Four-wheel drive', speed: 1.0, accel: 1.12, turn: 0.98, grip: 1.18, mass: 1.08, hp: 1.06, armor: 0.07, stable: 0.12, size: 1.04,
      note: 'More traction, more push. Harder to spin around when it gets hit.' },
    { id: 'tracks', name: 'TRACKS', full: 'Tank tracks', speed: 0.86, accel: 0.92, turn: 0.86, grip: 1.42, mass: 1.16, hp: 1.14, armor: 0.12, stable: 0.24, size: 1.06,
      note: 'Slow, heavy and stubborn. Tracks grip the floor, so pushing it around takes real power.' },
    { id: 'shuffler', name: 'SHUFFLER', full: 'Walker (shuffler)', speed: 0.76, accel: 0.8, turn: 0.95, grip: 1.3, mass: 1.2, hp: 1.17, armor: 0.12, stable: 0.42, size: 1.08,
      note: 'Walks on cam-driven legs instead of wheels. The slowest drive, and the hardest to flip.' },
  ];
  // Weapons. dmg at full charge; spin = seconds to full speed; arc = cosine of the half-angle it hits in; reach = gap it fires across.
  const WEAPONS = [
    { id: 'vert', name: 'VERT', full: 'Vertical spinner', kind: 'spinner', dmg: 5.4, spin: 2.0, drain: 0.62, arc: 0.72, knock: 250, lift: 0.34, recoil: 0.42,
      note: 'A disc spinning upright at the front. Big hits that throw the other bot into the air, and a kick back on itself.' },
    { id: 'horz', name: 'HORZ', full: 'Horizontal spinner', kind: 'spinner', dmg: 5.2, spin: 2.9, drain: 0.7, arc: 0.36, knock: 380, lift: 0.05, recoil: 0.7,
      note: 'A bar or blade spinning flat. The widest hit zone and the hardest hits, but it takes the longest to spin up.' },
    { id: 'drum', name: 'DRUM', full: 'Drum spinner', kind: 'spinner', dmg: 3.9, spin: 1.2, drain: 0.45, arc: 0.62, knock: 190, lift: 0.24, recoil: 0.3, invertible: true,
      note: 'A short heavy cylinder. Spins up fast, hits often, and works the same way up or upside down.' },
    { id: 'flip', name: 'FLIPPER', full: 'Flipper', kind: 'flip', dmg: 1.6, cool: 2.1, reach: 12, arc: 0.66, knock: 300, lift: 1.0, selfRight: true,
      note: 'A pneumatic plate that launches the other bot. Little damage, but a bot left on its back gets counted out. Flips itself back over.' },
    { id: 'hammer', name: 'HAMMER', full: 'Hammer / axe', kind: 'hammer', dmg: 5.0, cool: 1.45, reach: 22, arc: 0.6, knock: 50, lift: 0, pierce: 0.5,
      note: 'An overhead arm that strikes the top armor, where most bots are thinnest. Stuns for a moment.' },
    { id: 'wedge', name: 'WEDGE', full: 'Wedge / pusher', kind: 'wedge', dmg: 1.3, arc: 0.6, knock: 70, lift: 0.08, push: 1.55, invertible: true,
      note: 'No moving weapon. It gets under the other bot, takes its grip away and drives it into the saws, the floor or the pit.' },
  ];
  // Weight classes. The sim class comes from the SOL in the coin's curve at the weigh-in; real is the real-world limit.
  const CLASSES = [
    { id: 'fairy', name: 'FAIRYWEIGHT', real: '150 g', min: 0, r: 16, mass: 1.0, hp: 100, power: 0.9, quick: 1.12 },
    { id: 'ant', name: 'ANTWEIGHT', real: '1 lb · 454 g', min: 1, r: 18, mass: 1.25, hp: 112, power: 0.95, quick: 1.08 },
    { id: 'beetle', name: 'BEETLEWEIGHT', real: '3 lb · 1.36 kg', min: 5, r: 20, mass: 1.55, hp: 124, power: 1.0, quick: 1.04 },
    { id: 'hobby', name: 'HOBBYWEIGHT', real: '12 lb · 5.44 kg', min: 20, r: 22, mass: 1.9, hp: 138, power: 1.05, quick: 1.0 },
    { id: 'feather', name: 'FEATHERWEIGHT', real: '30 lb · 13.6 kg', min: 45, r: 24, mass: 2.3, hp: 152, power: 1.1, quick: 0.97 },
    { id: 'heavy', name: 'HEAVYWEIGHT', real: '250 lb · 113 kg', min: 85, r: 27, mass: 2.8, hp: 182, power: 1.2, quick: 0.94 },
  ];
  // The six parts a creator can post receipts for. Each one counts once.
  const PARTS = [
    { n: 1, key: 'wheels', name: 'WHEELS', what: 'Drive motors, wheels, speed controllers', effect: '+10% speed and push' },
    { n: 2, key: 'battery', name: 'BATTERY', what: 'LiPo pack, power switch, wiring', effect: '+25% weapon recharge' },
    { n: 3, key: 'armor', name: 'ARMOR', what: 'Plates: UHMW, titanium, hardened steel', effect: '+15% HP and 8% of every hit stopped' },
    { n: 4, key: 'weapon', name: 'WEAPON', what: 'Weapon motor, blade or drum, belt, bearings', effect: '+15% weapon damage' },
    { n: 5, key: 'brain', name: 'BRAIN', what: 'Radio receiver, gyro, flight controller', effect: 'Leads its target and dodges charged spinners' },
    { n: 6, key: 'srimech', name: 'SRIMECH', what: 'Self-righting mechanism', effect: 'Gets back up when it lands on its back' },
  ];
  // SOL in the curve (or graduated) -> class index
  function classFor(sol, graduated) { if (graduated) return 5; let k = 0; for (let i = 0; i < 5; i++) if (sol >= CLASSES[i].min) k = i; return k; }

  function stats(sp) {
    const Ch = CHASSIS[sp.c | 0] || CHASSIS[0], W = WEAPONS[sp.w | 0] || WEAPONS[0], K = CLASSES[sp.k | 0] || CLASSES[0];
    const P = Array.isArray(sp.parts) ? sp.parts : [], has = n => P.indexOf(n) >= 0;
    return {
      r: K.r * Ch.size, mass: K.mass * Ch.mass * (W.kind === 'wedge' ? 1.12 : 1),
      hpMax: K.hp * Ch.hp * (has(3) ? 1.15 : 1),
      armor: Ch.armor + (has(3) ? 0.08 : 0) + (W.kind === 'wedge' ? 0.2 : 0),
      speed: 158 * Ch.speed * K.quick * (has(1) ? 1.1 : 1),
      accel: 560 * Ch.accel * (has(1) ? 1.1 : 1),
      turn: 3.5 * Ch.turn * K.quick,
      grip: Ch.grip * (has(1) ? 1.06 : 1),
      power: K.power * (has(4) ? 1.15 : 1),
      recharge: has(2) ? 1.25 : 1,
      brain: has(5) ? 1 : 0,
      selfRight: !!W.selfRight || has(6),
      invertible: !!W.invertible,
      stable: Ch.stable,
    };
  }

  // four kill saws in the walls, turned a quarter each so every corner of the box is the same
  const SAWS = [{ x: 260, y: 0 }, { x: ARENA, y: 260 }, { x: ARENA - 260, y: ARENA }, { x: 0, y: ARENA - 260 }];
  const SAW_R = 24;

  // ------------------------------------------------------------ one fight
  function Fight(opt) {
    opt = opt || {}; this.seed = String(opt.seed == null ? 'practice' : opt.seed); this.r = rng(this.seed);
    this.maxT = opt.seconds || FIGHT_S; this.rec = !!opt.events; this.events = []; this.step = 0; this.t = 0; this.over = false;
    this.winner = -1; this.order = []; this.judged = false; this.pitOpen = 0; this.ring = 0; this.safe = C;
    const list = (opt.bots || []).slice().sort((p, q) => String(p.id) < String(q.id) ? -1 : String(p.id) > String(q.id) ? 1 : 0).slice(0, 24); // input order never matters
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.r() * (i + 1)); const t = list[i]; list[i] = list[j]; list[j] = t; }
    const n = list.length, R = ARENA * 0.37, a0 = this.r() * 2 * PI;
    this.b = list.map((sp, i) => {
      const st = stats(sp), a = a0 + i * 2 * PI / Math.max(1, n), x = C + R * dcos(a), y = C + R * dsin(a);
      const dx = C - x, dy = C - y, L = hyp(dx, dy) || 1;
      return { i, id: String(sp.id), sp, st, x, y, vx: 0, vy: 0, hx: dx / L, hy: dy / L, hp: st.hpMax, alive: true, up: true,
        charge: 0, cd: this.r() * 0.6, hitCd: 0, air: 0, airMax: 0, stun: 0, lift: 0, count: 0, target: -1, think: (i % 15) + 1,
        thr: 0, str: 0, rev: 0, stuck: 0, flipRoll: 0, spin: 0, swing: 0, flash: 0,
        dmgDealt: 0, dmgTaken: 0, aggr: 0, ctrl: 0, hits: 0, kos: 0, lastBy: -1, lastAt: -99, out: null };
    });
    this.alive = this.b.length;
    if (this.alive < 2) this.finish();
  }
  const F = Fight.prototype;
  F.ev = function (k, a, t, d, x) { if (this.rec) this.events.push({ s: this.step, k, a, t, d: d || 0, x: x || 0 }); };

  F.damage = function (t, a, d, why) {
    if (!t.alive || d <= 0) return; t.hp -= d; t.dmgTaken += d; t.flash = 1;
    if (a) { a.dmgDealt += d; t.lastBy = a.i; t.lastAt = this.t; }
    if (t.hp <= 0) this.eliminate(t, 'KO', why);
  };
  F.eliminate = function (t, cause, why) {
    if (!t.alive) return; t.alive = false; t.hp = Math.max(0, t.hp); this.alive--;
    const by = t.lastBy >= 0 && this.t - t.lastAt < 6 ? t.lastBy : -1; if (by >= 0) this.b[by].kos++;
    t.out = { cause, t: this.t, s: this.step, by, why: why || '' }; this.order.push(t.i); this.ev(cause.toLowerCase(), by, t.i);
  };

  F.hazardNear = function (p) { // the closest thing that hurts: the open pit, a saw, or the wall behind
    let best = null, bd = 1e9;
    if (this.pitOpen >= 1) { const d = hyp(p.x - C, p.y - C); if (d < bd) { bd = d; best = { x: C, y: C }; } }
    for (const s of SAWS) { const d = hyp(p.x - s.x, p.y - s.y); if (d < bd) { bd = d; best = s; } }
    return bd < 420 ? best : null;
  };

  F.brain = function (me) {
    const W = WEAPONS[me.sp.w | 0], st = me.st, b = this.b;
    me.thr = 0; me.str = 0;
    if (me.air > 0 || me.stun > 0) return;
    if (!me.up && !st.invertible) return; // on its back: waits for the srimech or the count
    if (--me.think <= 0 || me.target < 0 || !b[me.target].alive) {
      me.think = 15; let best = -1, bs = 1e9;
      for (const o of b) {
        if (o === me || !o.alive) continue;
        let s = hyp(o.x - me.x, o.y - me.y) / 380 + (o.hp / o.st.hpMax) * (0.35 + 0.35 * st.brain) + this.r() * 0.4;
        if (o.i === me.lastBy && this.t - me.lastAt < 4) s -= 0.3;
        if (!o.up && !o.st.invertible) s += 0.5;
        if (s < bs) { bs = s; best = o.i; }
      }
      me.target = best;
    }
    const T = me.target >= 0 ? b[me.target] : null; if (!T) return;
    const lead = 0.22 + 0.3 * st.brain;
    let gx = T.x + T.vx * lead, gy = T.y + T.vy * lead;
    let dx = gx - me.x, dy = gy - me.y, d = hyp(dx, dy) || 1;
    if (W.kind === 'spinner' && me.charge < 0.5 && d > st.r + T.st.r + 20) { // circle while the weapon spins up
      const tx = -dy / d, ty = dx / d, k = (d - 210) / 210; gx = me.x + tx * 140 + dx / d * 140 * k; gy = me.y + ty * 140 + dy / d * 140 * k;
    } else if (W.kind === 'wedge') { // line the target up between me and a hazard, then drive through it
      const hz = this.hazardNear(T);
      if (hz) { const ux = T.x - hz.x, uy = T.y - hz.y, ul = hyp(ux, uy) || 1; const ax = T.x + ux / ul * (st.r + T.st.r + 18), ay = T.y + uy / ul * (st.r + T.st.r + 18);
        const behind = (me.x - T.x) * ux + (me.y - T.y) * uy > 0; if (!behind && d > st.r + T.st.r + 8) { gx = ax; gy = ay; } }
    }
    let vx = gx - me.x, vy = gy - me.y; const vl = hyp(vx, vy) || 1; vx = vx / vl * 220; vy = vy / vl * 220;
    // stay off the hazards
    if (this.pitOpen > 0) { const ex = me.x - C, ey = me.y - C, m = Math.max(ex < 0 ? -ex : ex, ey < 0 ? -ey : ey), lim = PIT_HALF + st.r + 46;
      if (m < lim) { const el = hyp(ex, ey) || 1, w = (lim - m) / 46; vx += ex / el * 330 * w; vy += ey / el * 330 * w; } }
    for (const s of SAWS) { const ex = me.x - s.x, ey = me.y - s.y, el = hyp(ex, ey) || 1; if (el < 110) { vx += ex / el * (110 - el) * 3; vy += ey / el * (110 - el) * 3; } }
    if (this.ring > 0) { const m = Math.max(Math.abs(me.x - C), Math.abs(me.y - C)); if (m > this.safe - st.r - 30) { vx += (C - me.x) * 1.1; vy += (C - me.y) * 1.1; } }
    if (st.brain) for (const o of b) { // a smart bot steps aside from a charged spinner coming straight at it
      if (o === me || !o.alive || WEAPONS[o.sp.w | 0].kind !== 'spinner' || o.charge < 0.7) continue;
      const ox = me.x - o.x, oy = me.y - o.y, ol = hyp(ox, oy) || 1; if (ol > 150) continue;
      if (o.hx * ox / ol + o.hy * oy / ol > 0.85 && W.kind !== 'spinner') { vx += -oy / ol * 260; vy += ox / ol * 260; }
    }
    const L = hyp(vx, vy) || 1, ux = vx / L, uy = vy / L;
    const cr = me.hx * uy - me.hy * ux, dt = me.hx * ux + me.hy * uy;
    me.str = datan2(cr, dt); me.thr = dt > 0.35 ? 1 : dt > -0.2 ? 0.5 : 0.15;
    if (d < 300 && dt > 0.5) me.aggr += DT;
    if (me.rev > 0) { me.rev--; me.thr = -0.9; me.str = me.str > 0 ? -0.8 : 0.8; }
  };

  F.hit = function (a, t, dmg, W, nx, ny, k) {
    const armor = t.st.armor * (1 - (W.pierce || 0)), roll = 0.85 + this.r() * 0.3, crit = this.r() < 0.06 ? 1.5 : 1;
    const d = dmg * roll * crit * (1 - armor), ratio = clamp(a.st.mass / t.st.mass, 0.45, 2.2);
    const kb = W.knock * k * (0.8 + this.r() * 0.4) * ratio;
    t.vx += nx * kb; t.vy += ny * kb; a.hits++;
    this.ev('hit', a.i, t.i, d, crit > 1 ? 1 : 0);
    if (W.lift > 0 && t.air <= 0 && t.alive) {
      const p = W.lift * k * (1 - t.st.stable) * clamp(ratio, 0.5, 1.5);
      if (this.r() < p) { t.air = t.airMax = 0.42 + this.r() * 0.55 * k; t.flipRoll = this.r(); t.flipP = W.kind === 'flip' ? 0.55 : 0.36; t.vx += nx * kb * 0.5; t.vy += ny * kb * 0.5; this.ev('flip', a.i, t.i); }
    }
    if (W.kind === 'hammer') t.stun = Math.max(t.stun, 0.22);
    this.damage(t, a, d, W.id);
  };

  F.contact = function (a, t, nx, ny) { // a touches t; n points from a to t
    const W = WEAPONS[a.sp.w | 0];
    if (!a.alive || !t.alive || a.stun > 0 || (!a.up && !a.st.invertible)) return;
    if (a.hx * nx + a.hy * ny < W.arc) return;
    if (W.kind === 'spinner') {
      if (a.charge < 0.25 || a.hitCd > 0) return; const k = a.charge;
      this.hit(a, t, W.dmg * k * a.st.power, W, nx, ny, k);
      const rec = W.knock * W.recoil * k * clamp(t.st.mass / a.st.mass, 0.4, 1.8); a.vx -= nx * rec; a.vy -= ny * rec;
      a.charge = k * (1 - W.drain); a.hitCd = 0.2;
    } else if (W.kind === 'wedge') {
      t.lift = 0.3; a.ctrl += DT;
      if (a.hitCd <= 0) { this.hit(a, t, W.dmg * a.st.power, W, nx, ny, 1); a.hitCd = 0.55; }
      const push = W.push * 60 * a.st.power; t.vx += nx * push * DT * 10; t.vy += ny * push * DT * 10;
    }
  };

  F.land = function (me) {
    if (me.flipRoll < (me.flipP || 0.4)) me.up = !me.up; // a half turn lands it on its back (or back up)
    me.count = 0; const by = me.lastBy >= 0 && this.t - me.lastAt < 3 ? this.b[me.lastBy] : null;
    this.damage(me, by, 7 * me.airMax * (1 - me.st.armor), 'slam'); if (!me.alive) return;
    if (this.pitOpen >= 1 && this.inPit(me)) this.eliminate(me, 'PIT');
  };
  F.inPit = function (me) { const m = PIT_HALF - me.st.r * 0.3; return Math.abs(me.x - C) < m && Math.abs(me.y - C) < m; };

  F.tick = function () {
    if (this.over) return;
    const b = this.b, t = this.t;
    this.pitOpen = t < PIT_AT ? 0 : Math.min(1, (t - PIT_AT) / PIT_OPEN_S);
    this.ring = t < RING_AT ? 0 : Math.min(1, (t - RING_AT) / (RING_END - RING_AT));
    this.safe = C - this.ring * (C - RING_MIN);
    for (const me of b) if (me.alive) this.brain(me);
    // weapons: spin up, cool down, fire the ones that work by range
    for (const a of b) {
      if (!a.alive) continue; const W = WEAPONS[a.sp.w | 0];
      if (a.hitCd > 0) a.hitCd -= DT; if (a.stun > 0) a.stun -= DT; if (a.lift > 0) a.lift -= DT; if (a.flash > 0) a.flash -= DT * 4; if (a.swing > 0) a.swing -= DT * 3;
      const able = a.air <= 0 && a.stun <= 0 && (a.up || a.st.invertible);
      if (W.kind === 'spinner') { if (able) a.charge = Math.min(1, a.charge + DT / W.spin * a.st.recharge); else a.charge = Math.max(0, a.charge - DT * 0.5); a.spin += a.charge * 0.8; }
      if (W.cool) { if (a.cd > 0) a.cd -= DT * a.st.recharge; }
      if ((W.kind === 'flip' || W.kind === 'hammer') && able && a.cd <= 0) {
        let T = null, bd = 1e9, tnx = 0, tny = 0;
        for (const o of b) { if (o === a || !o.alive || o.air > 0) continue; const dx = o.x - a.x, dy = o.y - a.y, d = hyp(dx, dy) || 1;
          const gap = d - a.st.r - o.st.r; if (gap > W.reach || a.hx * dx / d + a.hy * dy / d < W.arc) continue; if (gap < bd) { bd = gap; T = o; tnx = dx / d; tny = dy / d; } }
        if (T) { a.cd = W.cool; a.swing = 1; this.hit(a, T, W.dmg * a.st.power, W, tnx, tny, 1); }
      }
    }
    // drive
    for (const me of b) {
      if (!me.alive) continue; const st = me.st, hpF = 0.5 + 0.5 * (me.hp / st.hpMax);
      if (me.air > 0) { me.air -= DT; if (me.air <= 0) { me.air = 0; this.land(me); if (!me.alive) continue; } }
      const mobile = me.air <= 0 && me.stun <= 0 && (me.up || st.invertible);
      if (mobile) {
        const mt = st.turn * DT, a = me.str > mt ? mt : me.str < -mt ? -mt : me.str;
        if (a !== 0) { const ca = dcos(a), sa = dsin(a), nx = me.hx * ca - me.hy * sa, ny = me.hx * sa + me.hy * ca, l = hyp(nx, ny); me.hx = nx / l; me.hy = ny / l; }
        const fwd = me.vx * me.hx + me.vy * me.hy, vmax = st.speed * hpF;
        if ((me.thr > 0 && fwd < vmax) || (me.thr < 0 && fwd > -vmax * 0.6)) { me.vx += me.hx * st.accel * me.thr * hpF * DT; me.vy += me.hy * st.accel * me.thr * hpF * DT; }
      }
      const f = me.vx * me.hx + me.vy * me.hy; let lx = me.vx - f * me.hx, ly = me.vy - f * me.hy, ff = f;
      if (me.air > 0) { const k = 1 - 0.7 * DT; lx *= k; ly *= k; ff *= k; }
      else { const g = st.grip * (me.lift > 0 ? 0.25 : 1); const kl = Math.max(0, 1 - 8 * g * DT), kf = Math.max(0, 1 - (mobile ? 1.3 : 3.2) * DT); lx *= kl; ly *= kl; ff *= kf; }
      me.vx = me.hx * ff + lx; me.vy = me.hy * ff + ly;
      const sp = hyp(me.vx, me.vy); if (sp > 900) { me.vx *= 900 / sp; me.vy *= 900 / sp; }
      me.x += me.vx * DT; me.y += me.vy * DT;
    }
    // bots against bots
    for (let i = 0; i < b.length; i++) { const A = b[i]; if (!A.alive || A.air > 0) continue;
      for (let j = i + 1; j < b.length; j++) { const B = b[j]; if (!B.alive || B.air > 0) continue;
        const dx = B.x - A.x, dy = B.y - A.y, rr = A.st.r + B.st.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, pen = rr - d, ia = 1 / A.st.mass, ib = 1 / B.st.mass, is = ia + ib;
        A.x -= nx * pen * ia / is; A.y -= ny * pen * ia / is; B.x += nx * pen * ib / is; B.y += ny * pen * ib / is;
        const rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
        if (rv < 0) { const jm = -1.25 * rv / is; A.vx -= jm * ia * nx; A.vy -= jm * ia * ny; B.vx += jm * ib * nx; B.vy += jm * ib * ny;
          const ram = -rv - 70; if (ram > 0) { this.damage(B, A, ram * 0.006 * clamp(A.st.mass / B.st.mass, 0.4, 2.2), 'ram'); this.damage(A, B, ram * 0.006 * clamp(B.st.mass / A.st.mass, 0.4, 2.2), 'ram'); } }
        this.contact(A, B, nx, ny); this.contact(B, A, -nx, -ny);
      } }
    // the box: walls, saws, the pit, the live floor, the count
    for (const me of b) {
      if (!me.alive) continue; const r = me.st.r; let hitWall = 0;
      if (me.x < r) { me.x = r; if (me.vx < 0) { hitWall = -me.vx; me.vx = -me.vx * 0.45; } }
      if (me.x > ARENA - r) { me.x = ARENA - r; if (me.vx > 0) { hitWall = me.vx; me.vx = -me.vx * 0.45; } }
      if (me.y < r) { me.y = r; if (me.vy < 0) { hitWall = Math.max(hitWall, -me.vy); me.vy = -me.vy * 0.45; } }
      if (me.y > ARENA - r) { me.y = ARENA - r; if (me.vy > 0) { hitWall = Math.max(hitWall, me.vy); me.vy = -me.vy * 0.45; } }
      if (hitWall > 260) this.damage(me, me.lastBy >= 0 && t - me.lastAt < 3 ? b[me.lastBy] : null, (hitWall - 260) * 0.012, 'wall');
      if (hitWall > 0 && me.thr > 0 && hyp(me.vx, me.vy) < 30) { if (++me.stuck > 40) { me.rev = 28; me.stuck = 0; } } else if (me.stuck > 0) me.stuck--;
      for (const s of SAWS) { const dx = me.x - s.x, dy = me.y - s.y, d = hyp(dx, dy) || 1;
        if (d < SAW_R + r) { if (this.step % 6 === 0) this.ev('saw', -1, me.i); me.vx += dx / d * 520 * DT * 6; me.vy += dy / d * 520 * DT * 6; this.damage(me, t - me.lastAt < 3 && me.lastBy >= 0 ? b[me.lastBy] : null, 22 * DT, 'saw'); } }
      if (!me.alive) continue;
      if (this.pitOpen >= 1 && me.air <= 0 && this.inPit(me)) { this.eliminate(me, 'PIT'); continue; }
      if (this.ring > 0 && Math.max(Math.abs(me.x - C), Math.abs(me.y - C)) > this.safe) this.damage(me, null, 13 * DT, 'floor');
      if (!me.alive) continue;
      if (!me.up && !me.st.invertible && me.air <= 0) {
        me.count += DT;
        if ((me.st.selfRight && me.count > (WEAPONS[me.sp.w | 0].kind === 'flip' ? 0.7 : 1.3)) || (!me.st.selfRight && me.count > 1 && this.r() < 0.06 * DT)) { me.up = true; me.count = 0; this.ev('righted', -1, me.i); }
        else if (me.count >= COUNT_S) this.eliminate(me, 'COUNT');
      } else me.count = 0;
    }
    this.step++; this.t = this.step / HZ;
    if (this.alive <= 1 || this.t >= this.maxT) this.finish();
  };

  F.score = function (me) { return me.dmgDealt + me.aggr * 1.6 + me.ctrl * 5 + 40 * Math.max(0, me.hp) / me.st.hpMax - me.dmgTaken * 0.25; };
  F.finish = function () {
    if (this.over) return; this.over = true;
    const alive = this.b.filter(x => x.alive);
    if (alive.length === 1) this.winner = alive[0].i;
    else if (alive.length > 1) { this.judged = true; alive.sort((p, q) => this.score(q) - this.score(p) || p.i - q.i); this.winner = alive[0].i; }
    else if (this.order.length) { const lastS = this.b[this.order[this.order.length - 1]].out.s; const same = this.order.filter(i => this.b[i].out.s === lastS).map(i => this.b[i]);
      same.sort((p, q) => q.dmgDealt - p.dmgDealt || p.i - q.i); this.winner = same[0].i; }
    // placements: winner, then the judged survivors, then the knocked out, last out first
    const place = []; if (this.winner >= 0) place.push(this.winner);
    alive.filter(x => x.i !== this.winner).forEach(x => place.push(x.i));
    for (let k = this.order.length - 1; k >= 0; k--) if (place.indexOf(this.order[k]) < 0) place.push(this.order[k]);
    this.place = place; if (this.winner >= 0) this.ev(this.judged ? 'judges' : 'win', this.winner, -1);
  };
  F.run = function (maxSteps) { const end = maxSteps == null ? Infinity : this.step + maxSteps; while (!this.over && this.step < end) this.tick(); return this; };
  F.hash = function () { // FNV-1a over the result, so a replay can prove it reached the same end
    let h = 2166136261; const mix = v => { v = v | 0; for (let k = 0; k < 4; k++) { h ^= (v >>> (k * 8)) & 255; h = Math.imul(h, 16777619); } };
    mix(this.step); mix(this.winner); this.order.forEach(mix);
    for (const x of this.b) { mix(Math.round(x.x * 64)); mix(Math.round(x.y * 64)); mix(Math.round(Math.max(0, x.hp) * 64)); }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  };
  F.result = function () {
    return { v: VERSION, seed: this.seed, steps: this.step, seconds: Math.round(this.t * 100) / 100, judged: this.judged, hash: this.hash(),
      winner: this.winner >= 0 ? this.b[this.winner].id : null,
      place: (this.place || []).map(i => this.b[i].id),
      bots: this.b.map(x => ({ id: x.id, out: x.out ? { cause: x.out.cause, t: Math.round(x.out.t * 100) / 100, by: x.out.by >= 0 ? this.b[x.out.by].id : null } : null,
        hp: Math.round(Math.max(0, x.hp)), hpMax: Math.round(x.st.hpMax), dealt: Math.round(x.dmgDealt), taken: Math.round(x.dmgTaken), hits: x.hits, kos: x.kos, score: Math.round(this.score(x)) })) };
  };

  // ------------------------------------------------------------ a whole night: heats, then the final
  const HEAT = 16;
  function tournament(seed, roster) {
    const list = roster.slice().sort((p, q) => (q.sol || 0) - (p.sol || 0) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0)).slice(0, 128);
    if (list.length < 2) return { seed, heats: [], final: null, winner: list.length ? list[0].id : null, entrants: list.length };
    const nh = Math.ceil(list.length / HEAT), heats = [];
    if (nh === 1) { const f = new Fight({ seed: seed + ':final', bots: list }).run(); return { seed, heats: [], final: f.result(), winner: f.result().winner, entrants: list.length }; }
    const groups = Array.from({ length: nh }, () => []); list.forEach((x, i) => { const row = Math.floor(i / nh), col = row % 2 ? nh - 1 - (i % nh) : i % nh; groups[col].push(x); });
    const finalists = [];
    groups.forEach((g, h) => { const f = new Fight({ seed: seed + ':heat:' + (h + 1), bots: g }).run(), r = f.result(); heats.push(r); r.place.slice(0, 2).forEach(id => finalists.push(g.find(x => x.id === id))); });
    const fin = new Fight({ seed: seed + ':final', bots: finalists }).run().result();
    return { seed, heats, final: fin, winner: fin.winner, entrants: list.length };
  }

  // practice bots for the house: they fight when there are not enough coins on the card. They are not coins.
  const HOUSE = [
    { id: 'house-01', name: 'HOUSE 01', c: 0, w: 0, k: 2, parts: [1, 4] }, { id: 'house-02', name: 'HOUSE 02', c: 1, w: 2, k: 3, parts: [3] },
    { id: 'house-03', name: 'HOUSE 03', c: 0, w: 3, k: 2, parts: [5] }, { id: 'house-04', name: 'HOUSE 04', c: 2, w: 5, k: 4, parts: [] },
    { id: 'house-05', name: 'HOUSE 05', c: 1, w: 1, k: 3, parts: [2] }, { id: 'house-06', name: 'HOUSE 06', c: 3, w: 4, k: 4, parts: [3, 6] },
    { id: 'house-07', name: 'HOUSE 07', c: 0, w: 2, k: 1, parts: [1] }, { id: 'house-08', name: 'HOUSE 08', c: 2, w: 0, k: 5, parts: [] },
  ];

  return { VERSION, HZ, DT, ARENA, FIGHT_S, PIT_AT, PIT_HALF, RING_AT, RING_END, RING_MIN, COUNT_S, SAWS, SAW_R, HEAT,
    CHASSIS, WEAPONS, CLASSES, PARTS, HOUSE, classFor, stats, Fight, tournament, rng, cyrb128, dsin, dcos, datan2 };
});
