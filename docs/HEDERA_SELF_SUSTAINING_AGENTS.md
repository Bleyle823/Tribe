# Hedera: agents that pay their own way

Tribe’s desk fleet is a **subcontracting agent** on Hedera testnet: the **CFO** hires the **researcher** for headlines and briefs over **x402**, the researcher **earns** into its own Hedera account, then **spends** on inference/data from a configured vendor account. Every line is in `desk_agent_ledger`, mirrored to **HCS**, with **HashScan** links for judges.

## Economic model

| Agent | Earns | Spends |
|-------|--------|--------|
| **Researcher** | x402 `brief` / `headline` (payTo = researcher account) | Inference vendor (`HEDERA_INFERENCE_VENDOR_ACCOUNT`) |
| **CFO** | (margin on desk decisions — future) | Subcontracts researcher (`headline`, `hire` brief) |
| **Scout** | (optional data sales) | — |

**Qualification rules (hackathon):**

1. **Own Hedera account** per agent (`HEDERA_*_ACCOUNT` or fleet records).
2. **Earn**: at least one **revenue** row with `externalRevenue: true` — payer **not** in `HEDERA_BUILDER_ACCOUNTS` / operator / owner.
3. **Spend**: at least one live **cost** row signed from an agent key (`HEDERA_*_PRIVATE_KEY`).
4. **Ledger**: `GET /api/x402/economics` (public) and Desk → state includes `economics`.
5. **Discoverability**: ENS `agent-id` / HCS-14 + `GET /api/ens/resolve?name=researcher.<parent>`.

## Architecture

```
External client / other team agent
        │ x402 exact (Launa facilitator)
        ▼
Researcher Hedera account  ──cost──► Inference vendor (external account)
        ▲
        │ x402 subcontract
CFO Hedera account (decide / hire)
```

- Signing: `signExactTransfer` debits the **payer agent** account, not a shared operator (operator key only used when CFO account equals operator).
- **Adaptive pricing**: `adaptiveAmount()` raises menu prices when mirror balance &lt; `ADAPTIVE_BALANCE_FLOOR_TINYBAR`.
- **HCS**: each ledger row is submitted as `{ type: 'agent-ledger', ... }` on `HEDERA_HCS_TOPIC`.

## Setup (testnet)

### One-command bootstrap (recommended)

Cloud agents cannot pass the Portal **web** faucet (Cloudflare). Use the **Faucet API** with a [Portal Personal Access Token](https://docs.hedera.com/learn/getting-started/faucet-api):

1. Add to `.env` (never commit):

```bash
HEDERA_PAT=<portal-personal-access-token>
HEDERA_PRIVATE_KEY=<existing-ecdsa-hex-from-.env.example-comment>
```

2. Run **on your laptop** (Hedera Portal is behind Cloudflare; cloud agents often get HTTP 403):

```bash
node --env-file=.env scripts/hedera-fund-and-provision.mjs
```

3. Copy `data/hedera-agents.local.json` into the agent workspace (or paste account IDs into `.env`), then on the server:

```bash
node scripts/hedera-merge-local-json.mjs
node --env-file=.env scripts/hedera-e2e-live.mjs
```

The provision script funds your operator EVM alias (`0x732e…` for the repo’s sample key), creates researcher / CFO / vendor / external payer accounts, and merges `.env`.

### Manual operator fund (no PAT)

1. Open [portal.hedera.com/faucet](https://portal.hedera.com/faucet) (testnet).
2. Paste the operator **EVM** from your `.env` comment (for the repo sample key: `0x732e7f6c7eeb262e9862fb27d5ee78ee9c93d029`). Request **50–100 testnet HBAR** so the operator can create four child accounts (~15 HBAR) plus pay x402/fees.
3. On the machine that has `HEDERA_PRIVATE_KEY` in `.env`:

```bash
node --env-file=.env scripts/hedera-after-manual-fund.mjs --wait
node --env-file=.env scripts/hedera-e2e-live.mjs
```

### Manual setup (bring your own accounts)

1. Create three agent accounts (researcher, scout, CFO) plus one **vendor** account (not yours — another team or a dedicated “xAI meter” account).
2. Fund CFO and researcher with testnet HBAR; fund an **external payer** wallet for the qualifying payment.
3. In `.env`:

```bash
HEDERA_ACCOUNT_ID=0.0.OPERATOR      # rails only (token/topic); not counted as external payer
HEDERA_PRIVATE_KEY=...
HEDERA_CFO_ACCOUNT=0.0.CFO
HEDERA_CFO_PRIVATE_KEY=...
HEDERA_RESEARCHER_ACCOUNT=0.0.RES
HEDERA_RESEARCHER_PRIVATE_KEY=...
HEDERA_INFERENCE_VENDOR_ACCOUNT=0.0.VENDOR
INFERENCE_COST_TINYBAR=500000
HEDERA_BUILDER_ACCOUNTS=0.0.OPERATOR,0.0.YOUR_PERSONAL
SERVER_URL=https://your-public-api
TRIBE_DESK_DRY=0
```

4. `npm run dev` → Desk → **Run decision** (CFO pays researcher headline + researcher pays vendor).

## External revenue demo

Other teams pay the public x402 resource (no Tribe login):

```http
GET /api/x402/bots/<botId>/brief
→ 402 PaymentRequired (payTo = researcher)

# Client signs + POST facilitator /settle, then:
GET /api/x402/bots/<botId>/brief
X-Payment: <facilitator payment proof>
```

Use `scripts/hedera-external-x402-demo.mjs` when you have `EXTERNAL_PAYER_ACCOUNT` + `EXTERNAL_PAYER_PRIVATE_KEY` set.

## Demo video script (≤5 min)

1. Show ENS resolve for `researcher.<ENS_PARENT>` (HCS-14, accounts, x402 URL).
2. HashScan: researcher account before balance.
3. External wallet pays brief (or run demo script); show new inbound transfer.
4. Desk **decide**: CFO → researcher headline on HashScan; researcher → vendor inference cost.
5. Open `GET /api/x402/economics` — highlight `qualification.hasExternalRevenue` and ledger `hashscan` URLs.
6. HCS topic on HashScan (agent-ledger messages).

## API

| Endpoint | Auth | Purpose |
|----------|------|---------|
| `GET /api/x402/economics` | No | Public P&amp;L + qualification flags |
| `GET /api/desk/economics` | Session | Same for signed-in operator |
| `POST /api/desk/decide` | Session | Subcontract + inference spend cycle |
| `POST /api/desk/hire` | Session | CFO buys researcher brief |

## Files

- `server/src/desk/agentWallet.ts` — per-agent keys and builder allowlist
- `server/src/desk/economics.ts` — ledger + qualification summary
- `server/src/desk/x402.ts` — agent-signed x402 buys
- `server/src/desk/inferenceSpend.ts` — researcher → vendor
- `server/src/desk/decide.ts` — CFO subcontracts headline