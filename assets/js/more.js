// BATTLZ v2: live chain, forecast, duels, the register, the curve, engine checks, the bot page with trading, share cards, motion.
(function () {
  'use strict';
  const S = window.BZSIM, BOT = window.BZBOT, Arena = window.BZArena, Z = window.BZ; if (!Z) return;
  const { D, api, esc, num, short, solscan, toast } = Z;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ago = t => { const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? Math.floor(s) + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago'; };
  const inView = el => { const r = (typeof el === 'string' ? $(el) : el).getBoundingClientRect(); return r.bottom > -100 && r.top < innerHeight + 100; };
  const pct = (v, d) => (v * 100).toFixed(d == null ? 1 : d) + '%';
  const pcts = xs => { const t = xs.reduce((a, b) => a + b, 0) || 1, raw = xs.map(x => x / t * 100), fl = raw.map(Math.floor); let left = 100 - fl.reduce((a, b) => a + b, 0); // whole percents that add up to 100
    raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { fl[i]++; left--; } }); return xs.every(x => !x) ? xs.map(() => 0) : fl; };

  // ---------------------------------------------------------------- one worker, many jobs
  let WK = null, jid = 0; const jobs = new Map();
  function worker() { if (WK) return WK; WK = new Worker('/assets/js/worker.js?v=3'); WK.onmessage = e => { const f = jobs.get(e.data.id); if (f) { f(e.data); if (e.data.final) jobs.delete(e.data.id); } }; WK.onerror = () => toast('The fight worker stopped. Reload to try again.'); return WK; }
  function job(type, payload, cb) { const id = ++jid; jobs.set(id, cb); worker().postMessage(Object.assign({ id, type }, payload)); return id; }
  function stop(id) { if (id && WK) { WK.postMessage({ type: 'cancel', id }); jobs.delete(id); } }
  const roster = mod => { // the current card (or the house bots), optionally with one bot pumped
    if (D.bots.length < 2) return Z.house().map(h => ({ ...h, sol: h.k * 10 }));
    return D.bots.slice().sort((p, q) => q.inCurve - p.inCurve || (p.mint < q.mint ? -1 : 1)).map(b => { const sol = b.inCurve + (mod && mod.mint === b.mint ? mod.sol : 0), grad = b.graduated || sol >= 85;
      return { id: b.mint, name: b.name, symbol: b.symbol, c: b.c, w: b.w, k: S.classFor(sol, grad), parts: b.slots, sol: grad ? Math.max(85, sol) : sol }; }); };
  const lbl = b => b.symbol ? '$' + b.symbol : b.name;

  // ---------------------------------------------------------------- live chain strip
  const CH = { slot: 0, at: 0, ms: 400, hash: '' };
  function scramble(el, text) { if (RM) { el.textContent = text; return; } const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; let f = 0; const n = text.length;
    const it = setInterval(() => { f++; el.textContent = text.split('').map((c, i) => i < f * 2 ? c : chars[(Math.random() * chars.length) | 0]).join(''); if (f * 2 >= n) { clearInterval(it); el.textContent = text; } }, 28); }
  async function pollNet() { try { const n = await api('net'); CH.slot = n.slot; CH.at = performance.now(); CH.ms = n.slotMs || 400;
      $('#chTps').textContent = num(n.tps, 0) + (n.userTps ? ' · ' + num(n.userTps, 0) + ' non-vote' : '');
      if (n.epoch) { $('#chEpoch').textContent = n.epoch.n + ' · ' + Math.round(n.epoch.i / n.epoch.of * 100) + '%'; $('#chEpBar').style.width = (n.epoch.i / n.epoch.of * 100) + '%'; }
      if (n.blockhash && n.blockhash !== CH.hash) { CH.hash = n.blockhash; scramble($('#chHash'), n.blockhash); }
    } catch (e) { $('#chain').classList.add('hide'); } }
  setInterval(() => { if (!CH.slot || document.hidden) return; const s = CH.slot + Math.floor((performance.now() - CH.at) / CH.ms), el = $('#chSlot'), t = num(s, 0); if (el.textContent !== t) { el.textContent = t; el.classList.remove('tick-up'); void el.offsetWidth; el.classList.add('tick-up'); } }, 120);
  pollNet(); setInterval(() => { if (!document.hidden && inView('#chain')) pollNet(); }, 4000);

  // ---------------------------------------------------------------- the forecast
  const FC = { n: 1000, id: 0, mod: null, rows: new Map() };
  $$('#fcN button').forEach(b => b.onclick = () => { FC.n = +b.dataset.n; $$('#fcN button').forEach(x => x.classList.toggle('on', x === b)); });
  function forecast(mod) {
    stop(FC.id); FC.mod = mod || null; const R = roster(FC.mod); FC.R = R; const box = $('#fcRows'); box.innerHTML = ''; FC.rows.clear();
    R.forEach(b => { const el = document.createElement('div'); el.className = 'fc-row' + (FC.mod && FC.mod.mint === b.id ? ' what' : ''); el.innerHTML = `<span class="rk">–</span><span class="bt"><i style="background:${BOT.colorOf(b.id)}"></i><b>${esc(lbl(b))}</b></span><span class="cw">${S.CLASSES[b.k].name.replace('WEIGHT', '')} · ${S.WEAPONS[b.w].name}</span><span class="wbar"><i><s style="width:0"></s></i><b>0%</b></span><span class="m pl">–</span><span class="m ko">–</span>`; box.appendChild(el); FC.rows.set(b.id, el); });
    $('#fcGo').disabled = true; $('#fcMeta').textContent = R.length + ' bots' + (R.length > S.HEAT ? ' · heats' : '');
    FC.id = job('forecast', { roster: R, n: FC.n, seed: 'forecast-' + Date.now() }, m => {
      const done = Math.max(1, m.done), order = R.slice().sort((p, q) => (m.wins[q.id] || 0) - (m.wins[p.id] || 0) || (m.place[p.id] || 0) - (m.place[q.id] || 0)), top = (m.wins[order[0].id] || 0) / done;
      order.forEach((b, i) => { const el = FC.rows.get(b.id), w = (m.wins[b.id] || 0) / done; el.classList.toggle('lead', i === 0); $('.rk', el).textContent = i + 1; $('s', el).style.width = (top ? w / top * 100 : 0) + '%'; $('.wbar b', el).textContent = pct(w);
        $('.pl', el).textContent = m.place[b.id] ? (m.place[b.id] / done).toFixed(1) : '–'; $('.ko', el).textContent = ((m.kos[b.id] || 0) / done).toFixed(2); box.appendChild(el); });
      const k = m.done / m.n; $('#fcRing').style.strokeDashoffset = 326.7 * (1 - k); $('#fcPct').textContent = Math.round(k * 100) + '%'; $('#fcRate').textContent = num(m.done / Math.max(0.001, m.ms / 1000), 0) + ' fights/s';
      const o = m.outs, tot = (o.KO + o.PIT + o.COUNT) || 1, P = pcts([o.KO, o.COUNT, o.PIT]); $('#fcOuts').innerHTML = [['Knocked out', o.KO], ['Counted out', o.COUNT], ['Into the pit', o.PIT]].map(([a, v], i) => `<div><span>${a}</span><i><s style="width:${v / tot * 100}%"></s></i><span>${P[i]}%</span></div>`).join('') + `<div><span>Avg length</span><i></i><span>${Arena.fmt(m.avgSecs)}</span></div>`;
      if (m.final) { $('#fcGo').disabled = false; $('#fcGo').textContent = 'Run it again'; }
    });
  }
  $('#fcGo').onclick = () => forecast(FC.mod);
  // what if: pump one bot
  function whatRead() { const m = $('#wiBot').value, add = +$('#wiRange').value, b = D.bots.find(x => x.mint === m); $('#wiSol').textContent = '+' + add + ' SOL';
    if (!b) { $('#wiRead').textContent = 'The house bots have no curve. Launch bots to use this.'; return; }
    const k0 = S.classFor(b.inCurve, b.graduated), k1 = S.classFor(b.inCurve + add, b.graduated || b.inCurve + add >= 85);
    $('#wiRead').innerHTML = `$${esc(b.symbol)}: ${num(b.inCurve, 1)} → ${num(Math.min(85, b.inCurve + add), 1)} SOL · ${S.CLASSES[k0].name.replace('WEIGHT', '')} → <b class="r">${S.CLASSES[k1].name.replace('WEIGHT', '')}</b>${k1 > k0 ? ' ↑' : ''}`; }
  $('#wiRange').oninput = whatRead; $('#wiBot').onchange = whatRead;
  $('#wiGo').onclick = () => { const m = $('#wiBot').value, add = +$('#wiRange').value; if (!m) return; forecast(add > 0 ? { mint: m, sol: add } : null); $('#forecast').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); };
  // head to head
  let DU = 0; $('#duGo').onclick = () => { const R = roster(), a = R.find(x => x.id === $('#duA').value), b = R.find(x => x.id === $('#duB').value); if (!a || !b || a === b) { $('#duTxt').textContent = 'Pick two different bots.'; return; }
    stop(DU); $('#duGo').disabled = true; DU = job('duel', { a, b, n: 400 }, m => { const t = Math.max(1, m.wa + m.wb); $('#duBarA').style.width = (m.wa / t * 100) + '%'; $('#duBarB').style.width = (m.wb / t * 100) + '%';
      const h = m.how, E = pcts([h.KO, h.COUNT, h.PIT, h.JUDGES]), pa = Math.round(m.wa / m.done * 100), pb = m.wa + m.wb >= m.done ? 100 - pa : Math.round(m.wb / m.done * 100); $('#duTxt').innerHTML = `<b class="r">${esc(lbl(a))} ${pa}%</b> · <b>${esc(lbl(b))} ${pb}%</b> · ${m.done} duels · avg ${Arena.fmt(m.avgSecs)}<br>Ends by KO ${E[0]}%, count ${E[1]}%, pit ${E[2]}%, judges ${E[3]}%`;
      if (m.final) $('#duGo').disabled = false; }); };
  function fillSelects() { const R = roster(), o = R.map(b => `<option value="${b.id}">${esc(lbl(b))} · ${S.CLASSES[b.k].name.replace('WEIGHT', '')}</option>`).join('');
    const keep = [$('#duA').value, $('#duB').value, $('#wiBot').value]; $('#duA').innerHTML = o; $('#duB').innerHTML = o; $('#wiBot').innerHTML = D.bots.length >= 2 ? o : '<option value="">House bots</option>';
    if (keep[0]) $('#duA').value = keep[0]; if (keep[1]) $('#duB').value = keep[1]; else if (R[1]) $('#duB').value = R[1].id; if (keep[2]) $('#wiBot').value = keep[2]; whatRead(); }
  // run a small forecast by itself when the sheet comes into view
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); FC.n = 300; forecast(); FC.n = 1000; } }, { rootMargin: '0px 0px -30% 0px' }).observe($('#forecast'));

  // ---------------------------------------------------------------- the register: a live feed of memos
  const seen = new Set();
  async function pollFeed() { let r; try { r = await api('feed'); } catch (e) { return; }
    const ol = $('#regFeed'), first = !seen.size; if (r.feed.length) { const em = $('.re-empty', ol); if (em) em.remove(); }
    const fresh = r.feed.filter(e => !seen.has(e.sig + e.k)); fresh.reverse().forEach((e, i) => { seen.add(e.sig + e.k); const li = document.createElement('li'); li.className = 're'; if (first) li.style.animationDelay = Math.min(i, 12) * 40 + 'ms';
      const ic = { bot: 'BOT', part: '0' + (e.part || ''), film: 'FILM', pot: 'POT', burn: 'BURN', duel: 'VS' }[e.k], tk = '$' + esc(e.symbol || '');
      const what = e.k === 'bot' ? `<b>Bot #${String(e.n).padStart(3, '0')} ${tk}</b> joined the pad<small>${S.CHASSIS[e.c].name} · ${S.WEAPONS[e.w].full} · ${ago(e.t)}</small>`
        : e.k === 'part' ? `<b>${tk}</b> posted ${esc(S.PARTS[e.part - 1].name)}: ${esc(e.item)}<small>$${num(e.usd)} · ${ago(e.t)}</small>`
        : e.k === 'film' ? `<b>${tk}</b> posted a film: ${esc(e.title || 'untitled')}<small>${ago(e.t)}</small>`
        : e.k === 'duel' ? `<b>${tk}</b> challenged <b>$${esc(e.vsSymbol || '')}</b> to a battle<small>${ago(e.t)}</small>`
        : e.k === 'pot' ? `<b>The pot bought ${tk}</b> for ${num(e.sol, 3)} SOL<small>Round #${esc(e.f)} · ${ago(e.t)}</small>` : `<b>Burned ${tk}</b> bought with the pot<small>Round #${esc(e.f)} · ${ago(e.t)}</small>`;
      li.innerHTML = `<span class="ic ${e.k}">${ic}</span><div>${what}</div><a class="tx" href="${solscan(e.sig, 'tx')}" target="_blank" rel="noopener">TX ↗</a>`; ol.prepend(li); });
    $('#regCount').textContent = r.feed.length + ' latest'; const T = r.totals; count($('#rgBots'), T.bots, 0); count($('#rgParts'), T.parts, 0); count($('#rgUsd'), T.usd, 0, '$'); count($('#rgCreators'), T.creators, 0);
    const mx = Math.max(1, ...r.bySlot.map(x => x.usd)); $('#rgSlots').innerHTML = r.bySlot.map(x => `<div><span>0${x.n} ${S.PARTS[x.n - 1].name}</span><i><s data-w="${x.usd / mx * 100}"></s></i><em>$${num(x.usd, 0)}</em></div>`).join('');
    requestAnimationFrame(() => $$('#rgSlots s').forEach(s => s.style.width = s.dataset.w + '%'));
    const top = D.bots.slice().sort((p, q) => q.slots.length - p.slots.length || q.parts.length - p.parts.length).slice(0, 6); $('#rgTop').innerHTML = top.length ? top.map(b => `<li data-m="${b.mint}"><span>$${esc(b.symbol)} · ${esc(b.name)}</span><em>${b.slots.length}/6</em></li>`).join('') : '<li style="list-style:none;color:var(--mut)">No parts yet.</li>';
    $$('#rgTop li[data-m]').forEach(li => li.onclick = () => sheet(li.dataset.m)); }
  function count(el, v, d, pre) { const from = +el.dataset.v || 0; el.dataset.v = v; if (RM || from === v) { el.textContent = (pre || '') + num(v, d); return; } const t0 = performance.now(); (function f(now) { const k = Math.min(1, (now - t0) / 1000), e = 1 - Math.pow(1 - k, 3); el.textContent = (pre || '') + num(from + (v - from) * e, d); if (k < 1) requestAnimationFrame(f); })(t0); }
  let feedAt = 0; const feedNow = () => { if (Date.now() - feedAt > 5000) { feedAt = Date.now(); pollFeed(); } };
  setInterval(() => { if (!document.hidden && inView('#register')) feedNow(); }, 20000);
  new IntersectionObserver(es => { if (es[0].isIntersecting) feedNow(); }).observe($('#register'));

  // ---------------------------------------------------------------- the curve
  const CP = () => { const c = D.cfg && D.cfg.curve; return c ? { vA: +c.vA / 1e6, vB: +c.vB / 1e9, sell: +c.sell / 1e6, supply: +c.supply / 1e6, raise: +c.raise / 1e9 } : { vA: 1073025605.596382, vB: 30.000852951, sell: 793.1e6, supply: 1e9, raise: 85 }; };
  const at = (P, x) => { const k = P.vA * P.vB, left = k / (P.vB + x), price = (P.vB + x) / left; return { price, mcap: price * P.supply, sold: P.vA - left }; };
  const BANDS = [[0, 1, 'FAIRY'], [1, 5, 'ANT'], [5, 20, 'BEETLE'], [20, 45, 'HOBBY'], [45, 85, 'FEATHER']];
  function curveSvg(svg, x, opt) { // price (as market cap in SOL) against SOL raised, the weight classes as bands
    opt = opt || {}; const P = CP(), W = opt.w || 900, H = opt.h || 380, L = 58, R = 20, T = 18, B = 40, pw = W - L - R, ph = H - T - B, top = at(P, P.raise).mcap * 1.06, X = v => L + v / P.raise * pw, Y = m => T + ph - m / top * ph;
    let g = `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="#FBF9F3" stroke="#141414" stroke-width="1.5"/>`;
    BANDS.forEach(([a, b, n], i) => { g += `<g class="band"><rect x="${X(a)}" y="${T}" width="${X(b) - X(a)}" height="${ph}" fill="${i % 2 ? 'rgba(20,20,20,.045)' : 'rgba(20,20,20,.015)'}"/>${X(b) - X(a) > 36 ? `<text x="${(X(a) + X(b)) / 2}" y="${T + 16}" text-anchor="middle">${n}</text>` : ''}</g>`; });
    for (let m = 0; m <= top; m += top > 300 ? 100 : 50) g += `<path d="M${L} ${Y(m)}H${L + pw}" stroke="rgba(20,20,20,.1)"/><text x="${L - 8}" y="${Y(m) + 4}" text-anchor="end">${m}</text>`;
    [0, 5, 20, 45, 85].forEach(v => g += `<text x="${X(v)}" y="${T + ph + 18}" text-anchor="middle">${v}</text>`);
    g += `<text x="${L + pw / 2}" y="${H - 4}" text-anchor="middle">SOL raised on the curve</text><text x="14" y="${T + ph / 2}" transform="rotate(-90 14 ${T + ph / 2})" text-anchor="middle">Market cap, SOL</text>`;
    let d = ''; for (let i = 0; i <= 120; i++) { const v = P.raise * i / 120; d += (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(at(P, v).mcap).toFixed(1); }
    g += `<path d="${d}" fill="none" stroke="#141414" stroke-width="3" class="cv-line"/><path d="M${X(P.raise)} ${T}V${T + ph}" stroke="#FF4A26" stroke-width="2" stroke-dasharray="6 5"/><text x="${X(P.raise) - 6}" y="${T + 32}" text-anchor="end" style="fill:#FF4A26;font-weight:600">GRADUATION · HEAVY</text>`;
    (opt.dots || []).forEach(b => { const v = Math.min(P.raise, b.v); g += `<g><circle cx="${X(v)}" cy="${Y(at(P, v).mcap)}" r="5" fill="${b.color}" stroke="#141414" stroke-width="1.5"/>${opt.labels !== false ? `<text x="${X(v) + 7}" y="${Y(at(P, v).mcap) - 7}" style="font-size:10px">${esc(b.t)}</text>` : ''}</g>`; });
    if (x != null) { const v = Math.min(P.raise, Math.max(0, x)), p = at(P, v); g += `<path d="M${X(v)} ${T}V${T + ph}M${L} ${Y(p.mcap)}H${L + pw}" stroke="#FF4A26" stroke-width="1.2" stroke-dasharray="4 4"/><circle cx="${X(v)}" cy="${Y(p.mcap)}" r="9" fill="#FF4A26" stroke="#141414" stroke-width="2"><animate attributeName="r" values="8;11;8" dur="1.4s" repeatCount="indefinite"/></circle>`; }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g; return { P, X, Y };
  }
  function curveRead() { const x = +$('#cvSlider').value, P = CP(), p = at(P, x), k = S.classFor(x, x >= 85);
    curveSvg($('#curveSvg'), x, { dots: D.bots.filter(b => !b.graduated).map(b => ({ v: b.inCurve, color: BOT.colorOf(b.mint), t: '$' + b.symbol })) });
    $('#cvRead').innerHTML = `<div><span>Price</span><b>${(p.price * 1e6).toFixed(4)} SOL / 1M</b></div><div><span>Market cap</span><b>${num(p.mcap, 1)} SOL</b></div><div><span>Sold</span><b>${num(p.sold / 1e6, 1)}M · ${pct(p.sold / P.sell, 0)}</b></div><div><span>Class</span><b>${S.CLASSES[k].name.replace('WEIGHT', '')}</b></div>`;
    $('#cvFormula').innerHTML = `<div><b>k = vA × vB</b>vA = ${num(P.vA, 0)} tokens<br>vB = ${num(P.vB, 4)} SOL</div><div><b>price = (vB + x)² ÷ k</b>at x = ${x} SOL: ${(p.price * 1e9).toFixed(3)} lamports a token</div><div><b>out = (vA − sold) − k ÷ (vB + x + Δ)</b>tokens for a buy of Δ SOL, after the 1.25% fee</div>`; }
  $('#cvSlider').oninput = curveRead;
  function donut() { const P = CP(), sold = P.sell / P.supply, C = 2 * Math.PI * 80; const seg = (frac, off, col, w) => `<circle cx="110" cy="110" r="80" fill="none" stroke="${col}" stroke-width="${w || 34}" stroke-dasharray="${frac * C} ${C}" stroke-dashoffset="${-off * C}" transform="rotate(-90 110 110)"/>`;
    $('#donut').innerHTML = seg(1, 0, '#E9E4D8') + seg(sold, 0, '#141414') + seg(1 - sold, sold, '#FF4A26') + `<text x="110" y="106" text-anchor="middle" style="font:700 22px Mono,monospace">1B</text><text x="110" y="126" text-anchor="middle" style="font:500 10px Mono,monospace;fill:#77736A">SUPPLY</text>`;
    $('#spLegend').innerHTML = `<div><i style="background:#141414"></i><span>Sold on the bonding curve<small>Bought by traders until 85 SOL is raised</small></span><b>${num(P.sell / 1e6, 1)}M · ${pct(sold, 2)}</b></div><div><i style="background:#FF4A26"></i><span>Into the Raydium pool at graduation<small>Paired with the raised SOL in a CPMM pool</small></span><b>${num((P.supply - P.sell) / 1e6, 1)}M · ${pct(1 - sold, 2)}</b></div><div><i style="background:#E9E4D8"></i><span>The pool's LP tokens<small>${D.cfg && D.cfg.lp ? D.cfg.lp.burn : 90}% burned, ${D.cfg && D.cfg.lp ? D.cfg.lp.platform : 10}% locked as a fee key for the pad</small></span><b>LP</b></div>`; }

  // ---------------------------------------------------------------- engine: the file you run, and the one the server runs
  async function hashCheck() { try { const buf = await (await fetch('/assets/js/sim.js?v=3', { cache: 'no-store' })).arrayBuffer(); const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
      $('#hashLocal').textContent = h; const sv = D.cfg && D.cfg.engineHash; $('#hashServer').textContent = sv || '—';
      if (sv) { const ok = sv === h; $('#hashMatch').textContent = ok ? '✓ The same file. Same engine, same fights.' : '✗ Different files. This page runs another engine version.'; $('#hashMatch').className = 'match ' + (ok ? 'ok' : 'no'); } } catch (e) { $('#hashLocal').textContent = 'Needs a secure page (https)'; } }
  $('#selfTest').onclick = () => { const R = roster(), seed = 'self-test-' + Math.floor(Date.now() / 1000), main = new S.Fight({ seed, bots: R }).run().result();
    $('#selfOut').textContent = 'Running…'; job('hash', { seed, roster: R }, m => { const all = [main.hash, m.h1, m.h2], ok = all.every(h => h === all[0]);
      $('#selfOut').innerHTML = `Seed “${esc(seed)}”, ${R.length} bots, ${num(m.steps, 0)} steps. Page: ${main.hash} · worker: ${m.h1} · worker, roster reversed: ${m.h2}. ${ok ? '<b style="color:#3ad17a">✓ One hash.</b>' : '<b class="r">✗ Hashes differ.</b>'}`; }); };
  $('#benchBtn').onclick = e => { const b = e.currentTarget, out = $('#benchOut'), R = roster(); b.disabled = true; out.textContent = 'Starting the worker…';
    job('bench', { roster: R, n: 200 }, m => { if (!m.final) { out.innerHTML = `${m.done} / ${m.n} fights · ${(m.ms / m.done).toFixed(2)} ms each`; return; }
      const tot = (m.outs.KO + m.outs.PIT + m.outs.COUNT) || 1, wmax = Math.max(...Object.values(m.byW));
      out.innerHTML = `<b>${m.n} fights in ${(m.ms / 1000).toFixed(2)} s</b> in a worker on this device · ${(m.ms / m.n).toFixed(2)} ms a fight · median ${Arena.fmt(m.median)} · judges ${m.judged}<div class="bars">` +
        Object.entries(m.outs).map(([k, v], i, all) => `<div><span>Out by ${k}</span><i><s style="width:${v / tot * 100}%"></s></i><span>${pcts(all.map(x => x[1]))[i]}%</span></div>`).join('') +
        Object.entries(m.byW).sort((p, q) => q[1] - p[1]).map(([k, v]) => `<div><span>Wins: ${k}</span><i><s style="width:${v / wmax * 100}%"></s></i><span>${v}</span></div>`).join('') + '</div>'; b.disabled = false; }); };

  // ---------------------------------------------------------------- arena: HP timeline, next KO, share card
  const TL = { d: null, last: 0 };
  function buildTL() { const ar = Z.ar; if (!ar.spec) return; const f = new S.Fight({ seed: ar.spec.seed, bots: ar.spec.bots, events: true }), ser = f.b.map(() => [1]);
    while (!f.over) { f.tick(); if (f.step % 20 === 0) f.b.forEach((b, i) => ser[i].push(Math.max(0, b.hp / b.st.hpMax))); }
    f.b.forEach((b, i) => ser[i].push(Math.max(0, b.hp / b.st.hpMax)));
    TL.d = { ser, outs: f.events.filter(e => e.k === 'ko' || e.k === 'pit' || e.k === 'count').map(e => ({ s: e.s, i: e.t })), steps: f.step, ids: f.b.map(b => b.id), hits: f.events.filter(e => e.k === 'hit' && e.d > 6).map(e => e.s) }; drawTL(true); }
  function drawTL(force) { const cv = $('#aTimeline'), d = TL.d; if (!d) return; const now = performance.now(); if (!force && now - TL.last < 66) return; TL.last = now;
    const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; } const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const X = s => s / d.steps * (W - 2) + 1, Y = v => 8 + (1 - v) * (H - 18), cs = getComputedStyle(cv), ink = cs.getPropertyValue('--ink').trim() || '#141414', paper = cs.getPropertyValue('--paper').trim() || '#FBF9F3', line = cs.getPropertyValue('--line').trim() || 'rgba(20,20,20,.1)';
    c.strokeStyle = line; c.lineWidth = 1; for (let t = 0; t <= d.steps; t += 60 * 30) { c.beginPath(); c.moveTo(X(t), 0); c.lineTo(X(t), H); c.stroke(); }
    d.hits.forEach(s => { c.fillStyle = 'rgba(255,74,38,.22)'; c.fillRect(X(s), H - 6, 1.5, 6); });
    const cur = Z.ar.f ? Z.ar.f.step : 0;
    d.ser.forEach((sr, i) => { const col = (Z.ar.meta.get(d.ids[i]) || {}).color || ink; c.strokeStyle = col === '#2B2B2B' ? ink : col; c.globalAlpha = 0.9; c.lineWidth = 1.6; c.beginPath();
      sr.forEach((v, k) => { const s = Math.min(d.steps, k * 20); k ? c.lineTo(X(s), Y(v)) : c.moveTo(X(s), Y(v)); }); c.stroke(); }); c.globalAlpha = 1;
    d.outs.forEach(o => { c.fillStyle = '#FF4A26'; c.fillRect(X(o.s) - 1, 0, 2, 9); });
    c.globalAlpha = 0.6; c.fillStyle = paper; c.fillRect(X(cur), 0, W - X(cur), H); c.globalAlpha = 1; c.strokeStyle = ink; c.lineWidth = 2; c.beginPath(); c.moveTo(X(cur), 0); c.lineTo(X(cur), H); c.stroke();
    $('#tlNow').textContent = Arena.fmt(cur / S.HZ) + ' / ' + Arena.fmt(d.steps / S.HZ) + ' · ' + d.outs.length + ' out'; }
  Z.ar.on('load', buildTL); Z.ar.on('tick', () => drawTL()); Z.ar.on('seek', () => drawTL(true)); addEventListener('resize', () => drawTL(true)); buildTL();
  $('#aTimeline').onclick = e => { if (!TL.d) return; const r = e.currentTarget.getBoundingClientRect(); Z.ar.pause(); Z.ar.seek(Math.round((e.clientX - r.left) / r.width * TL.d.steps)); };
  $('#aNextKo').onclick = () => { if (!TL.d) return; const cur = Z.ar.f.step, o = TL.d.outs.find(x => x.s > cur + 6); if (!o) { toast('No more knockouts in this fight.'); return; } Z.ar.seek(Math.max(0, o.s - 150)); Z.ar.speed = 1; $$('#aSpeed button').forEach(x => x.classList.toggle('on', x.dataset.s === '1')); Z.ar.play(); };
  $('#aShare').onclick = () => shareCard();
  async function shareCard() {
    const ar = Z.ar; if (!ar.spec) return; const r = new S.Fight({ seed: ar.spec.seed, bots: ar.spec.bots }).run().result(), w = ar.spec.bots.find(b => String(b.id) === r.winner) || {};
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 630; const c = cv.getContext('2d');
    c.fillStyle = '#F1EDE3'; c.fillRect(0, 0, 1200, 630); for (let i = 0; i <= 1200; i += 20) { c.strokeStyle = i % 100 === 0 ? 'rgba(20,20,20,.1)' : 'rgba(20,20,20,.045)'; c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 630); c.stroke(); } for (let i = 0; i <= 630; i += 20) { c.strokeStyle = i % 100 === 0 ? 'rgba(20,20,20,.1)' : 'rgba(20,20,20,.045)'; c.beginPath(); c.moveTo(0, i); c.lineTo(1200, i); c.stroke(); }
    const img = s => new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
    const bot = await img(BOT.side({ c: w.c, w: w.w }).replace('<svg ', '<svg width="560" height="560" ')), logo = await img(await (await fetch('/favicon.svg')).text());
    if (bot) c.drawImage(bot, 620, 40, 560, 560); if (logo) c.drawImage(logo, 64, 56, 52, 52);
    c.fillStyle = '#141414'; c.font = '600 20px Mono, monospace'; c.fillText('B A T T L Z', 130, 90);
    c.fillStyle = '#FF4A26'; c.font = '600 18px Mono, monospace'; const tg = $('#aTag').textContent; c.fillText((/^ROUND/.test(tg) ? tg : tg === 'BATTLE' ? 'BATTLE' : 'PRACTICE FIGHT') + ' · ' + (r.judged ? 'JUDGES’ DECISION' : ar.spec.bots.length === 2 ? 'WINNER' : 'LAST ONE STANDING'), 64, 180);
    c.fillStyle = '#141414'; c.font = '700 96px Inter, sans-serif'; c.fillText(lbl(w).slice(0, 11), 60, 280); c.font = '500 30px Inter, sans-serif'; c.fillStyle = '#3a3936'; c.fillText((w.name || '').slice(0, 28), 64, 326);
    c.font = '500 19px Mono, monospace'; c.fillText(`${ar.spec.bots.length} bots · won at ${Arena.fmt(r.seconds)} · ${S.WEAPONS[w.w] ? S.WEAPONS[w.w].full : ''}`, 64, 400);
    c.fillText('Seed ' + String(ar.spec.seed).slice(0, 26), 64, 436); c.fillText('Replay hash ' + r.hash, 64, 472);
    c.fillStyle = '#141414'; c.fillRect(64, 520, 470, 50); c.fillStyle = '#F1EDE3'; c.font = '600 18px Mono, monospace'; c.fillText('Every coin builds a fighting robot.', 82, 552);
    const url = cv.toDataURL('image/png'), text = ar.spec.bots.length === 2 ? `${lbl(w)} won a battle on BATTLZ in ${Arena.fmt(r.seconds)}. Replay hash ${r.hash}.` : `${lbl(w)} was the last one standing on BATTLZ. ${ar.spec.bots.length} bots, ${Arena.fmt(r.seconds)}. Replay hash ${r.hash}.`;
    $('#botSheet').innerHTML = `<div class="share"><h3 style="margin-bottom:12px">Share this fight</h3><img src="${url}" alt="Share card" style="width:100%;border:1.5px solid #141414;border-radius:6px"><div class="cta" style="margin-top:14px"><a class="btn red" download="battlz-${esc((w.symbol || 'fight').toLowerCase())}.png" href="${url}">Download the card</a><a class="btn ghost" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(text + ' ' + location.origin)}">Post on X</a></div></div>`; Z.openModal('#botModal'); }

  // ---------------------------------------------------------------- launch: test the build against the card
  let PV = 0; document.addEventListener('bz:build', () => { stop(PV); $('#pvTestOut').innerHTML = ''; });
  $('#pvTest').onclick = () => { const c = +$('#pickC .opt.on').dataset.c, w = +$('#pickW .opt.on').dataset.w, buy = +$('#lBuy').value || 0, k = S.classFor(buy * 0.98, false);
    const me = { id: 'your-build', name: $('#lName').value.trim() || 'Your bot', symbol: ($('#lSym').value || 'YOU').toUpperCase(), c, w, k, parts: [], sol: buy };
    const R = roster().slice(0, S.HEAT - 1).concat([me]); stop(PV); $('#pvTestOut').textContent = 'Running 300 practice fights…';
    PV = job('forecast', { roster: R, n: 300, seed: 'buildtest-' + c + w + k }, m => { const done = Math.max(1, m.done), wn = (m.wins[me.id] || 0) / done, pl = m.place[me.id] / done, best = R.reduce((a, b) => (m.wins[b.id] || 0) > (m.wins[a.id] || 0) ? b : a, R[0]);
      $('#pvTestOut').innerHTML = `<div class="wbar"><i><s style="width:${Math.min(100, wn * 400)}%"></s></i><b>${pct(wn)}</b></div>${m.done} fights against ${R.length - 1} bots as a ${S.CLASSES[k].name.toLowerCase()} with no parts: wins ${pct(wn)}, average place ${pl.toFixed(1)} of ${R.length}. Favorite: ${esc(lbl(best))} at ${pct((m.wins[best.id] || 0) / done)}.${m.final ? ' Buys and parts change this before the next round.' : ''}`; }); };

  // ---------------------------------------------------------------- the bot page: overview, trading, build sheet, duel
  const sheet = mint => { const b = D.bots.find(x => x.mint === mint); if (!b) return; const st = S.stats({ c: b.c, w: b.w, k: b.k, parts: b.slots });
    $('#botSheet').innerHTML = `<div class="bp"><div class="sheet-top"><div class="art anim">${BOT.side({ c: b.c, w: b.w })}</div><div><span class="lbl">Bot #${String(b.n).padStart(3, '0')} · ${S.CLASSES[b.k].name} · ${b.slots.length}/6 parts</span><h3>${esc(b.name)}</h3><span class="tk">$${esc(b.symbol)}</span>
      <div class="pv-spec" style="padding:12px 0 0">${Z.bars(st)}</div>
      <div class="links2"><a href="https://raydium.io/launchpad/token/?mint=${b.mint}" target="_blank" rel="noopener">Raydium ↗</a><a href="https://dexscreener.com/solana/${b.mint}" target="_blank" rel="noopener">Chart ↗</a><a href="${solscan(b.mint, 'token')}" target="_blank" rel="noopener">Solscan ↗</a>${b.x ? `<a href="https://x.com/${esc(b.x)}" target="_blank" rel="noopener">X ↗</a>` : ''}</div><button class="btn red sm" style="margin-top:14px" data-challenge="${b.mint}">Challenge $${esc(b.symbol)} to a battle</button></div></div>
      <div class="bp-tabs"><button class="on" data-t="ov">Curve</button><button data-t="tr">${b.graduated ? 'Trade' : 'Buy / sell'}</button><button data-t="bs">Build sheet</button><button data-t="du">Odds</button></div><div id="bpBody"></div></div>`;
    const tabs = { ov: () => overview(b), tr: () => trade(b), bs: () => build(b), du: () => duel(b) };
    $$('.bp-tabs button').forEach(t => t.onclick = () => { $$('.bp-tabs button').forEach(x => x.classList.toggle('on', x === t)); tabs[t.dataset.t](); }); overview(b); Z.openModal('#botModal'); };
  window.BZX = { sheet };
  function overview(b) { const P = CP(), x = b.graduated ? 85 : b.inCurve, k = b.k, next = k < 5 ? (k < 4 ? S.CLASSES[k + 1].min : 85) : null;
    $('#bpBody').innerHTML = `<svg class="mini-curve" id="bpCurve"></svg><div class="lastcard" style="margin-top:12px"><div><span class="lbl">SOL in curve</span><b>${b.graduated ? 'Graduated' : num(b.inCurve, 3)}</b></div><div><span class="lbl">Market cap</span><b>${b.mcapUsd ? '$' + num(b.mcapUsd, 0) : num(b.mcapSol, 1) + ' SOL'}</b></div><div><span class="lbl">To graduation</span><b>${b.graduated ? 'Done' : num(85 - b.inCurve, 2) + ' SOL'}</b></div><div><span class="lbl">Next class</span><b>${next == null ? 'Top class' : S.CLASSES[k + 1].name.replace('WEIGHT', '') + ' at ' + next + ' SOL'}</b></div></div>
      <p class="note" style="margin-top:10px">Its class in a round or a battle is set by the SOL in this curve at that block. ${next != null && !b.graduated ? `${num(next - b.inCurve, 2)} more SOL in the curve moves it up a class.` : ''}</p>`;
    curveSvg($('#bpCurve'), x, { w: 820, h: 300, dots: [] }); }
  function build(b) { $('#bpBody').innerHTML = `<div class="plist">${S.PARTS.map(p => { const r = b.parts.filter(x => x.n === p.n); return `<div><span class="pn">0${p.n}</span><div><b>${p.name}</b>${r.length ? r.map(x => `<small>${esc(x.item)} · $${num(x.usd)} · <a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">store</a>${x.proof ? ` · <a href="${esc(x.proof)}" target="_blank" rel="noopener nofollow">receipt</a>` : ''} · <a href="${solscan(x.sig, 'tx')}" target="_blank" rel="noopener">tx</a></small>`).join('') : `<small>${esc(p.what)} · ${esc(p.effect)}</small>`}</div><span class="lbl">${r.length ? '✓ posted' : 'open'}</span></div>`; }).join('')}</div>
    ${b.films.length ? `<div class="plist" style="margin-top:12px">${b.films.map(f => `<div><span class="pn">▶</span><div><b>${esc(f.title || 'Film')}</b><small>${ago(f.t)}</small></div><a href="${esc(f.url)}" target="_blank" rel="noopener nofollow">watch ↗</a></div>`).join('')}</div>` : ''}
    <p class="note" style="margin-top:12px">Creator <a class="r" href="${solscan(b.creator)}" target="_blank" rel="noopener">${short(b.creator)}</a> · registered <a class="r" href="${solscan(b.reg.sig, 'tx')}" target="_blank" rel="noopener">${ago(b.reg.t)}</a></p>`; }
  function duel(b) { const R = roster(); $('#bpBody').innerHTML = `<div class="row2"><select id="bdO">${R.filter(x => x.id !== b.mint).map(x => `<option value="${x.id}">${esc(lbl(x))} · ${S.CLASSES[x.k].name.replace('WEIGHT', '')}</option>`).join('')}</select><button class="btn ink" id="bdGo">Run 400 duels</button></div><div class="duel"><div class="dbar"><i id="bdA"></i><i id="bdB"></i></div><p id="bdT">One against one, 400 seeds, the same engine as Friday.</p></div>`;
    $('#bdGo').onclick = () => { const a = R.find(x => x.id === b.mint), o = R.find(x => x.id === $('#bdO').value); if (!a || !o) return; $('#bdGo').disabled = true;
      job('duel', { a, b: o, n: 400 }, m => { const t = Math.max(1, m.wa + m.wb); $('#bdA').style.width = (m.wa / t * 100) + '%'; $('#bdB').style.width = (m.wb / t * 100) + '%'; const pa = Math.round(m.wa / m.done * 100), pb = m.wa + m.wb >= m.done ? 100 - pa : Math.round(m.wb / m.done * 100); $('#bdT').innerHTML = `<b class="r">${esc(lbl(a))} ${pa}%</b> · ${esc(lbl(o))} ${pb}% · ${m.done} duels · avg ${Arena.fmt(m.avgSecs)}`; if (m.final) $('#bdGo').disabled = false; }); }; }
  function trade(b) {
    if (b.graduated) { $('#bpBody').innerHTML = `<p>$${esc(b.symbol)} graduated: it trades in a Raydium CPMM pool now. Its creator still earns from every trade there.</p><div class="cta"><a class="btn red" href="https://raydium.io/swap/?inputMint=sol&outputMint=${b.mint}" target="_blank" rel="noopener">Trade on Raydium ↗</a><a class="btn ghost" href="https://jup.ag/tokens/${b.mint}" target="_blank" rel="noopener">Jupiter ↗</a></div>`; return; }
    const T = { side: 'buy' };
    $('#bpBody').innerHTML = `<div class="trade"><div class="tr-form"><div class="tr-side"><button class="buy on" data-s="buy">Buy</button><button class="sell" data-s="sell">Sell</button></div>
      <label class="fl"><span class="lbl" id="trUnit">Amount, SOL</span><input id="trAmt" type="number" min="0" step="0.01" placeholder="0.5"></label><div class="quick" id="trQuick"></div>
      <label class="fl"><span class="lbl">Slippage</span><select id="trSlip"><option value="100">1%</option><option value="150" selected>1.5%</option><option value="300">3%</option><option value="500">5%</option></select></label>
      <button class="btn red" id="trGo">Buy $${esc(b.symbol)}</button><p class="lmsg" id="trMsg"></p></div>
      <div class="qt" id="trQ"><span class="lbl">Quote from the curve</span><p class="note">Enter an amount. The quote uses the pool, the LaunchLab config and the pad's fees, read from the chain.</p></div></div>`;
    const quick = () => { $('#trQuick').innerHTML = T.side === 'buy' ? [0.1, 0.5, 1, 5].map(v => `<button data-v="${v}">${v} SOL</button>`).join('') : [25, 50, 100].map(v => `<button data-p="${v}">${v}%</button>`).join('');
      $$('#trQuick button').forEach(q => q.onclick = async () => { if (q.dataset.v) $('#trAmt').value = q.dataset.v; else { const h = await holding(); $('#trAmt').value = h ? Math.floor(h.tokens * +q.dataset.p / 100) : ''; } qte(); }); };
    const holding = async () => { if (!Z.W.pk) { await Z.pickWallet(); if (!Z.W.pk) return null; } try { return await api('hold', '&w=' + Z.W.pk + '&m=' + b.mint); } catch (e) { return null; } };
    $$('.tr-side button').forEach(x => x.onclick = () => { T.side = x.dataset.s; $$('.tr-side button').forEach(y => y.classList.toggle('on', y === x)); $('#trUnit').textContent = T.side === 'buy' ? 'Amount, SOL' : 'Amount, $' + b.symbol; $('#trGo').textContent = (T.side === 'buy' ? 'Buy $' : 'Sell $') + b.symbol; $('#trAmt').value = ''; quick(); qte(); });
    let qt = 0; const qte = () => { clearTimeout(qt); qt = setTimeout(async () => { const inp = $('#trAmt'), Q = $('#trQ'); if (!inp || !Q) return; const v = +inp.value; if (!(v > 0)) return;
      try { const r = await api('quote', `&m=${b.mint}&side=${T.side}&amt=${v}`), k0 = S.classFor(b.inCurve, false), k1 = S.classFor(r.rBafter, r.rBafter >= 85);
        Q.innerHTML = `<span class="lbl">Quote from the curve</span>` + (T.side === 'buy' ? `<div class="kv"><span>You get</span><b>${num(r.out, 0)} $${esc(b.symbol)}</b></div><div class="kv"><span>You pay</span><b>${num(r.inSol, 4)} SOL</b></div>` : `<div class="kv"><span>You get</span><b>${num(r.outSol, 4)} SOL</b></div>`) +
          `<div class="kv"><span>To the creator</span><b>${num(r.fee.creator, 5)} SOL</b></div><div class="kv"><span>To the pot</span><b>${num(r.fee.pot, 5)} SOL</b></div><div class="kv"><span>Raydium protocol</span><b>${num(r.fee.protocol, 5)} SOL</b></div><div class="kv"><span>Price impact</span><b>${pct(Math.abs(r.impact), 2)}</b></div>` +
          `<div class="cls-move">${k1 !== k0 ? `This ${T.side} moves $${esc(b.symbol)} from ${S.CLASSES[k0].name.replace('WEIGHT', '')} to ${S.CLASSES[k1].name.replace('WEIGHT', '')}.` : `Class after: ${S.CLASSES[k1].name.replace('WEIGHT', '')} (${num(r.rBafter, 2)} SOL in the curve).`}</div>${r.capped ? '<p class="note">That fills the curve: the rest stays in your wallet.</p>' : ''}`;
      } catch (e) { Q.innerHTML = `<span class="lbl">Quote</span><p class="lmsg err">${esc(e.message)}</p>`; } }, 260); };
    $('#trAmt').oninput = qte; quick();
    $('#trGo').onclick = async () => { const v = +$('#trAmt').value, msg = $('#trMsg'), go = $('#trGo'); if (!(v > 0)) { msg.textContent = 'Enter an amount.'; return; } if (!Z.W.pk) { await Z.pickWallet(); if (!Z.W.pk) return; }
      go.disabled = true; try { msg.textContent = 'Building on LaunchLab…'; const r = await api('trade', '', { wallet: Z.W.pk, mint: b.mint, side: T.side, amount: v, slippage: +$('#trSlip').value }); const s = await Z.signSend([r.tx], t => msg.textContent = t);
        msg.innerHTML = `Done. <a href="${solscan(s[0], 'tx')}" target="_blank" rel="noopener">tx</a>`; toast(T.side === 'buy' ? 'Bought. Your bot just got heavier.' : 'Sold.'); await Z.loadBots(true); const nb = D.bots.find(x => x.mint === b.mint); if (nb) Object.assign(b, nb); qte();
      } catch (e) { msg.textContent = e.message; msg.classList.add('err'); } finally { go.disabled = false; } };
  }

  // ---------------------------------------------------------------- glossary
  const GL = [['arena', 'Vertical spinner', 'A disc or bar spinning upright at the front. It hits upward and throws the other bot into the air.'], ['arena', 'Horizontal spinner', 'A blade or bar spinning flat. The widest hit zone and the most stored energy, but slow to spin up.'],
    ['arena', 'Drum', 'A short, heavy cylinder spinning upright. Quick to spin up and compact, and many work upside down.'], ['arena', 'Flipper', 'An arm, often pneumatic, that launches the other bot. It wins with throws and count-outs more than damage.'],
    ['arena', 'Hammer', 'An arm that swings down onto the other bot, usually on the top armor, where most bots are thinnest.'], ['arena', 'Wedge', 'A low ramp that slides under the other bot and takes its grip away so it can be pushed.'],
    ['arena', 'Lifter', 'An arm that lifts the other bot to tip it over or carry it toward a hazard.'], ['arena', 'Crusher', 'A jaw that grips the other bot and pierces it with force.'],
    ['arena', 'Control bot', 'A bot built to push, lift and steer its opponent into hazards instead of breaking it.'], ['arena', 'Immobilized', 'Unable to move under its own power. In real robot combat that is how a bot loses.'],
    ['arena', 'Round', 'A royale of every bot on the pad, every 10 minutes, seeded by the first block at or after it starts.'], ['arena', 'Battle', 'One bot against another, started by a creator’s challenge. The block that records the challenge seeds it.'],
    ['arena', 'Count out', 'A countdown for a bot that cannot move. In BATTLZ: 10 seconds on its back without a way up.'], ['arena', 'Judges’ decision', 'The result when time runs out with more than one bot moving. BattleBots judges score damage (5), aggression (3) and control (3).'],
    ['arena', 'The pit', 'A hole in the arena floor. Robot Wars had the Pit of Oblivion; the BATTLZ pit opens at 0:45.'], ['arena', 'Kill saws', 'Spinning blades set into the arena. BATTLZ has four in its walls, a quarter turn apart.'],
    ['build', 'Srimech', 'Self-righting mechanism: how a bot gets back on its wheels after a flip.'], ['build', 'Invertible', 'A bot that drives the same way up or upside down, so a flip does not stop it.'],
    ['build', 'Weapon lock', 'A pin or bar that keeps the weapon from moving whenever the bot is outside the arena.'], ['build', 'Failsafe', 'The bot stops by itself when it loses the radio signal.'],
    ['build', 'LiPo', 'Lithium polymer battery, the usual power source. Charge it in a fire-safe bag and never leave it unattended.'], ['build', 'ESC', 'Electronic speed controller: turns radio commands into motor power.'],
    ['build', 'Brushless motor', 'A light, powerful motor used for drives and weapons in small bots.'], ['build', 'UHMW', 'Ultra-high-molecular-weight polyethylene: a tough plastic used for armor and frames.'],
    ['build', 'Beetleweight', 'The 3 lb (1.36 kg) class, and the most common first real bot. NHRL runs it next to 12 lb and 30 lb.'], ['build', 'Weight class', 'The limit a bot fights under. In BATTLZ it comes from the SOL in the coin’s curve at the round’s or battle’s block.'],
    ['chain', 'Bonding curve', 'A price rule: the coin gets more expensive as SOL comes in. LaunchLab uses constant product on virtual reserves.'], ['chain', 'Virtual reserves', 'Starting amounts in the curve math (about 1.073B tokens and 30 SOL here) that set where the price starts.'],
    ['chain', 'Graduation', 'At 85 SOL raised the coin leaves the curve and starts trading in a Raydium CPMM pool.'], ['chain', 'LaunchLab', 'Raydium’s launchpad program. Every launchpad on it is a platform config, and BATTLZ is one.'],
    ['chain', 'Platform config', 'The on-chain account that sets a launchpad’s name, fees and what happens to the LP at graduation.'], ['chain', 'Creator fee', 'The share of each curve trade that goes to the coin’s creator, claimable in SOL from a fee vault.'],
    ['chain', 'Platform fee', 'The pad’s share of each curve trade. On BATTLZ it is the pot, which buys round winners.'], ['chain', 'CPMM', 'Raydium’s constant product pool, where graduated coins trade.'],
    ['chain', 'Fee key', 'An NFT that collects the trading fees on LP that is locked instead of burned.'], ['chain', 'Memo', 'A short text written into a Solana transaction. The BATTLZ register is made of them.'],
    ['chain', 'Register tag', 'An address with no private key. Every BATTLZ memo sends 0 lamports to it, so one lookup lists them all.'], ['chain', 'Block hash', 'The fingerprint of a Solana block. A round’s seed is the hash of the first block at or after it starts; a battle’s, the block that recorded the challenge.'],
    ['chain', 'Slot', 'Solana’s unit of time, about 400 ms, in which one block can be produced.'], ['chain', 'Replay hash', 'An FNV-1a hash of a fight’s end state. The same replay hash means the same fight.'],
    ['chain', 'SHA-256', 'A file fingerprint. The engine sheet compares the hash of sim.js in your browser with the one on the server.']];
  function glossary(g) { $('#glGrid').innerHTML = GL.filter(x => g === 'all' || x[0] === g).map((x, i) => `<article class="gt rv"><b>${esc(x[1])}<span>${x[0]}</span></b><p>${esc(x[2])}</p></article>`).join(''); Z.watch($('#glGrid')); }
  $$('#glChips .chip').forEach(c => c.onclick = () => { $$('#glChips .chip').forEach(x => x.classList.toggle('on', x === c)); glossary(c.dataset.g); }); glossary('all');

  // ---------------------------------------------------------------- motion: headline words, tilt, magnets
  $$('.h2,.h3').forEach(h => { let i = 0; const walk = n => { [...n.childNodes].forEach(ch => { if (ch.nodeType === 3) { const parts = ch.textContent.split(/(\s+)/); const frag = document.createDocumentFragment(); parts.forEach(p => { if (!p) return; if (/^\s+$/.test(p)) frag.appendChild(document.createTextNode(p)); else { const sp = document.createElement('span'); sp.className = 'w'; sp.textContent = p; sp.style.transitionDelay = (i++ * 45) + 'ms'; frag.appendChild(sp); } }); ch.replaceWith(frag); } else if (ch.nodeType === 1) walk(ch); }); }; walk(h); });
  if (matchMedia('(pointer:fine)').matches && !RM) {
    document.addEventListener('pointermove', e => { const el = e.target.closest('.card,.wcard,.gt'); if (!el) return; const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; el.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) translate(-2px,-2px)`; el.style.boxShadow = '5px 5px 0 var(--ink)'; });
    document.addEventListener('pointerout', e => { const el = e.target.closest('.card,.wcard,.gt'); if (el && !el.contains(e.relatedTarget)) { el.style.transform = ''; el.style.boxShadow = ''; } });
    $$('.btn.lg').forEach(b => { b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${((e.clientX - r.left) / r.width - 0.5) * 10}px,${((e.clientY - r.top) / r.height - 0.5) * 8 - 2}px)`; }); b.addEventListener('pointerleave', () => b.style.transform = ''); });
  }
  // the history line draws itself
  new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('vis'); o.unobserve(e.target); } }), { rootMargin: '0px 0px -15% 0px' }).observe($('.htl'));

  // ---------------------------------------------------------------- scroll: the hero parts, the arena starts by itself
  let rq = 0; const onScroll = () => { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; if (RM) return; const h = innerHeight;
    const y = scrollY; if (y < h * 1.2) { $('.hero-copy').style.transform = `translateY(${(y * 0.12).toFixed(1)}px)`; $('.hero-arena').style.transform = `translateY(${(y * -0.05).toFixed(1)}px)`; } }); };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); if (Z.A.mode === 'last' && !Z.ar.playing && !$('#aEmpty').classList.contains('on')) Z.ar.play(); } }, { threshold: 0.35 }).observe($('#arenaCv'));
  // the seed preview: the latest block hash, run through the same generator and the same spawn shuffle as a round
  setInterval(() => { if (!CH.hash || document.hidden || !inView('#engine')) return; const r = S.rng(CH.hash), draws = Array.from({ length: 5 }, () => r().toFixed(4)).join(' '), R = roster(), f = new S.Fight({ seed: CH.hash, bots: R });
    $('#seedPrev').innerHTML = `${esc(CH.hash.slice(0, 22))}…<br>draws ${draws}<br>spawn order ${f.b.slice(0, 6).map(b => esc(lbl(R.find(x => x.id === b.id) || b.sp))).join(' → ')} …`; }, 1500);

  // ---------------------------------------------------------------- battles: a creator challenges another bot, the block that records it seeds the fight
  const BT = { odds: 0, res: new Map(), rows: [], t: 0 };
  const symOf = m => { const b = D.bots.find(x => x.mint === m); return b ? '$' + b.symbol : short(m); };
  function btFill() {
    const sel = $('#btMine'), vs = $('#btVs'), go = $('#btGo'), keepA = sel.value, keepB = vs.value, mine = Z.W.pk ? D.bots.filter(b => b.creator === Z.W.pk) : [];
    if (!Z.W.pk) { sel.innerHTML = '<option value="">Connect your creator wallet</option>'; sel.disabled = true; go.dataset.mode = 'connect'; go.textContent = 'Connect wallet'; }
    else if (!mine.length) { sel.innerHTML = '<option value="">No bots launched from this wallet</option>'; sel.disabled = true; go.dataset.mode = 'launch'; go.textContent = 'Launch a bot first'; }
    else { sel.disabled = false; sel.innerHTML = mine.map(b => `<option value="${b.mint}">$${esc(b.symbol)} · ${esc(b.name)}</option>`).join(''); if (keepA && mine.some(b => b.mint === keepA)) sel.value = keepA; go.dataset.mode = 'go'; }
    $('#btWho').textContent = Z.W.pk ? short(Z.W.pk) : '';
    const others = D.bots.filter(b => b.mint !== sel.value);
    vs.innerHTML = others.length ? others.map(b => `<option value="${b.mint}">$${esc(b.symbol)} · ${S.CLASSES[b.k].name.replace('WEIGHT', '')}</option>`).join('') : '<option value="">No other bots yet</option>'; vs.disabled = !others.length;
    if (keepB && others.some(b => b.mint === keepB)) vs.value = keepB;
    if (go.dataset.mode === 'go') go.textContent = vs.value ? 'Challenge ' + symOf(vs.value) : 'No bot to fight yet';
    go.disabled = go.dataset.mode === 'go' && !vs.value; btOdds();
  }
  function btTape() { // the two bots side by side, as they stand now
    const A = D.bots.find(b => b.mint === $('#btMine').value), B = D.bots.find(b => b.mint === $('#btVs').value), el = $('#btTape');
    $('#btTapeH').textContent = B ? 'Tale of the tape' : 'How a battle settles';
    if (!B) { $('#btTapeTag').textContent = ''; el.innerHTML = `<ol class="bt-steps"><li><b>01</b><span>The wallet that launched your bot signs the challenge, a memo on Solana.</span></li><li><b>02</b><span>The hash of the block that records it is the seed. Both bots weigh in at that block.</span></li><li><b>03</b><span>Anyone can replay it: the same seed in the same engine gives the same hash.</span></li></ol>`; return; }
    const wt = b => b.graduated ? 'Graduated' : num(b.inCurve, 1) + ' SOL', sz = b => b.graduated ? 1e9 : b.inCurve, pts = b => b.slots.length;
    const side = (b, r) => b ? `<div class="tb${r ? ' rt' : ''}"><div class="art">${BOT.side({ c: b.c, w: b.w })}</div><div><b>$${esc(b.symbol)}</b><small>${esc(b.name)}</small></div></div>` : `<div class="tb"><div class="art">?</div><div><b>Your bot</b><small>${Z.W.pk ? 'none from this wallet' : 'connect to pick'}</small></div></div>`;
    const row = (k, fa, fb, ca, cb) => `<span class="va${ca ? ' up' : ''}">${A ? fa : '—'}</span><span class="k">${k}</span><span class="vb${cb ? ' up' : ''}">${fb}</span>`;
    const heavier = A && sz(A) !== sz(B) ? (sz(A) > sz(B) ? 'a' : 'b') : '', more = A && pts(A) !== pts(B) ? (pts(A) > pts(B) ? 'a' : 'b') : '';
    $('#btTapeTag').textContent = A ? S.CLASSES[A.k].name.replace('WEIGHT', '') + ' vs ' + S.CLASSES[B.k].name.replace('WEIGHT', '') : '';
    el.innerHTML = `<div class="tot">${side(A)}<span class="vsb">VS</span>${side(B, 1)}` +
      row('Weight', A && wt(A), wt(B), heavier === 'a', heavier === 'b') + row('Class', A && esc(S.CLASSES[A.k].name.replace('WEIGHT', '')), esc(S.CLASSES[B.k].name.replace('WEIGHT', ''))) +
      row('Weapon', A && esc(S.WEAPONS[A.w].name), esc(S.WEAPONS[B.w].name)) + row('Chassis', A && esc(S.CHASSIS[A.c].name), esc(S.CHASSIS[B.c].name)) +
      row('Parts', A && pts(A) + ' / 6', pts(B) + ' / 6', more === 'a', more === 'b') + `</div>`;
  }
  function btOdds() { // practice odds for the pair: 400 duels on other seeds, same engine
    btTape();
    clearTimeout(BT.t); stop(BT.odds); const R = roster(), a = R.find(x => x.id === $('#btMine').value), b = R.find(x => x.id === $('#btVs').value);
    $('#btOdds').classList.toggle('hide', D.bots.length < 2); // the list below already says battles open with two bots
    if (!a || !b) { $('#btOddsTxt').textContent = D.bots.length < 2 ? 'Battles open once two bots are on the pad.' : 'Pick your bot and an opponent to see the odds.'; $('#btBarA').style.width = '50%'; $('#btBarB').style.width = '50%'; return; }
    $('#btOddsTxt').textContent = 'Running practice duels…';
    BT.t = setTimeout(() => { BT.odds = job('duel', { a, b, n: 400 }, m => { const t = Math.max(1, m.wa + m.wb); $('#btBarA').style.width = (m.wa / t * 100) + '%'; $('#btBarB').style.width = (m.wb / t * 100) + '%';
      const pa = Math.round(m.wa / Math.max(1, m.done) * 100), pb = m.wa + m.wb >= m.done ? 100 - pa : Math.round(m.wb / Math.max(1, m.done) * 100);
      $('#btOddsTxt').innerHTML = `Practice odds, ${m.done} seeds: <b class="r">${esc(lbl(a))} ${pa}%</b> · ${esc(lbl(b))} ${pb}%. The real battle gets one seed: the block.`; }); }, 250);
  }
  $('#btMine').onchange = btFill; $('#btVs').onchange = btOdds;
  $('#btGo').onclick = async () => { const go = $('#btGo'), msg = $('#btMsg'), say = (t, e) => { msg.innerHTML = t; msg.classList.toggle('err', !!e); };
    if (go.dataset.mode === 'connect') { await Z.pickWallet(); btFill(); return; }
    if (go.dataset.mode === 'launch') { $('#launch').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); return; }
    const mint = $('#btMine').value, vs = $('#btVs').value; if (!mint || !vs) return say('Pick your bot and an opponent.', 1);
    go.disabled = true; try {
      say('Building the challenge…'); const r = await api('battle', '', { wallet: Z.W.pk, mint, vs });
      const [sig] = await Z.signSend([r.tx], t => say(esc(t))); say(`Challenge recorded (<a href="${solscan(sig, 'tx')}" target="_blank" rel="noopener">tx</a>). Waiting for its block to finalize…`);
      let R = null; for (let k = 0; k < 40 && !R; k++) { try { R = await api('battle', '&s=' + sig); } catch (e) { if (!/finaliz|on-chain|register/i.test(e.message)) throw e; await new Promise(o => setTimeout(o, 2500)); } }
      if (!R) throw new Error('The block is taking long to finalize. The battle will show up in the list.');
      BT.res.set(sig, R); say(`${R.result.winner === R.a.id ? 'You won' : 'You lost'}: ${esc(symOf(R.a.id))} vs ${esc(symOf(R.b.id))}, ${Arena.fmt(R.result.seconds)}. <a href="${solscan(sig, 'tx')}" target="_blank" rel="noopener">tx</a>`);
      loadBattle(R); btList(true); feedAt = 0;
    } catch (e) { say(esc(e.message || String(e)), 1); } finally { go.disabled = false; } };
  function loadBattle(R) { // into the arena above: both bots as they stood just before the block
    const a = { ...R.a, color: BOT.colorOf(R.a.id) }, b = { ...R.b, color: BOT.colorOf(R.b.id) }, w = R.result.winner === R.a.id ? R.a : R.b;
    Z.A.mode = 'battle'; $$('.tab').forEach(x => x.classList.remove('on')); ['#paneLast', '#panePractice', '#paneVerify'].forEach(x => $(x).classList.add('hide')); $('#heatBar').innerHTML = '';
    Z.loadFight({ seed: R.seed, bots: [a, b] }, 'BATTLE', [['Challenger', `$${esc(R.a.symbol)} · ${esc(R.a.cls.replace('WEIGHT', ''))}`], ['Opponent', `$${esc(R.b.symbol)} · ${esc(R.b.cls.replace('WEIGHT', ''))}`],
      ['Block', `<a href="${solscan(R.slot, 'block')}" target="_blank" rel="noopener">#${num(R.slot, 0)}</a>`], ['Challenge', `<a href="${solscan(R.sig, 'tx')}" target="_blank" rel="noopener">${esc(short(R.sig))}</a>`], ['Winner', '$' + esc(w.symbol)], ['Replay hash', esc(R.result.hash)]], 'Battle');
    Z.A.battle = R; $('#arena').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); if (!RM) Z.ar.play(); else Z.ar.seek(99999);
  }
  async function btList(fresh) { let r; try { r = await api('battles', fresh ? '&t=' + Date.now() : ''); } catch (e) { return; }
    const ol = $('#btList'); BT.rows = r.battles.slice(0, 10); $('#btCount').textContent = r.total ? r.total + (r.total === 1 ? ' battle' : ' battles') : '';
    if (!BT.rows.length) { ol.innerHTML = `<li class="re-empty">${D.bots.length < 2 ? 'Battles open once two bots are on the pad.' : 'No battles yet. The first challenge shows up here.'}</li>`; return; }
    ol.innerHTML = BT.rows.map(d => `<li class="btr" data-s="${d.sig}"><div><b>$${esc(d.aSym)}</b> <span class="vs">vs</span> <b>$${esc(d.bSym)}</b><small>${ago(d.t)}</small></div><span class="out">…</span><button class="ib wide" data-watch="${d.sig}">Watch</button></li>`).join('');
    for (const d of BT.rows) { let R = BT.res.get(d.sig); if (!R) { try { R = await api('battle', '&s=' + d.sig); BT.res.set(d.sig, R); } catch (e) { const li = $(`.btr[data-s="${d.sig}"] .out`, ol); if (li) li.textContent = /finaliz/i.test(e.message) ? 'finalizing' : '—'; continue; } }
      const li = $(`.btr[data-s="${d.sig}"] .out`, ol); if (li) { const w = R.result.winner === R.a.id ? R.a : R.b; li.innerHTML = `<b class="r">$${esc(w.symbol)}</b> won · ${Arena.fmt(R.result.seconds)}`; } }
  }
  $('#btList').addEventListener('click', e => { const b = e.target.closest('[data-watch]'); if (!b) return; const R = BT.res.get(b.dataset.watch); if (R) loadBattle(R); else toast('That battle is still finalizing.'); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-challenge]'); if (!b) return; Z.closeModal($('#botModal')); const m = b.dataset.challenge; btFill(); const vs = $('#btVs');
    if ([...vs.options].some(o => o.value === m)) { vs.value = m; btOdds(); $('#btGo').textContent = $('#btGo').dataset.mode === 'go' ? 'Challenge ' + symOf(m) : $('#btGo').textContent; } $('#battles').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); });
  setInterval(() => { if (!document.hidden && inView('#battles')) btList(); }, 20000);

  // ---------------------------------------------------------------- data hooks
  function onData() { fillSelects(); curveRead(); donut(); hashCheck(); pollFeed(); btFill(); btList(); }
  document.addEventListener('bz:data', onData); document.addEventListener('bz:bots', () => { fillSelects(); btFill(); if (inView('#fees')) curveRead(); }); document.addEventListener('bz:wallet', btFill);
  curveRead(); donut(); fillSelects(); hashCheck(); btFill();
})();
