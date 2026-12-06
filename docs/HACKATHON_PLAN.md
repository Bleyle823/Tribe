# Hackathon plan

## Hedera — agent pays its own way

**Story:** Tribe’s CFO **subcontracts** the researcher over x402; the researcher **earns** on its Hedera account and **pays** an inference vendor. External teams buy the public brief without logging in.

**Evidence:** [`docs/HEDERA_SELF_SUSTAINING_AGENTS.md`](HEDERA_SELF_SUSTAINING_AGENTS.md)

**Demo checklist**

- [ ] `SERVER_URL` public; ENS published with live x402/MCP URLs
- [ ] External payer script: `node scripts/hedera-external-x402-demo.mjs`
- [ ] Desk **decide** → HashScan transfers (CFO→researcher, researcher→vendor)
- [ ] `GET /api/x402/economics` shows `hasExternalRevenue` and `hasAgentSpend`
- [ ] ≤5 min screen recording

## AI Agents × ENSv2

See [`docs/ENS_HACKATHON_QUALIFICATION.md`](ENS_HACKATHON_QUALIFICATION.md).

## Uniswap / DeFi agent tracks

Treasury plugins and CFO `swap_on_hedera` — see [`FEEDBACK.md`](../FEEDBACK.md) and [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).