# Tribe

Tribe is a web app for a team of Hermes agents: chat with each bot, watch its work on a shared Orgo computer, connect apps through Composio, and use xAI for voice and research on X. This codebase began as a rebrand of the Bot HQ open-source project (MIT).

The Desk is the Hedera and ENS piece. Three named assistants share one parent name. The researcher pays for a headline. The scout reads Polymarket's public leaderboard. The CFO stakes on a Hedera prediction market only when those two agree, holds when they do not, and waits for a signature when the stake is over the cap. Another agent hires the researcher by resolving the ENS name and paying the account that name returned.

## What the agents do on their own

The researcher buys the headline over x402 once, then names YES or NO from the owner's rule. A later decision in the same process reuses that headline. Calling `buy()` again for the same payee, amount, and URL is refused. The scout counts open size among the week's top PnL traders on the pinned Polymarket condition. The CFO compares the two sides and the live HBAR price. Agreement inside the cap submits a stake. Disagreement, or a thin book, writes the reason to Hedera Consensus Service and does not trade. The model does not sign and does not choose the amount.

## Where Hedera is used

Payments use Hedera's x402 exact scheme. The testnet facilitator is `https://testnet.facilitator.launa.dev` and the fee payer is `0.0.9839454`. The first live run creates an HTS token and an HCS topic when `HEDERA_TOKEN_ID` and `HEDERA_HCS_TOPIC` are empty, and stores those ids in the desk database. A stake inside the cap is a call to `stake` on the Predera market. A stake over the cap is a scheduled call that `HEDERA_OWNER_ACCOUNT` must sign. The decision record is an HCS message. Each agent's HCS-14 id is `hcs14:1:` plus the sha256 of its ENS name and `hedera:testnet:<account>`. Without an owner account or a market address, the over-cap path stays unsubmitted.

## Where ENS is used

`researcher`, `scout`, and `cfo` are subnames of `ENS_PARENT`. Each record carries the Hedera account, the HCS-14 id, the x402, A2A, and MCP URLs, the token and chain it is paid in, and the accounts it may operate with the owner's signed consent. An agent may change only `description` and `endpoint`. With `ENS_LIVE=1` and `SEPOLIA_PRIVATE_KEY`, `POST /api/desk/publish` writes those text records on Sepolia. Until then, `GET /api/desk/resolve` serves the same records from the desk and says `source: "fleet"`. The hire page shows whatever resolve just returned. No address is written into the client.

## What is off-chain

Chat, voice, the Polymarket read (`https://data-api.polymarket.com/v2/leaderboard` and `/v2/positions`), and the HBAR/USD quote. Polymarket is a signal. Tribe does not send an order there. A dry run (no `HEDERA_PRIVATE_KEY`, or `TRIBE_DESK_DRY=1`) still walks the decision and records receipts, and it does not claim a Hashscan transaction.

## Security

Agent keys, when set, live in the server environment. The owner's Sepolia key is used only to publish records. A leaked Hedera key can spend up to the on-chain cap and the x402 cap (`X402_CAP_AMOUNT`). Launa, the Sepolia RPC, the ENS resolver, `data-api.polymarket.com`, and the price host are trusted. A reverted or scheduled call can still cost fees once a real key is in use. The 3D office is a view of the same three agents. The line under each role is the full ENS name.

The 3D desk office is Claw3D's retro office (MIT), imported under `web/src/features/retro-office/` and wired in `web/src/desk/Office3D.tsx`. See `web/src/features/retro-office/THIRD_PARTY_NOTICE.md`.

Each bot, including Doug, can have an ENS subname, a Hedera account, and an optional desk role in **Bot settings** or when you **Create New Bot**. The desk and 3D office use those bots instead of a separate cast. Assign researcher, scout, and CFO to three bots to run the prediction-market pipeline; any other bot can still be hired by its ENS name.

Open Desk from the sidebar after sign-in. Voice and chat are unchanged.

## Treasury (voice + chat DeFi)

The CFO bot (desk role `cfo`) can call **`swap_on_hedera`** and **`swap_on_evm`** with an explicit `amountIn` string; caps and token/router allowlists live in the server environment (`TREASURY_*`, `EVM_*`, `HEDERA_SWAP_ROUTER`). Any bot can **`get_defi_positions`** and **`get_prediction_context`**. Polymarket stays read-only in v1; scout and desk stakes behave as before. Without keys, or with `TRIBE_DESK_DRY` / `TRIBE_TREASURY_DRY`, swaps are quoted and written to `treasury_ledger` only. Voice mode hands swaps to the text agent via `hand_off` and must repeat the user's exact amounts. Set **`POLYMARKET_WALLET`** for your exposure summary and optional **`evm_address`** on the CFO bot in settings.

**Requirements:** Node.js 22 or newer.

## Quick start

```bash
cp .env.example .env   # fill in secrets; see comments in the file
npm install
npm run dev
```

The web app is served at `http://localhost:5173` (see `APP_URL` in `.env`). The API listens on `PORT` (default `8787`).

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Security](SECURITY.md)

Production installs on an Orgo computer use `scripts/pack.sh` and `scripts/install-on-computer.sh` on that machine. New installs use paths under `/opt/tribe`; older Bot HQ paths (`/opt/hq`, `/root/bothq`) are not used unless data is already there.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server + Vite frontend |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript check |
| `npm run verify:composio` | Smoke-check Composio credentials |