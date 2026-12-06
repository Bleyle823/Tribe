import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.SESSION_SECRET = 'tribe-uniswap-selftest-secret';
process.env.XAI_API_KEY = 'test';
process.env.COMPOSIO_API_KEY = 'test';
process.env.ORGO_API_KEY = 'test';
process.env.TRIBE_DESK_DRY = '1';
process.env.TRIBE_TREASURY_DRY = '1';
process.env.APP_URL = 'http://localhost:5173';
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'tribe-uniswap-')), 't.db');
process.env.UNISWAP_API_KEY = 'test-uniswap-key';
process.env.TRIBE_PLUGIN_UNISWAP = '1';
process.env.EVM_CHAIN_ID = '84532';
process.env.TREASURY_EVM_TOKENS = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

const ROUTER = '0x00000000000000000000000000000000000000aa';
process.env.EVM_ROUTER_ALLOWLIST = ROUTER;

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('/v1/quote')) {
    const body = JSON.parse(init.body);
    if (body.type !== 'EXACT_INPUT') throw new Error('quote type');
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          quote: { output: { amount: '1234567' }, routing: 'CLASSIC' },
          routing: 'CLASSIC',
          requestId: 'mock-quote',
        }),
    };
  }
  if (u.includes('/v1/swap')) {
    const req = JSON.parse(init.body);
    if (!req.quote) throw new Error('swap expects inner quote object');
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          swap: { to: ROUTER, data: '0xabcdef', value: '0', gasLimit: '200000' },
        }),
    };
  }
  return originalFetch(url, init);
};

// Run: node --import tsx tests/uniswap.mjs  (or npm run test:uniswap)
const { quoteUniswapSwap, swapViaUniswap } = await import('../server/src/plugins/providers/uniswap-trading.ts');
const { listPlugins } = await import('../server/src/plugins/registry.ts');
const { db } = await import('../server/src/db.ts');

const swapper = '0xf74A7E9C01b8436fFac7c9D8761dc365c00F1c7a';
const q = await quoteUniswapSwap(
  { tokenIn: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', tokenOut: 'native', amountIn: '1000000' },
  swapper,
);
const outAmt = (q.quote)?.output?.amount ?? (q).output?.amount;
if (!outAmt) throw new Error('quote missing output');

const plugins = listPlugins();
const uni = plugins.find((p) => p.id === 'uniswap');
if (!uni?.enabled) throw new Error('uniswap plugin not enabled');
if (!uni.tools.includes('uniswap_quote_swap')) throw new Error('missing quote tool');

const swap = await swapViaUniswap(
  {
    userId: 'u1',
    botId: 'b1',
    tokenIn: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    tokenOut: 'native',
    amountIn: '1000000',
    slippageBps: 50,
    reason: 'test',
  },
  swapper,
);
if (!swap.entry.dry) throw new Error('expected dry treasury swap');
if (swap.entry.kind !== 'evm_swap' || !swap.entry.reason.includes('uniswap')) throw new Error('ledger entry');

db.close();
globalThis.fetch = originalFetch;
console.log('uniswap ok', uni.tools.length, swap.entry.id);