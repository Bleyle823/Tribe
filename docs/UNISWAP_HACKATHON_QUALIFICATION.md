# Build with Uniswap — qualification map

## Prize checklist

| Requirement | Tribe evidence |
|-------------|----------------|
| Public GitHub + open source | [github.com/Bleyle823/Tribe](https://github.com/Bleyle823/Tribe) |
| **FEEDBACK.md** in repo root | [`FEEDBACK.md`](../FEEDBACK.md) |
| Submit [Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) with link to `FEEDBACK.md` | **You** must submit (agent cannot) |
| README points to integration code | [README — Uniswap integration](#readme-section) |

## Integration architecture

```
Hermes agent (CFO bot)
    → MCP tool uniswap_quote_swap | swap_via_uniswap
    → server/src/plugins/registry.ts (tool handlers)
    → server/src/plugins/providers/uniswap-trading.ts
        → POST trade-api.gateway.uniswap.org/v1/quote
        → POST .../v1/swap (CFO, live treasury only)
        → viem wallet broadcast (EVM_TREASURY_PRIVATE_KEY)
    → server/src/treasury/execute.ts (caps, ref, ledger)
```

## Code map (verify these lines)

| Component | Path | Lines (approx.) |
|-----------|------|-----------------|
| Trading API client (quote) | [`server/src/plugins/providers/uniswap-trading.ts`](../server/src/plugins/providers/uniswap-trading.ts) | 28–55 `quoteUniswapSwap` |
| Trading API client (swap build + broadcast) | same | 57–93 `broadcastFromQuote`, 95–126 `swapViaUniswap` |
| Plugin tools + CFO gate | [`server/src/plugins/registry.ts`](../server/src/plugins/registry.ts) | 76–145 `uniswapManifest` |
| Treasury caps / allowlist | [`server/src/treasury/config.ts`](../server/src/treasury/config.ts) | 34–54 `routerAllowlist`, `evmTokenAllowlist` |
| DeFi workbench URL (Uniswap UI) | [`server/src/plugins/defiUrls.ts`](../server/src/plugins/defiUrls.ts) | Uniswap swap deep link |
| Agent system prompt | [`server/src/agent/prompt.ts`](../server/src/agent/prompt.ts) | uniswap_quote_swap / swap_via_uniswap guidance |

There are **no custom Solidity hooks** in this repo; integration is **Uniswap Trading API + viem** on the configured EVM chain (default **Base Sepolia**).

## Environment

```bash
UNISWAP_API_KEY=              # developers.uniswap.org
TRIBE_PLUGIN_UNISWAP=1        # enable plugin without inferring from key alone
TRIBE_TREASURY_DRY=1          # quote + ledger only (no broadcast)
EVM_RPC_URL=https://sepolia.base.org
EVM_CHAIN_ID=84532
TREASURY_EVM_TOKENS=0x036CbD53842c5426634e7929541eC2318f3dCF7e   # USDC Base Sepolia
EVM_ROUTER_ALLOWLIST=0x...    # from first quote swap.to (live swaps)
EVM_TREASURY_PRIVATE_KEY=     # CFO wallet (live only)
```

## Test commands

```bash
node tests/uniswap.mjs              # mock HTTP — always runs
node scripts/verify-uniswap.mjs     # live quote if UNISWAP_API_KEY set
npm run typecheck
```

## Demo script (2 min)

1. Desk → ensure CFO bot has `deskRole: cfo`.
2. Set `UNISWAP_API_KEY` + `TRIBE_PLUGIN_UNISWAP=1`.
3. Chat: “Quote swapping 1000000 units of USDC to native ETH on our treasury chain using uniswap_quote_swap.”
4. Show JSON quote from tool output + `GET /api/desk/plugins` listing `uniswap`.
5. Optional: `open_defi_workbench` opens `app.uniswap.org` on the CFO screen.

## README section

See [README.md — Hackathons → Build with Uniswap](../README.md#hackathons).