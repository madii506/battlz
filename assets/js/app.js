// BATTLZ site. Data from /api/battlz (read from Solana), fights from the deterministic engine in assets/js/sim.js.
(function () {
  'use strict';
  const S = window.BZSIM, BOT = window.BZBOT, Arena = window.BZArena;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '—';
  const num = (v, d) => v == null || isNaN(v) ? '—' : (+v).toLocaleString('en-US', { maximumFractionDigits: d == null ? 2 : d, minimumFractionDigits: 0 });
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const API = '/api/battlz';
  const api = async (a, q, body) => { const r = await fetch(API + '?a=' + a + (q || ''), body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: a === 'battle' ? 'default' : 'no-store' /* live reads skip the browser cache; the CDN still caches them */ }); const j = await r.json().catch(() => ({ error: 'Bad response' })); if (!r.ok || j.error) throw new Error(j.error || 'Request failed'); return j; };
  let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); };
  const solscan = (k, t) => 'https://solscan.io/' + (t || 'account') + '/' + k;
  const D = { cfg: null, bots: [], solUsd: 0, next: null, fights: [], last: null };

  // ---------------------------------------------------------------- the living background: a drafting grid that drifts, with marks that pop on its crossings
  (function bg() {
    const cv = $('#bg'), c = cv.getContext('2d'); let W = 0, H = 0, d = 1, pat = null, marks = [], last = 0, t0 = performance.now();
    const STEP = 100, DRIFT = 2.2; // px per second, diagonal
    function tile() { const t = document.createElement('canvas'), s = Math.round(STEP * d), lw = Math.max(1, Math.round(d)); t.width = t.height = s; const x = t.getContext('2d');
      x.fillStyle = 'rgba(20,20,20,.045)'; for (let i = 1; i < 5; i++) { const p = Math.round(i * s / 5); x.fillRect(p, 0, lw, s); x.fillRect(0, p, s, lw); }
      x.fillStyle = 'rgba(20,20,20,.1)'; x.fillRect(0, 0, lw, s); x.fillRect(0, 0, s, lw); return c.createPattern(t, 'repeat'); }
    function size() { d = Math.min(2, devicePixelRatio || 1); W = cv.width = Math.round(innerWidth * d); H = cv.height = Math.round(innerHeight * d); pat = tile(); draw(performance.now()); }
    // marks only land on open paper: never behind text, cards or the dark and red bands
    const OPEN = 'html,body,main,.zone,.hero,.zhead,.how-grid,.how-steps,.how-draw,.sticky,.rules-grid,.eng-grid,.reg-grid,.fee-grid,.launch-grid,.grid,.hero-copy,.hero-arena,.fee-pair,.real-grid,.classes,.cat,.blk,.ladder,.ladder ol';
    const open = (x, y) => { if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true; const el = document.elementFromPoint(x, y); return !el || (el.matches(OPEN) && !el.closest('.dark,.hot,.chain,.nav')); };
    function add(off) { // a mark on a major crossing, kept in grid space so it drifts with the grid
      const cols = Math.ceil(innerWidth / STEP) + 1, rows = Math.ceil(innerHeight / STEP) + 1, i = Math.floor(Math.random() * cols), j = Math.floor(Math.random() * rows), k = Math.random();
      const sx = i * STEP + (off % STEP), sy = j * STEP + (off % STEP), kind = k < 0.5 ? 'plus' : k < 0.8 ? 'ring' : 'run', dir = Math.random() < 0.5;
      const pts = [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]]; if (kind === 'run') for (let q = 25; q <= STEP; q += 25) pts.push(dir ? [q, 0] : [0, q]);
      if (sy < 70 || !pts.every(([a, b]) => open(sx + a, sy + b))) return;
      marks.push({ gx: sx - off, gy: sy - off, t: 0, life: 3.4 + Math.random() * 1.6, k: kind, dir }); }
    function draw(now) {
      const s = (now - t0) / 1000, off = RM ? 0 : s * DRIFT, o = (off % STEP) * d; c.clearRect(0, 0, W, H);
      c.save(); c.translate(o, o); c.fillStyle = pat; c.fillRect(-o, -o, W, H); c.restore();
      if (RM) return; const dt = Math.min(0.1, (now - (last || now)) / 1000);
      if (marks.length < 6 && Math.random() < 0.06) add(off);
      c.lineCap = 'round';
      for (const m of marks) { m.t += dt; const x = (m.gx + off) * d, y = (m.gy + off) * d, p = Math.min(1, m.t / 0.6), fade = Math.min(1, m.t / 0.2) * (m.t > m.life - 0.8 ? Math.max(0, (m.life - m.t) / 0.8) : 1);
        c.globalAlpha = 0.6 * fade; c.strokeStyle = '#FF4A26'; c.lineWidth = 1.5 * d;
        const a = 7 * d * (0.6 + 0.4 * p); c.beginPath(); c.moveTo(x - a, y); c.lineTo(x + a, y); c.moveTo(x, y - a); c.lineTo(x, y + a); c.stroke();
        if (m.k === 'ring') { c.lineWidth = d; c.globalAlpha = 0.4 * fade; c.beginPath(); c.arc(x, y, 20 * d, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); c.stroke(); }
        if (m.k === 'run') { const L = STEP * d * Math.min(1, m.t / 1.1); c.lineWidth = d; c.globalAlpha = 0.38 * fade; c.beginPath(); if (m.dir) { c.moveTo(x, y); c.lineTo(x + L, y); c.moveTo(x + L, y - 5 * d); c.lineTo(x + L, y + 5 * d); } else { c.moveTo(x, y); c.lineTo(x, y + L); c.moveTo(x - 5 * d, y + L); c.lineTo(x + 5 * d, y + L); } c.stroke(); } }
      c.globalAlpha = 1; marks = marks.filter(m => m.t < m.life); last = now; }
    size(); addEventListener('resize', size);
    let prev = 0; (function frame(now) { requestAnimationFrame(frame); if (RM || document.hidden || now - prev < 33) return; prev = now; draw(now); })(0);
  })();

  // ---------------------------------------------------------------- nav
  const nav = $('#nav'); $('#burger').onclick = () => nav.classList.toggle('open'); $$('#links a').forEach(a => a.onclick = () => nav.classList.remove('open'));
  // every band in page order, so the highlight only shows on the band you are in (bands without a link light nothing)
  const secs = ['how', 'arena', 'battles', 'forecast', 'bots', 'launch', 'garage', 'classes', 'rules', 'real', 'engine', 'token', 'faq', 'end'].map(id => document.getElementById(id)).filter(Boolean);
  addEventListener('scroll', () => { nav.classList.toggle('sc', scrollY > 10); let on = null; for (const s of secs) if (s.offsetParent !== null && s.getBoundingClientRect().top < innerHeight * 0.4) on = s.id; $$('#links a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + on)); }, { passive: true });

  // reveal on scroll
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('vis'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  const watch = root => $$('.rv:not(.vis)', root).forEach((el, i) => { el.style.transitionDelay = Math.min(i % 6, 5) * 60 + 'ms'; io.observe(el); }); watch(document);

  // hero headline: the words slam in, the last one shakes the line
  setTimeout(() => { const h = $('#h1'); h.classList.add('in'); $$('span', h).forEach((s, i) => s.style.transitionDelay = i * 90 + 'ms'); setTimeout(() => { h.classList.add('shake'); }, 6 * 90 + 520); }, 120);

  // ---------------------------------------------------------------- the round clock
  // ---------------------------------------------------------------- the round clock: a new round every few minutes, counted from the config's epoch
  function roundInfo(off) { const r = D.cfg && D.cfg.rules, per = ((r && r.roundMinutes) || 10) * 60, ep = r && r.epoch != null ? r.epoch : null, now = Date.now() / 1000 - (off || 0);
    const ts = ep != null ? ep + Math.max(0, Math.floor((now - ep) / per) + 1) * per : Math.ceil(now / per) * per; return { ts, n: ep != null ? Math.round((ts - ep) / per) : null, per, ep }; }
  const hm = ts => new Date(ts * 1000).toISOString().slice(11, 16) + ' UTC';
  const roundName = R => (R.n != null ? 'Round #' + R.n.toLocaleString('en-US') + ' · ' : '') + hm(R.ts);
  const cdPrev = []; let settling = 0; function tickBell() {
    const R = roundInfo(), left = Math.max(0, R.ts - Date.now() / 1000), mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    const vals = [mm, ss].map(v => String(v).padStart(2, '0'));
    $$('#heroCd b').forEach((b, i) => { if (cdPrev[i] !== vals[i]) { b.textContent = vals[i]; b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); cdPrev[i] = vals[i]; } });
    $('#heroDate').textContent = roundName(R); $('#ncDate').textContent = roundName(R); $('#ncCd').textContent = vals[0] + ':' + vals[1];
    $('#navCd').textContent = (R.n != null ? 'ROUND #' + R.n + ' · ' : 'NEXT ROUND · ') + vals[0] + ':' + vals[1];
    // a round just settled (its first block is in): pick it up as the latest round
    const P = roundInfo(90); const settled = P.n != null ? P.n - 1 : null;
    if (settled != null && D.cfg && (D.newest == null || D.newest < settled) && Date.now() - settling > 20000) { settling = Date.now(); refreshRound(); }
  }
  async function refreshRound() { try { const [rl, last] = await Promise.all([api('rounds'), api('round', '&n=last')]); D.fights = rl.rounds || []; D.newest = last.n; if (A.older) { if (A.mode === 'last') historyBar(); return; } // a visitor watching an older round keeps it
    D.last = last; if (A.mode === 'last' && !ar.playing) showOfficial(); else if (A.mode === 'last') historyBar(); } catch (e) {} }
  tickBell(); setInterval(tickBell, 1000);

  // ---------------------------------------------------------------- roster helpers
  const specOf = b => ({ id: b.mint || b.id, name: b.name, symbol: b.symbol, c: b.c, w: b.w, k: b.k != null ? b.k : 0, parts: b.slots || b.parts || [], color: BOT.colorOf(b.mint || b.id) });
  const house = () => S.HOUSE.map(h => ({ ...h, symbol: h.name.replace('HOUSE ', 'H'), color: BOT.colorOf(h.id) }));
  const card = () => D.bots.length >= 2 ? D.bots.slice().sort((p, q) => q.inCurve - p.inCurve).slice(0, 16).map(specOf) : house();

  // ---------------------------------------------------------------- hero: a practice fight that never stops
  const hero = new Arena($('#heroCv'), { loop: true, follow: false, labels: innerWidth > 640, killcam: true });
  let heroN = 0; function heroRun() { const seed = 'practice-' + Math.floor(Date.now() / 60000) + '-' + (heroN++), bots = card();
    hero.load({ seed, bots }); $('#heroTag').textContent = D.bots.length >= 2 ? 'PRACTICE · CARD' : 'PRACTICE'; $('#heroWin').classList.remove('on'); hero.speed = 1.6; if (!RM) hero.play(); else hero.seek(2400); }
  hero.on('tick', a => { $('#heroT').textContent = Arena.fmt(a.time()); $('#heroLeft').textContent = a.standing() + ' standing'; });
  hero.on('winner', ({ bot }) => { const w = $('#heroWin'); w.innerHTML = `<small>Last one standing</small><b>${esc(hero.label(bot.id))}</b><span>${Arena.fmt(hero.time())} · ${esc(S.WEAPONS[bot.sp.w].full)}</span>`; w.classList.add('on'); });
  hero.on('loop', heroRun); heroRun();

  // ---------------------------------------------------------------- 01 how: the bot assembles as you scroll
  (function how() {
    const svg = $('#assembly'), INK = '#141414', RED = '#FF4A26', BG = '#FBF9F3', s = `stroke="${INK}" stroke-width="5" fill="${BG}" stroke-linejoin="round"`, ds = `stroke="${INK}" stroke-width="2.5" stroke-dasharray="12 9" fill="none"`;
    const teeth = (cx, cy, r, n, depth) => { let d = ''; const m = n * 2; for (let i = 0; i <= m; i++) { const a = i / m * Math.PI * 2 + 0.3, rr = i % 2 ? r - depth : r, a2 = a + (i % 2 ? 0 : Math.PI / m * 0.55); d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a2)).toFixed(1) + ' ' + (cy + rr * Math.sin(a2)).toFixed(1); } return d + 'Z'; };
    const P = [ // n, name, offset when exploded, markup, callout anchor
      { n: 1, nm: 'WHEELS', off: [0, 150], g: `<circle cx="306" cy="716" r="84" ${s}/><circle cx="306" cy="716" r="28" fill="none" stroke="${INK}" stroke-width="5"/><circle cx="640" cy="716" r="84" ${s}/><circle cx="640" cy="716" r="28" fill="none" stroke="${INK}" stroke-width="5"/><path d="M306 632V800M222 716H390M640 632V800M556 716H724" stroke="${INK}" stroke-width="2.5" stroke-dasharray="10 8"/>`, at: [222, 760], lab: [60, 836] },
      { n: 2, nm: 'BATTERY', off: [-300, 30], g: `<rect x="300" y="596" width="230" height="64" rx="8" ${s}/><path d="M318 612h40M338 600v24M480 612h30" stroke="${INK}" stroke-width="4"/><rect x="530" y="614" width="14" height="28" fill="${INK}"/>`, at: [300, 628], lab: [40, 560] },
      { n: 3, nm: 'ARMOR', off: [0, -170], lab2: 1, g: `<path d="M190 446C190 412 224 396 264 396L596 396C636 396 662 414 680 442L828 676" fill="none" stroke="${INK}" stroke-width="16" stroke-linejoin="round"/><path d="M190 446C190 412 224 396 264 396L596 396C636 396 662 414 680 442L828 676" fill="none" stroke="${BG}" stroke-width="7" stroke-linejoin="round"/>`, at: [560, 396], lab: [560, 300] },
      { n: 4, nm: 'WEAPON', off: [230, -90], g: `<g id="asmDisc"><path d="${teeth(840, 600, 150, 3, 44)}" ${s}/><circle cx="840" cy="600" r="62" fill="none" stroke="${INK}" stroke-width="5"/><circle cx="840" cy="600" r="14" fill="${INK}"/></g>`, at: [930, 520], lab: [860, 360] },
      { n: 5, nm: 'BRAIN', off: [-200, -190], g: `<rect x="250" y="350" width="120" height="44" rx="6" ${s}/><path d="M270 372h26M310 372h40" stroke="${INK}" stroke-width="4"/><path d="M350 350V286" stroke="${INK}" stroke-width="5"/><circle cx="350" cy="280" r="9" fill="${RED}"/>`, at: [250, 372], lab: [40, 250] },
      { n: 6, nm: 'SRIMECH', off: [-230, 60], g: `<path d="M206 520L120 400" stroke="${INK}" stroke-width="22" stroke-linecap="round"/><path d="M206 520L120 400" stroke="${BG}" stroke-width="10" stroke-linecap="round"/><circle cx="206" cy="520" r="18" ${s}/>`, at: [120, 400], lab: [30, 470] },
    ];
    const body = `<path id="asmBody" d="M200 470C200 430 230 410 270 410L590 410C625 410 648 425 664 450L800 666C810 682 798 696 780 696L220 696C208 696 200 688 200 676Z" ${s}/><path d="M240 480C240 462 252 450 270 450L588 450C608 450 622 458 632 474L742 656L240 656Z" ${ds}/>
      <ellipse cx="398" cy="530" rx="46" ry="54" ${s}/><ellipse cx="528" cy="530" rx="46" ry="54" ${s}/><circle cx="416" cy="542" r="19" fill="${INK}"/><circle cx="546" cy="542" r="19" fill="${INK}"/><path d="M342 476L448 504M480 504L586 478" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`;
    const arcs = `<g id="asmArcs" opacity="0"><path d="M690 400A205 205 0 0 1 800 395" stroke="${RED}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M1010 560A205 205 0 0 1 1000 690" stroke="${RED}" stroke-width="9" fill="none" stroke-linecap="round"/></g>`;
    svg.innerHTML = `<path d="M40 802H960" stroke="${INK}" stroke-width="3"/><path d="M40 830H960" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 6"/>` + `<g id="asmB">${body}</g>` + P.map(p => `<g class="part" id="asm${p.n}">${p.g}</g>`).join('') + arcs +
      P.map(p => `<g class="cl" id="cl${p.n}" opacity="0"><circle cx="${p.at[0]}" cy="${p.at[1]}" r="6" fill="${RED}"/><path d="M${p.at[0]} ${p.at[1]}L${p.lab[0] + 70} ${p.lab[1] - 6}" stroke="${RED}" stroke-width="1.6" fill="none"/><text x="${p.lab[0]}" y="${p.lab[1]}">0${p.n} ${p.nm}</text></g>`).join('');
    const steps = $$('#howSteps .step'), lab = $('#asmLabel'), pct = $('#asmPct'), labels = ['Exploded view', 'Parts arriving', 'Assembling', 'Ready to fight'];
    const ease = t => 1 - Math.pow(1 - t, 3);
    function upd() {
      const box = $('#howSteps').getBoundingClientRect(), p = Math.max(0, Math.min(1, (innerHeight * 0.55 - box.top) / box.height));
      P.forEach((q, i) => { const st = 0.12 + i * 0.1, k = ease(Math.max(0, Math.min(1, (p - st) / 0.14))); const g = $('#asm' + q.n); g.setAttribute('transform', `translate(${q.off[0] * (1 - k)} ${q.off[1] * (1 - k)})`); g.style.opacity = 0.18 + 0.82 * k; $('#cl' + q.n).setAttribute('opacity', k > 0.98 ? 1 : 0); });
      $('#asmB').style.opacity = 0.5 + 0.5 * Math.min(1, p * 4);
      const done = p > 0.8; $('#asmArcs').setAttribute('opacity', done ? 1 : 0); $('#asmDisc').classList.toggle('spinning', done);
      const si = Math.min(3, Math.floor(p * 4)); steps.forEach((s, i) => s.classList.toggle('on', i === si)); lab.textContent = labels[si]; pct.textContent = Math.round(p * 100) + '%';
    }
    addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  })();

  // ---------------------------------------------------------------- 02 arena
  const ar = new Arena($('#arenaCv'), { follow: false, killcam: true });
  const A = { mode: 'last', heat: 'final', fight: null };
  ar.on('tick', a => { $('#aT').textContent = Arena.fmt(a.time()); $('#aLeft').textContent = a.standing() + ' standing'; const sc = $('#aScrub'); if (!sc.matches(':active')) sc.value = a.f.step; if (a.f.step % 10 === 0 || a.f.over) standings(); });
  ar.on('play', () => $('#aPlay').textContent = '❚❚'); ar.on('pause', () => $('#aPlay').textContent = '▶');
  ar.on('out', ({ e, bot, by }) => { const t = Arena.fmt(ar.time()), who = ar.label(bot.id), k = e.k; const line = k === 'ko' ? (by ? `${esc(ar.label(by.id))} knocked out <b>${esc(who)}</b>` : `<b>${esc(who)}</b> broke down`) : k === 'pit' ? `<b>${esc(who)}</b> fell into the pit` : `<b>${esc(who)}</b> was counted out`;
    const li = document.createElement('li'); li.innerHTML = `${t} · ${line}`; $('#aFeed').prepend(li); });
  ar.on('winner', ({ e, bot }) => { const w = $('#aWin'); w.innerHTML = `<small>${e.k === 'judges' ? 'Judges’ decision' : 'Last one standing'}</small><b>${esc(ar.label(bot.id))}</b><span>${Arena.fmt(ar.time())} · ${esc(S.WEAPONS[bot.sp.w].full)}</span>`; w.classList.add('on'); standings(); });
  ar.on('seek', () => { $('#aFeed').innerHTML = ''; $('#aWin').classList.remove('on'); ar.f.events.forEach(e => { if (e.k === 'ko' || e.k === 'pit' || e.k === 'count') { const bot = ar.f.b[e.t], by = e.a >= 0 ? ar.f.b[e.a] : null; const li = document.createElement('li'); const t = Arena.fmt(bot.out.t), who = esc(ar.label(bot.id)); li.innerHTML = `${t} · ` + (e.k === 'ko' ? (by ? `${esc(ar.label(by.id))} knocked out <b>${who}</b>` : `<b>${who}</b> broke down`) : e.k === 'pit' ? `<b>${who}</b> fell into the pit` : `<b>${who}</b> was counted out`); $('#aFeed').prepend(li); } }); standings(); });
  ar.on('load', () => { $('#aFeed').innerHTML = ''; $('#aWin').classList.remove('on'); $('#aScrub').max = S.FIGHT_S * S.HZ; standings(); });
  function standings() { const f = ar.f; if (!f) return; const rows = f.b.slice().sort((p, q) => (q.alive - p.alive) || (q.alive ? q.hp / q.st.hpMax - p.hp / p.st.hpMax : (q.out ? q.out.t : 0) - (p.out ? p.out.t : 0)));
    $('#aCount').textContent = f.b.filter(b => b.alive).length + ' / ' + f.b.length;
    $('#aStand').innerHTML = rows.map(b => { const m = ar.meta.get(b.id) || {}; const hp = Math.max(0, b.hp / b.st.hpMax); return `<li class="${b.alive ? '' : 'out'}"><i style="background:${m.color}"></i><div>${esc(m.label)}<span class="hpb"><s style="width:${hp * 100}%"></s></span></div><em>${b.alive ? Math.round(hp * 100) + '%' : b.out.cause + ' ' + Arena.fmt(b.out.t)}</em></li>`; }).join(''); }
  $('#aPlay').onclick = () => ar.playing ? ar.pause() : ar.play();
  $('#aRestart').onclick = () => { ar.reset(); ar.play(); };
  $('#aScrub').oninput = e => { ar.pause(); ar.seek(+e.target.value); };
  $$('#aSpeed button').forEach(b => b.onclick = () => { ar.speed = +b.dataset.s; $$('#aSpeed button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#aFollow').onchange = e => { ar.o.follow = e.target.checked; ar.draw(); };
  $$('.tab').forEach(t => t.onclick = () => { $$('.tab').forEach(x => x.classList.toggle('on', x === t)); A.mode = t.dataset.tab; $('#paneLast').classList.toggle('hide', A.mode !== 'last'); $('#panePractice').classList.toggle('hide', A.mode !== 'practice'); $('#paneVerify').classList.toggle('hide', A.mode !== 'verify'); if (A.mode === 'last') showOfficial(); if (A.mode === 'practice') runPractice(); });

  function info(rows) { $('#aInfo').innerHTML = `<div class="ph"><span>${esc(rows.title)}</span><span>${esc(rows.tag || '')}</span></div>` + rows.kv.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${v}</b></div>`).join(''); }
  function loadFight(spec, tag, kv, title) { $('#aEmpty').classList.remove('on'); $('#aTag').textContent = tag; ar.load(spec); info({ title, tag: spec.bots.length + ' bots', kv }); $('#aPlay').textContent = '▶'; }
  function runPractice(seed) {
    const s = seed || $('#pSeed').value.trim() || 'practice-' + Math.random().toString(36).slice(2, 8); $('#pSeed').value = s; const bots = $('#pRoster').value === 'house' ? house() : card();
    $('#heatBar').innerHTML = ''; loadFight({ seed: s, bots }, 'PRACTICE', [['Seed', esc(s)], ['Roster', $('#pRoster').value === 'house' ? 'House bots' : (D.bots.length >= 2 ? 'The current card' : 'House bots')], ['Stakes', 'None']], 'Practice fight'); ar.play();
  }
  $('#practiceForm').onsubmit = e => { e.preventDefault(); runPractice(); };
  $('#pRandom').onclick = () => { $('#pSeed').value = ''; runPractice(); };
  $('#verifyForm').onsubmit = e => { e.preventDefault(); const s = $('#vSeed').value.trim(); if (!s) return; const r = S.rng(s); $('#rngOut').textContent = Array.from({ length: 6 }, () => r().toFixed(6)).join('  ');
    const Bt = A.battle && A.battle.seed === s ? A.battle : null; if (Bt) { const res = new S.Fight({ seed: s, bots: [Bt.a, Bt.b] }).run().result(); $('#vHash').textContent = res.hash + (res.hash === Bt.result.hash ? '  ✓ matches the published battle' : '  ✗ does not match'); return; }
    const F = D.last && D.last.seed === s && D.last.entrants ? D.last : null; const roster = F ? F.entrants.map(x => ({ ...x, color: BOT.colorOf(x.id) })) : card();
    const night = S.tournament(s, roster.map(x => ({ ...x, sol: x.sol || 0 }))); const h = night.final ? night.final.hash : '—';
    $('#vHash').textContent = h + (F ? (F.result && F.result.final && F.result.final.hash === h ? '  ✓ matches the published round' : '  ✗ does not match') : '  (practice roster)');
    A.fight = { night, roster, seed: s }; showNight(A.fight, F ? 'ROUND #' + F.n : 'REPLAY'); };

  function showNight(N, tag) { // the heats and the final of one round
    const bar = $('#heatBar'); const opts = [...N.night.heats.map((h, i) => ['heat' + (i + 1), 'Heat ' + (i + 1)]), ['final', 'Final']];
    bar.innerHTML = opts.length > 1 ? opts.map(([k, l]) => `<button data-h="${k}" class="${k === A.heat ? 'on' : ''}">${l}</button>`).join('') : '';
    const pick = k => { A.heat = k; $$('button', bar).forEach(b => b.classList.toggle('on', b.dataset.h === k)); const ids = k === 'final' ? (N.night.final || { bots: [] }).bots.map(b => b.id) : N.night.heats[+k.slice(4) - 1].bots.map(b => b.id);
      const seed = N.seed + (k === 'final' ? ':final' : ':heat:' + k.slice(4)); const bots = ids.map(id => N.roster.find(x => x.id === id)).filter(Boolean).map(x => ({ ...x, color: BOT.colorOf(x.id) }));
      const kv = [['Seed', `<a href="${N.slot ? solscan(N.slot, 'block') : '#'}" target="_blank" rel="noopener">${esc(short(N.seed))}</a>`], ['Stage', k === 'final' ? 'Final' : 'Heat ' + k.slice(4)], ['Winner', esc(labelOf(N, (k === 'final' ? N.night.final : N.night.heats[+k.slice(4) - 1]).winner))], ['Replay hash', esc((k === 'final' ? N.night.final : N.night.heats[+k.slice(4) - 1]).hash)]];
      loadFight({ seed, bots }, tag, kv, N.title || 'Round'); };
    $$('button', bar).forEach(b => b.onclick = () => pick(b.dataset.h)); pick(opts.find(o => o[0] === A.heat) ? A.heat : 'final');
  }
  const labelOf = (N, id) => { const x = N.roster.find(r => r.id === id); return x ? '$' + (x.symbol || x.name) : short(id); };

  function historyBar() { // the latest rounds as buttons; a round is computed when it is opened
    const pane = $('#paneLast'), L = D.last; let h = $('.history', pane); if (!D.fights.length || D.bots.length < 2) { if (h) h.remove(); return; }
    if (!h) { h = document.createElement('div'); h.className = 'history'; pane.appendChild(h); }
    h.innerHTML = D.fights.slice(0, 8).map(f => `<button data-n="${f.n}" class="${L && L.n === f.n && A.mode === 'last' ? 'on' : ''}">#${f.n.toLocaleString('en-US')} · ${hm(f.ts).slice(0, 5)}</button>`).join('');
    $$('button', h).forEach(b => b.onclick = async () => { const t = b.textContent; b.textContent = '…'; try { const R = await api('round', '&n=' + b.dataset.n);
      if (R.status !== 'final') { toast(R.status === 'no-contest' ? 'Round #' + R.n + ' had fewer than two bots.' : 'That round is still starting.'); b.textContent = t; return; }
      D.last = R; A.older = !!D.fights.length && R.n !== D.fights[0].n; A.mode = 'last'; $$('.tab').forEach(x => x.classList.toggle('on', x.dataset.tab === 'last')); showOfficial(); } catch (e) { toast(e.message); b.textContent = t; } });
  }
  function showOfficial() {
    const L = D.last, pane = $('#paneLast'); A.battle = null;
    if (L && L.status === 'final' && L.result) {
      const N = { night: L.result, roster: L.entrants, seed: L.seed, slot: L.block.slot, title: 'Round #' + L.n.toLocaleString('en-US') }; A.fight = N; showNight(N, 'ROUND #' + L.n);
      const win = L.entrants.find(e => e.id === L.result.winner) || {};
      pane.innerHTML = `<div class="lastcard"><div><span class="lbl">Round</span><b>#${L.n.toLocaleString('en-US')} · ${hm(L.ts)}</b></div><div><span class="lbl">Winner</span><b>$${esc(win.symbol || '')} ${esc(win.name || '')}</b></div><div><span class="lbl">Seed block</span><b><a href="${solscan(L.block.slot, 'block')}" target="_blank" rel="noopener">#${num(L.block.slot, 0)}</a></b></div><div><span class="lbl">Entrants</span><b>${L.entrants.length} bots · ${L.result.heats.length ? L.result.heats.length + ' heats + final' : 'one royale'}</b></div></div>` +
        (L.pots && L.pots.length ? `<p class="pots">Pot: ${L.pots.map(p => `${p.k === 'pot' ? 'bought ' + num(p.sol, 3) + ' SOL of ' + esc(labelOf(N, p.mint)) : 'burned ' + num(+p.amount / 1e6, 0) + ' ' + esc(labelOf(N, p.mint))} (<a href="${solscan(p.sig, 'tx')}" target="_blank" rel="noopener">tx</a>)`).join(' · ')}</p>` : '');
      historyBar();
    } else {
      const R = roundInfo();
      $('#heatBar').innerHTML = ''; $('#aTag').textContent = 'CARD';
      const bots = card(); ar.load({ seed: 'card-' + (R.n != null ? R.n : R.ts), bots }); ar.seek(0);
      $('#aEmpty').innerHTML = `<div><h3>The next round: ${R.n != null ? '#' + R.n.toLocaleString('en-US') + ' at ' : ''}${esc(hm(R.ts))}.</h3><p>${D.bots.length >= 2 ? D.bots.length + ' bots are on the card.' : 'The card fills as bots launch. A round needs two bots.'} Its seed will be the hash of the first Solana block at or after it starts. Until then, run practice fights with the same engine.</p><p><button class="btn ink" id="goPractice">Run a practice fight</button></p></div>`; $('#aEmpty').classList.add('on');
      $('#goPractice').onclick = () => $$('.tab')[1].click();
      info({ title: 'Next round', tag: '', kv: [['When', esc(roundName(R))], ['On the card', D.bots.length + ' bots'], ['Seed', 'first block ≥ the start'], ['Format', fmtOf(D.bots.length)]] });
      pane.innerHTML = ''; historyBar();
    }
  }
  const fmtOf = n => n > 16 ? Math.ceil(Math.min(n, 128) / 16) + ' heats of up to 16, then the final' : 'One royale';

  // ---------------------------------------------------------------- 03 board
  const F = { cls: 'all', weap: 'all', sort: 'new' };
  $('#fClass').innerHTML = `<button class="chip on" data-v="all">All classes</button>` + S.CLASSES.map((c, i) => `<button class="chip" data-v="${i}">${c.name.replace('WEIGHT', '')}</button>`).join('');
  $('#fWeap').innerHTML = `<button class="chip on" data-v="all">All weapons</button>` + S.WEAPONS.map((w, i) => `<button class="chip" data-v="${i}">${w.name}</button>`).join('');
  $$('#fClass .chip').forEach(b => b.onclick = () => { F.cls = b.dataset.v; $$('#fClass .chip').forEach(x => x.classList.toggle('on', x === b)); board(); });
  $$('#fWeap .chip').forEach(b => b.onclick = () => { F.weap = b.dataset.v; $$('#fWeap .chip').forEach(x => x.classList.toggle('on', x === b)); board(); });
  $('#fSort').onchange = e => { F.sort = e.target.value; board(); };
  const wpnMark = svg => svg; // bot.js tags eyes, wheels and weapons itself
  function board() {
    const g = $('#botGrid'); let L = D.bots.slice();
    if (F.cls !== 'all') L = L.filter(b => b.k === +F.cls); if (F.weap !== 'all') L = L.filter(b => b.w === +F.weap);
    L.sort(F.sort === 'sol' ? (p, q) => q.inCurve - p.inCurve || (q.graduated - p.graduated) : F.sort === 'parts' ? (p, q) => q.slots.length - p.slots.length : F.sort === 'name' ? (p, q) => p.name.localeCompare(q.name) : (p, q) => q.n - p.n);
    if (!D.bots.length) { g.innerHTML = `<div class="empty"><h3>No bots on the pad yet.</h3><p>Launch bot #001. Once two bots are on the pad, a round starts every ${(D.cfg && D.cfg.rules && D.cfg.rules.roundMinutes) || 10} minutes and battles open.</p><a class="btn red" href="#launch">Launch bot #001</a></div>`; return; }
    if (!L.length) { g.innerHTML = `<div class="empty"><h3>No bots match.</h3><p>Try another class or weapon.</p></div>`; return; }
    g.innerHTML = L.map(b => `<button class="bcard rv" data-m="${b.mint}"><div class="art">${wpnMark(BOT.side({ c: b.c, w: b.w }), b.w)}<span class="num">#${String(b.n).padStart(3, '0')}</span><span class="cls ${b.k === 5 ? 'heavy' : ''}">${S.CLASSES[b.k].name.replace('WEIGHT', '')}</span></div>
      <div class="info"><div class="nm"><b>${esc(b.name)}</b><span>$${esc(b.symbol)}</span></div><div class="spec">${S.CHASSIS[b.c].name} · ${S.WEAPONS[b.w].full}</div>
      <div class="prog ${b.graduated ? 'done' : ''}"><i style="width:${(b.graduated ? 1 : b.progress) * 100}%"></i></div><div class="row"><span>${b.graduated ? 'Graduated' : num(b.inCurve, 2) + ' / 85 SOL'}</span><span>${b.mcapUsd ? '$' + num(b.mcapUsd, 0) : num(b.mcapSol, 1) + ' SOL'} mcap</span></div>
      <div class="slots">${S.PARTS.map(p => `<i class="${b.slots.includes(p.n) ? 'on' : ''}" title="${p.name}">${p.n}</i>`).join('')}</div></div></button>`).join('');
    watch(g); $$('.bcard', g).forEach(c => c.onclick = () => sheet(c.dataset.m));
  }
  function sheet(mint) { if (window.BZX && BZX.sheet) return BZX.sheet(mint); return sheetOld(mint); }
  function sheetOld(mint) {
    const b = D.bots.find(x => x.mint === mint); if (!b) return; const st = S.stats({ c: b.c, w: b.w, k: b.k, parts: b.slots });
    const wins = D.fights.filter(f => f.winner === mint).length;
    $('#botSheet').innerHTML = `<div class="sheet-top"><div class="art">${wpnMark(BOT.side({ c: b.c, w: b.w }), b.w)}</div><div><span class="lbl">Bot #${String(b.n).padStart(3, '0')} · ${S.CLASSES[b.k].name}</span><h3>${esc(b.name)}</h3><span class="tk">$${esc(b.symbol)}</span>
      <div class="pv-spec" style="padding:12px 0 0">${bars(st)}</div>
      <div class="links2"><a href="https://raydium.io/launchpad/token/?mint=${b.mint}" target="_blank" rel="noopener">Raydium ↗</a><a href="https://dexscreener.com/solana/${b.mint}" target="_blank" rel="noopener">Chart ↗</a><a href="${solscan(b.mint, 'token')}" target="_blank" rel="noopener">Solscan ↗</a>${b.x ? `<a href="https://x.com/${esc(b.x)}" target="_blank" rel="noopener">X ↗</a>` : ''}</div></div></div>
      <div class="lastcard" style="margin-top:16px"><div><span class="lbl">Drive</span><b>${S.CHASSIS[b.c].full}</b></div><div><span class="lbl">Weapon</span><b>${S.WEAPONS[b.w].full}</b></div><div><span class="lbl">SOL in curve</span><b>${b.graduated ? 'Graduated' : num(b.inCurve, 3)}</b></div><div><span class="lbl">Official wins</span><b>${wins}</b></div></div>
      <h3 style="margin-top:20px;font-size:19px">Build sheet · ${b.slots.length}/6 parts</h3><div class="plist">${S.PARTS.map(p => { const r = b.parts.filter(x => x.n === p.n); return `<div><span class="pn">0${p.n}</span><div><b>${p.name}</b>${r.length ? r.map(x => `<small>${esc(x.item)} · $${num(x.usd)} · <a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">store</a>${x.proof ? ` · <a href="${esc(x.proof)}" target="_blank" rel="noopener nofollow">receipt</a>` : ''} · <a href="${solscan(x.sig, 'tx')}" target="_blank" rel="noopener">tx</a></small>`).join('') : `<small>${esc(p.what)}</small>`}</div><span class="lbl">${r.length ? '✓ posted' : 'open'}</span></div>`; }).join('')}</div>
      ${b.films.length ? `<h3 style="margin-top:20px;font-size:19px">Films</h3><div class="plist">${b.films.map(f => `<div><span class="pn">▶</span><div><b>${esc(f.title || 'Film')}</b><small>${new Date(f.t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small></div><a href="${esc(f.url)}" target="_blank" rel="noopener nofollow">watch ↗</a></div>`).join('')}</div>` : ''}
      <p class="note" style="margin-top:14px">Creator <a class="r" href="${solscan(b.creator)}" target="_blank" rel="noopener">${short(b.creator)}</a> · registered <a class="r" href="${solscan(b.reg.sig, 'tx')}" target="_blank" rel="noopener">${new Date(b.reg.t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</a></p>`;
    openModal('#botModal');
  }
  function bars(st) { const B = [['Speed', st.speed / 200], ['Push', st.mass / 3.6], ['Armor', 0.3 + st.armor * 2.2], ['HP', st.hpMax / 230], ['Weapon', st.power / 1.4], ['Recharge', st.recharge / 1.3]];
    return B.map(([k, v]) => `<div class="bar"><span>${k}<b>${Math.round(Math.min(1, v) * 100)}</b></span><i><s style="width:${Math.min(1, v) * 100}%"></s></i></div>`).join('') + `<div class="bar"><span>Self-right<b>${st.selfRight ? 'YES' : st.invertible ? 'RUNS INVERTED' : 'NO'}</b></span><i><s style="width:${st.selfRight || st.invertible ? 100 : 0}%"></s></i></div><div class="bar"><span>Brain<b>${st.brain ? 'YES' : 'NO'}</b></span><i><s style="width:${st.brain ? 100 : 0}%"></s></i></div>`; }

  // modals
  function openModal(id) { const m = $(id); m.classList.remove('hide'); document.body.style.overflow = 'hidden'; }
  function closeModal(m) { m.classList.add('hide'); document.body.style.overflow = ''; }
  $$('.modal').forEach(m => { m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(m); }); });
  addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal:not(.hide)').forEach(closeModal); });

  // ---------------------------------------------------------------- 04 launch
  const LF = { c: 0, w: 0 };
  $('#pickC').innerHTML = S.CHASSIS.map((c, i) => `<button type="button" class="opt ${i ? '' : 'on'}" data-c="${i}">${BOT.side({ c: i, w: 5 }, { view: '40 300 960 560' })}<b>${c.name}</b></button>`).join('');
  $('#pickW').innerHTML = S.WEAPONS.map((w, i) => `<button type="button" class="opt ${i ? '' : 'on'}" data-w="${i}">${BOT.side({ c: 0, w: i }, { view: '0 100 1000 760' })}<b>${w.name}</b></button>`).join('');
  $$('#pickC .opt').forEach(b => b.onclick = () => { LF.c = +b.dataset.c; $$('#pickC .opt').forEach(x => x.classList.toggle('on', x === b)); preview(); });
  $$('#pickW .opt').forEach(b => b.onclick = () => { LF.w = +b.dataset.w; $$('#pickW .opt').forEach(x => x.classList.toggle('on', x === b)); preview(); });
  ['#lName', '#lSym', '#lBuy'].forEach(s => $(s).addEventListener('input', preview));
  $('#lSym').addEventListener('input', e => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v !== e.target.value) e.target.value = v; });
  function preview() {
    $('#pvDraw').innerHTML = BOT.side({ c: LF.c, w: LF.w }); $('#pvDraw').classList.add('anim'); document.dispatchEvent(new CustomEvent('bz:build', { detail: { c: LF.c, w: LF.w } })); $('#pvName').textContent = $('#lName').value.trim() || 'Your bot'; $('#pvSym').textContent = '$' + ($('#lSym').value || 'TICKER');
    const buy = +$('#lBuy').value || 0, k = S.classFor(buy * 0.99, false), st = S.stats({ c: LF.c, w: LF.w, k, parts: [] });
    $('#pvSpec').innerHTML = bars(st);
    $('#pvNote').innerHTML = `<b>${S.CHASSIS[LF.c].full} with a ${S.WEAPONS[LF.w].full.toLowerCase()}.</b> ${esc(S.WEAPONS[LF.w].note)} It starts as a ${S.CLASSES[k].name.toLowerCase()} and grows with the SOL in its curve.`;
  }
  preview();
  $('#launchForm').onsubmit = async e => {
    e.preventDefault(); const msg = $('#lMsg'), go = $('#lGo'); const say = (t, err) => { msg.innerHTML = t; msg.classList.toggle('err', !!err); };
    const name = $('#lName').value.trim(), symbol = $('#lSym').value.trim(), x = $('#lX').value.trim().replace(/^@/, ''), buy = +$('#lBuy').value || 0;
    if (name.length < 2) return say('Give your bot a name.', 1); if (!/^[A-Z0-9]{2,10}$/.test(symbol)) return say('Ticker: 2 to 10 letters or numbers.', 1);
    if (!W.pk) { await pickWallet(); if (!W.pk) return say('Connect a wallet to launch.', 1); }
    go.disabled = true; try {
      say('Building the launch on Raydium LaunchLab…'); const r = await api('launch', '', { wallet: W.pk, name, symbol, c: LF.c, w: LF.w, buy, x });
      if (r.sim && r.sim.err) throw new Error('The launch would fail: ' + r.sim.err);
      say(`Mint ${short(r.mint)}${r.sim && r.sim.costSol != null ? ` · costs about ${num(r.sim.costSol, 4)} SOL with your first buy` : ''}. Check your wallet…`);
      const sigs = await signSend(r.txs, s => say(s));
      say(`Live. <a href="${solscan(sigs[0], 'tx')}" target="_blank" rel="noopener">Launch tx</a> · <a href="${solscan(r.mint, 'token')}" target="_blank" rel="noopener">your coin</a>`); toast('Your bot is on the pad.');
      await loadBots(true); sheet(r.mint);
    } catch (err) { say(esc(err.message || String(err)), 1); } finally { go.disabled = false; }
  };

  // ---------------------------------------------------------------- wallet
  const W = { p: null, pk: null, name: '' };
  const WALLETS = [['Phantom', () => window.phantom && window.phantom.solana, 'https://phantom.com/download'], ['Solflare', () => window.solflare && window.solflare.isSolflare && window.solflare, 'https://solflare.com/download'], ['Backpack', () => window.backpack, 'https://backpack.app/download']];
  let w3 = null; const web3 = () => w3 || (w3 = new Promise((ok, no) => { if (window.solanaWeb3) return ok(window.solanaWeb3); const s = document.createElement('script'); s.src = '/assets/js/web3.min.js'; s.onload = () => ok(window.solanaWeb3); s.onerror = () => { w3 = null; no(new Error('The signing library did not load. Try again.')); }; document.head.appendChild(s); }));
  let pickDone = null;
  function pickWallet() { $('#wList').innerHTML = WALLETS.map(([n, get, url]) => `<button class="wopt" data-w="${n}">${n}<span>${get() ? 'Detected' : 'Install ↗'}</span></button>`).join(''); openModal('#walletModal');
    $$('#wList .wopt').forEach(b => b.onclick = async () => { const ok = await connectWith(b.dataset.w); if (ok) { closeModal($('#walletModal')); if (pickDone) pickDone(); } });
    return new Promise(res => { pickDone = res; const m = $('#walletModal'); const obs = new MutationObserver(() => { if (m.classList.contains('hide')) { obs.disconnect(); res(); } }); obs.observe(m, { attributes: true }); }); }
  async function connectWith(name) { const w = WALLETS.find(x => x[0] === name), p = w && w[1](); if (!p) { window.open(w[2], '_blank', 'noopener'); return false; }
    try { const r = await p.connect(); const pk = (r && r.publicKey) || p.publicKey; W.p = p; W.pk = pk.toString(); W.name = name; try { localStorage.setItem('bz:w', name); } catch (e) {} onWallet(); return true; } catch (e) { toast(e.message || 'Connection cancelled'); return false; } }
  function onWallet() { $$('[data-connect]').forEach(b => { if (b.id === 'connectBtn') b.textContent = W.pk ? short(W.pk) : 'Connect'; }); garage(); document.dispatchEvent(new CustomEvent('bz:wallet')); }
  document.addEventListener('click', e => { const b = e.target.closest('[data-connect]'); if (!b) return; if (W.pk && b.id === 'connectBtn') { if (confirmDisconnect()) { try { W.p.disconnect && W.p.disconnect(); } catch (x) {} W.p = null; W.pk = null; try { localStorage.removeItem('bz:w'); } catch (x) {} onWallet(); toast('Disconnected'); } return; } pickWallet(); });
  function confirmDisconnect() { return true; }
  (function silent() { let n = null; try { n = localStorage.getItem('bz:w'); } catch (e) {} const w = n && WALLETS.find(x => x[0] === n), p = w && w[1](); if (!p) return; setTimeout(async () => { try { const r = await p.connect({ onlyIfTrusted: true }); const pk = (r && r.publicKey) || p.publicKey; if (pk) { W.p = p; W.pk = pk.toString(); W.name = n; onWallet(); } } catch (e) {} }, 400); })();
  async function signSend(txsB64, st) {
    const sw = await web3(); const txs = txsB64.map(b => sw.Transaction.from(Uint8Array.from(atob(b), c => c.charCodeAt(0))));
    st('Check your wallet…'); const signed = W.p.signAllTransactions && txs.length > 1 ? await W.p.signAllTransactions(txs) : await Promise.all(txs.map(t => W.p.signTransaction(t)));
    const sigs = [];
    for (let i = 0; i < signed.length; i++) { const raw = signed[i].serialize({ requireAllSignatures: true, verifySignatures: true }); let bin = ''; raw.forEach(x => bin += String.fromCharCode(x));
      st(`Sending ${i + 1} of ${signed.length}…`); const { sig } = await api('send', '', { tx: btoa(bin) }); sigs.push(sig);
      for (let k = 0; k < 60; k++) { const s = await api('sig', '&s=' + sig).catch(() => ({})); if (s.err) throw new Error('The transaction failed on-chain: ' + s.err); if (/confirmed|finalized/.test(s.status || '')) break; if (k === 59) throw new Error('Not confirmed yet. Check the transaction on Solscan.'); st(`Confirming ${i + 1} of ${signed.length}…`); await new Promise(r => setTimeout(r, 1500)); } }
    return sigs;
  }

  // ---------------------------------------------------------------- 05 garage
  let G = null;
  async function garage() {
    $('#garOut').classList.toggle('hide', !!W.pk); $('#garIn').classList.toggle('hide', !W.pk); if (!W.pk) return;
    $('#gWho').textContent = short(W.pk) + ' · ' + W.name; $('#gUnc').textContent = '…';
    try { G = await api('garage', '&w=' + W.pk); } catch (e) { $('#gUnc').textContent = '—'; $('#gBots').innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
    $('#gUnc').textContent = num(G.unclaimed, 4) + ' SOL'; $('#gVault').innerHTML = `Fee vault <a class="r" href="${solscan(G.vault)}" target="_blank" rel="noopener">${short(G.vault)}</a>`; $('#gClaim').disabled = !(G.unclaimed > 0);
    $('#gBots').innerHTML = G.bots.length ? G.bots.map(b => `<div class="gbot">${BOT.side({ c: b.c, w: b.w }, { view: '40 120 940 760' })}<div><b>${esc(b.name)}</b><span>$${esc(b.symbol)} · ${b.slots.length}/6 parts · ${S.CLASSES[b.k].name.replace('WEIGHT', '')}</span>${b.graduated ? `<span>Graduated: collect the pool’s creator fee on <a class="r" href="https://raydium.io/portfolio/" target="_blank" rel="noopener">Raydium ↗</a></span>` : ''}</div></div>`).join('') : `<p class="note">No bots launched from this wallet yet. <a class="r" href="#launch">Launch one</a>.</p>`;
    const opts = G.bots.map(b => `<option value="${b.mint}">${esc(b.name)} · $${esc(b.symbol)}</option>`).join('') || '<option value="">No bots yet</option>';
    $('#ptBot').innerHTML = opts; $('#fmBot').innerHTML = opts; $('#ptSlot').innerHTML = S.PARTS.map(p => `<option value="${p.n}">0${p.n} ${p.name} · ${esc(p.what)}</option>`).join('');
    $('#gForms').classList.toggle('hide', !G.bots.length);
    const admin = D.cfg && D.cfg.admin && D.cfg.admin === W.pk; $('#console').classList.toggle('hide', !admin);
    if (admin) { $('#cPad').innerHTML = D.cfg.padLive ? `<a class="r" href="${solscan(D.cfg.pad)}" target="_blank" rel="noopener">${short(D.cfg.pad)}</a> · live` : esc(D.cfg.pad || '—') + ' · not created'; $('#cMakePad').classList.toggle('hide', !!D.cfg.padLive);
      $('#cPot').textContent = D.cfg.pot != null ? num(D.cfg.pot, 4) + ' SOL in the pad vault' : '—'; $('#cWinner').innerHTML = D.bots.map(b => `<option value="${b.mint}">$${esc(b.symbol)}</option>`).join('');
      if (D.last && D.last.result) { $('#cWinner').value = D.last.result.winner; $('#cFight').value = D.last.key; } }
  }
  const run = async (btn, msgEl, fn) => { const m = $(msgEl), say = (t, e) => { m.innerHTML = t; m.classList.toggle('err', !!e); }; btn.disabled = true; try { await fn(say); } catch (e) { say(esc(e.message || String(e)), 1); } finally { btn.disabled = false; } };
  $('#gClaim').onclick = e => run(e.currentTarget, '#ptMsg', async say => { const r = await api('claim', '', { wallet: W.pk }); const s = await signSend([r.tx], say); say(`Claimed ${num(r.sol, 4)} SOL. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); toast('Creator fees claimed'); garage(); });
  $('#partForm').onsubmit = e => { e.preventDefault(); run($('button[type=submit]', e.target), '#ptMsg', async say => { const r = await api('part', '', { wallet: W.pk, mint: $('#ptBot').value, n: +$('#ptSlot').value, item: $('#ptItem').value, url: $('#ptUrl').value.trim(), usd: +$('#ptUsd').value || 0, proof: $('#ptProof').value.trim() });
    const s = await signSend([r.tx], say); say(`Posted. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); toast('Receipt on-chain. Your bot got an upgrade.'); e.target.reset(); await loadBots(true); garage(); }); };
  $('#filmForm').onsubmit = e => { e.preventDefault(); run($('button[type=submit]', e.target), '#fmMsg', async say => { const r = await api('film', '', { wallet: W.pk, mint: $('#fmBot').value, url: $('#fmUrl').value.trim(), title: $('#fmTitle').value.trim() }); const s = await signSend([r.tx], say); say(`Posted. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); e.target.reset(); loadBots(true); }); };
  $('#cMakePad').onclick = e => run(e.currentTarget, '#cMsg', async say => { const r = await api('pad', '', { wallet: W.pk }); if (r.sim && r.sim.err) throw new Error(r.sim.err); const s = await signSend([r.tx], say); say(`Pad created: ${esc(r.pad)}. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); D.cfg = await api('cfg').catch(() => D.cfg); garage(); });
  $('#cClaimPot').onclick = e => run(e.currentTarget, '#cMsg', async say => { const r = await api('pot', '', { wallet: W.pk }); const s = await signSend([r.tx], say); say(`Pot claimed. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); });
  $('#cBuy').onclick = e => run(e.currentTarget, '#cMsg', async say => { const r = await api('potbuy', '', { wallet: W.pk, mint: $('#cWinner').value, sol: +$('#cSol').value, f: $('#cFight').value.trim() }); const s = await signSend([r.tx], say); say(`Bought. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a> Now burn it.`); });
  $('#cBurn').onclick = e => run(e.currentTarget, '#cMsg', async say => { const r = await api('burn', '', { wallet: W.pk, mint: $('#cWinner').value, f: $('#cFight').value.trim() }); const s = await signSend([r.tx], say); say(`Burned ${esc(r.amount)} base units. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`); });

  // ---------------------------------------------------------------- 06 classes
  (function classes() {
    const ticks = $('#ticks'); let t = ''; S.CLASSES.forEach((c, i) => { const a = Math.PI + (i + 0.5) / 6 * Math.PI, x1 = 200 + Math.cos(a) * 160, y1 = 200 + Math.sin(a) * 160, x2 = 200 + Math.cos(a) * 140, y2 = 200 + Math.sin(a) * 140, xl = 200 + Math.cos(a) * 118, yl = 200 + Math.sin(a) * 118;
      t += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#141414" stroke-width="3"/><text x="${xl}" y="${yl + 4}" text-anchor="middle" style="font:600 11px Mono,monospace;fill:#3a3936">${c.name.slice(0, 2)}</text>`; }); ticks.innerHTML = t;
    const set = i => { const ang = -90 + (i + 0.5) / 6 * 180; $('#needle').style.transform = `rotate(${ang}deg)`; $('#scName').textContent = S.CLASSES[i].name; $('#scReal').textContent = 'Real limit: ' + S.CLASSES[i].real; $$('.crow:not(.h)').forEach((r, k) => r.classList.toggle('on', k === i)); };
    const nextMin = i => i < 4 ? S.CLASSES[i + 1].min + ' SOL' : '85 SOL';
    $('#classTable').innerHTML = `<div class="crow h"><div>Class</div><div>Real limit</div><div>SOL in curve</div><div>In the sim</div></div>` + S.CLASSES.map((c, i) => { const st = S.stats({ c: 0, w: 0, k: i, parts: [] });
      return `<div class="crow" data-i="${i}"><div><b>${c.name.charAt(0) + c.name.slice(1).toLowerCase()}</b><small>${i === 5 ? 'BattleBots' : i >= 2 && i !== 3 ? 'NHRL ' + (i === 2 ? '3 lb' : '30 lb') : i === 3 ? 'NHRL 12 lb' : 'Small bots'}</small></div><div class="m">${c.real}</div><div class="m">${i === 5 ? 'Graduated' : c.min + ' – ' + nextMin(i)}</div>
        <div class="mini"><span>HP<i><s style="width:${st.hpMax / 2.3}%"></s></i></span><span>MASS<i><s style="width:${st.mass / 3.6 * 100}%"></s></i></span><span>SPEED<i><s style="width:${st.speed / 2}%"></s></i></span></div></div>`; }).join('');
    $$('.crow:not(.h)').forEach(r => { r.onmouseenter = () => set(+r.dataset.i); r.onclick = () => set(+r.dataset.i); });
    let auto = 2; set(2); const it = setInterval(() => { if ($('#classes').getBoundingClientRect().top < innerHeight && !$('.crow:hover')) { auto = (auto + 1) % 6; set(auto); } }, 2600);
  })();

  // ---------------------------------------------------------------- 07 catalogue
  (function cat() {
    const W2 = S.WEAPONS.map((w, i) => { const st = S.stats({ c: 0, w: i, k: 2, parts: [] }); const dmg = w.dmg * 10, rate = w.kind === 'spinner' ? 'spin-up ' + w.spin + ' s' : w.cool ? 'every ' + w.cool + ' s' : 'always on';
      return `<article class="wcard rv"><div class="art">${wpnMark(BOT.side({ c: 0, w: i }), i)}</div><div class="wi"><h3>${w.full}<span>${w.name}</span></h3><p>${esc(w.note)}</p><div class="wstats"><div class="bar"><span>Hit<b>${Math.round(dmg)}</b></span><i><s style="width:${Math.min(100, dmg / 66 * 100)}%"></s></i></div><div class="bar"><span>Throw<b>${Math.round(w.lift * 100)}%</b></span><i><s style="width:${w.lift * 100}%"></s></i></div><div class="bar"><span>Knock<b>${w.knock}</b></span><i><s style="width:${w.knock / 4}%"></s></i></div><div class="bar"><span>Rate<b>${rate}</b></span><i><s style="width:${w.kind === 'spinner' ? 100 - w.spin * 25 : w.cool ? 100 - w.cool * 25 : 100}%"></s></i></div></div></div></article>`; }).join('');
    $('#weapCards').innerHTML = W2;
    $('#driveCards').innerHTML = S.CHASSIS.map((c, i) => `<article class="wcard rv"><div class="art">${BOT.side({ c: i, w: 5 })}</div><div class="wi"><h3>${c.full}<span>${c.name}</span></h3><p>${esc(c.note)}</p><div class="wstats"><div class="bar"><span>Speed<b>${Math.round(c.speed * 100)}</b></span><i><s style="width:${c.speed * 80}%"></s></i></div><div class="bar"><span>Grip<b>${Math.round(c.grip * 100)}</b></span><i><s style="width:${c.grip * 60}%"></s></i></div><div class="bar"><span>Armor<b>${Math.round(c.armor * 100)}%</b></span><i><s style="width:${c.armor * 500}%"></s></i></div><div class="bar"><span>Flip-proof<b>${Math.round(c.stable * 100)}%</b></span><i><s style="width:${c.stable * 200}%"></s></i></div></div></div></article>`).join('');
    $('#partRows').innerHTML = S.PARTS.map(p => `<div><span class="pn">0${p.n}</span><b>${p.name}</b><p>${esc(p.what)}</p><em>${esc(p.effect)}</em></div>`).join('');
    watch($('#weapons'));
  })();

  // ---------------------------------------------------------------- 08 rules: the box running on its own clock
  (function rules() {
    const ra = new Arena($('#rulesCv'), { labels: false }); let n = 0;
    function go() { const seed = 'rules-' + (n++), bots = S.HOUSE.slice(0, 6).map(h => ({ ...h, symbol: h.name.replace('HOUSE ', 'H'), color: BOT.colorOf(h.id) })); ra.load({ seed, bots }); ra.f.b.forEach(b => { b.st.hpMax *= 9; b.hp = b.st.hpMax; }); ra.speed = 4; if (!RM) ra.play(); else { ra.f.run(8000); ra.draw(); } }
    ra.on('tick', a => { $('#tlFill').style.width = Math.min(100, a.time() / S.FIGHT_S * 100) + '%'; if (a.f.over && !a._q) { a._q = 1; setTimeout(() => { a._q = 0; go(); }, 1400); } }); go();
  })();

  // ---------------------------------------------------------------- 10 engine: a benchmark you run yourself
  $('#benchBtn').onclick = async e => {
    const b = e.currentTarget, out = $('#benchOut'), roster = card(), N = 200; b.disabled = true; let done = 0, ms = 0; const causes = { KO: 0, PIT: 0, COUNT: 0 }, wins = {}, secs = []; let judged = 0;
    const step = () => { const t0 = performance.now(); for (let k = 0; k < 10 && done < N; k++, done++) { const f = new S.Fight({ seed: 'bench-' + done, bots: roster }).run(); const r = f.result(); secs.push(r.seconds); if (r.judged) judged++; r.bots.forEach(x => { if (x.out) causes[x.out.cause]++; }); const wb = roster.find(x => String(x.id) === r.winner); const wn = wb ? S.WEAPONS[wb.w].name : '?'; wins[wn] = (wins[wn] || 0) + 1; }
      ms += performance.now() - t0; out.innerHTML = `${done} / ${N} fights · ${(ms / done).toFixed(2)} ms each`; if (done < N) return setTimeout(step, 0);
      secs.sort((p, q) => p - q); const tot = causes.KO + causes.PIT + causes.COUNT || 1, wmax = Math.max(...Object.values(wins));
      out.innerHTML = `<b>${N} fights in ${(ms / 1000).toFixed(2)} s</b> on this device · ${(ms / N).toFixed(2)} ms a fight · median length ${Arena.fmt(secs[N >> 1])} · judges ${judged}<div class="bars">` +
        Object.entries(causes).map(([k, v], i, all) => { const T = all.reduce((a, x) => a + x[1], 0) || 1, raw = all.map(x => x[1] / T * 100), fl = raw.map(Math.floor); let left = 100 - fl.reduce((a, b) => a + b, 0); raw.map((r, j) => [r - fl[j], j]).sort((a, b) => b[0] - a[0]).forEach(([, j]) => { if (left > 0 && all.some(x => x[1])) { fl[j]++; left--; } }); return `<div><span>Out by ${k}</span><i><s style="width:${v / tot * 100}%"></s></i><span>${fl[i]}%</span></div>`; }).join('') +
        Object.entries(wins).sort((p, q) => q[1] - p[1]).map(([k, v]) => `<div><span>Wins: ${k}</span><i><s style="width:${v / wmax * 100}%"></s></i><span>${v}</span></div>`).join('') + '</div>'; b.disabled = false; };
    step();
  };

  // ---------------------------------------------------------------- 11 fees
  function fees() {
    const c = D.cfg || {}, set = c.setup || { feeRate: 5000, creatorFeeRate: 5000, platformScale: 100000, burnScale: 900000 };
    const pf = c.padLive ? c.platformFee : set.feeRate / 1e4, cf = c.padLive ? c.creatorFee : set.creatorFeeRate / 1e4, prf = c.protocolFee != null ? c.protocolFee : 0.25, tot = Math.round((pf + cf + prf) * 1000) / 1000;
    $('#flowTotal').textContent = tot + '% fee'; $('#flowC').textContent = cf + '% · builds the bot'; $('#flowP').textContent = pf + '% · buys round winners'; $('#flowR').textContent = prf + '% protocol';
    $('#howCreatorFee').textContent = 'Creator fee on the curve: ' + cf + '%'; $('#feesRev').textContent = c.padLive ? 'Read from the chain' : 'The BATTLZ pad settings';
    const lp = c.lp || { platform: set.platformScale / 1e4, burn: set.burnScale / 1e4 };
    const rows = [['Creator fee, on the curve', cf + '%', 'To the creator’s fee vault, in SOL'], ['BATTLZ pot, on the curve', pf + '%', 'To the pad’s fee vault, then round winners'], ['Raydium protocol fee', prf + '%', 'LaunchLab global config'], ['Graduation', '85 SOL', 'Raised on the curve, then a Raydium CPMM pool'],
      ['LP at graduation', lp.burn + '% burned', lp.platform + '% locked as a fee key for the pad'], ['After graduation', c.cpmm ? c.cpmm.tradeFee + '% pool fee' + (c.cpmm.creatorFee ? ' + ' + c.cpmm.creatorFee + '%' : '') : 'CPMM pool fee', c.cpmm && c.cpmm.creatorFee ? 'The Raydium pool pays ' + c.cpmm.creatorFee + '% of every trade to the creator' : 'The creator keeps earning from the pool'], ['Supply', '1,000,000,000', '793.1M sold on the curve, 6 decimals']];
    if (c.migrateFee != null) rows.push(['Migration fee', num(c.migrateFee, 3) + ' SOL', 'Charged by Raydium at graduation']);
    $('#feeTable').innerHTML = rows.map(([a, b, d]) => `<div class="frow"><span>${esc(a)}<small>${esc(d)}</small></span><b>${esc(b)}</b></div>`).join('');
    const calc = () => { const v = +$('#calcVol').value; $('#calcV').textContent = num(v, 0) + ' SOL'; $('#calcC').textContent = num(v * cf / 100, 3) + ' SOL'; $('#calcP').textContent = num(v * pf / 100, 3) + ' SOL'; }; $('#calcVol').oninput = calc; calc();
    const A2 = [['LaunchLab program', c.program || 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj'], ['LaunchLab SOL config', c.config || '6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX'], ...(c.pad ? [['BATTLZ pad', c.pad]] : []), ...(c.tag ? [['BATTLZ register tag', c.tag]] : []), ...(c.cpConfig ? [['CPMM config at graduation', c.cpConfig]] : [])];
    $('#addrList').innerHTML = A2.map(([k, v]) => `<div class="arow"><span class="lbl">${esc(k)}</span><code>${esc(v)}</code><a href="${solscan(v)}" target="_blank" rel="noopener">SOLSCAN ↗</a></div>`).join('');
  }
  (function flowDots() { const g = $('#flowDots'), paths = ['#fp1', '#fp2', '#fp3'].map(s => $(s)); if (RM) return; const dots = [];
    for (let i = 0; i < 9; i++) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', 5); c.setAttribute('fill', i % 3 === 0 ? '#FF4A26' : '#141414'); g.appendChild(c); dots.push({ c, p: paths[i % 3], t: i / 9 }); }
    let last = 0; (function f(now) { requestAnimationFrame(f); const dt = Math.min(0.05, (now - last) / 1000); last = now; dots.forEach(d => { d.t = (d.t + dt * 0.35) % 1; const L = d.p.getTotalLength(), pt = d.p.getPointAtLength(L * d.t); d.c.setAttribute('cx', pt.x); d.c.setAttribute('cy', pt.y); d.c.setAttribute('opacity', d.t < 0.08 ? d.t / 0.08 : d.t > 0.92 ? (1 - d.t) / 0.08 : 1); }); })(0); })();

  // ---------------------------------------------------------------- token, end art
  function token() { const c = D.cfg || {}; if (!c.ca) return; $('#token').classList.remove('hide'); $('#caText').textContent = c.ca;
    $('#tokLinks').innerHTML = `<a class="btn red" href="https://raydium.io/launchpad/token/?mint=${c.ca}" target="_blank" rel="noopener">Buy on Raydium</a><a class="btn ghost" href="https://dexscreener.com/solana/${c.ca}" target="_blank" rel="noopener">Chart</a>${c.x ? `<a class="btn ghost" href="https://x.com/${esc(c.x)}" target="_blank" rel="noopener">X</a>` : ''}`;
    $('#caCopy').onclick = async () => { try { await navigator.clipboard.writeText(c.ca); toast('Address copied'); } catch (e) { toast(c.ca); } }; watch($('#token')); }
  $('#endArt').innerHTML = [[0, 0], [2, 3], [1, 2], [3, 4], [0, 5]].map(([c, w]) => BOT.side({ c, w })).join(''); $('#endArt').classList.add('anim');

  // ---------------------------------------------------------------- data
  async function loadBots(fresh) { try { const r = await api('bots', fresh ? '&t=' + Date.now() : ''); D.bots = r.bots || []; D.solUsd = r.solUsd; } catch (e) { D.bots = D.bots || []; } stats(); board(); document.dispatchEvent(new CustomEvent('bz:bots')); }
  const countTo = (el, v, d) => { const from = +el.dataset.v || 0; el.dataset.v = v; if (RM || from === v) { el.textContent = num(v, d); return; } const t0 = performance.now(); (function f(now) { const k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3); el.textContent = num(from + (v - from) * e, d); if (k < 1) requestAnimationFrame(f); })(t0); };
  function stats() { const B = D.bots; countTo($('#sBots'), B.length, 0); countTo($('#sSol'), B.reduce((s, b) => s + (b.graduated ? 0 : b.inCurve), 0), 2); countTo($('#sParts'), B.reduce((s, b) => s + b.parts.length, 0), 0); countTo($('#sGrad'), B.filter(b => b.graduated).length, 0); $('#botStats').classList.toggle('hide', !B.length);
    $('#ncCount').textContent = B.length + ' bots'; $('#ncFormat').textContent = fmtOf(B.length); $('#botsRev').textContent = 'Live from the chain · ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }); }
  window.BZ = { D, api, W, signSend, pickWallet, toast, esc, num, short, solscan, card, house, specOf, watch, openModal, closeModal, bars, ar, hero, loadBots, garage, labelOf: (N, id) => labelOf(N, id), showNight, showOfficial, loadFight, info, roundInfo, hm, A };
  (async function boot() {
    fees(); board(); showOfficial();
    const [cfg] = await Promise.all([api('cfg').catch(() => null), loadBots()]); D.cfg = cfg; fees(); token();
    const [next, rl] = await Promise.all([api('round', '&n=next').catch(() => null), api('rounds').catch(() => null)]); D.next = next; D.fights = (rl && rl.rounds) || [];
    if (D.fights.length) { D.newest = D.fights[0].n; try { D.last = await api('round', '&n=' + D.fights[0].n); } catch (e) {} }
    if (A.mode === 'last') showOfficial(); if (!hero.playing || D.bots.length >= 2) heroRun(); if (W.pk) garage(); document.dispatchEvent(new CustomEvent('bz:data'));
    setInterval(() => { if (!document.hidden) loadBots(); }, 30000);
  })();
})();
