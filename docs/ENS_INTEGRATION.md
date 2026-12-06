# ENS agent identities (Tribe)

Tribe treats **each bot** as an onchain-capable actor. ENS is the universal pointer: human-readable names, discoverable MCP/A2A/x402 endpoints, Hedera payees, and signed account consent — not a cosmetic label.

## Architecture

```mermaid
flowchart LR
  Bot[(bots table)] --> Record[buildRecordFromBot]
  Record --> API[/api/bots + /api/desk/state]
  Record --> Publish[publishToSepolia userId]
  Publish --> Sepolia[Sepolia text records]
  Sepolia --> Resolve[resolveName]
  Resolve --> Hire[Hire by ENS / x402]
  API --> UI[Sidebar · Chat · Desk · Settings]
```

- **Single source of truth**: Desk pipeline agents (researcher, scout, CFO) and all bots with `ens_subname`, `hedera_account`, or `desk_role` derive `AgentRecord` from the bot row via `buildRecordFromBot`.
- **Subtree**: Default subnames are `researcher`, `scout`, `cfo` under `ENS_PARENT` (e.g. `researcher.yourname.eth`).
- **Auto-sync**: `ensureEnsSubnamesForUser` sets `ens_subname` from `desk_role` when missing. Runs on login, desk state load, and after seeding desk agents.

## Text records (Sepolia)

Published keys (see `server/src/desk/fleet.ts`):

| Key | Content |
|-----|---------|
| `description` | Agent blurb |
| `endpoint` / `x402-url` | Paid brief URL |
| `a2a` | Agent-to-agent card URL |
| `mcp` | MCP base URL |
| `hedera-account` | Payee account |
| `agent-id` / `registry` | HCS-14 onchain agent registry id |
| `pay-asset` / `pay-chain` | Preferred payment |
| `accounts` | JSON consent list |
| `eac` | Enhanced access control (delegated record edits) |
| `hcs-topic` | Hedera topic when configured |

## Operating the demo

1. Set in `.env`:
   - `ENS_PARENT=yourname.eth` (name you control on Sepolia or mainnet)
   - `ENS_LIVE=1`
   - `SEPOLIA_PRIVATE_KEY=0x…`
   - `ENS_RESOLVER=0x…` (permissioned resolver with `setText`)
   - `SERVER_URL=https://…` (public base for MCP/A2A/x402 URLs in records)
2. Sign in — Tribe seeds researcher/scout/CFO with subnames.
3. Open **Web3 Desk** → **Publish fleet to Sepolia**.
4. **Hire by ENS** resolves from chain when records exist; UI links open [Sepolia ENS](https://sepolia.app.ens.domains/) and Hashscan for Hedera accounts.
5. Run `cd server && npx tsx scripts/ens-verify.ts` — expect `source: sepolia` for desk roles.

Without `ENS_LIVE`, resolve still serves the fleet from the server (functional offline demo); hire uses resolved payees, not hard-coded addresses in the client.

## Hackathon checklist (AI Agents × ENSv2)

- [x] Agents registered as subnames under a parent namespace
- [x] MCP, A2A, x402 URLs in ENS text records
- [x] HCS-14 / agent-id + accounts with signed consent
- [x] Resolve before pay (hire flow)
- [x] UI shows the same names as the API and links to explorers
- [x] Public `GET /api/ens/resolve?name=…` (Sepolia-backed profile)
- [x] `eac` + `accounts` published and read back from Sepolia
- [ ] `SERVER_URL` set to your **live demo** host and fleet **republished** (so MCP/A2A/x402 are not `localhost`)
- [ ] Submission link + short demo video — see [`ENS_HACKATHON_QUALIFICATION.md`](ENS_HACKATHON_QUALIFICATION.md)