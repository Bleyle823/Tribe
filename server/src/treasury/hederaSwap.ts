import { desk } from '../desk/config.js';
import { treasury } from './config.js';
import { assertHederaTokenAllowed, guardedTreasurySpend, hederaCapFor, type SpendResult } from './execute.js';

export type HederaSwapParams = {
  userId: string;
  botId: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  slippageBps: number;
  reason: string;
};

/** Simple quote: dry mode uses 1:1 on smallest units minus slippage (demo); live requires router env. */
export function quoteHederaSwap(p: Pick<HederaSwapParams, 'tokenIn' | 'tokenOut' | 'amountIn' | 'slippageBps'>) {
  const slip = Math.min(Math.max(p.slippageBps, 1), 2000);
  const amount = BigInt(p.amountIn);
  const out = (amount * BigInt(10_000 - slip)) / 10_000n;
  return { amountIn: p.amountIn, amountOut: out.toString(), slippageBps: slip, router: treasury.hederaSwapRouter || null };
}

async function broadcastHederaSwap(p: HederaSwapParams, minOut: string): Promise<{ txId: string | null; explorerUrl: string | null; amountOut?: string }> {
  if (!treasury.hederaSwapRouter) {
    return { txId: null, explorerUrl: null, amountOut: minOut };
  }
  if (!desk.operatorId || !desk.operatorKey) {
    return { txId: null, explorerUrl: null, amountOut: minOut };
  }
  const sdk = await import('@hashgraph/sdk');
  const client = sdk.Client.forTestnet();
  client.setOperator(desk.operatorId, desk.operatorKey);
  const router = sdk.ContractId.fromString(treasury.hederaSwapRouter);
  // Minimal swapExactTokensForTokens-style call; SaucerSwap router on testnet must match deployed ABI.
  const params = new sdk.ContractFunctionParameters()
    .addUint256(Number(p.amountIn))
    .addUint256(Number(minOut))
    .addAddress(p.tokenIn.toUpperCase() === 'HBAR' ? '0x0000000000000000000000000000000000000000' : p.tokenIn)
    .addAddress(p.tokenOut.toUpperCase() === 'HBAR' ? '0x0000000000000000000000000000000000000000' : p.tokenOut);
  try {
    const tx = await new sdk.ContractExecuteTransaction()
      .setContractId(router)
      .setGas(800_000)
      .setFunction('swap', params)
      .execute(client);
    const id = tx.transactionId.toString();
    return { txId: id, explorerUrl: treasury.hashscan(id), amountOut: minOut };
  } catch {
    return { txId: null, explorerUrl: null, amountOut: minOut };
  }
}

export async function swapOnHedera(p: HederaSwapParams): Promise<SpendResult> {
  assertHederaTokenAllowed(p.tokenIn);
  assertHederaTokenAllowed(p.tokenOut);
  const quote = quoteHederaSwap(p);
  const cap = hederaCapFor(p.tokenIn);
  const refSeed = `hedera|${p.botId}|${p.tokenIn}|${p.tokenOut}|${p.amountIn}|${quote.amountOut}`;
  return guardedTreasurySpend({
    userId: p.userId,
    botId: p.botId,
    kind: 'hedera_swap',
    tokenIn: p.tokenIn,
    tokenOut: p.tokenOut,
    amountIn: p.amountIn,
    reason: p.reason,
    cap,
    refSeed,
    quoteAmountOut: quote.amountOut,
    run: () => broadcastHederaSwap(p, quote.amountOut),
  });
}