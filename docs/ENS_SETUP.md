# ENS setup for Tribe (Sepolia + optional ens-mcp)

Tribe agents use **`ENS_PARENT`** on **Ethereum Sepolia**. Your parent is **`bleyleteam.eth`** once `ENS_PARENT=bleyleteam.eth` is set and the API restarted.

## 1. Tribe `.env` (Sepolia)

```bash
ENS_PARENT=bleyleteam.eth
ENS_LIVE=1
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
SEPOLIA_PRIVATE_KEY=...          # wallet that may setText (see below)
ENS_RESOLVER=                     # optional; Tribe infers from bleyleteam.eth if empty
SERVER_URL=https://your-api.example.com
```

**Publisher wallet:** `SEPOLIA_PRIVATE_KEY` must be the wallet that **controls** each name you update (parent owner, or a Permissioned Resolver allowlist). If publish reverts, compare your publisher address to the owner on [sepolia.app](https://sepolia.app.ens.domains/bleyleteam.eth).

**Resolver (inferred today):** `bleyleteam.eth` on Sepolia uses resolver `0xb83723f6b44f58c16A2D440F8553cf722c68f31d`. You can set `ENS_RESOLVER` to that address explicitly.

## 2. Create subnames on Sepolia (required before publish)

Tribe publishes text for names like `researcher.bleyleteam.eth`. Those labels must exist on Sepolia first.

### Option A — Tribe script / API (ENSv2 resolver records)

On ENSv2 Sepolia, desk subnames can be **resolver data** under your parent (no separate `register` tx). `SEPOLIA_PRIVATE_KEY` **must control text on the parent’s Permissioned Resolver** — typically the wallet that owns `bleyleteam.eth` ([sepolia.app](https://sepolia.app.ens.domains/bleyleteam.eth)).

```bash
cd server && npx tsx scripts/ens-create-desk-subnames.ts
```

Or sign in and `POST /api/desk/ens/subnames`, or Web3 desk **Create desk subnames**, or bot tool `create_ens_desk_subnames`.

### Option B — ENS app (manual)

1. Open [app.ens.dev](https://app.ens.dev/) or [ENS Explorer](https://explorer.ens.domains/) on **Sepolia**.
2. Open **`bleyleteam.eth`** → **Subnames**.
3. Create `researcher`, `scout`, `cfo`.

Until subnames exist, **Publish agents to Sepolia** will revert on `setText`.

## 3. Tribe UI and API

| Action | Where |
|--------|--------|
| Check blockers | Web3 Desk chips / `GET /api/desk/ens/status` |
| Publish records | Web3 Desk **Publish agents to Sepolia** / `POST /api/desk/ens/publish` |
| Resolve agent + pay | `GET /api/desk/resolve?name=researcher.bleyleteam.eth` |

## 4. Bot MCP tools (built into Tribe)

Hermes bots already get these on `POST /mcp/<botId>`:

| Tool | Purpose |
|------|---------|
| `resolve_ens_name` | Sepolia address for a name (ens-mcp style) |
| `get_ens_domain_details` | Sepolia resolver + Tribe text records |
| `resolve_ens_agent` | Tribe fleet + Hedera / x402 agent profile |
| `publish_ens_agents` | Push text records on-chain |

## 5. Optional: [ens-mcp](https://github.com/kukapay/ens-mcp) for **mainnet** in Cursor

ens-mcp uses **The Graph** on **Ethereum mainnet**, not Sepolia. Use it for names like `vitalik.eth`, not for `bleyleteam.eth` on testnet.

```bash
git clone https://github.com/kukapay/ens-mcp.git
cd ens-mcp
uv sync
```

Cursor MCP config example: `scripts/ens-mcp.cursor.json.example` (set `THEGRAPH_API_KEY` from [The Graph](https://thegraph.com/studio/) and the repo path).

Claude Desktop: `uv run mcp install main.py --name "ens-mcp"` as in the ens-mcp README.

## 6. Security

- Never commit `.env` or paste `SEPOLIA_PRIVATE_KEY` in chat.
- Use a dedicated Sepolia publish wallet with only test ETH.