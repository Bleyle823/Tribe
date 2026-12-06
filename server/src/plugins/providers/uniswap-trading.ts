/**
 * Uniswap Trading API — https://trade-api.gateway.uniswap.org/v1
 * Pattern from uniswap-ai swap-integration skill (MIT).
 */
import type { Address, Hex } from 'viem';
import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { treasury } from '../../treasury/config.js';
import { assertEvmTokenAllowed, guardedTreasurySpend, type SpendResult } from '../../treasury/execute.js';
import type { EvmSwapParams } from '../../treasury/evm.js';

const API = 'https://trade-api.gateway.uniswap.org/v1';

function apiKey() {
  return process.env.UNISWAP_API_KEY ?? process.env.UNISWAP_TRADING_API_KEY ?? '';
}

function tokenAddress(symbol: string): string {
  const t = symbol.toLowerCase();
  if (t === 'native' || t === 'eth') return '0x0000000000000000000000000000000000000000';
  return symbol;
}

export function uniswapPluginEnabled() {
  return process.env.TRIBE_PLUGIN_UNISWAP !== '0' && !!apiKey();
}

export async function quoteUniswapSwap(
  p: Pick<EvmSwapParams, 'tokenIn' | 'tokenOut' | 'amountIn'>,
  swapper: string,
  chainId = treasury.evmChainId,
) {
  const key = apiKey();
  if (!key) throw new Error('Set UNISWAP_API_KEY for Uniswap Trading API quotes');
  const body = {
    tokenInChainId: chainId,
    tokenIn: tokenAddress(p.tokenIn),
    tokenOutChainId: chainId,
    tokenOut: tokenAddress(p.tokenOut),
    amount: p.amountIn,
    type: 'EXACT_INPUT',
    swapper,
    routingPreference: 'BEST_PRICE',
    slippageTolerance: 50,
  };
  const res = await fetch(`${API}/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Uniswap quote failed (${res.status}): ${text.slice(0, 400)}`);
  return JSON.parse(text) as Record<string, unknown>;
}

async function broadcastFromQuote(quote: Record<string, unknown>, swapperPk: string) {
  const key = apiKey();
  const res = await fetch(`${API}/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({
      quote: (quote.quote as Record<string, unknown> | undefined) ?? quote,
      simulateTransaction: false,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Uniswap swap build failed (${res.status}): ${text.slice(0, 400)}`);
  const body = JSON.parse(text) as { swap?: { to?: string; data?: string; value?: string; gasLimit?: string } };
  const swap = body.swap;
  if (!swap?.to || !swap.data) throw new Error('Uniswap swap response missing transaction');
  const routers = treasury.routerAllowlist();
  const to = swap.to.toLowerCase();
  if (routers.length && !routers.includes(to)) {
    throw new Error(`Uniswap router ${swap.to} not in EVM_ROUTER_ALLOWLIST`);
  }
  const account = privateKeyToAccount((swapperPk.startsWith('0x') ? swapperPk : `0x${swapperPk}`) as Hex);
  const transport = http(treasury.evmRpc);
  const chain = {
    id: treasury.evmChainId,
    name: 'treasury-evm',
    nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [treasury.evmRpc] } },
  };
  const publicClient = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });
  const hash = await wallet.sendTransaction({
    to: swap.to as Address,
    data: swap.data as Hex,
    value: BigInt(swap.value ?? '0'),
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return { txId: hash, explorerUrl: treasury.explorerEvm(hash) };
}

export async function swapViaUniswap(p: EvmSwapParams, fromAddress: string): Promise<SpendResult> {
  assertEvmTokenAllowed(p.tokenIn);
  assertEvmTokenAllowed(p.tokenOut);
  if (!fromAddress?.startsWith('0x')) throw new Error('CFO needs an EVM address for Uniswap swaps');
  const quote = await quoteUniswapSwap(p, fromAddress);
  const quoteOut =
    (quote.quote as Record<string, unknown> | undefined)?.output ??
    (quote as { output?: { amount?: string } }).output?.amount ??
    p.amountIn;
  const amountOut = String(quoteOut ?? p.amountIn);
  const isNative = p.tokenIn.toLowerCase() === 'native' || p.tokenIn.toLowerCase() === 'eth';
  const cap = isNative ? treasury.evmCapWei : treasury.evmCapToken;
  const refSeed = `uniswap|${p.botId}|${p.tokenIn}|${p.tokenOut}|${p.amountIn}|${amountOut}`;
  return guardedTreasurySpend({
    userId: p.userId,
    botId: p.botId,
    kind: 'evm_swap',
    tokenIn: p.tokenIn,
    tokenOut: p.tokenOut,
    amountIn: p.amountIn,
    reason: `uniswap: ${p.reason}`,
    cap,
    refSeed,
    quoteAmountOut: amountOut,
    run: async () => {
      const pk = treasury.evmPrivateKey;
      if (!pk) return { txId: null, explorerUrl: null, amountOut };
      const sent = await broadcastFromQuote(quote, pk);
      return { ...sent, amountOut };
    },
  });
}