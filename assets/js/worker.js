// BATTLZ worker: runs thousands of fights off the main thread. Same engine file, same results as the page and the server.
self.importScripts('/assets/js/sim.js?v=3');
const S = self.BZSIM;
let cancel = 0;
function night(seed, roster) { return roster.length > S.HEAT ? S.tournament(seed, roster) : { final: new S.Fight({ seed, bots: roster }).run().result() }; }
self.onmessage = e => {
  const m = e.data; if (m.type === 'cancel') { cancel = m.id; return; }
  const post = (o) => self.postMessage(Object.assign({ id: m.id, type: m.type }, o));
  const t0 = performance.now();
  if (m.type === 'forecast' || m.type === 'test') { // win chances over many practice nights
    const roster = m.roster, n = m.n || 500, wins = {}, place = {}, kos = {}, outs = { KO: 0, PIT: 0, COUNT: 0 }; let done = 0, secs = 0;
    roster.forEach(b => { wins[b.id] = 0; place[b.id] = 0; kos[b.id] = 0; });
    const step = () => {
      if (cancel === m.id) return; const until = Math.min(n, done + 20);
      for (; done < until; done++) { const N = night((m.seed || 'forecast') + ':' + done, roster), r = N.final; if (!r) continue;
        wins[r.winner] = (wins[r.winner] || 0) + 1; secs += r.seconds;
        r.place.forEach((id, i) => { place[id] = (place[id] || 0) + i + 1; });
        r.bots.forEach(b => { kos[b.id] = (kos[b.id] || 0) + b.kos; if (b.out) outs[b.out.cause] = (outs[b.out.cause] || 0) + 1; }); }
      post({ done, n, wins, place, kos, outs, ms: performance.now() - t0, avgSecs: secs / Math.max(1, done), final: done >= n });
      if (done < n) setTimeout(step, 0);
    }; step(); return;
  }
  if (m.type === 'duel') { // one against one, many seeds
    const a = m.a, b = m.b, n = m.n || 400; let wa = 0, wb = 0, secs = 0; const how = { KO: 0, PIT: 0, COUNT: 0, JUDGES: 0 };
    for (let i = 0; i < n; i++) { const r = new S.Fight({ seed: 'duel:' + a.id + ':' + b.id + ':' + i, bots: [a, b] }).run().result(); if (r.winner === a.id) wa++; else if (r.winner === b.id) wb++; secs += r.seconds;
      if (r.judged) how.JUDGES++; else { const l = r.bots.find(x => x.out); if (l) how[l.out.cause]++; } if (i % 50 === 49) post({ done: i + 1, n, wa, wb, how, avgSecs: secs / (i + 1) }); }
    post({ done: n, n, wa, wb, how, avgSecs: secs / n, final: true, ms: performance.now() - t0 }); return;
  }
  if (m.type === 'bench') { // speed and how fights end
    const roster = m.roster, n = m.n || 200, outs = { KO: 0, PIT: 0, COUNT: 0 }, byW = {}, secs = []; let judged = 0;
    for (let i = 0; i < n; i++) { const r = new S.Fight({ seed: 'bench-' + i, bots: roster }).run().result(); secs.push(r.seconds); if (r.judged) judged++;
      r.bots.forEach(x => { if (x.out) outs[x.out.cause]++; }); const w = roster.find(x => String(x.id) === r.winner); const k = w ? S.WEAPONS[w.w].name : '?'; byW[k] = (byW[k] || 0) + 1;
      if (i % 20 === 19) post({ done: i + 1, n, ms: performance.now() - t0 }); }
    secs.sort((p, q) => p - q); post({ done: n, n, ms: performance.now() - t0, outs, byW, judged, median: secs[n >> 1], final: true }); return;
  }
  if (m.type === 'hash') { // determinism self-test: the same seed twice, here
    const r1 = new S.Fight({ seed: m.seed, bots: m.roster }).run().result(), r2 = new S.Fight({ seed: m.seed, bots: m.roster.slice().reverse() }).run().result();
    post({ h1: r1.hash, h2: r2.hash, steps: r1.steps, final: true }); return;
  }
};
