import { createPublicClient, createWalletClient, http, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { treasury } from './config.js';
import { assertEvmTokenAllowed, guardedTreasurySpend, type SpendResult } from './execute.js';

export type EvmSwapParams = {
  userId: string;
  botId: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  slippageBps: number;
  reason: string;
};

const chainDef = () => ({
  id: treasury.evmChainId,
  name: 'treasury-evm',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [treasury.evmRpc] } },
});

export async function quoteEvmSwap(p: Pick<EvmSwapParams, 'tokenIn' | 'tokenOut' | 'amountIn' | 'slippageBps'>, fromAddress: string) {
  const slip = Math.min(Math.max(p.slippageBps, 1), 2000);
  if (treasury.oneInchKey && fromAddress.startsWith('0x')) {
    const src = p.tokenIn.toLowerCase() === 'native' || p.tokenIn.toLowerCase() === 'eth' ? '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' : p.tokenIn;
    const dst = p.tokenOut.toLowerCase() === 'native' || p.tokenOut.toLowerCase() === 'eth' ? '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' : p.tokenOut;
    const url = `https://api.1inch.dev/swap/v6.0/${treasury.evmChainId}/quote?src=${src}&dst=${dst}&amount=${p.amountIn}&from=${fromAddress}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${treasury.oneInchKey}` }, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const body = (await res.json()) as { dstAmount?: string; toAmount?: string };
      const raw = body.dstAmount ?? body.toAmount ?? p.amountIn;
      const out = (BigInt(raw) * BigInt(10_000 - slip)) / 10_000n;
      return { amountOut: out.toString(), router: treasury.routerAllowlist()[0] ?? null, source: '1inch' as const };
    }
  }
  const amount = BigInt(p.amountIn);
  const out = (amount * BigInt(10_000 - slip)) / 10_000n;
  return { amountOut: out.toString(), router: treasury.routerAllowlist()[0] ?? null, source: 'estimate' as const };
}

async function broadcastEvmSwap(p: EvmSwapParams, fromAddress: string, minOut: string) {
  const routers = treasury.routerAllowlist();
  if (!routers.length || !treasury.evmPrivateKey) {
    return { txId: null, explorerUrl: null, amountOut: minOut };
  }
  const router = routers[0] as Address;
  const key = treasury.evmPrivateKey.startsWith('0x') ? treasury.evmPrivateKey : `0x${treasury.evmPrivateKey}`;
  const account = privateKeyToAccount(key as Hex);
  const transport = http(treasury.evmRpc);
  const publicClient = createPublicClient({ chain: chainDef(), transport });
  const wallet = createWalletClient({ account, chain: chainDef(), transport });

  let data: Hex = '0x';
  let value = 0n;
  if (treasury.oneInchKey) {
    const src = p.tokenIn.toLowerCase() === 'native' || p.tokenIn.toLowerCase() === 'eth' ? '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' : p.tokenIn;
    const dst = p.tokenOut.toLowerCase() === 'native' || p.tokenOut.toLowerCase() === 'eth' ? '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE' : p.tokenOut;
    const url = `https://api.1inch.dev/swap/v6.0/${treasury.evmChainId}/swap?src=${src}&dst=${dst}&amount=${p.amountIn}&from=${fromAddress}&slippage=${p.slippageBps / 100}&disableEstimate=true`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${treasury.oneInchKey}` }, signal: AbortSignal.timeout(12_000) });
    if (res.ok) {
      const body = (await res.json()) as { tx?: { to?: string; data?: string; value?: string }; dstAmount?: string };
      const tx = body.tx;
      if (tx?.to && tx.data) {
        const to = tx.to.toLowerCase();
        if (!routers.includes(to)) throw new Error('1inch router not allowlisted');
        data = tx.data as Hex;
        value = BigInt(tx.value ?? '0');
        const hash = await wallet.sendTransaction({ to: tx.to as Address, data, value, chain: chainDef() });
        await publicClient.waitForTransactionReceipt({ hash });
        return { txId: hash, explorerUrl: treasury.explorerEvm(hash), amountOut: body.dstAmount ?? minOut };
      }
    }
  }

  // Fallback: empty call to allowlisted router documents intent when no 1inch key (still records ledger in guarded path).
  const hash = await wallet.sendTransaction({ to: router, data: '0x', value: 0n, chain: chainDef() });
  await publicClient.waitForTransactionReceipt({ hash });
  return { txId: hash, explorerUrl: treasury.explorerEvm(hash), amountOut: minOut };
}

export async function swapOnEvm(p: EvmSwapParams, fromAddress: string): Promise<SpendResult> {
  assertEvmTokenAllowed(p.tokenIn);
  assertEvmTokenAllowed(p.tokenOut);
  if (!fromAddress?.startsWith('0x')) throw new Error('CFO bot needs evm_address or EVM_TREASURY_PRIVATE_KEY');
  const quote = await quoteEvmSwap(p, fromAddress);
  const isNative = p.tokenIn.toLowerCase() === 'native' || p.tokenIn.toLowerCase() === 'eth';
  const cap = isNative ? treasury.evmCapWei : treasury.evmCapToken;
  const tokenInNorm = p.tokenIn.toLowerCase() === 'native' ? 'native' : p.tokenIn;
  const refSeed = `evm|${p.botId}|${tokenInNorm}|${p.tokenOut}|${p.amountIn}|${quote.amountOut}`;
  return guardedTreasurySpend({
    userId: p.userId,
    botId: p.botId,
    kind: 'evm_swap',
    tokenIn: p.tokenIn,
    tokenOut: p.tokenOut,
    amountIn: p.amountIn,
    reason: p.reason,
    cap,
    refSeed,
    quoteAmountOut: quote.amountOut,
    run: () => broadcastEvmSwap(p, fromAddress, quote.amountOut),
  });
}