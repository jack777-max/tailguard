# TailGuard — Solana pre-swap risk radar

![TailGuard dashboard](screenshots/01-dashboard.png)

**Paste a Solana mint. See the tail risk before you swap.**

Long-tail Solana tokens move fast, and their danger hides in thin liquidity,
a live mint authority, concentrated holders, and a pool that was created an
hour ago. TailGuard turns **CoinGecko onchain data** plus **Solana mainnet
state** into one explainable 0–100 safety score with a Safe-ish / Caution /
Avoid verdict, in seconds, before any swap. It never swaps, never custodies,
and never asks for a transaction.

Built for **The Long Tail** hackathon (Superteam × CoinGecko), **Consumer
Apps** track.

**Live demo:** https://jack777-max.github.io/tailguard/
**Repo:** https://github.com/jack777-max/tailguard
**Demo video:** `demo/tailguard-demo.mp4` (1:55)

## Features

- **One-paste risk scan** for any Solana mint, with verified presets
  (SOL, USDC, BONK, JUP, WIF).
- **Explainable score (0–100):** every point lost is listed with the number
  behind it — liquidity depth, FDV vs liquidity, volume churn, pool age,
  mint/freeze authority, top-holder concentration, volatility.
- **Top pools table** (DEX, price, liquidity, volume, change, age), linked
  to GeckoTerminal.
- **Trending Solana pools** live from CoinGecko onchain data; click any row
  to scan its base token before chasing it.
- **Compare two mints** side by side under identical rules — handy against
  copycat tickers.
- **Watchlist** in localStorage, **copyable text report**, **JSON export**.
- **Phantom connect** (read-only) with an optional message signature that
  proves wallet ownership for a report. No transactions, ever.
- **Bring your own CoinGecko key** (Demo or Pro) via Settings; stored only
  in your browser. Without a key it uses the public GeckoTerminal API.
- Graceful failure: if a public API rate-limits one call, the report says
  what is missing and scores the gap instead of guessing or crashing.

## Screenshots

| Dashboard + score | Trending pools | Compare |
|---|---|---|
| ![Dashboard](screenshots/01-dashboard.png) | ![Trending](screenshots/02-trending.png) | ![Compare](screenshots/03-compare.png) |

## Setup

No build step, no dependencies. Any static server works:

```bash
git clone https://github.com/jack777-max/tailguard.git
cd tailguard
python3 -m http.server 8080
# open http://localhost:8080
```

Or `npx serve .`, or deploy the folder as-is to Netlify / Vercel / GitHub
Pages / Cloudflare Pages.

### Configuration (`.env.example`)

TailGuard is static, so there are no server secrets. `.env.example`
documents the optional settings; apply them in `config.js` (non-secret
values only) or, for an API key, in the in-app **Settings** dialog:

| Setting | Default | Notes |
|---|---|---|
| `COINGECKO_KEY_TYPE` | `public` | `public` = public GeckoTerminal API, no key. `demo` / `pro` use your own CoinGecko key. |
| `COINGECKO_API_KEY` | empty | **Never commit a real key.** Paste it in Settings; it is kept in browser localStorage and sent only to CoinGecko. |
| `SOLANA_RPC_URL` | `https://solana-rpc.publicnode.com` | CORS-friendly public RPC; the app falls back across public endpoints per method. Swap in your own RPC for higher rate limits. |

## How CoinGecko API is used

CoinGecko is the market-data core of TailGuard. Every price, pool, and
trending row comes from CoinGecko's onchain data product:

- `GET /networks/solana/tokens/{address}` — token name, symbol, image,
  CoinGecko coin id, price, FDV, market cap, total reserve (liquidity),
  24h volume.
- `GET /networks/solana/tokens/{address}/pools` — top pools with DEX,
  reserve, volume, price-change windows, transaction counts, creation time.
- `GET /networks/solana/tokens/{address}/info` — profile, description,
  website and socials when available.
- `GET /networks/solana/trending_pools` — live trending Solana pools.

Two access paths, same response shape:

1. **Default, zero-config:** the public GeckoTerminal API
   (`api.geckoterminal.com/api/v2`) — CoinGecko's onchain data platform.
2. **With your own key (Settings):** the CoinGecko Onchain API directly —
   Demo keys call `api.coingecko.com/api/v3/onchain` with
   `x-cg-demo-api-key`; Pro keys call `pro-api.coingecko.com/api/v3/onchain`
   with `x-cg-pro-api-key`.

Responses are cached for 60 seconds in memory to respect public rate limits.

**Attribution:** the app footer and this README credit *Data by CoinGecko*,
with onchain data via GeckoTerminal.

## How Solana is used

Market data alone cannot tell you if a mint can be inflated or frozen.
TailGuard reads Solana mainnet directly over JSON-RPC:

- `getAccountInfo` (jsonParsed) on the mint — **mint authority**,
  **freeze authority**, supply, decimals.
- `getTokenLargestAccounts` — largest token accounts vs supply, for
  top-1 and top-10 concentration. Some public RPCs restrict this heavy
  method or block browser origins, so the app tries a fallback chain of
  endpoints per method and, failing that, uses CoinGecko's holder
  distribution from token info — always labelled by source in the UI.
  (TailGuard deliberately does **not** use GeckoTerminal's GT score; the
  score is ours.)
- `getSignaturesForAddress` — recent onchain activity for the mint.

Plus optional **Phantom wallet connect** (`window.solana`): shows the
connected address and can sign a plain-text proof message binding the
wallet to a report. TailGuard never builds or requests a transaction.

## The score

Starts at 100; transparent deductions, each shown in the UI:

| Signal | Max deduction |
|---|---|
| Thin total onchain liquidity | −35 |
| FDV far above liquidity | −20 |
| Live mint authority | −18 |
| Live freeze authority | −15 |
| Young top pool | −15 |
| Extreme volume churn / dead volume | −15 |
| Holder concentration (top 1 + top 10) | −30 |
| Volatility (1h / 24h) | −15 |
| Missing data (scored, never hidden) | small |

Verdicts: **75+ Safe-ish**, **45–74 Caution**, **under 45 Avoid**.

> TailGuard scores and verdicts are **ours, not CoinGecko's**. This is a
> risk-screening aid, not financial advice. Onchain liquidity excludes
> centralized-exchange liquidity, and pool/exchange accounts can appear
> among largest token accounts — the UI says so where it matters. Always
> verify a mint from the project's official channels.

## Project structure

```
index.html      UI shell
styles.css      dark, responsive design system
app.js          data layer (CoinGecko + Solana RPC), scoring, rendering
config.js       public defaults (no secrets)
.env.example    documented optional configuration
screenshots/    product screenshots
SUBMISSION.md   hackathon submission fields
DEMO-SCRIPT.md  ≤3 minute demo walkthrough
```

## License

MIT — see `LICENSE`. Token data remains subject to CoinGecko / GeckoTerminal
terms.
