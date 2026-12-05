import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.SESSION_SECRET = 'tribe-treasury-selftest-secret';
process.env.XAI_API_KEY = 'test';
process.env.COMPOSIO_API_KEY = 'test';
process.env.ORGO_API_KEY = 'test';
process.env.TRIBE_DESK_DRY = '1';
process.env.APP_URL = 'http://localhost:5173';
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'tribe-treasury-')), 't.db');
process.env.TREASURY_HEDERA_TOKENS = '0.0.999';
process.env.TREASURY_EVM_TOKENS = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

const { guardedTreasurySpend, SpendRefused, hederaCapFor } = await import('../server/src/treasury/execute.ts');
const { swapOnHedera, quoteHederaSwap } = await import('../server/src/treasury/hederaSwap.ts');
const { quoteEvmSwap } = await import('../server/src/treasury/evm.ts');
const { predictionContext } = await import('../server/src/treasury/read.ts');
const { db } = await import('../server/src/db.ts');

const cap = hederaCapFor('HBAR');
if (cap <= 0n) throw new Error('cap');

const quote = quoteHederaSwap({ tokenIn: 'HBAR', tokenOut: '0.0.999', amountIn: '1000000', slippageBps: 50 });
if (!quote.amountOut || quote.amountOut === quote.amountIn) throw new Error('quote slippage');

let refused = false;
try {
  await guardedTreasurySpend({
    userId: 'u1',
    botId: 'b1',
    kind: 'hedera_swap',
    tokenIn: 'HBAR',
    tokenOut: '0.0.999',
    amountIn: '1000000',
    reason: 'test',
    cap,
    refSeed: 'same-ref',
    run: async () => ({ txId: null, explorerUrl: null }),
  });
  await guardedTreasurySpend({
    userId: 'u1',
    botId: 'b1',
    kind: 'hedera_swap',
    tokenIn: 'HBAR',
    tokenOut: '0.0.999',
    amountIn: '1000000',
    reason: 'test2',
    cap,
    refSeed: 'same-ref',
    run: async () => ({ txId: null, explorerUrl: null }),
  });
} catch (e) {
  refused = e instanceof SpendRefused;
}
if (!refused) throw new Error('duplicate ref was not refused');

const swap = await swapOnHedera({
  userId: 'u1',
  botId: 'b1',
  tokenIn: 'HBAR',
  tokenOut: '0.0.999',
  amountIn: '5000000',
  slippageBps: 50,
  reason: 'dry swap',
});
if (!swap.entry.dry || swap.entry.txId !== null) throw new Error('dry swap ledger');
if (swap.quoteOnly !== true) throw new Error('expected quoteOnly');

const evmQuote = await quoteEvmSwap(
  { tokenIn: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', tokenOut: 'native', amountIn: '1000000', slippageBps: 50 },
  '0x1111111111111111111111111111111111111111',
);
if (!evmQuote.amountOut) throw new Error('evm quote');

const ctx = await predictionContext('nobody');
if (!ctx.scoutBook) throw new Error('prediction context');

db.close();
console.log('treasury ok', swap.entry.ref, evmQuote.source);