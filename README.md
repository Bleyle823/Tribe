# Tribe

**A team of AI agents on one shared computer — with a Web3 desk that can research, disagree, and stake on Hedera.**

Chat with each bot (OpenRouter or your Hermes provider), watch it work on its own **Orgo** screen, connect Gmail and Slack through Composio, talk on **Runway** voice calls (Hermes + browser speech), and open **Desk** for ENS-named agents, prediction-market signals, treasury swaps, and a 3D office view.

---

## Contents

- [What Tribe does](#what-tribe-does)
- [See it in action](#see-it-in-action)
- [The Web3 Desk](#the-web3-desk)
- [Treasury & plugins](#treasury--plugins)
- [How agents work together](#how-agents-work-together)
- [Trust & guardrails](#trust--guardrails)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Hackathons](#hackathons)
- [Docs & scripts](#docs--scripts)
- [FAQ](#faq)
- [License & notices](#license--notices)

**Requirements:** Node.js **22+**

---

## What Tribe does

| You get | How |
|--------|-----|
| **Multiple bots, one machine** | Each bot gets a Hermes agent loop, memory, and (except the primary) its own **Orgo screen** and Chrome profile. |
| **Real computer work** | Bots browse, draft files, and run tools you can **watch live** (noVNC) or approve in chat. |
| **Connected apps** | Composio: search tools, run actions, **approve** before sensitive reads/writes. |
| **Chat models** | Hermes gateways per bot; **OpenRouter** supported (e.g. `upstage/solar-mini-4-5`) via `OPENROUTER_API_KEY`. |
| **Voice** | Default with **Runway** TTS: live calls use browser speech → Hermes turns → Runway audio; hand off to the text agent for real work. Optional **xAI Grok realtime** via `TRIBE_VOICE_CALL_PROVIDER=xai`. |
| **Web3 Desk** | Researcher / Scout / CFO pipeline: x402 headline, Polymarket scout book, Predera stake, **HCS audit trail**, ENS resolve-and-hire. |
| **DeFi tools** | Hedera + EVM treasury swaps; optional **Uniswap Trading API** and **Polymarket** plugin tools over MCP. |

Inspired by the clarity of [n8n Nod](https://github.com/n8n-io/nod) (“agents on your machine, ask before they act”), Tribe extends that idea to a **multi-agent team** and an **on-chain desk** with explicit caps and identity — not a single personal agent.

---

## See it in action

**Morning desk run.** Three desk agents share one parent ENS name. The researcher pays once for a headline over x402. The scout reads where top Polymarket traders lean on your pinned market. The CFO stakes only when both agree and the amount is under cap — otherwise it holds and logs the reason to Hedera Consensus Service.

**Hire by name.** Resolve `researcher.yourparent.eth`, pay the Hedera account the record returns, and the desk records the receipt — no address baked into the client.

**News trader brief.** Ask the researcher bot to run `run_news_trader_brief`: live X research, scout book, and Polymarket prices — then `desk_run_decision` for an on-chain action (or a dry-run ledger entry).

**3D office.** Open Desk → **3D office** to see the Claw3D retro floor with Tribe role avatars, nameplates, and desk poses tied to live agent state.

---

## The Web3 Desk

### Agents

| Role | Job | On-chain / paid |
|------|-----|------------------|
| **Researcher** | Buys headline (x402 once per payee/amount/URL); outputs YES/NO from your rule | x402 to Launa testnet facilitator |
| **Scout** | Majority open size among top weekly PnL traders on `POLYMARKET_CONDITION_ID` | Read-only Polymarket API |
| **CFO** | Compares sides + HBAR/USD oracle; stakes, schedules over-cap, or holds | HTS / Predera `stake`, HCS message |

Desk logic (no model-chosen stake size): [`server/src/desk/decide.ts`](server/src/desk/decide.ts).

### Hedera

- **x402** exact scheme; testnet facilitator `https://testnet.facilitator.launa.dev`
- **HTS / HCS** created on first live run when ids are empty; stored in desk DB
- **HCS-14 agent id:** `hcs14:1:` + sha256(ENS name) + `hedera:testnet:<account>`
- **Dry run:** no `HEDERA_PRIVATE_KEY` and/or `TRIBE_DESK_DRY=1` — full decision path without claiming Hashscan txs

Details: [Configuration](#configuration) and [SECURITY.md](SECURITY.md).

### ENS (Sepolia)

Tribe uses [ENS](https://docs.ens.domains/) text records on **Ethereum Sepolia** (chain id `11155111`) via [`@ensdomains/ensjs`](https://www.npmjs.com/package/@ensdomains/ensjs) and viem’s Universal Resolver for reads.

- Subnames (`researcher`, `scout`, `cfo`, or per-bot subnames) under **`ENS_PARENT`** (default `tribe.eth`)
- Text records: `description`, `url`/`endpoint`, `hedera-account`, `agent-id` (HCS-14), `x402-url`, `a2a`, `mcp`, `pay-asset`, `pay-chain`, `hcs-topic`, `accounts` (signed consent JSON)
- **Off-chain fleet:** `GET /api/desk/resolve` returns source `fleet` until Sepolia has data
- **Live:** set `ENS_LIVE=1`, then **Publish agents to Sepolia** on the Web3 desk or `POST /api/desk/ens/publish` (writes through your **Permissioned Resolver** `setText`)
- **Status:** `GET /api/desk/ens/status` lists blockers (missing key, resolver, etc.)

**What you must provide on Sepolia**

1. A parent name you control (`ENS_PARENT`) registered/wrapped on Sepolia.
2. **`ENS_RESOLVER`** — address of a [Permissioned Resolver](https://docs.ens.domains/) (or compatible contract) authorized to set text for your agent subnames.
3. **`SEPOLIA_PRIVATE_KEY`** — wallet with Sepolia ETH for `setText` gas (and any registrar txs if you create subnames outside the app).
4. **`SERVER_URL`** — public HTTPS API URL so x402/A2A/MCP text records point at live endpoints.
5. Subnames must **exist in ENS** (or resolve) before `setText` succeeds; Tribe does not register parent names for you.

UI uses the official **ENS mark** on ENS surfaces ([`web/public/ens-mark-blue.svg`](web/public/ens-mark-blue.svg))

Step-by-step for **`bleyleteam.eth`**, subnames, ens-mcp, and MCP tools: [`docs/ENS_SETUP.md`](docs/ENS_SETUP.md).

Each bot can get an ENS subname, Hedera account, and desk role in **Bot settings** or **Create New Bot**. Assign three bots to researcher/scout/cFO roles to run the pipeline; Doug (or any bot) can still be hired by ENS name.

### 3D office

Claw3D retro office (MIT): [`web/src/features/retro-office/`](web/src/features/retro-office/), wired in [`web/src/desk/Office3D.tsx`](web/src/desk/Office3D.tsx). See [`web/src/features/retro-office/THIRD_PARTY_NOTICE.md`](web/src/features/retro-office/THIRD_PARTY_NOTICE.md).

---

## Treasury & plugins

### Treasury (CFO bot)

| Tool | Who | What |
|------|-----|------|
| `get_defi_positions` | Any bot | Balances, Polymarket exposure, scout book, desk/treasury ledger |
| `get_prediction_context` | Any bot | Pinned condition, scout book, last decision |
| `swap_on_hedera` | CFO only | SaucerSwap-style router on Hedera testnet |
| `swap_on_evm` | CFO only | 1inch or estimate on configured L2 |
| `swap_via_uniswap` | CFO only | Uniswap Trading API (plugin) |
| `uniswap_quote_swap` | Any (with API key) | Quote only |

Caps and allowlists: `TREASURY_*`, `EVM_*`, `HEDERA_SWAP_ROUTER`. Dry: `TRIBE_TREASURY_DRY=1`.

Implementation: [`server/src/treasury/`](server/src/treasury/), tools in [`server/src/agent/tools.ts`](server/src/agent/tools.ts).

### Plugin system

Plugins register extra MCP tools at startup:

| Plugin | Tools | Enable |
|--------|-------|--------|
| **polymarket** | `polymarket_list_markets`, `polymarket_market_info`, `polymarket_market_prices`, `polymarket_market_history` | Default on (`TRIBE_PLUGIN_POLYMARKET=0` to disable) |
| **uniswap** | `uniswap_quote_swap`, `swap_via_uniswap` | `UNISWAP_API_KEY` or `TRIBE_PLUGIN_UNISWAP=1` |
| **runway** | `runway_generate_speech` | `RUNWAYML_API_SECRET` or `TRIBE_PLUGIN_RUNWAY=1` |

Registry: [`server/src/plugins/registry.ts`](server/src/plugins/registry.ts) · List: `GET /api/desk/plugins` · Uniswap feedback: [`FEEDBACK.md`](FEEDBACK.md)

---

## How agents work together

- **`send_to_bot`** — delegate to another bot on your team.
- **Group rooms** — @mention up to three bots in a shared chat.
- **Desk committee** — fixed roles with deterministic `decide()` (not LLM-chosen stake size).
- **Approvals** — Composio app actions and Tribe MCP tools wait on your **Allow / Always allow / Don't allow** card (see [Architecture](docs/ARCHITECTURE.md#approvals)).

Off-chain today: chat UI, voice, Polymarket **reads**, HBAR/USD quote. Polymarket plugin is market data in v1; desk stakes go through Hedera Predera, not Polymarket CLOB (unless you extend with keys).

---

## Trust & guardrails

- **Runs on your Orgo computer** (or local with `TRIBE_LOCAL=1`). Keys live in server `.env`, not the browser.
- **Spend caps** — stake cap, x402 cap, treasury swap caps, ref uniqueness (no double pay).
- **CFO-only execution** for swaps and desk stakes.
- **Dry run** — walk the full decision and treasury ledger without broadcasting txs.
- **Sign-in** — use `ALLOWED_EMAILS` + strong `SESSION_SECRET` on any public URL ([SECURITY.md](SECURITY.md)).

We do not publish Nod-style benchmark percentages; Tribe’s safety story is **policy in code** (caps, roles, HCS logs, approvals). Measure your own runs on testnet before mainnet.

---

## Architecture

```mermaid
flowchart TB
  user(["You · browser"])
  web["Tribe web · React"]
  api["Tribe server · Hono"]
  user --> web --> api
  api --> hermes["Hermes gateway · per bot"]
  api --> mcp["MCP /api/mcp/:botId"]
  mcp --> tools["Tools + Composio + plugins"]
  api --> desk["Desk · decide · ENS · x402"]
  desk --> hedera["Hedera testnet · HCS · HTS · Predera"]
  api --> orgo["Orgo computer · screens · VNC"]
  hermes --> mcp
  hermes --> orgo
  tools --> poly["Polymarket API"]
  tools --> uni["Uniswap Trading API"]
  tools --> evm["EVM L2 treasury"]
```

Deep dive: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

| Layer | Path |
|-------|------|
| Web UI | [`web/src`](web/src) |
| API & desk | [`server/src`](server/src) |
| Agent tools | [`server/src/agent/tools.ts`](server/src/agent/tools.ts) |
| Plugins | [`server/src/plugins/`](server/src/plugins/) |

---

## Quick start

```bash
cp .env.example .env   # fill secrets; see comments
npm install
npm run dev
```

| Service | URL |
|---------|-----|
| Web | `http://localhost:5173` (`APP_URL`) |
| API | `http://localhost:8787` (`PORT`) |

Sign in → sidebar → **Desk** (⌘⇧D) for Web3. Primary bot uses existing Hermes on the machine; extra bots spawn managed gateways (`ENGINES_DIR`).

Production on Orgo: `scripts/pack.sh`, `scripts/install-on-computer.sh` under `/opt/tribe`.

---

## Configuration

Copy [`.env.example`](.env.example). High-signal groups:

### Core app

`SESSION_SECRET`, `APP_URL`, `SERVER_URL`, `OWNER_EMAIL`, `ALLOWED_EMAILS`, `HERMES_URL`, `ORGO_*`, `COMPOSIO_API_KEY`, `XAI_API_KEY` (required at startup; used for `x_search`, STT fallback, and optional xAI voice)

### Chat & voice

| Variable | Purpose |
|----------|---------|
| `OPENROUTER_API_KEY` | Route Hermes chat through OpenRouter |
| `HERMES_DEFAULT_PROVIDER` / `HERMES_DEFAULT_MODEL` | Pin managed gateways (e.g. `openrouter` + `upstage/solar-mini-4-5`) |
| `RUNWAYML_API_SECRET` | Runway **text_to_speech** for preview, office, and default live calls |
| `TRIBE_VOICE_TTS_PROVIDER` | `runway` \| `xai` for non-call speech |
| `TRIBE_VOICE_CALL_PROVIDER` | `runway` (default when Runway key set) \| `xai` for Grok realtime WebSocket |

Smoke tests: `npm run verify:openrouter` · `npm run verify:runway`

### Hedera and ENS

| Variable | Purpose |
|----------|---------|
| `HEDERA_PRIVATE_KEY` | Operator; unset ⇒ desk dry run |
| `HEDERA_OWNER_ACCOUNT` | Signs over-cap scheduled stakes |
| `HEDERA_MARKET_ADDRESS` | Predera market |
| `POLYMARKET_CONDITION_ID` | Scout pinned market |
| `ENS_PARENT` | e.g. `tribe.eth` |
| `ENS_LIVE` / `SEPOLIA_PRIVATE_KEY` | Publish text records |

### Treasury & plugins

`TRIBE_TREASURY_DRY`, `HEDERA_SWAP_ROUTER`, `EVM_RPC_URL`, `EVM_ROUTER_ALLOWLIST`, `UNISWAP_API_KEY`, `POLYMARKET_WALLET`, `TRIBE_PLUGIN_*`

---

## Hackathons

| Track | Evidence in repo |
|-------|------------------|
| **Build with Uniswap** | Trading API — see [Uniswap integration (judges)](#uniswap-integration-judges) below · [`FEEDBACK.md`](FEEDBACK.md) · [Qualification](docs/UNISWAP_HACKATHON_QUALIFICATION.md) |
| **Smartest DeFi Agent (Hedera)** | [`server/src/desk/decide.ts`](server/src/desk/decide.ts), [`server/src/desk/hedera.ts`](server/src/desk/hedera.ts), `run_news_trader_brief` |
| **Self-sustaining agent (Hedera)** | [`docs/HEDERA_SELF_SUSTAINING_AGENTS.md`](docs/HEDERA_SELF_SUSTAINING_AGENTS.md), public ledger [`GET /api/x402/economics`](server/src/desk/routes.ts) |

Plan: [`docs/HACKATHON_PLAN.md`](docs/HACKATHON_PLAN.md) · Pitch: [`docs/PITCH_DECK.md`](docs/PITCH_DECK.md) · Economics: [`docs/HEDERA_SELF_SUSTAINING_AGENTS.md`](docs/HEDERA_SELF_SUSTAINING_AGENTS.md)

### Uniswap integration (judges)

**Stack:** [Uniswap Trading API](https://developers.uniswap.org/) (`POST /v1/quote`, `POST /v1/swap`) on the treasury EVM chain (default **Base Sepolia** `84532`), invoked by desk **CFO** agents via MCP.

| What | Where |
|------|--------|
| Quote (`uniswap_quote_swap`) | [`uniswap-trading.ts` lines 28–55](server/src/plugins/providers/uniswap-trading.ts#L28-L55) |
| Swap build + viem broadcast (`swap_via_uniswap`) | [`uniswap-trading.ts` lines 57–126](server/src/plugins/providers/uniswap-trading.ts#L57-L126) |
| Tool registration & CFO-only swap gate | [`registry.ts` lines 76–145](server/src/plugins/registry.ts#L76-L145) |
| Spend caps, router allowlist | [`treasury/config.ts`](server/src/treasury/config.ts), [`treasury/execute.ts`](server/src/treasury/execute.ts) |
| Builder feedback (required for prize) | [`FEEDBACK.md`](FEEDBACK.md) → submit [hackathon feedback form](https://developers.uniswap.org/hackathon-feedback) with that URL |

**Reproduce:** `UNISWAP_API_KEY=... node scripts/verify-uniswap.mjs` · `node tests/uniswap.mjs` (mocked, no key).

---

## Docs & scripts

| Doc | Topic |
|-----|--------|
| [Architecture](docs/ARCHITECTURE.md) | Server, Hermes, MCP, screens |
| [Security](SECURITY.md) | Threat model, deploy |
| [Hackathon plan](docs/HACKATHON_PLAN.md) | Tracks & demo script |
| [Pitch deck](docs/PITCH_DECK.md) | Slides & narrative |
| [Uniswap skills pointer](docs/plugins/uniswap-ai.md) | uniswap-ai repo |
| [xAI & Composio](docs/xai-and-composio.md) | Voice & apps |
| [Orgo builder](docs/orgo-builder-guide.md) | Computer setup |

| Command | Purpose |
|---------|---------|
| `npm run dev` | API + Vite |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript |
| `npm run verify:composio` | Composio smoke test |
| `npm run verify:openrouter` | Hermes chat via OpenRouter |
| `npm run verify:runway` | Runway TTS smoke test |
| `npm run verify:uniswap` | Uniswap Trading API quote |

---

## FAQ

**Do I need Hedera to use Tribe?**  
No. Chat, voice, computer, and Composio work without desk keys. Desk defaults to **dry run** without `HEDERA_PRIVATE_KEY`.

**Does Tribe place Polymarket orders?**  
Not in the default desk path. Scout and plugins **read** markets; execution for the hackathon story is **Hedera Predera stake** (+ optional EVM/Uniswap treasury swaps by the CFO bot).

**How is this different from Nod?**  
[Nod](https://github.com/n8n-io/nod) is a polished **single** open-source personal agent with Pi runtime, Vault, and strong trust UX. Tribe is a **team** of Hermes agents on shared infrastructure plus an optional **Web3 desk** (ENS, x402, multi-agent committee, plugins). Different scope; similar emphasis on **your machine**, **approvals**, and **visible actions**.

**Where do models run?**  
Hermes gateways per bot — configure provider/model in bot settings or pin defaults with `HERMES_DEFAULT_*` and `OPENROUTER_API_KEY`. **xAI** powers `x_search` (and optional realtime voice). **Runway** powers default voice audio when `RUNWAYML_API_SECRET` is set.

**Is this production-ready for mainnet?**  
Treat as **research / hackathon / self-hosted**. Review keys, caps, and [SECURITY.md](SECURITY.md) before real funds.

---

## License & notices

- Tribe app code: **MIT** ([LICENSE](LICENSE))
- Claw3D retro office: **MIT** — [THIRD_PARTY_NOTICE](web/src/features/retro-office/THIRD_PARTY_NOTICE.md)
- ENS logo: used in UI per ENS brand assets supplied by the project maintainer

**Report security issues:** GitHub Security advisories (private) — see [SECURITY.md](SECURITY.md).