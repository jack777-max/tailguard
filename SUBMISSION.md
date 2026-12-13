# The Long Tail — submission fields (draft, not submitted)

- **Project name:** TailGuard — Solana pre-swap risk radar
- **Track:** Consumer Apps
- **Team:** Ahmad Ridwan (solo)
- **X:** @0n3_eth (placeholder, confirm before submitting)
- **Repo:** (public repo URL to be added by parent before submission)
- **Live demo:** (deploy URL to be added; static site, deploys anywhere)

## One-liner

Paste any Solana mint and get an explainable 0–100 pre-swap safety score —
liquidity, FDV vs liquidity, pool age, mint/freeze authority, holder
concentration, volatility — from CoinGecko onchain data and Solana mainnet,
before you swap.

## Problem

Long-tail Solana tokens are where retail gets hurt: thin liquidity, live
mint authority, concentrated supply, copycat tickers, pools created an hour
ago. The data to spot most of it exists, but it is scattered across an
explorer, a DEX aggregator, and a chart — nobody checks all of it in the
30 seconds before swapping.

## Solution

TailGuard collapses that check into one paste. CoinGecko onchain data gives
price, FDV, total reserve, volume, top pools and trending pools; Solana
mainnet RPC gives mint/freeze authority, supply and holder concentration.
A transparent scoring model turns both into a Safe-ish / Caution / Avoid
verdict where every lost point is explained with its number.

## How CoinGecko API is used

Core market-data layer: `networks/solana/tokens/{address}`,
`.../tokens/{address}/pools`, `.../tokens/{address}/info`, and
`networks/solana/trending_pools`. Default path is the public GeckoTerminal
API (CoinGecko onchain data); users can add their own CoinGecko Demo/Pro
key in Settings to call the CoinGecko Onchain API directly
(`x-cg-demo-api-key` / `x-cg-pro-api-key`). Attribution: "Data by
CoinGecko" in the app footer and README. Scores are TailGuard's, not
CoinGecko's.

## How Solana is used

Direct mainnet JSON-RPC reads: `getAccountInfo` (mint/freeze authority,
supply, decimals), `getTokenLargestAccounts` (concentration),
`getSignaturesForAddress` (recent activity). Optional Phantom connect with
message signing as proof of wallet ownership. No transactions, no custody.

## What is built and working

Live scan with presets (SOL/USDC/BONK/JUP/WIF), explainable score, top
pools, trending Solana pools with click-to-scan, two-mint compare,
localStorage watchlist, copy report, JSON export, Phantom connect + sign
proof, bring-your-own CoinGecko key, graceful rate-limit handling.
Static site, no build step.

## Screenshots

`screenshots/01-dashboard.png`, `screenshots/02-trending.png`,
`screenshots/03-compare.png`

## Disclaimer

Risk-screening aid, not financial advice.
