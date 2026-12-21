// BATTLZ API: every coin builds a fighting robot.
// Coins launch on Raydium LaunchLab under the BATTLZ platform config. The creator fee (in SOL) goes to the coin's creator,
// who builds the real robot and posts each part's receipt on-chain. A new round starts every few minutes: every bot fights in a
// deterministic sim seeded by the hash of the first Solana block at or after the round starts. Any creator can also challenge
// another bot; the challenge is a memo and the hash of the block that records it seeds the battle. Anyone can replay both.
// There is no database. The register is a list of Solana memos ("battlz:{...}") sent next to a 0-lamport transfer to a tag
// address nobody holds a key for. Pools, vaults and metadata are read straight from the chain.
//   GET  a=cfg · a=bots · a=bot&m= · a=fight&f=next|last|YYYY-MM-DD · a=fights · a=garage&w= · a=m (coin metadata) · a=sig&s=
//   POST a=launch {wallet,name,symbol,c,w,buy,x} · a=register {wallet,mint} · a=part {wallet,mint,n,item,url,usd,proof}
//        a=film {wallet,mint,url,title} · a=claim {wallet} · a=pad {wallet} · a=pot {wallet} · a=potbuy {wallet,mint,sol,f}
//        a=burn {wallet,mint,f} · a=send {tx}
const { Connection, PublicKey, Keypair, Transaction, TransactionInstruction, SystemProgram, ComputeBudgetProgram } = require('@solana/web3.js');
const BN = require('bn.js');
const SIM = require('../assets/js/sim.js');
let _ray = null; const R = () => _ray || (_ray = require('@raydium-io/raydium-sdk-v2'));
const CFG = (() => { try { return require('./battlz-config.json'); } catch { return {}; } })();

const RPCS = [process.env.RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean);
async function rpcFetch(url, opts) { let last = null; for (let round = 0; round < 2; round++) { for (const u of RPCS) { try { const r = await fetch(u, { ...opts, signal: AbortSignal.timeout(15000) }); if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) { last = r; continue; } return r; } catch (e) { last = e; } } await new Promise(r => setTimeout(r, 600)); } if (last instanceof Error) throw last; return last; }
const conn = new Connection(RPCS[0], { commitment: 'confirmed', fetch: rpcFetch, disableRetryOnRateLimit: true });

// ---------------------------------------------------------------- fixed addresses
const key = s => { try { return s ? new PublicKey(String(s).trim()) : null; } catch { return null; } };
const LAUNCHLAB = new PublicKey('LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj');
const CPMM = new PublicKey('CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C');
const WSOL = new PublicKey('So11111111111111111111111111111111111111112');
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const TOKEN = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'), TOKEN22 = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const ATA = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const MPL = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const SEED = (...p) => PublicKey.findProgramAddressSync(p.map(x => typeof x === 'string' ? Buffer.from(x) : x.toBuffer ? x.toBuffer() : x), LAUNCHLAB)[0];
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const CONFIG_SOL = PublicKey.findProgramAddressSync([Buffer.from('global_config'), WSOL.toBuffer(), Buffer.from([0]), u16(0)], LAUNCHLAB)[0];
// the register's tag: a program address with no private key, so nobody can sign for it or move anything from it
const TAG = PublicKey.findProgramAddressSync([Buffer.from('battlz register v1')], MEMO)[0];
const ADMIN = key(process.env.BATTLZ_ADMIN || CFG.admin);
const PAD = key(process.env.BATTLZ_PAD || CFG.pad) || (ADMIN ? SEED('platform_config', ADMIN) : null);
const CA = key(process.env.BATTLZ_CA || CFG.ca);
const CP_CONFIG = key(process.env.BATTLZ_CP_CONFIG || CFG.cpConfig) || new PublicKey('EUZHCdd8H7nueb2wLpxUqyuemdbe8TUxfCWcxVfARvgw');
const SINCE = String(process.env.BATTLZ_SINCE || CFG.since || '2026-12-21'); // rounds are counted from 00:00 UTC on this day
const ROUND_MIN = Math.min(1440, Math.max(1, Math.round(+(process.env.BATTLZ_ROUND_MIN || CFG.roundMin || 10)))), ROUND = ROUND_MIN * 60;
// what the BATTLZ platform config is created with (the console's one-time transaction)
const PAD_SETUP = { feeRate: 5000, creatorFeeRate: 5000, platformScale: 100000, creatorScale: 0, burnScale: 900000 }; // 1/1,000,000 units
const LAUNCH = { supply: '1000000000000000', totalSellA: '793100000000000', totalFundRaisingB: '85000000000', decimals: 6 };
const PREFIX = 'battlz:';
// the engine the server runs, hashed: the site shows it next to the hash of the file your browser loaded
const ENGINE_HASH = (() => { try { return require('crypto').createHash('sha256').update(require('fs').readFileSync(require.resolve('../assets/js/sim.js'))).digest('hex'); } catch { return null; } })();

// ---------------------------------------------------------------- small helpers
const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const pk = (s, what) => { try { return new PublicKey(String(s || '').trim()); } catch { throw new Error(what || 'That is not a Solana address'); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; if (c && c.p) return c.p; const p = fn(); cache.set(k, { t: c ? c.t : 0, v: c && c.v, p }); try { const v = await p; cache.set(k, { t: Date.now(), v }); return v; } catch (e) { if (c && c.v !== undefined) { cache.set(k, c); return c.v; } cache.delete(k); throw e; } };
const forever = new Map(); const once = async (k, fn) => { if (forever.has(k)) return forever.get(k); const v = await fn(); forever.set(k, v); return v; };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const okUrl = u => /^https:\/\/[^\s"<>\\]{4,160}$/.test(u), okX = s => /^[A-Za-z0-9_]{1,15}$/.test(s);
const lam = sol => Math.round(sol * 1e9), sol4 = v => Math.round(v * 1e4) / 1e4;
const chunk = (a, n) => { const r = []; for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n)); return r; };
const origin = req => { const h = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim(); const p = String(req.headers['x-forwarded-proto'] || (/^localhost|^127\./.test(h) ? 'http' : 'https')).split(',')[0].trim(); return `${p}://${h}`; };
const u64 = (b, o) => Number(b.readBigUInt64LE(o));

// ---------------------------------------------------------------- reading accounts without the SDK (fast)
const poolOf = mint => SEED('pool', mint, WSOL);
const metaOf = mint => PublicKey.findProgramAddressSync([Buffer.from('metadata'), MPL.toBuffer(), mint.toBuffer()], MPL)[0];
const creatorVaultOf = creator => SEED('creator_fee_vault_seed', creator, WSOL);
const platformVaultOf = pad => SEED('platform_fee_vault_seed', pad, WSOL);
function decodePool(d) { // LaunchpadPool, 429 bytes after the discriminator layout in the SDK
  if (!d || d.length < 365) return null;
  return { status: d[17], decA: d[18], decB: d[19], migrateType: d[20], supply: u64(d, 21), totalSellA: u64(d, 29), virtualA: u64(d, 37), virtualB: u64(d, 45), realA: u64(d, 53), realB: u64(d, 61),
    target: u64(d, 69), protocolFee: u64(d, 77), platformFee: u64(d, 85), migrateFee: u64(d, 93), configId: new PublicKey(d.subarray(141, 173)), platformId: new PublicKey(d.subarray(173, 205)),
    mintA: new PublicKey(d.subarray(205, 237)), mintB: new PublicKey(d.subarray(237, 269)), vaultA: new PublicKey(d.subarray(269, 301)), vaultB: new PublicKey(d.subarray(301, 333)), creator: new PublicKey(d.subarray(333, 365)) };
}
function decodeMeta(d) { // Metaplex metadata: key, update authority, mint, then three borsh strings
  try { let o = 65; const str = () => { const n = d.readUInt32LE(o); o += 4; const s = d.subarray(o, o + n).toString('utf8').replace(/\u0000/g, '').trim(); o += n; return s; };
    return { name: str(), symbol: str(), uri: str() }; } catch { return null; }
}
const tokenAmount = d => d && d.length >= 72 ? u64(d, 64) : 0;
async function many(keys) { const outA = []; for (const c of chunk(keys, 100)) outA.push(...await conn.getMultipleAccountsInfo(c)); return outA; }

// what a coin's metadata link says about its bot (chassis, weapon, X handle): written once at launch, never changed
function botFromUri(uri) { try { const u = new URL(uri); const c = +u.searchParams.get('c'), w = +u.searchParams.get('w'); if (!(c >= 0 && c <= 3 && w >= 0 && w <= 5)) return null;
  const x = u.searchParams.get('x') || ''; return { c: c | 0, w: w | 0, x: okX(x) ? x : '' }; } catch { return null; } }

// ---------------------------------------------------------------- the register (memos next to the tag)
function parseMemo(text) {
  if (typeof text !== 'string') return null; const i = text.indexOf(PREFIX); if (i < 0) return null;
  let j; try { j = JSON.parse(text.slice(i + PREFIX.length).replace(/;\s*\[\d+\][\s\S]*$/, '')); } catch { return null; }
  if (!j || j.v !== 1 || !key(j.m)) return null; const m = j.m;
  if (j.k === 'bot') return { k: 'bot', m };
  if (j.k === 'part') { const n = j.n | 0, item = clean(j.i, 60), url = String(j.u || ''), proof = String(j.r || ''), usd = Math.round(+j.p * 100) / 100;
    if (n < 1 || n > 6 || item.length < 2 || !okUrl(url) || (proof && !okUrl(proof)) || !(usd >= 0 && usd < 1e6)) return null; return { k: 'part', m, n, item, url, proof, usd }; }
  if (j.k === 'film') { const url = String(j.u || ''); if (!okUrl(url)) return null; return { k: 'film', m, url, title: clean(j.t, 60) }; }
  if (j.k === 'pot' || j.k === 'burn') { const f = String(j.f == null ? '' : j.f); if (!/^\d{1,9}$/.test(f)) return null; return { k: j.k, m, f, sol: sol4(+j.s || 0), amount: String(j.a || '') }; }
  if (j.k === 'duel') { if (!key(j.o) || String(j.o) === m) return null; return { k: 'duel', m, o: String(j.o) }; }
  return null;
}
async function signers(sigs) { // the fee payer of each memo transaction (our builders make the signer pay), cached for good
  const need = sigs.filter(s => !forever.has('by:' + s)); for (const c of chunk(need, 40)) {
    const txs = await conn.getParsedTransactions(c, { maxSupportedTransactionVersion: 0 }).catch(() => []);
    c.forEach((s, i) => { const t = txs[i]; if (t && t.meta && !t.meta.err) { const k0 = t.transaction.message.accountKeys[0]; forever.set('by:' + s, (k0.pubkey || k0).toBase58()); } }); }
  const m = {}; sigs.forEach(s => m[s] = forever.get('by:' + s) || null); return m;
}
async function register() {
  return memo('register', 20000, async () => {
    const sigs = []; let before; for (let p = 0; p < 6; p++) { const s = await conn.getSignaturesForAddress(TAG, { limit: 1000, before }); sigs.push(...s); if (s.length < 1000) break; before = s[s.length - 1].signature; }
    const ev = sigs.filter(s => !s.err && s.memo).map(s => ({ sig: s.signature, slot: s.slot, t: s.blockTime || 0, p: parseMemo(s.memo) })).filter(e => e.p).reverse(); // oldest first
    const mints = []; const seen = new Set(); for (const e of ev) if (e.p.k === 'bot' && !seen.has(e.p.m)) { seen.add(e.p.m); mints.push({ m: e.p.m, sig: e.sig, slot: e.slot, t: e.t }); }
    const signed = ev.filter(e => e.p.k !== 'bot'); const by = await signers(signed.map(e => e.sig)); signed.forEach(e => e.by = by[e.sig]);
    // pools and metadata
    const mk = mints.map(x => new PublicKey(x.m)), pools = mk.map(poolOf);
    const [pa, ma] = await Promise.all([many(pools), (async () => { const need = mk.filter(m => !forever.has('meta:' + m.toBase58())); const acc = await many(need.map(metaOf)); need.forEach((m, i) => { const d = acc[i] && decodeMeta(acc[i].data); if (d) forever.set('meta:' + m.toBase58(), d); }); })()]);
    const bots = []; let n = 0;
    mints.forEach((x, i) => { const p = pa[i] && pa[i].owner.equals(LAUNCHLAB) ? decodePool(pa[i].data) : null; if (!p || (PAD && !p.platformId.equals(PAD))) return;
      const md = forever.get('meta:' + x.m), spec = md && botFromUri(md.uri); if (!spec) return;
      n++; bots.push({ n, mint: x.m, pool: pools[i].toBase58(), name: clean(md.name, 32), symbol: clean(md.symbol, 10), c: spec.c, w: spec.w, x: spec.x, creator: p.creator.toBase58(), vaultB: p.vaultB.toBase58(), reg: { sig: x.sig, slot: x.slot, t: x.t }, p }); });
    const byMint = new Map(bots.map(b => [b.mint, b]));
    for (const b of bots) { b.parts = []; b.films = []; }
    for (const e of signed) { const b = byMint.get(e.p.m); if (!b) continue;
      if (e.p.k === 'part' && e.by === b.creator) { const row = { n: e.p.n, item: e.p.item, url: e.p.url, proof: e.p.proof, usd: e.p.usd, sig: e.sig, slot: e.slot, t: e.t }; b.parts.push(row); }
      if (e.p.k === 'film' && e.by === b.creator) b.films.push({ url: e.p.url, title: e.p.title, sig: e.sig, slot: e.slot, t: e.t }); }
    const pots = signed.filter(e => (e.p.k === 'pot' || e.p.k === 'burn') && ADMIN && e.by === ADMIN.toBase58()).map(e => ({ k: e.p.k, f: e.p.f, mint: e.p.m, sol: e.p.sol, amount: e.p.amount, sig: e.sig, t: e.t }));
    // battles: only the creator of the challenging bot can sign, and both bots must already be on the pad
    const duels = signed.filter(e => e.p.k === 'duel').filter(e => { const a = byMint.get(e.p.m), o = byMint.get(e.p.o); return a && o && e.by === a.creator && a.reg.slot < e.slot && o.reg.slot < e.slot; })
      .map(e => ({ sig: e.sig, slot: e.slot, t: e.t, a: e.p.m, b: e.p.o, by: e.by }));
    // the public feed: every accepted event, newest last
    const feed = []; const sym = m => { const b = byMint.get(m); return b ? b.symbol : ''; };
    for (const x of mints) { const b = byMint.get(x.m); if (b) feed.push({ k: 'bot', mint: x.m, symbol: b.symbol, name: b.name, n: b.n, c: b.c, w: b.w, sig: x.sig, t: x.t }); }
    for (const e of signed) { const b = byMint.get(e.p.m); if (!b) continue;
      if (e.p.k === 'part' && e.by === b.creator) feed.push({ k: 'part', mint: e.p.m, symbol: b.symbol, part: e.p.n, item: e.p.item, usd: e.p.usd, sig: e.sig, t: e.t });
      if (e.p.k === 'film' && e.by === b.creator) feed.push({ k: 'film', mint: e.p.m, symbol: b.symbol, title: e.p.title, url: e.p.url, sig: e.sig, t: e.t }); }
    pots.forEach(p => feed.push({ k: p.k, mint: p.mint, symbol: sym(p.mint), f: p.f, sol: p.sol, amount: p.amount, sig: p.sig, t: p.t }));
    duels.forEach(d => feed.push({ k: 'duel', mint: d.a, symbol: sym(d.a), vs: d.b, vsSymbol: sym(d.b), sig: d.sig, t: d.t }));
    feed.sort((a, b) => a.t - b.t);
    return { bots, byMint, pots, duels, feed, events: ev.length };
  });
}
const partSlots = (parts, beforeSlot) => { const s = new Set(); parts.forEach(p => { if (beforeSlot == null || p.slot < beforeSlot) s.add(p.n); }); return [...s].sort(); };

// live numbers for the board: SOL in each curve vault, price, market cap
async function solUsd() { return memo('solusd', 60000, async () => { try { const r = await fetch('https://lite-api.jup.ag/price/v3?ids=' + WSOL.toBase58(), { signal: AbortSignal.timeout(6000) }); const j = await r.json(); return +(j[WSOL.toBase58()] || {}).usdPrice || 0; } catch { return 0; } }); }
async function live() {
  return memo('live', 15000, async () => {
    const reg = await register(); const vaults = await many(reg.bots.map(b => new PublicKey(b.vaultB))); const usd = await solUsd();
    const rows = reg.bots.map((b, i) => { const p = b.p, inCurve = tokenAmount(vaults[i] && vaults[i].data) / 1e9, grad = p.status >= 1;
      const price = (p.virtualB + p.realB) / 1e9 / Math.max(1, (p.virtualA - p.realA) / 10 ** p.decA), mcap = price * p.supply / 10 ** p.decA;
      const k = SIM.classFor(inCurve, grad);
      return { n: b.n, mint: b.mint, pool: b.pool, name: b.name, symbol: b.symbol, c: b.c, w: b.w, x: b.x, creator: b.creator, reg: b.reg, status: p.status, graduated: grad,
        raised: sol4(p.realB / 1e9), target: sol4(p.target / 1e9), progress: Math.min(1, p.target ? p.realB / p.target : 0), inCurve: sol4(inCurve), k, cls: SIM.CLASSES[k].name,
        priceSol: price, mcapSol: sol4(mcap), mcapUsd: usd ? Math.round(mcap * usd) : null, parts: b.parts, slots: partSlots(b.parts), films: b.films,
        curve: { vA: p.virtualA, vB: p.virtualB, rA: p.realA, rB: p.realB, sellA: p.totalSellA, supply: p.supply, decA: p.decA } };
    });
    return { bots: rows, solUsd: usd, at: Date.now() };
  });
}

// ---------------------------------------------------------------- rounds: a new one every ROUND_MIN minutes, every bot on the card
const DAY = 86400;
const EPOCH = (() => { const [y, m, d] = SINCE.split('-').map(Number); return Date.UTC(y, m - 1, d) / 1000; })();
const roundTs = n => EPOCH + n * ROUND;
const nextRoundN = now => Math.max(0, Math.floor((now - EPOCH) / ROUND) + 1);
const lastRoundN = now => { const n = Math.floor((now - 90 - EPOCH) / ROUND); return n >= 0 ? n : null; }; // the newest round whose first block has settled

async function firstBlockAt(slotGuess) { // the first confirmed slot at or after slotGuess, with its time
  for (let w = 24; w <= 1536; w *= 4) { const s = await conn.getBlocks(slotGuess, slotGuess + w); if (s.length) { const t = await conn.getBlockTime(s[0]); return { slot: s[0], t }; } }
  throw new Error('No blocks found near slot ' + slotGuess);
}
async function rawBlock(slot, details) { // web3.js 1.x validates getBlock against the full-transactions schema unless details are 'accounts' or 'none', so 'signatures' is asked of the RPC directly
  const r = await conn._rpcRequest('getBlock', [slot, { encoding: 'json', transactionDetails: details, rewards: false, maxSupportedTransactionVersion: 0, commitment: 'finalized' }]);
  if (r && r.error) throw new Error('Could not read block ' + slot + ': ' + (r.error.message || r.error.code));
  if (!r || !r.result) throw new Error('Block ' + slot + ' is not available yet'); return r.result;
}
async function fightBlock(ts) { // the first block whose time is at or after the round starts: its hash is the seed
  return once('blk:' + ts, async () => {
    const tb = await firstBlockAt((await conn.getSlot('finalized')) - 64), top = tb.slot, topT = tb.t; if (topT < ts + 30) throw new Error('This round has not started yet');
    let lo = Math.max(1, top - Math.ceil((topT - ts) / 0.4) - 3000), hi = Math.min(top, Math.max(lo + 1, top - Math.floor((topT - ts) / 0.4) + 3000)); // recent rounds: never search past the tip
    for (let k = 0; k < 8 && (await firstBlockAt(lo)).t >= ts; k++) lo = Math.max(1, lo - 20000 * (k + 1));
    for (let k = 0; k < 8 && hi < top && (await firstBlockAt(hi)).t < ts; k++) hi = Math.min(top, hi + 20000 * (k + 1));
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2), f = await firstBlockAt(mid); if (f.t >= ts) hi = mid; else lo = f.slot >= hi ? hi - 1 : Math.max(mid, f.slot); }
    const f = await firstBlockAt(hi);
    const b = await rawBlock(f.slot, 'signatures'), sg = b.signatures || []; if (!sg.length) throw new Error('Block ' + f.slot + ' has no transactions to anchor the weigh-in');
    return { slot: f.slot, time: b.blockTime, hash: b.blockhash, anchor: sg[0], txs: sg.length };
  });
}
async function lastTxBefore(addr, blk) { // the newest transaction on addr in a slot before the round's (or the battle's) block
  let s = null; try { s = (await conn.getSignaturesForAddress(addr, { before: blk.anchor, limit: 1 }))[0] || null; } catch (e) { s = null; } // an RPC that refuses the anchor falls back to paging by slot
  if (s && s.slot >= blk.slot) s = null;
  if (!s) { let before; for (let p = 0; p < 10 && !s; p++) { const page = await conn.getSignaturesForAddress(addr, { before, limit: 1000 }); if (!page.length) break; s = page.find(x => x.slot < blk.slot) || null; before = page[page.length - 1].signature; if (page.length < 1000) break; } }
  return s || null;
}
async function vaultAt(vault, blk) {
  return once('vault:' + vault + ':' + blk.slot, async () => {
    const s = await lastTxBefore(new PublicKey(vault), blk); if (!s) return { sol: 0, sig: null };
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
    const m = tx.transaction.message, keys = (m.staticAccountKeys || m.accountKeys).map(k => k.toBase58()).concat(((tx.meta.loadedAddresses || {}).writable || []).map(String), ((tx.meta.loadedAddresses || {}).readonly || []).map(String));
    const idx = keys.indexOf(vault), post = (tx.meta.postTokenBalances || []).find(b => b.accountIndex === idx);
    return { sol: post ? +post.uiTokenAmount.amount / 1e9 : 0, sig: s.signature, slot: s.slot };
  });
}
async function graduatedBefore(b, blk) { // a CPMM pool for this coin with a transaction before the block
  const [a, c] = [new PublicKey(b.mint), WSOL].sort((x, y) => Buffer.compare(x.toBuffer(), y.toBuffer()));
  const pool = PublicKey.findProgramAddressSync([Buffer.from('pool'), CP_CONFIG.toBuffer(), a.toBuffer(), c.toBuffer()], CPMM)[0];
  return !!(await lastTxBefore(pool, blk).catch(() => null));
}
const specOf = (b, sol, grad, slots) => ({ id: b.mint, name: b.name, symbol: b.symbol, n: b.n, c: b.c, w: b.w, k: SIM.classFor(sol, grad), parts: slots, sol: grad ? Math.max(sol, 85) : sol });

async function weighIn(b, blk) { // a bot as it stood just before a block: SOL in its curve, graduation, the parts posted
  const v = await vaultAt(b.vaultB, blk); const grad = v.sol >= 84.5 || (b.p.status >= 2 && await graduatedBefore(b, blk));
  const slots = partSlots(b.parts, blk.slot); return { ...specOf(b, v.sol, grad, slots), creator: b.creator, inCurve: sol4(v.sol), graduated: grad, cls: SIM.CLASSES[SIM.classFor(v.sol, grad)].name, vaultSig: v.sig, x: b.x };
}
async function round(f) {
  const now = Math.floor(Date.now() / 1000);
  if (f === 'next' || !f) { // the card for the coming round, as if it started now
    const n = nextRoundN(now), ts = roundTs(n), L = await live();
    const entrants = L.bots.map(b => ({ ...specOf(b, b.inCurve, b.graduated, b.slots), creator: b.creator, cls: b.cls, x: b.x }));
    return { n, key: String(n), ts, status: 'upcoming', now, entrants, heats: Math.max(1, Math.ceil(Math.min(entrants.length, 128) / SIM.HEAT)), rules: rules() };
  }
  const n = f === 'last' ? lastRoundN(now) : (/^\d{1,9}$/.test(String(f)) ? +f : NaN);
  if (n == null || !Number.isFinite(n)) throw new Error(f === 'last' ? 'No round has been played yet' : 'No such round');
  const ts = roundTs(n); if (ts > now - 90) return { n, key: String(n), ts, status: 'upcoming', now };
  const R = await once('round:' + n, async () => { // the fight itself is fixed for good once its block is in
    const blk = await fightBlock(ts), reg = await register();
    const ins = reg.bots.filter(b => b.reg.slot < blk.slot);
    const rows = []; for (const c of chunk(ins, 6)) rows.push(...await Promise.all(c.map(b => weighIn(b, blk))));
    const seed = blk.hash, res = rows.length >= 2 ? SIM.tournament(seed, rows) : null;
    return { n, key: String(n), ts, status: rows.length >= 2 ? 'final' : 'no-contest', block: { slot: blk.slot, hash: blk.hash, time: blk.time, txs: blk.txs, anchor: blk.anchor }, seed, entrants: rows, result: res, engine: SIM.VERSION };
  });
  const reg = await register(); return { ...R, pots: reg.pots.filter(p => p.f === String(n)) }; // pot steps for the round can land any time after it
}
function rounds() { // the latest rounds (numbers and start times); each one is computed when it is opened
  const now = Math.floor(Date.now() / 1000), last = lastRoundN(now), list = [];
  if (last != null) for (let n = last; n >= Math.max(0, last - 11); n--) list.push({ n, ts: roundTs(n) });
  const nx = nextRoundN(now); return { rounds: list, next: { n: nx, ts: roundTs(nx) }, period: ROUND, epoch: EPOCH, now };
}
// ---------------------------------------------------------------- battles: a creator challenges another bot, the block that records it seeds the fight
async function battle(s) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(s || '')) throw new Error('Bad signature');
  return once('duel:' + s, async () => {
    const st = (await conn.getSignatureStatuses([s], { searchTransactionHistory: true })).value[0];
    if (!st) throw new Error('Not on-chain yet'); if (st.err) throw new Error('That transaction failed');
    if (st.confirmationStatus !== 'finalized') throw new Error('Waiting for the block to finalize');
    const reg = await register(); let e = reg.duels.find(d => d.sig === s);
    if (!e) { // landed after the register was last read: find it among the newest memos on the tag
      const r = (await conn.getSignaturesForAddress(TAG, { limit: 200 })).find(x => x.signature === s); if (!r) throw new Error('Not in the BATTLZ register');
      const p = parseMemo(r.memo); if (!p || p.k !== 'duel') throw new Error('Not a BATTLZ challenge');
      e = { sig: s, slot: r.slot, t: r.blockTime || 0, a: p.m, b: p.o, by: (await signers([s]))[s] }; cache.delete('register'); } // the cached register is behind: read it again next time
    const A = reg.byMint.get(e.a), B = reg.byMint.get(e.b);
    if (!A || !B) throw new Error('Both bots must be on the BATTLZ pad');
    if (e.by !== A.creator) throw new Error('Only the creator of $' + A.symbol + ' can challenge with it');
    if (!(A.reg.slot < e.slot && B.reg.slot < e.slot)) throw new Error('Both bots must exist before the challenge');
    const blk = { slot: e.slot, anchor: s };
    const bk = await rawBlock(e.slot, 'none');
    const [a, b] = await Promise.all([weighIn(A, blk), weighIn(B, blk)]);
    const r = new SIM.Fight({ seed: bk.blockhash, bots: [a, b] }).run().result();
    return { sig: s, slot: e.slot, time: bk.blockTime || e.t, by: e.by, seed: bk.blockhash, a, b, result: { winner: r.winner, seconds: r.seconds, judged: r.judged, hash: r.hash }, engine: SIM.VERSION };
  });
}
function battles(q) { // the newest accepted challenges, optionally for one bot
  return register().then(reg => { const m = q.get('m'); let l = reg.duels.slice().reverse(); if (m) l = l.filter(d => d.a === m || d.b === m);
    const sym = x => { const b = reg.byMint.get(x); return b ? b.symbol : ''; }; return { battles: l.slice(0, 40).map(d => ({ sig: d.sig, slot: d.slot, t: d.t, a: d.a, b: d.b, aSym: sym(d.a), bSym: sym(d.b) })), total: l.length }; });
}
async function buildBattle(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), mint = pk(B.mint, 'Pick your bot'), vs = pk(B.vs, 'Pick a bot to fight');
  if (mint.equals(vs)) throw new Error('Pick another bot to fight');
  const reg = await register(), A = reg.byMint.get(mint.toBase58()), O = reg.byMint.get(vs.toBase58());
  if (!A) throw new Error('Your bot is not on the BATTLZ pad'); if (!O) throw new Error('That bot is not on the BATTLZ pad');
  if (A.creator !== wallet.toBase58()) throw new Error('Only the creator of $' + A.symbol + ' can challenge with it');
  const [t] = await pack(wallet, [[memoIx(wallet, { k: 'duel', m: mint.toBase58(), o: vs.toBase58() }), tagIx(wallet)]]); return { tx: t.tx };
}
function rules() { return { roundMinutes: ROUND_MIN, epoch: EPOCH, seconds: SIM.FIGHT_S, pitAt: SIM.PIT_AT, floorAt: SIM.RING_AT, count: SIM.COUNT_S, heat: SIM.HEAT, engine: SIM.VERSION }; }

// ---------------------------------------------------------------- config, from the chain
async function cfg(req) {
  return memo('cfg', 300000, async () => {
    const o = { program: LAUNCHLAB.toBase58(), config: CONFIG_SOL.toBase58(), tag: TAG.toBase58(), pad: PAD ? PAD.toBase58() : null, admin: ADMIN ? ADMIN.toBase58() : null, ca: CA ? CA.toBase58() : null,
      x: okX(CFG.x || '') ? CFG.x : '', cpConfig: CP_CONFIG.toBase58(), engineHash: ENGINE_HASH, since: SINCE, rules: rules(), launch: { supply: 1e9, sold: 793.1e6, raise: 85, decimals: 6 }, setup: PAD_SETUP };
    try { const L = R(); const accs = await conn.getMultipleAccountsInfo([CONFIG_SOL, PAD || CONFIG_SOL, CP_CONFIG]);
      if (accs[0]) { const c = L.LaunchpadConfig.decode(accs[0].data); o.protocolFee = c.tradeFeeRate.toNumber() / 1e4; o.migrateFee = c.migrateFee.toNumber() / 1e9; o.minRaise = c.minFundRaisingB.toNumber() / 1e9; o.maxShareFee = c.maxShareFeeRate.toNumber() / 1e4; }
      if (PAD && accs[1]) { const p = L.PlatformConfig.decode(accs[1].data); o.padLive = true; o.platformFee = p.feeRate.toNumber() / 1e4; o.creatorFee = p.creatorFeeRate.toNumber() / 1e4; o.lp = { platform: p.platformScale.toNumber() / 1e4, burn: p.burnScale.toNumber() / 1e4 }; o.padName = Buffer.from(p.name).toString('utf8').replace(/\u0000/g, ''); o.padCpConfig = p.cpConfigId.toBase58(); }
      if (accs[2] && accs[2].data.length >= L.CpmmConfigInfoLayout.span) { const c = L.CpmmConfigInfoLayout.decode(accs[2].data); o.cpmm = { tradeFee: c.tradeFeeRate.toNumber() / 1e4, creatorFee: c.creatorFeeRate ? c.creatorFeeRate.toNumber() / 1e4 : 0, createFee: c.createPoolFee.toNumber() / 1e9 }; }
      if (PAD) { const v = await conn.getAccountInfo(platformVaultOf(PAD)); o.pot = v ? sol4(tokenAmount(v.data) / 1e9) : 0; }
      if (accs[0]) { const c = L.LaunchpadConfig.decode(accs[0].data); const ip = L.Curve.getCurve(0).getInitParam({ supply: new BN(LAUNCH.supply), totalSell: new BN(LAUNCH.totalSellA), totalLockedAmount: new BN(0), totalFundRaising: new BN(LAUNCH.totalFundRaisingB), migrateFee: c.migrateFee });
        o.curve = { vA: ip.a.toString(), vB: ip.b.toString(), supply: LAUNCH.supply, sell: LAUNCH.totalSellA, raise: LAUNCH.totalFundRaisingB, decA: LAUNCH.decimals, migrateFee: c.migrateFee.toString() }; }
    } catch (e) { o.chainError = String(e.message || e).slice(0, 160); }
    return o;
  });
}

// ---------------------------------------------------------------- building transactions (the wallet signs, nothing is held here)
async function raydiumFor(owner) { const L = R(); const r = await L.Raydium.load({ connection: conn, owner, cluster: 'mainnet', disableLoadToken: true, disableFeatureCheck: true, blockhashCommitment: 'confirmed' }); r.api.fetchLaunchConfigs = async () => []; return r; }
const memoIx = (signer, obj) => new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(PREFIX + JSON.stringify({ v: 1, ...obj }), 'utf8') });
const tagIx = from => SystemProgram.transfer({ fromPubkey: from, toPubkey: TAG, lamports: 0 });
const cuIx = (units, price) => [ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: price || 50000 })];
const noBudget = ixs => ixs.filter(i => !i.programId.equals(ComputeBudgetProgram.programId));
function closeWsolIx(owner) { const ata = PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN.toBuffer(), WSOL.toBuffer()], ATA)[0]; return new TransactionInstruction({ programId: TOKEN, keys: [{ pubkey: ata, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from([9]) }); }
async function pack(payer, ixGroups, signersByTx) { // legacy transactions, each checked for size, blockhash set
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  return ixGroups.map((ixs, i) => { const t = new Transaction({ feePayer: payer, recentBlockhash: blockhash }); t.add(...ixs);
    const extra = (signersByTx && signersByTx[i]) || []; if (extra.length) t.partialSign(...extra);
    const raw = t.serialize({ requireAllSignatures: false, verifySignatures: false }); if (raw.length > 1232) throw new Error('Transaction too large (' + raw.length + ' bytes)');
    return raw.toString('base64'); }).map(tx => ({ tx, lastValidBlockHeight }));
}
async function simulateCost(payer, b64) { // what the launch costs the wallet: lamports before and after, simulated
  try { const t = Transaction.from(Buffer.from(b64, 'base64')); const pre = await conn.getBalance(payer);
    const r = await conn._rpcRequest('simulateTransaction', [b64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [payer.toBase58()] } }]);
    const v = r.result && r.result.value; if (!v) return null; if (v.err) return { err: JSON.stringify(v.err).slice(0, 200), logs: (v.logs || []).slice(-6), units: v.unitsConsumed };
    const post = v.accounts && v.accounts[0] ? v.accounts[0].lamports : null; const fee = 5000 * t.signatures.length;
    return { units: v.unitsConsumed, costSol: post != null ? sol4((pre - post + fee) / 1e9) : null };
  } catch (e) { return null; }
}
function txsOf(made) { // instructions out of a Raydium build, whichever shape it came back in
  if (made.builder && made.builder.allInstructions && made.builder.allInstructions.length) return made.builder.allInstructions;
  const t = made.transaction || (made.transactions && made.transactions[0]); return t ? t.instructions : [];
}
function metaUri(o, x) { return `${o}/api/battlz?a=m&n=${encodeURIComponent(x.name)}&s=${encodeURIComponent(x.symbol)}&c=${x.c}&w=${x.w}${x.x ? '&x=' + x.x : ''}`; }

async function buildLaunch(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first');
  if (!PAD) throw new Error('The BATTLZ pad is not set up yet');
  const name = clean(B.name, 32), symbol = String(B.symbol || '').trim().toUpperCase().replace(/^\$/, ''), c = B.c | 0, w = B.w | 0, buy = +B.buy || 0, x = String(B.x || '').replace(/^@/, '').trim();
  if (name.length < 2) throw new Error('Give your bot a name (2 to 32 characters)');
  if (!/^[A-Z0-9]{2,10}$/.test(symbol)) throw new Error('Ticker: 2 to 10 letters or numbers');
  if (c < 0 || c > 3 || w < 0 || w > 5) throw new Error('Pick a drive and a weapon');
  if (!(buy >= 0 && buy <= 20)) throw new Error('First buy: 0 to 20 SOL');
  if (x && !okX(x)) throw new Error('X handle: letters, numbers and _ only');
  const uri = metaUri(origin(req), { name, symbol, c, w, x }); if (uri.length > 200) throw new Error('Name or handle too long for the metadata link');
  const L = R(), ray = await raydiumFor(wallet), mint = Keypair.generate();
  const cfgAcc = await conn.getAccountInfo(CONFIG_SOL); if (!cfgAcc) throw new Error('LaunchLab config not found');
  const made = await ray.launchpad.createLaunchpad({ programId: LAUNCHLAB, mintA: mint.publicKey, decimals: LAUNCH.decimals, name, symbol, uri, migrateType: 'cpmm', configId: CONFIG_SOL,
    configInfo: L.LaunchpadConfig.decode(cfgAcc.data), platformId: PAD, txVersion: L.TxVersion.LEGACY, buyAmount: new BN(lam(buy)), createOnly: !(buy > 0), slippage: new BN(150),
    supply: new BN(LAUNCH.supply), totalSellA: new BN(LAUNCH.totalSellA), totalFundRaisingB: new BN(LAUNCH.totalFundRaisingB), totalLockedAmount: new BN(0), cliffPeriod: new BN(0), unlockPeriod: new BN(0),
    extraSigners: [mint], creatorFeeOn: L.CpmmCreatorFeeOn ? L.CpmmCreatorFeeOn.OnlyTokenB : 0 });
  const ixs = noBudget(txsOf(made)); if (!ixs.length) throw new Error('Raydium returned no instructions');
  const txs = await pack(wallet, [[...cuIx(buy > 0 ? 400000 : 250000), ...ixs], [memoIx(wallet, { k: 'bot', m: mint.publicKey.toBase58() }), tagIx(wallet)]], [[mint], []]);
  const sim = await simulateCost(wallet, txs[0].tx);
  return { txs: txs.map(t => t.tx), mint: mint.publicKey.toBase58(), pool: poolOf(mint.publicKey).toBase58(), uri, sim };
}
async function buildRegister(req) { const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), mint = pk(B.mint, 'Unknown coin');
  const p = decodePool((await conn.getAccountInfo(poolOf(mint)) || {}).data); if (!p || (PAD && !p.platformId.equals(PAD))) throw new Error('That coin is not on the BATTLZ pad');
  const [t] = await pack(wallet, [[memoIx(wallet, { k: 'bot', m: mint.toBase58() }), tagIx(wallet)]]); return { tx: t.tx }; }
async function ownBot(wallet, mint) { const p = decodePool((await conn.getAccountInfo(poolOf(mint)) || {}).data); if (!p || (PAD && !p.platformId.equals(PAD))) throw new Error('That coin is not on the BATTLZ pad'); if (!p.creator.equals(wallet)) throw new Error('Only the creator of this coin can post for its bot'); return p; }
async function buildPart(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), mint = pk(B.mint, 'Pick one of your bots');
  const n = B.n | 0, item = clean(B.item, 60), url = String(B.url || '').trim(), proof = String(B.proof || '').trim(), usd = Math.round(+B.usd * 100) / 100;
  if (n < 1 || n > 6) throw new Error('Pick which part this is'); if (item.length < 2) throw new Error('Name the part you bought');
  if (!okUrl(url)) throw new Error('Store link: a full https:// link'); if (proof && !okUrl(proof)) throw new Error('Receipt link: a full https:// link'); if (!(usd >= 0 && usd < 1e6)) throw new Error('Price in USD');
  await ownBot(wallet, mint);
  const [t] = await pack(wallet, [[memoIx(wallet, { k: 'part', m: mint.toBase58(), n, i: item, u: url, p: usd, r: proof }), tagIx(wallet)]]); return { tx: t.tx };
}
async function buildFilm(req) { const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), mint = pk(B.mint, 'Pick one of your bots'), url = String(B.url || '').trim();
  if (!okUrl(url)) throw new Error('Video link: a full https:// link'); await ownBot(wallet, mint);
  const [t] = await pack(wallet, [[memoIx(wallet, { k: 'film', m: mint.toBase58(), u: url, t: clean(B.title, 60) }), tagIx(wallet)]]); return { tx: t.tx }; }
async function buildClaim(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), L = R(), ray = await raydiumFor(wallet);
  const v = await conn.getAccountInfo(creatorVaultOf(wallet)); const amt = tokenAmount(v && v.data); if (!amt) throw new Error('Nothing to claim yet');
  const made = await ray.launchpad.claimCreatorFee({ programId: LAUNCHLAB, mintB: WSOL, txVersion: L.TxVersion.LEGACY });
  const [t] = await pack(wallet, [[...cuIx(200000), ...noBudget(txsOf(made)), closeWsolIx(wallet)]]); return { tx: t.tx, sol: sol4(amt / 1e9) };
}
async function buildPad(req) { // one-time: creates the BATTLZ platform config with the connected wallet as admin
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'); if (ADMIN && !wallet.equals(ADMIN)) throw new Error('Only the admin wallet in the config can create the pad');
  const exists = await conn.getAccountInfo(SEED('platform_config', wallet)); if (exists) throw new Error('This wallet already has a pad: ' + SEED('platform_config', wallet).toBase58());
  const L = R(), ray = await raydiumFor(wallet), o = origin(req);
  const made = await ray.launchpad.createPlatformConfig({ programId: LAUNCHLAB, platformAdmin: wallet, platformClaimFeeWallet: wallet, platformLockNftWallet: wallet, platformVestingWallet: wallet, cpConfigId: CP_CONFIG,
    migrateCpLockNftScale: { platformScale: new BN(PAD_SETUP.platformScale), creatorScale: new BN(PAD_SETUP.creatorScale), burnScale: new BN(PAD_SETUP.burnScale) }, transferFeeExtensionAuth: wallet,
    creatorFeeRate: new BN(PAD_SETUP.creatorFeeRate), feeRate: new BN(PAD_SETUP.feeRate), name: 'BATTLZ', web: o, img: o + '/icon-512.png', txVersion: L.TxVersion.LEGACY });
  const [t] = await pack(wallet, [[...cuIx(200000), ...noBudget(txsOf(made))]]); const sim = await simulateCost(wallet, t.tx);
  return { tx: t.tx, pad: SEED('platform_config', wallet).toBase58(), sim };
}
async function buildPot(req) { const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'); if (!PAD || !ADMIN || !wallet.equals(ADMIN)) throw new Error('Admin only');
  const L = R(), ray = await raydiumFor(wallet); const made = await ray.launchpad.claimVaultPlatformFee({ programId: LAUNCHLAB, platformId: PAD, mintB: WSOL, claimFeeWallet: wallet, txVersion: L.TxVersion.LEGACY });
  const [t] = await pack(wallet, [[...cuIx(200000), ...noBudget(txsOf(made)), closeWsolIx(wallet)]]); return { tx: t.tx }; }
async function mustHaveWon(f, mint) { // the pot only ever buys and burns the bot that won that round
  const F = await round(f); if (F.status !== 'final') throw new Error('Round #' + f + (F.status === 'upcoming' ? ' has not been played yet' : ' had no winner'));
  if (F.result.winner !== mint.toBase58()) throw new Error('That bot did not win round #' + f); }
async function buildPotBuy(req) { // the pot buys the winner on its curve; the tokens are burned in the next step
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'); if (!PAD || !ADMIN || !wallet.equals(ADMIN)) throw new Error('Admin only');
  const mint = pk(B.mint, 'Pick the winner'), sol = +B.sol, f = String(B.f == null ? '' : B.f).trim(); if (!(sol > 0 && sol < 10000)) throw new Error('How much SOL from the pot?'); if (!/^\d{1,9}$/.test(f)) throw new Error('Which round? Its number');
  await mustHaveWon(f, mint);
  const p = decodePool((await conn.getAccountInfo(poolOf(mint)) || {}).data); if (!p) throw new Error('Not a LaunchLab coin'); if (p.status !== 0) throw new Error('This coin graduated: buy it on Raydium or Jupiter, then burn here');
  const L = R(), ray = await raydiumFor(wallet); const made = await ray.launchpad.buyToken({ programId: LAUNCHLAB, mintA: mint, buyAmount: new BN(lam(sol)), slippage: new BN(300), txVersion: L.TxVersion.LEGACY });
  const [t] = await pack(wallet, [[...cuIx(300000), ...noBudget(txsOf(made)), memoIx(wallet, { k: 'pot', m: mint.toBase58(), f, s: sol }), tagIx(wallet)]]); return { tx: t.tx };
}
async function buildBurn(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'); if (!ADMIN || !wallet.equals(ADMIN)) throw new Error('Admin only');
  const mint = pk(B.mint, 'Pick the winner'), f = String(B.f == null ? '' : B.f).trim(); if (!/^\d{1,9}$/.test(f)) throw new Error('Which round? Its number');
  await mustHaveWon(f, mint); const mi = await conn.getAccountInfo(mint); if (!mi) throw new Error('Unknown mint'); const prog = mi.owner;
  const ata = PublicKey.findProgramAddressSync([wallet.toBuffer(), prog.toBuffer(), mint.toBuffer()], ATA)[0]; const acc = await conn.getAccountInfo(ata); const amount = acc ? acc.data.readBigUInt64LE(64) : 0n;
  if (!amount) throw new Error('No tokens of this coin in the admin wallet');
  const data = Buffer.alloc(9); data[0] = 8; data.writeBigUInt64LE(amount, 1);
  const burn = new TransactionInstruction({ programId: prog, keys: [{ pubkey: ata, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: true }, { pubkey: wallet, isSigner: true, isWritable: false }], data });
  const [t] = await pack(wallet, [[...cuIx(100000), burn, memoIx(wallet, { k: 'burn', m: mint.toBase58(), f, a: amount.toString() }), tagIx(wallet)]]); return { tx: t.tx, amount: amount.toString() };
}

// relay: only transactions made of the programs BATTLZ uses, fully signed
const ALLOWED = new Set([ComputeBudgetProgram.programId, SystemProgram.programId, MEMO, TOKEN, TOKEN22, ATA, LAUNCHLAB].map(p => p.toBase58()));
async function send(req) {
  const B = await body(req); const t = Transaction.from(Buffer.from(String(B.tx || ''), 'base64'));
  if (!t.instructions.length || !t.instructions.every(i => ALLOWED.has(i.programId.toBase58()))) throw new Error('Not a BATTLZ transaction');
  if (!t.verifySignatures()) throw new Error('A signature is missing');
  const sig = await conn.sendRawTransaction(t.serialize(), { skipPreflight: false, maxRetries: 4, preflightCommitment: 'confirmed' });
  cache.delete('register'); cache.delete('live'); return { sig };
}
async function sigStatus(s) { if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(s || '')) throw new Error('Bad signature'); const st = (await conn.getSignatureStatuses([s])).value[0];
  if (st && /confirmed|finalized/.test(st.confirmationStatus || '')) { cache.delete('register'); cache.delete('live'); }
  return { sig: s, status: st ? st.confirmationStatus : null, err: st && st.err ? JSON.stringify(st.err).slice(0, 200) : null }; }

// ---------------------------------------------------------------- live chain, feed, quotes, trades
async function net() {
  return memo('net', 2500, async () => {
    const [slot, perf, ep, bh] = await Promise.all([conn.getSlot('confirmed'), conn.getRecentPerformanceSamples(6).catch(() => []), conn.getEpochInfo('confirmed').catch(() => null), conn.getLatestBlockhash('confirmed')]);
    const avg = f => perf.length ? perf.reduce((s, p) => s + f(p), 0) / perf.length : null;
    const tps = avg(p => p.numTransactions / p.samplePeriodSecs), user = perf.length && perf[0].numNonVoteTransactions != null ? avg(p => p.numNonVoteTransactions / p.samplePeriodSecs) : null;
    return { slot, blockhash: bh.blockhash, tps: tps == null ? null : Math.round(tps), userTps: user == null ? null : Math.round(user), slotMs: avg(p => p.samplePeriodSecs * 1000 / Math.max(1, p.numSlots)) || 400,
      epoch: ep ? { n: ep.epoch, i: ep.slotIndex, of: ep.slotsInEpoch } : null, at: Date.now() };
  });
}
async function feedOut() { const reg = await register(); const f = reg.feed.slice(-60).reverse(); const parts = reg.feed.filter(e => e.k === 'part');
  const bySlot = [1, 2, 3, 4, 5, 6].map(n => ({ n, count: parts.filter(p => p.part === n).length, usd: Math.round(parts.filter(p => p.part === n).reduce((s, p) => s + p.usd, 0) * 100) / 100 }));
  return { feed: f, totals: { bots: reg.bots.length, parts: parts.length, usd: Math.round(parts.reduce((s, p) => s + p.usd, 0) * 100) / 100, creators: new Set(reg.bots.map(b => b.creator)).size, films: reg.feed.filter(e => e.k === 'film').length }, bySlot }; }
async function curveState(mint) { // the pool, its config and the pad, decoded with the SDK layouts, for exact quotes
  return memo('cs:' + mint.toBase58(), 4000, async () => { const L = R(); const pool = poolOf(mint); const a = await conn.getMultipleAccountsInfo([pool, CONFIG_SOL, PAD || CONFIG_SOL]);
    if (!a[0]) throw new Error('No LaunchLab pool for this coin'); const P = L.LaunchpadPool.decode(a[0].data); if (PAD && !P.platformId.equals(PAD)) throw new Error('That coin is not on the BATTLZ pad');
    const C = L.LaunchpadConfig.decode(a[1].data), F = PAD && a[2] ? L.PlatformConfig.decode(a[2].data) : null; return { P, C, F }; });
}
async function quote(q) {
  const mint = pk(q.get('m'), 'Unknown coin'), side = q.get('side') === 'sell' ? 'sell' : 'buy', amt = +q.get('amt');
  if (!(amt > 0) || amt > (side === 'buy' ? 1000 : 1e12)) throw new Error('Enter an amount'); const L = R(), { P, C, F } = await curveState(mint);
  if (P.status !== 0) throw new Error('This coin graduated. Trade it on Raydium.');
  const fees = { protocolFeeRate: C.tradeFeeRate, platformFeeRate: F ? F.feeRate : new BN(0), curveType: C.curveType, shareFeeRate: new BN(0), creatorFeeRate: F ? F.creatorFeeRate : new BN(0), transferFeeConfigA: undefined, transferFeeConfigB: undefined, slot: 0 };
  const dA = 10 ** P.mintDecimalsA, price = (Number(P.virtualB) + Number(P.realB)) / 1e9 / ((Number(P.virtualA) - Number(P.realA)) / dA);
  const split = sf => ({ creator: sol4(sf.creatorFee.toNumber() / 1e9), pot: sol4(sf.platformFee.toNumber() / 1e9), protocol: sol4(sf.protocolFee.toNumber() / 1e9) });
  if (side === 'buy') { const r = L.Curve.buyExactIn({ poolInfo: P, amountB: new BN(lam(amt)), ...fees }); const out = (r.amountA.amount.toNumber() - (r.amountA.fee ? r.amountA.fee.toNumber() : 0)) / dA, inSol = r.amountB.toNumber() / 1e9, fee = split(r.splitFee);
    const net = inSol - fee.creator - fee.pot - fee.protocol, after = (Number(P.virtualB) + Number(P.realB) + lam(net)) / 1e9 / ((Number(P.virtualA) - Number(P.realA)) / dA - out);
    return { side, inSol, out, fee, price, priceAfter: after, impact: after / price - 1, rBafter: sol4((Number(P.realB) + lam(net)) / 1e9), capped: inSol < amt - 1e-9 }; }
  const r = L.Curve.sellExactIn({ poolInfo: P, amountA: new BN(Math.floor(amt * dA)), ...fees }); const outSol = r.amountB.toNumber() / 1e9, fee = split(r.splitFee), gross = outSol + fee.creator + fee.pot + fee.protocol;
  const after = (Number(P.virtualB) + Number(P.realB) - lam(gross)) / 1e9 / ((Number(P.virtualA) - Number(P.realA)) / dA + amt);
  return { side, inTokens: amt, outSol, fee, price, priceAfter: after, impact: after / price - 1, rBafter: sol4(Math.max(0, Number(P.realB) - lam(gross)) / 1e9) };
}
async function hold(q) { const w = pk(q.get('w')), m = pk(q.get('m')); const mi = await conn.getAccountInfo(m); const prog = mi ? mi.owner : TOKEN;
  const ata = PublicKey.findProgramAddressSync([w.toBuffer(), prog.toBuffer(), m.toBuffer()], ATA)[0]; const [a, bal] = await Promise.all([conn.getAccountInfo(ata), conn.getBalance(w)]);
  return { tokens: a ? Number(a.data.readBigUInt64LE(64)) / 1e6 : 0, sol: sol4(bal / 1e9) }; }
async function buildTrade(req) {
  const B = await body(req); const wallet = pk(B.wallet, 'Connect a wallet first'), mint = pk(B.mint, 'Unknown coin'), side = B.side === 'sell' ? 'sell' : 'buy', amt = +B.amount, bps = Math.min(2000, Math.max(10, B.slippage | 0 || 150));
  if (!(amt > 0)) throw new Error('Enter an amount'); const { P } = await curveState(mint); if (P.status !== 0) throw new Error('This coin graduated. Trade it on Raydium.');
  const L = R(), ray = await raydiumFor(wallet);
  const made = side === 'buy' ? await ray.launchpad.buyToken({ programId: LAUNCHLAB, mintA: mint, buyAmount: new BN(lam(amt)), slippage: new BN(bps), txVersion: L.TxVersion.LEGACY })
    : await ray.launchpad.sellToken({ programId: LAUNCHLAB, mintA: mint, sellAmount: new BN(Math.floor(amt * 1e6)), slippage: new BN(bps), txVersion: L.TxVersion.LEGACY });
  const extra = side === 'sell' ? [closeWsolIx(wallet)] : [];
  const [t] = await pack(wallet, [[...cuIx(220000), ...noBudget(txsOf(made)), ...extra]]); return { tx: t.tx };
}

// ---------------------------------------------------------------- reads for the site
async function bot(m) { const L = await live(); const b = L.bots.find(x => x.mint === m); if (!b) throw new Error('No BATTLZ bot with that mint'); return { bot: b, solUsd: L.solUsd }; }
async function garage(w) {
  const wallet = pk(w); const [L, v] = await Promise.all([live(), conn.getAccountInfo(creatorVaultOf(wallet))]);
  return { wallet: wallet.toBase58(), unclaimed: sol4(tokenAmount(v && v.data) / 1e9), vault: creatorVaultOf(wallet).toBase58(), bots: L.bots.filter(b => b.creator === wallet.toBase58()), isAdmin: !!(ADMIN && ADMIN.equals(wallet)) };
}
function metadata(q, req) { // the coin's metadata JSON: name, ticker, picture of its bot, and what it is built from
  const c = Math.min(3, Math.max(0, q.get('c') | 0)), w = Math.min(5, Math.max(0, q.get('w') | 0)), name = clean(q.get('n'), 32), symbol = clean(q.get('s'), 10), x = q.get('x') || '';
  const Ch = SIM.CHASSIS[c], W = SIM.WEAPONS[w], o = origin(req);
  return { name, symbol, image: `${o}/bots/c${c}w${w}.png`, external_url: o,
    description: `${name} is a BATTLZ fighting robot: ${Ch.full.toLowerCase()} with a ${W.full.toLowerCase()}. Its creator builds the real robot with the creator fees and posts every part's receipt on-chain. A new BATTLZ round starts every ${ROUND_MIN} minutes, and any bot can be challenged to a battle at any time.`,
    attributes: [{ trait_type: 'Drive', value: Ch.full }, { trait_type: 'Weapon', value: W.full }, { trait_type: 'Arena', value: 'BATTLZ' }],
    ...(okX(x) ? { twitter: 'https://x.com/' + x } : {}), website: o };
}

module.exports = async (req, res) => {
  try {
    const q = new URL(req.url, 'http://x').searchParams; const a = q.get('a') || 'cfg';
    if (req.method === 'POST') {
      const fns = { trade: buildTrade, launch: buildLaunch, register: buildRegister, part: buildPart, film: buildFilm, battle: buildBattle, claim: buildClaim, pad: buildPad, pot: buildPot, potbuy: buildPotBuy, burn: buildBurn, send };
      if (!fns[a]) return out(res, 404, { error: 'unknown action' }); return out(res, 200, await fns[a](req));
    }
    if (a === 'cfg') return out(res, 200, await cfg(req), 's-maxage=60, stale-while-revalidate=300');
    if (a === 'bots') return out(res, 200, await live(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'bot') return out(res, 200, await bot(q.get('m')), 's-maxage=10');
    if (a === 'round') { const n = q.get('n'), F = await round(n); // a settled round never changes, but its pot steps (memos) arrive later, so even a numbered round is re-read every few minutes
      return out(res, 200, F, /^\d+$/.test(n || '') && (F.status === 'final' || F.status === 'no-contest') ? 's-maxage=180, stale-while-revalidate=86400' : 's-maxage=10, stale-while-revalidate=30'); }
    if (a === 'rounds') return out(res, 200, rounds(), 's-maxage=10');
    if (a === 'battle') return out(res, 200, await battle(q.get('s')), 'public, s-maxage=31536000, immutable');
    if (a === 'battles') return out(res, 200, await battles(q), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'garage') return out(res, 200, await garage(q.get('w')), 'no-store');
    if (a === 'sig') return out(res, 200, await sigStatus(q.get('s')));
    if (a === 'm') return out(res, 200, metadata(q, req), 'public, max-age=3600, s-maxage=86400');
    if (a === 'net') return out(res, 200, await net(), 's-maxage=2, stale-while-revalidate=5');
    if (a === 'feed') return out(res, 200, await feedOut(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'quote') return out(res, 200, await quote(q), 's-maxage=3');
    if (a === 'hold') return out(res, 200, await hold(q), 'no-store');
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: String(e && e.message || e).slice(0, 300) }); }
};
module.exports._test = { net, feedOut, quote, hold, buildTrade, curveState, ENGINE_HASH, conn, cache, forever, TAG, PAD, CONFIG_SOL, LAUNCHLAB, decodePool, decodeMeta, parseMemo, register, live, round, rounds, battle, battles, buildBattle, fightBlock, vaultAt, nextRoundN, lastRoundN, roundTs, EPOCH, ROUND, cfg, metadata, metaUri,
  buildLaunch, buildPart, buildClaim, buildPad, poolOf, metaOf, creatorVaultOf, platformVaultOf, SEED, memoIx, tagIx, send, PREFIX };
