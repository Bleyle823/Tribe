# ENS × AI Agents — qualification map (Tribe)

Tribe qualifies as a **functional** ENSv2 agent identity demo: names on **Sepolia** resolve to machine-readable agent profiles used for **hire-by-ENS / x402 pay**, not cosmetic labels.

## How ENS improves the product

| Requirement | Tribe implementation |
|-------------|---------------------|
| Human-readable identity | Each bot → `subname.ENS_PARENT` (e.g. `researcher.bleyleteam.eth`) in UI + SQLite + Sepolia |
| Subtree / fleet | `ENS_PARENT` namespace; desk roles + custom bots via Create Agent; `ensureEnsSubnamesForUser` |
| Spawn agents | Create Agent → ENS subname under parent; `POST /api/bots` |
| Prune / regrow fleet | Desk **They disagree, hold** / **Over the cap** = evolutionary hold; seed new bots anytime |
| EAC | `eac` text record (`agentMayEdit` / `ownerKeeps`); agents patch only `description`/`endpoint` when `asAgent` |
| MCP / A2A | `mcp`, `a2a`, `x402-url`, `endpoint` text records + live routes |
| Onchain registry link | `agent-id` + `registry` = HCS-14 id derived from ENS name + Hedera account |
| Accounts + consent | `accounts` JSON with HMAC consent per account; `consentOk` on resolve |
| Pay preferences | `pay-asset`, `pay-chain` on chain; hire uses resolved payee (not client-hardcoded) |

## Sepolia (live)

- **Parent:** `bleyleteam.eth` (set `ENS_PARENT` in `.env`)
- **Resolver:** Permissioned Resolver on Sepolia (`ENS_RESOLVER` or inferred)
- **Publish:** Web3 Desk → **Publish agents to Sepolia** or `POST /api/desk/ens/publish`
- **Verify:** `cd server && npx tsx scripts/ens-verify.ts`

## Public resolve API (judges / integrations)

No login required:

```http
GET /api/ens/resolve?name=researcher.bleyleteam.eth
```

Returns `source: "sepolia"` when text records exist, plus MCP/A2A/x402 URLs, accounts, EAC, pay prefs, and `explorerUrl`.

## Live demo checklist

1. **Servers:** `npm run preview:cloud` or `npm run dev` (set `HOST=0.0.0.0`, `DEV_LOGIN=1`, `ALLOWED_EMAILS`).
2. **Public URLs in records:** set `SERVER_URL` (and republish) so MCP/A2A/x402 in ENS are reachable from the internet—not `localhost`.
3. **Cursor preview:** complete Cloud Agent **access token** on port 5173/8787 (see `AGENTS.md`).
4. Sign in → **Web3 Desk** → confirm **on Sepolia** badges on `researcher` / `scout` / `cfo` / `doug`.
5. **Hire by ENS:** resolve `researcher.bleyleteam.eth` → shows chain source, consent, EAC, endpoints → **Pay the brief** (x402 path).
6. Open ENS explorer links (`sepolia.app.ens.domains/<name>`).
7. Curl proof: `curl "$SERVER_URL/api/ens/resolve?name=scout.bleyleteam.eth"`.

## Not hard-coded

Payees, endpoints, and registry ids are built from bot rows + `SERVER_URL` / `desk.publicBase`, then written to Sepolia. Clients resolve before pay.

## Submission assets

- **Live app URL** (your deployed `SERVER_URL` or authenticated preview)
- **Video** optional; must not be the only artifact
- **Example names:** `doug.bleyleteam.eth`, `researcher.bleyleteam.eth`, `scout.bleyleteam.eth`, `cfo.bleyleteam.eth`