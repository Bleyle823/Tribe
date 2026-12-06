#!/usr/bin/env node
/**
 * Live Uniswap E2E: quote → swap tx build → dry treasury ledger (no broadcast).
 * Uses mainnet if Base Sepolia routing times out (same as verify-uniswap.mjs).
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'uniswap-e2e-secret-min-32-chars-xx';
process.env.XAI_API_KEY = process.env.XAI_API_KEY || 'e2e';
process.env.COMPOSIO_API_KEY = process.env.COMPOSIO_API_KEY || 'e2e';
process.env.ORGO_API_KEY = process.env.ORGO_API_KEY || 'e2e';
process.env.TRIBE_DESK_DRY = '1';
process.env.TRIBE_TREASURY_DRY = '1';
process.env.TRIBE_PLUGIN_UNISWAP = '1';
if (!process.env.DB_PATH) {
  process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'tribe-uniswap-e2e-')), 't.db');
}

const key = process.env.UNISWAP_API_KEY ?? process.env.UNISWAP_TRADING_API_KEY ?? '';
if (!key) {
  console.error('Set UNISWAP_API_KEY in .env');
  process.exit(1);
}

const { quoteUniswapSwap, swapViaUniswap } = await import('../server/src/plugins/providers/uniswap-trading.ts');
const { getPluginTools } = await import('../server/src/plugins/registry.ts');
const { db } = await import('../server/src/db.ts');

const swapper = process.env.POLYMARKET_WALLET ?? '0xf74A7E9C01b8436fFac7c9D8761dc365c00F1c7a';
const attempts = [
  { chainId: Number(process.env.EVM_CHAIN_ID ?? 84532), usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', label: 'treasury-chain' },
  { chainId: 1, usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', label: 'mainnet-fallback' },
];

let chainId;
let usdc;
let quote;
for (const a of attempts) {
  process.env.EVM_CHAIN_ID = String(a.chainId);
  process.env.TREASURY_EVM_TOKENS = a.usdc;
  console.log('\n[1/4] Quote', a.label, 'chain', a.chainId);
  try {
    quote = await quoteUniswapSwap({ tokenIn: a.usdc, tokenOut: 'native', amountIn: '1000000' }, swapper, a.chainId);
    chainId = a.chainId;
    usdc = a.usdc;
    console.log('      routing:', quote.routing, 'requestId:', quote.requestId);
    break;
  } catch (e) {
    console.warn('      skip:', String(e.message).slice(0, 120));
  }
}
if (!quote) {
  console.error('E2E failed: no quote');
  process.exit(1);
}

console.log('\n[2/4] Swap build (Trading API /swap, no broadcast)');
const swapRes = await fetch('https://trade-api.gateway.uniswap.org/v1/swap', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': key },
  body: JSON.stringify({
    quote: (quote.quote ?? quote),
    simulateTransaction: false,
  }),
  signal: AbortSignal.timeout(25_000),
});
const swapText = await swapRes.text();
if (!swapRes.ok) {
  console.error('swap build failed', swapRes.status, swapText.slice(0, 400));
  process.exit(1);
}
const swapBody = JSON.parse(swapText);
const to = swapBody.swap?.to;
const dataLen = swapBody.swap?.data?.length ?? 0;
if (!to || !dataLen) {
  console.error('swap missing tx fields', swapText.slice(0, 300));
  process.exit(1);
}
console.log('      router:', to, 'calldata bytes:', Math.floor(dataLen / 2 - 1));

console.log('\n[3/4] Plugin tool uniswap_quote_swap');
const tools = getPluginTools();
const quoteTool = tools.find((t) => t.name === 'uniswap_quote_swap');
if (!quoteTool) {
  console.error('tool not registered');
  process.exit(1);
}
const toolOut = await quoteTool.impl(
  { tokenIn: usdc, tokenOut: 'native', amountIn: '1000000' },
  { userId: 'e2e-user', botId: 'e2e-bot' },
);
if (!toolOut.output?.includes('routing') && !toolOut.output?.includes('requestId')) {
  console.error('tool output unexpected', toolOut.output?.slice(0, 200));
  process.exit(1);
}
console.log('      summary:', toolOut.summary);

console.log('\n[4/4] swap_via_uniswap dry ledger');
process.env.EVM_ROUTER_ALLOWLIST = to.toLowerCase();
const spent = await swapViaUniswap(
  {
    userId: 'e2e-user',
    botId: 'e2e-bot',
    tokenIn: usdc,
    tokenOut: 'native',
    amountIn: '1000000',
    slippageBps: 50,
    reason: 'e2e dry swap',
  },
  swapper,
);
if (!spent.entry.dry) console.warn('      expected dry treasury (no EVM key)');
if (spent.entry.kind !== 'evm_swap') throw new Error('bad ledger kind');
console.log('      ledger id:', spent.entry.id, 'dry:', spent.entry.dry, 'ref:', spent.entry.ref.slice(0, 12));

db.close();
console.log('\nE2E OK — quote, swap build, MCP tool, and treasury ledger path verified on chain', chainId);