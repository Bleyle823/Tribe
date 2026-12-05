import { desk } from '../desk/config.js';
import { scoutBook } from '../desk/scout.js';
import { listDecisions, listReceipts } from '../desk/store.js';
import { treasury } from './config.js';
import { accountsForUser } from './accounts.js';
import { listTreasury } from './store.js';
import { createPublicClient, formatEther, http, type Address } from 'viem';
import { erc20Abi } from 'viem';

export type HederaBalance = { token: string; balance: string; unit: string };

export async function getHederaBalances(account: string): Promise<HederaBalance[]> {
  if (!account || account === '0.0.0') return [];
  const base = treasury.mirrorBase;
  const res = await fetch(`${base}/accounts/${encodeURIComponent(account)}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const body = (await res.json()) as {
    balance?: { balance?: number };
    tokens?: { token_id: string; balance: number }[];
  };
  const out: HederaBalance[] = [];
  const tiny = body.balance?.balance ?? 0;
  out.push({ token: 'HBAR', balance: String(tiny), unit: 'tinybar' });
  for (const t of body.tokens ?? []) {
    out.push({ token: t.token_id, balance: String(t.balance), unit: 'smallest' });
  }
  return out;
}

export async function getEvmBalances(address: string, chainId: number) {
  if (!address?.startsWith('0x')) return { nativeWei: '0', tokens: [] as { address: string; balance: string }[] };
  const client = createPublicClient({
    transport: http(treasury.evmRpc),
    chain: { id: chainId, name: 'treasury', nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [treasury.evmRpc] } } },
  });
  const wei = await client.getBalance({ address: address as Address });
  const tokens: { address: string; balance: string }[] = [];
  for (const token of treasury.evmTokenAllowlist()) {
    try {
      const bal = await client.readContract({
        address: token as Address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [address as Address],
      });
      tokens.push({ address: token, balance: bal.toString() });
    } catch {
      /* skip unreadable token */
    }
  }
  return { nativeWei: wei.toString(), nativeEth: formatEther(wei), tokens };
}

type PmPosition = { outcome: string; size: number; conditionId: string; title?: string };

/** Open Polymarket positions for a wallet (read-only). */
export async function getPolymarketPositions(wallet: string): Promise<PmPosition[]> {
  if (!wallet) return [];
  const res = await fetch(
    `https://data-api.polymarket.com/v2/positions?user=${encodeURIComponent(wallet)}&limit=100&status=OPEN`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) return [];
  const body = (await res.json()) as { data?: Record<string, unknown>[] } | Record<string, unknown>[];
  const rows = Array.isArray(body) ? body : body.data ?? [];
  const out: PmPosition[] = [];
  for (const p of rows) {
    const size = Number(p.current_size ?? p.size ?? 0);
    if (size <= 0) continue;
    out.push({
      outcome: String(p.outcome ?? ''),
      size,
      conditionId: String(p.condition_id ?? p.conditionId ?? ''),
      title: p.title ? String(p.title) : undefined,
    });
  }
  return out;
}

export function getDeskSummary(userId: string) {
  return {
    decisions: listDecisions(10),
    receipts: listReceipts(10),
    treasury: listTreasury(userId, 15),
  };
}

/** Aggregate CFO treasury view for agent tools. */
export async function aggregatePositions(userId: string) {
  const accts = accountsForUser(userId);
  const wallet = treasury.polymarketWallet;
  const [hedera, evm, pm, book] = await Promise.all([
    getHederaBalances(accts.hederaAccount),
    getEvmBalances(accts.evmAddress, accts.evmChainId),
    getPolymarketPositions(wallet),
    scoutBook(),
  ]);
  const pinned = desk.conditionId;
  const pmPinned = pinned ? pm.filter((p) => p.conditionId === pinned) : pm.slice(0, 10);
  return {
    accounts: accts,
    hedera,
    evm,
    polymarket: { wallet: wallet || null, open: pmPinned, pinnedCondition: pinned || null },
    scoutBook: book,
    desk: getDeskSummary(userId),
    dry: treasury.dry,
  };
}

export async function predictionContext(userId: string) {
  const book = await scoutBook();
  const decisions = listDecisions(3);
  return {
    conditionId: desk.conditionId || null,
    scoutBook: book,
    lastDecision: decisions[0] ?? null,
    polymarketWallet: treasury.polymarketWallet || null,
  };
}