#!/usr/bin/env node
/**
 * Live Uniswap Trading API quote on EVM_CHAIN_ID (default Base Sepolia).
 * Requires UNISWAP_API_KEY in .env or environment.
 */
import { readFileSync, existsSync } from 'node:fs';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const key = process.env.UNISWAP_API_KEY ?? process.env.UNISWAP_TRADING_API_KEY ?? '';
if (!key) {
  console.error('Set UNISWAP_API_KEY (https://developers.uniswap.org/)');
  process.exit(1);
}

process.env.UNISWAP_API_KEY = key;
process.env.TRIBE_PLUGIN_UNISWAP = process.env.TRIBE_PLUGIN_UNISWAP ?? '1';
process.env.TRIBE_TREASURY_DRY = process.env.TRIBE_TREASURY_DRY ?? '1';

const { quoteUniswapSwap, uniswapPluginEnabled } = await import('../server/src/plugins/providers/uniswap-trading.ts');
if (!uniswapPluginEnabled()) throw new Error('plugin disabled');

const chainId = Number(process.env.EVM_CHAIN_ID ?? 84532);
const usdc = (process.env.TREASURY_EVM_TOKENS ?? '0x036CbD53842c5426634e7929541eC2318f3dCF7e').split(',')[0].trim();
const swapper = process.env.POLYMARKET_WALLET ?? '0xf74A7E9C01b8436fFac7c9D8761dc365c00F1c7a';

console.log('Chain', chainId, 'USDC', usdc, 'swapper', swapper);
const quote = await quoteUniswapSwap(
  { tokenIn: usdc, tokenOut: 'native', amountIn: '1000000' },
  swapper,
  chainId,
);
console.log('Quote OK:', JSON.stringify(quote).slice(0, 500));