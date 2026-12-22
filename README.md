# BATTLZ

Every coin builds a fighting robot. A launchpad on Solana (pump.fun): each coin's creator fees pay for its real
robot, part by part, with every receipt on-chain. The $BATTLZ coin's own creator fees fill the pot that buys round winners. A new round starts every 10 minutes: all bots fight in a deterministic
arena seeded by a Solana block hash, last one standing wins, and the pot buys the winner. Between rounds, any creator can
challenge any other bot to a battle; the block that records the challenge seeds it.

## Files
- `index.html`, `assets/battlz.css`: the site, one page in ten numbered bands (how it works, the arena with battles and the forecast, the roster, launch, creators with the register, classes and parts, rules, real robot combat, under the hood with the fees, questions with the glossary). Dark and red bands re-theme their contents through CSS variables.
- `assets/js/sim.js`: the fight engine. Deterministic, shared by the site and the API (`require('../assets/js/sim.js')`).
- `assets/js/bot.js`: bot drawings (side view for cards and coin images, top view for the arena).
- `assets/js/arena.js`: the arena renderer and player (kill cam, scrubbing, heats).
- `assets/js/app.js`: page core, wallet, launch, garage. `assets/js/more.js`: live chain strip, battles, forecast, duels, the register feed, the curve explorer, the bot page with buy and sell, share cards, glossary, motion.
- `assets/js/worker.js`: runs thousands of fights off the main thread.
- `api/battlz.js`: the Vercel function. Reads pools, vaults, metadata and the register straight from Solana and builds
  every transaction for the wallet to sign. No database, no keys held.
- `api/battlz-config.json`: `admin`, `ca`, `x`, `since` (the day round #0 starts, at 00:00 UTC), `roundMin` (minutes per round, default 10).
- `bots/c{0-3}w{0-5}.png`: the 24 coin images (drive x weapon), used by the coin metadata.
- `favicon.svg` (transparent), `favicon-32.png`, `apple-touch-icon.png`, `icon-512.png`, `og.png`.

## Deploy
1. Upload this folder to a new GitHub repo (without `node_modules`) and import it on Vercel. Node 22 is set in `package.json`.
2. In Vercel, set these environment variables (or fill `api/battlz-config.json`):
   - `BATTLZ_ADMIN`: your wallet address. The BATTLZ pad is the LaunchLab platform config owned by this wallet.
   - `RPC_URL`: an RPC endpoint (a Helius key works well). The public RPCs are used if it is missing, but they rate-limit.
   - `BATTLZ_CA`: the $BATTLZ mint, once it exists. The $BATTLZ section shows up only when it is set.
   - Optional: `BATTLZ_ROUND_MIN` to change the round length in minutes (default 10).
   - Optional: `BATTLZ_CP_CONFIG` to change the CPMM config used at graduation (default index 8: 0.25% pool fee + 0.55% to the creator).
3. Open the site, connect the admin wallet, scroll to the Creators section: the Console appears. Click "Create the BATTLZ pad".
   It is one transaction, simulated before you sign. Settings: 0.5% creator fee, 0.5% platform fee (the pot),
   LP at graduation 90% burned / 10% locked as a fee key for the pad.
4. Launch the first bot from the Launch form. Bots launched from the site are registered automatically (a memo next to the register tag).

## Rounds
- Round n starts at `since` 00:00 UTC + n x 10 minutes. The API finds the first block with blockTime at or after the start. Its hash is the seed.
- Entrants: every registered bot whose launch landed before that block. Class: the SOL in its curve vault at that block
  (read from the last vault transaction before it). Parts: receipts posted before it. The round is computed with
  `tournament(seed, roster)` (heats of 16, the top two of each heat go to the final, up to 128 bots) and cached; anyone can replay it in the Verify tab.
- After a round, from the Console: "Claim the pot", "Buy the winner" (LaunchLab curve buy, with a memo naming the round),
  then "Burn what was bought". The API only builds these for the bot that won that round. A graduated winner is bought on Raydium or Jupiter, then burned from the Console.

## Battles
- Any time, the creator of a bot challenges another bot: a memo `{"k":"duel","m":<your mint>,"o":<opponent mint>}` next to the register tag, signed by the wallet that launched the bot.
- The seed is the hash of the block that records the memo. Both bots weigh in at that block. The result is public at `a=battle&s=<signature>` once the block is finalized, and replays in the browser.

## API
GET `a=cfg | bots | bot&m= | round&n=next|last|<number> | rounds | battle&s= | battles[&m=] | garage&w= | m (coin metadata) | sig&s= | net | feed | quote&m=&side=buy|sell&amt= | hold&w=&m=`
POST `a=launch | register | part | film | battle | claim | trade | pad | pot | potbuy | burn | send`

## What runs where
- Server (`api/battlz.js`): every read from Solana, exact curve quotes with the Raydium SDK math, and every transaction build. It never holds a key: the wallet signs.
- Browser: the fight engine, the arena renderer, and `assets/js/worker.js`, which runs the forecast, duels, build tests and the benchmark off the main thread.
- The engine band hashes `sim.js` in the browser (SHA-256) and shows the hash of the file the server runs, so anyone can check they match.

## Checked locally (offline, against an in-memory chain)
Every PDA matches the Raydium SDK (config 6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX), the pool decoder matches the SDK layout,
launch builds 2 transactions (1165 bytes with a first buy, mint signed server-side), parts only from the creator wallet,
claim + unwrap, a round's block is the first at or after its start, the same round recomputed from scratch gives the same hash,
a battle is accepted only from the challenger's creator wallet and replays to the same hash, the pot only buys a round's winner,
and the browser replay matches the server. Nothing has been sent to mainnet yet: start with a small test launch.
