// BATTLZ bot drawings. side(): the blueprint line drawing (cards, launch preview, coin images). top(): the arena view.
(function (root) {
  'use strict';
  const PAL = ['#FF4A26', '#2F5BEA', '#14946B', '#E8A400', '#7B4DE0', '#0E9AA7', '#D6336C', '#5C6B00', '#B5541C', '#2B2B2B'];
  function colorOf(id) { let h = 2166136261; const s = String(id || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return PAL[(h >>> 0) % PAL.length]; }

  // ---------------------------------------------------------------- side view (SVG, 1000 x 1000, faces right)
  function teeth(cx, cy, r, n, depth, rot) { let d = ''; const m = n * 2; for (let i = 0; i <= m; i++) { const a = (i / m) * Math.PI * 2 + (rot || 0); const rr = i % 2 ? r - depth : r; const a2 = a + (i % 2 ? 0 : Math.PI / m * 0.55); d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a2)).toFixed(1) + ' ' + (cy + rr * Math.sin(a2)).toFixed(1); } return d + 'Z'; }
  function arc(cx, cy, r, a0, a1, col, w, dash) { const p = a => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); const big = Math.abs(a1 - a0) > 180 ? 1 : 0;
    return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${big} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`; }
  const eyes = (x1, x2, y, s, ink, bg) => `<g class="eyes"><ellipse cx="${x1}" cy="${y}" rx="${44 * s}" ry="${52 * s}" fill="${bg}" stroke="${ink}" stroke-width="5"/><ellipse cx="${x2}" cy="${y}" rx="${44 * s}" ry="${52 * s}" fill="${bg}" stroke="${ink}" stroke-width="5"/>
    <circle cx="${x1 + 18 * s}" cy="${y + 12 * s}" r="${18 * s}" fill="${ink}"/><circle cx="${x2 + 18 * s}" cy="${y + 12 * s}" r="${18 * s}" fill="${ink}"/>
    </g><path d="M${x1 - 56 * s} ${y - 54 * s}L${x1 + 50 * s} ${y - 26 * s}M${x2 - 46 * s} ${y - 26 * s}L${x2 + 58 * s} ${y - 52 * s}" stroke="${ink}" stroke-width="${10 * s}" stroke-linecap="round"/>`;
  const wheel = (cx, cy, r, ink, bg) => `<g class="whl"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${bg}" stroke="${ink}" stroke-width="5"/><circle cx="${cx}" cy="${cy}" r="${r * 0.34}" fill="none" stroke="${ink}" stroke-width="5"/>
    <path d="M${cx} ${cy - r}V${cy + r}M${cx - r} ${cy}H${cx + r}" stroke="${ink}" stroke-width="2.5" stroke-dasharray="10 8"/></g>`;

  function side(sp, o) {
    o = o || {}; const ink = o.ink || '#141414', red = o.red || '#FF4A26', bg = o.bg || '#F1EDE3', S = 'stroke="' + ink + '" stroke-width="5" fill="' + bg + '" stroke-linejoin="round"';
    const c = sp.c | 0, w = sp.w | 0, dashed = `stroke="${ink}" stroke-width="2.5" stroke-dasharray="12 9" fill="none"`;
    let body = '', drive = '', weap = '', back = '', eye = '';
    // drive train + body
    if (c === 0) { // 2WD: the brand bot
      body = `<path d="M200 470C200 430 230 410 270 410L590 410C625 410 648 425 664 450L800 666C810 682 798 696 780 696L220 696C208 696 200 688 200 676Z" ${S}/><path d="M240 480C240 462 252 450 270 450L588 450C608 450 622 458 632 474L742 656L240 656Z" ${dashed}/>`;
      drive = wheel(306, 716, 84, ink, bg) + wheel(640, 716, 84, ink, bg); eye = eyes(398, 528, 540, 1, ink, bg);
    } else if (c === 1) { // 4WD: a box on four wheels
      body = `<path d="M190 440C190 418 206 404 228 404L700 404C722 404 736 414 746 432L812 640C818 660 806 676 786 676L214 676C200 676 190 666 190 652Z" ${S}/><path d="M230 444H696L752 636H230Z" ${dashed}/>`;
      drive = [250, 410, 570, 730].map(x => wheel(x, 724, 62, ink, bg)).join(''); eye = eyes(410, 540, 528, 0.96, ink, bg);
    } else if (c === 2) { // tracks
      body = `<path d="M210 430C210 410 226 396 246 396L650 396C680 396 700 412 712 436L792 600L210 600Z" ${S}/><path d="M250 436H648L726 580H250Z" ${dashed}/>`;
      drive = `<rect x="170" y="604" width="680" height="168" rx="84" ${S}/>` + [255, 385, 515, 645, 765].map(x => `<circle cx="${x}" cy="688" r="${x === 255 || x === 765 ? 56 : 40}" fill="none" stroke="${ink}" stroke-width="5"/>`).join('') +
        `<rect x="186" y="620" width="648" height="136" rx="68" fill="none" stroke="${ink}" stroke-width="2.5" stroke-dasharray="18 12"/>`; eye = eyes(400, 528, 500, 0.92, ink, bg);
    } else { // shuffler: walks on cam-driven feet
      body = `<path d="M220 380C220 356 238 340 262 340L640 340C670 340 690 356 702 380L770 560C776 580 764 594 744 594L240 594C228 594 220 586 220 574Z" ${S}/><path d="M258 378H636L712 556H258Z" ${dashed}/>`;
      drive = [300, 480, 660].map((x, i) => `<rect x="${x - 22}" y="590" width="44" height="${118 + (i % 2) * 22}" rx="14" ${S}/><path d="M${x - 64} ${716 + (i % 2) * 22}H${x + 66}" stroke="${ink}" stroke-width="12" stroke-linecap="round"/><circle cx="${x}" cy="620" r="22" fill="none" stroke="${ink}" stroke-width="5"/>`).join('') +
        `<path d="M180 760H860" ${dashed}/>`; eye = eyes(400, 528, 468, 0.94, ink, bg);
    }
    // weapons (the front is on the right)
    const fy = c === 3 ? 470 : c === 2 ? 520 : 560;
    if (w === 0) { // vertical spinner disc in front
      const cx = 812, cy = fy + 40, r = 158; weap = `<g class="wpn spin"><path d="${teeth(cx, cy, r, 3, 46, 0.3)}" ${S}/><circle cx="${cx}" cy="${cy}" r="${r * 0.42}" fill="none" stroke="${ink}" stroke-width="5"/><circle cx="${cx}" cy="${cy}" r="14" fill="${ink}"/></g>
        <path d="M${cx} ${cy - r - 14}V${cy + r + 14}M${cx - r - 14} ${cy}H${cx + r + 14}" stroke="${ink}" stroke-width="2.5" stroke-dasharray="14 10"/>${arc(cx, cy, r + 44, 210, 255, red, 9)}${arc(cx, cy, r + 44, -40, 6, red, 9)}`;
    } else if (w === 1) { // horizontal bar on top
      const y = c === 3 ? 300 : c === 2 ? 352 : 362; back = `<rect x="440" y="${y + 18}" width="36" height="${(c === 3 ? 340 : 410) - y}" ${S}/>`;
      weap = `<g class="wpn bar"><rect x="70" y="${y - 14}" width="860" height="40" rx="8" ${S}/></g><circle cx="458" cy="${y + 6}" r="26" fill="${ink}"/><path d="M70 ${y + 6}H930" stroke="${ink}" stroke-width="2.5" stroke-dasharray="14 10"/>
        <ellipse cx="458" cy="${y + 6}" rx="470" ry="40" fill="none" stroke="${red}" stroke-width="8" stroke-dasharray="36 24"/>`;
    } else if (w === 2) { // drum at the front, low
      const x = 742, y = (c === 3 ? 450 : c === 2 ? 470 : 520); weap = `<g class="wpn spin"><rect x="${x}" y="${y}" width="170" height="170" rx="40" ${S}/>` + [0, 1, 2, 3].map(i => `<rect x="${x + 154}" y="${y + 16 + i * 38}" width="34" height="22" rx="4" ${S}/>`).join('') +
        `<circle cx="${x + 85}" cy="${y + 85}" r="20" fill="${ink}"/></g>${arc(x + 85, y + 85, 128, -70, -15, red, 9)}${arc(x + 85, y + 85, 128, 20, 70, red, 9)}`;
    } else if (w === 3) { // flipper plate, hinged at the back of the front
      const hy = c === 3 ? 590 : c === 2 ? 600 : 676; weap = `<g class="wpn flipper"><path d="M600 ${hy + 6}L930 ${hy - 160}L952 ${hy - 126}L640 ${hy + 34}Z" ${S}/><circle cx="618" cy="${hy + 18}" r="22" fill="${bg}" stroke="${ink}" stroke-width="5"/></g>
        <path d="M660 ${hy - 160}A300 300 0 0 1 930 ${hy - 250}" stroke="${red}" stroke-width="8" fill="none" stroke-dasharray="22 14" stroke-linecap="round"/><path d="M930 ${hy - 250}L906 ${hy - 292}M930 ${hy - 250}L970 ${hy - 270}" stroke="${red}" stroke-width="8" fill="none" stroke-linecap="round"/>`;
    } else if (w === 4) { // hammer arm swinging over the top
      const py = c === 3 ? 330 : c === 2 ? 390 : 400; weap = `<g class="wpn hammer"><path d="M470 ${py}L810 ${py - 200}" stroke="${ink}" stroke-width="26" stroke-linecap="round"/><path d="M470 ${py}L810 ${py - 200}" stroke="${bg}" stroke-width="14" stroke-linecap="round"/>
        <rect x="760" y="${py - 290}" width="96" height="150" rx="14" transform="rotate(30 808 ${py - 215})" ${S}/></g><circle cx="470" cy="${py}" r="30" fill="${bg}" stroke="${ink}" stroke-width="5"/>${arc(470, py, 400, -40, 30, red, 9, '24 16')}<path d="M${470 + 400 * Math.cos(0.52)} ${py + 400 * Math.sin(0.52)}l-46 -8M${470 + 400 * Math.cos(0.52)} ${py + 400 * Math.sin(0.52)}l-14 -44" stroke="${red}" stroke-width="9" stroke-linecap="round" fill="none"/>`;
    } else { // wedge: a long ramp off the front
      const by = c === 3 ? 594 : c === 2 ? 600 : c === 1 ? 676 : 696; weap = `<g class="wpn wedge"><path d="M560 ${by - 150}L940 ${by + 20}L940 ${by + 34}L560 ${by + 34}Z" ${S}/></g><path d="M600 ${by - 116}L900 ${by + 18}" stroke="${ink}" stroke-width="2.5" stroke-dasharray="14 10"/>
        <path d="M720 ${by - 240}H900M860 ${by - 268}L900 ${by - 240}L860 ${by - 212}" stroke="${red}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    const floor = `<path d="M60 ${c === 2 ? 776 : c === 3 ? 762 : c === 1 ? 788 : 802}H940" stroke="${ink}" stroke-width="3"/>`;
    const inner = `<g transform="translate(60 103) scale(.88)">${back}${body}${eye}${drive}${weap}${floor}</g>`;
    return o.inner ? inner : `<svg viewBox="${o.view || '0 0 1000 1000'}" xmlns="http://www.w3.org/2000/svg"${o.cls ? ` class="${o.cls}"` : ''} aria-hidden="true">${inner}</svg>`;
  }

  // ---------------------------------------------------------------- top view (canvas), local +x is the front
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function top(ctx, b, o) {
    // b: { x, y, hx, hy, r, c, w, color, up, air, airMax, flash, alive, spin, swing, charge, count }
    o = o || {}; const ink = o.ink || '#141414', paper = o.paper || '#FBF9F3', r = b.r, lw = Math.max(1.4, r * 0.11);
    ctx.save(); ctx.translate(b.x, b.y);
    let s = 1; if (b.air > 0 && b.airMax > 0) { const p = 1 - b.air / b.airMax; s = 1 + 0.55 * Math.sin(p * Math.PI); }
    if (b.air > 0) { ctx.fillStyle = 'rgba(20,20,20,.16)'; ctx.beginPath(); ctx.ellipse(r * 0.35 * (s - 1) * 3, r * 0.5 * (s - 1) * 3, r * 1.05, r * 0.9, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.rotate(Math.atan2(b.hy, b.hx)); ctx.scale(s, b.up === false ? -s : s);
    ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const stroke = b.alive === false ? 'rgba(20,20,20,.35)' : (b.flash > 0 ? '#FF4A26' : ink), fill = b.alive === false ? 'rgba(251,249,243,.6)' : paper;
    ctx.strokeStyle = stroke; ctx.fillStyle = fill;
    // drive
    const c = b.c | 0;
    if (c === 0) { ctx.fillStyle = ink; [-1, 1].forEach(k => { rr(ctx, -r * 0.55, k * r * 0.78 - r * 0.2, r * 0.75, r * 0.4, r * 0.12); ctx.fill(); }); }
    else if (c === 1) { ctx.fillStyle = ink; [-1, 1].forEach(k => [-0.62, 0.22].forEach(x => { rr(ctx, x * r, k * r * 0.8 - r * 0.17, r * 0.46, r * 0.34, r * 0.1); ctx.fill(); })); }
    else if (c === 2) { ctx.fillStyle = ink; [-1, 1].forEach(k => { rr(ctx, -r * 0.82, k * r * 0.72 - r * 0.24, r * 1.5, r * 0.48, r * 0.22); ctx.fill(); }); ctx.strokeStyle = paper; ctx.lineWidth = lw * 0.6; for (let i = 0; i < 6; i++) { const x = -r * 0.7 + i * r * 0.25; [-1, 1].forEach(k => { ctx.beginPath(); ctx.moveTo(x, k * r * 0.5); ctx.lineTo(x, k * r * 0.92); ctx.stroke(); }); } ctx.strokeStyle = stroke; ctx.lineWidth = lw; }
    else { ctx.fillStyle = ink; for (let i = 0; i < 3; i++) [-1, 1].forEach(k => { const x = -r * 0.6 + i * r * 0.55, ph = Math.sin((b.walk || 0) + i * 2.1 + (k > 0 ? 1.5 : 0)) * r * 0.08; rr(ctx, x - r * 0.14 + ph, k * r * 0.82 - r * 0.12, r * 0.3, r * 0.24, r * 0.08); ctx.fill(); }); }
    ctx.fillStyle = fill;
    // body
    if (c === 3) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; ctx.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.78); } ctx.closePath(); }
    else rr(ctx, -r * 0.78, -r * 0.62, r * 1.5, r * 1.24, r * 0.26);
    ctx.fill(); ctx.stroke();
    // id plate
    ctx.fillStyle = b.alive === false ? 'rgba(20,20,20,.2)' : (b.color || '#FF4A26'); rr(ctx, -r * 0.5, -r * 0.3, r * 0.5, r * 0.6, r * 0.12); ctx.fill();
    ctx.fillStyle = fill; ctx.strokeStyle = stroke;
    // weapon
    const w = b.w | 0, ch = b.charge || 0;
    if (w === 0) { ctx.fillStyle = ink; rr(ctx, r * 0.62, -r * 0.09, r * 0.62, r * 0.18, r * 0.06); ctx.fill(); if (ch > 0.2) { ctx.strokeStyle = 'rgba(255,74,38,' + (0.25 + ch * 0.6) + ')'; ctx.lineWidth = lw * 0.8; ctx.beginPath(); ctx.ellipse(r * 0.93, 0, r * 0.42, r * 0.14, 0, 0, Math.PI * 2); ctx.stroke(); } }
    else if (w === 1) { const px = r * 0.92, L = r * 0.78; if (ch > 0.2) { ctx.strokeStyle = 'rgba(255,74,38,' + (0.25 + ch * 0.55) + ')'; ctx.lineWidth = lw * 0.7; ctx.setLineDash([r * 0.22, r * 0.16]); ctx.beginPath(); ctx.arc(px, 0, L, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(px, 0); ctx.rotate((b.spin || 0) * 1.7); ctx.fillStyle = ink; rr(ctx, -L, -r * 0.1, L * 2, r * 0.2, r * 0.08); ctx.fill(); ctx.restore(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(px, 0, r * 0.12, 0, Math.PI * 2); ctx.fill(); }
    else if (w === 2) { ctx.fillStyle = ink; rr(ctx, r * 0.66, -r * 0.55, r * 0.34, r * 1.1, r * 0.1); ctx.fill(); ctx.strokeStyle = paper; ctx.lineWidth = lw * 0.6; const off = ((b.spin || 0) * 3) % 1; for (let i = 0; i < 4; i++) { const y = -r * 0.5 + ((i + off) % 4) * r * 0.27; ctx.beginPath(); ctx.moveTo(r * 0.68, y); ctx.lineTo(r * 0.98, y); ctx.stroke(); } }
    else if (w === 3) { const pop = b.swing > 0 ? 1 + b.swing * 0.35 : 1; ctx.beginPath(); ctx.moveTo(r * 0.55, -r * 0.62); ctx.lineTo(r * (0.55 + 0.6 * pop), -r * 0.48); ctx.lineTo(r * (0.55 + 0.6 * pop), r * 0.48); ctx.lineTo(r * 0.55, r * 0.62); ctx.closePath(); ctx.fillStyle = b.swing > 0 ? '#FF4A26' : fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.stroke(); }
    else if (w === 4) { const ext = b.swing > 0 ? 1 - b.swing : 1; ctx.strokeStyle = ink; ctx.lineWidth = r * 0.16; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * (0.5 + 0.85 * ext), 0); ctx.stroke(); ctx.fillStyle = ink; rr(ctx, r * (0.45 + 0.85 * ext), -r * 0.3, r * 0.3, r * 0.6, r * 0.08); ctx.fill(); ctx.lineWidth = lw; }
    else { ctx.beginPath(); ctx.moveTo(r * 0.58, -r * 0.66); ctx.lineTo(r * 1.28, 0); ctx.lineTo(r * 0.58, r * 0.66); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    // eyes, looking forward
    if (b.up !== false && b.alive !== false) { ctx.fillStyle = paper; [-1, 1].forEach(k => { ctx.beginPath(); ctx.ellipse(r * 0.18, k * r * 0.26, r * 0.15, r * 0.17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(r * 0.24, k * r * 0.26, r * 0.07, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = paper; }); }
    if (b.up === false && b.alive !== false) { ctx.strokeStyle = 'rgba(20,20,20,.5)'; ctx.lineWidth = lw * 0.6; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-r * 0.6 + i * r * 0.18, -r * 0.5); ctx.lineTo(-r * 0.3 + i * r * 0.18, r * 0.5); ctx.stroke(); } }
    ctx.restore();
  }

  const api = { side, top, colorOf, PAL };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BZBOT = api;
})(typeof self !== 'undefined' ? self : this);
