# Uniswap Developer Platform — builder feedback (Tribe hackathon)

**Project:** [Tribe](https://github.com/Bleyle823/Tribe) — multi-agent desk with CFO treasury swaps via the **Uniswap Trading API**.  
**Integration code:** [`server/src/plugins/providers/uniswap-trading.ts`](server/src/plugins/providers/uniswap-trading.ts)  
**Form:** [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) — paste this file’s GitHub URL when you submit.

---

## What we built

- **Read path:** `uniswap_quote_swap` — `POST https://trade-api.gateway.uniswap.org/v1/quote` with exact-input, chain from `EVM_CHAIN_ID` (default Base Sepolia `84532`).
- **Write path (CFO bot only):** `swap_via_uniswap` — quote → `POST /v1/swap` → viem `sendTransaction` with **router allowlist** (`EVM_ROUTER_ALLOWLIST`) and treasury caps (`TREASURY_EVM_CAP_*`).
- **Agent surface:** Tools are registered in [`server/src/plugins/registry.ts`](server/src/plugins/registry.ts) and exposed to Hermes MCP like other desk plugins; CFO persona is prompted to use quotes before swaps and can open `app.uniswap.org` via `open_defi_workbench`.

Pattern follows the MIT **uniswap-ai** swap-integration skill (quote + swap endpoints, `x-api-key` header).

---

## What worked well

- **Trading API shape** — Two-step quote → swap matches how we already guard treasury spends (cap + ref + ledger before broadcast).
- **Chain id in body** — `tokenInChainId` / `tokenOutChainId` made Base Sepolia testing straightforward alongside our existing `EVM_RPC_URL`.
- **Developer dashboard** — API key issuance was quick; no extra OAuth for server-side agent use.

---

## Friction & bugs

1. **Response shape variance** — Quote JSON nesting (`quote.output` vs top-level `output`) required defensive parsing in `uniswap-trading.ts` (lines ~100–104). A documented stable field for “expected output amount” per chain would help agents.
2. **Router allowlist** — Swap responses return `swap.to`; we enforce `EVM_ROUTER_ALLOWLIST` for security. First live test failed until we added the returned router from a dry quote to env — docs could list common router addresses per chain or a “trusted routers” endpoint.
3. **Simulate vs broadcast** — We set `simulateTransaction: false` and broadcast ourselves with viem; clarify when the API returns a ready-to-sign tx vs simulation-only for agent runtimes.
4. **Rate limits / errors** — HTTP 4xx bodies are plain text; structured error codes (e.g. insufficient liquidity, unsupported pair) would improve agent retry logic.
5. **Base Sepolia routing** — `UpstreamTimeoutError` on chain `84532` USDC→ETH was frequent during our cloud-agent runs; the same key succeeded immediately on **Ethereum mainnet** (`chainId: 1`). Retry helpers or clearer per-chain health in the dashboard would help agents pick a working chain.

---

## Documentation gaps

- End-to-end **agent** example (quote → allowance → swap) on a testnet with canonical USDC/WETH addresses per chain.
- Explicit mapping from **Uniswap interface** token symbols to API `tokenIn` / `tokenOut` address rules for L2s.
- How **slippageTolerance** in the API body relates to the agent tool’s `slippageBps` parameter (we pass `50` bps in quote today).

---

## Wishes / feature requests

- **Webhook or idempotent swap id** for long-running agent jobs (match our `refSeed` pattern).
- **GET /supported**-style discovery on the Trading API for chains + featured tokens (like the facilitator’s supported networks).
- Official **uniswap-ai** snippet for Node 22 ESM + viem 2.x in the developer docs.

---

## Verification (how judges can reproduce)

1. Set `UNISWAP_API_KEY`, `TRIBE_PLUGIN_UNISWAP=1`, `TRIBE_TREASURY_DRY=1` (quote-only swap path).
2. `node scripts/verify-uniswap.mjs` — live quote on configured chain.
3. `node tests/uniswap.mjs` — mocked quote/swap unit path (CI-friendly).
4. In the app: assign CFO desk role → enable plugin → ask for `uniswap_quote_swap` on USDC → native.

See [`docs/UNISWAP_HACKATHON_QUALIFICATION.md`](docs/UNISWAP_HACKATHON_QUALIFICATION.md) for file/line map.

---

## Contact

Repository issues: [github.com/Bleyle823/Tribe/issues](https://github.com/Bleyle823/Tribe/issues)  
Hackathon track: **Build with Uniswap** (Trading API + agent treasury).