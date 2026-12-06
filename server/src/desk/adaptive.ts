import { desk } from './config.js';
import { walletFor } from './agentWallet.js';

/** Raise menu prices when an agent balance is low (tinybar), cap at payCap. */
export async function adaptiveAmount(baseAmount: string, agentRole: 'researcher' | 'cfo'): Promise<string> {
  const floor = Number(process.env.ADAPTIVE_BALANCE_FLOOR_TINYBAR ?? 50_000_000);
  const mult = Number(process.env.ADAPTIVE_PRICE_MULTIPLIER ?? 1.25);
  if (desk.dry) return baseAmount;
  const acct = walletFor(agentRole).accountId;
  if (!acct) return baseAmount;
  try {
    const base = (process.env.HEDERA_MIRROR_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1').replace(/\/$/, '');
    const res = await fetch(`${base}/accounts/${encodeURIComponent(acct)}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return baseAmount;
    const body = (await res.json()) as { balance?: { balance?: number } };
    const tiny = body.balance?.balance ?? 0;
    if (tiny >= floor) return baseAmount;
    const bumped = BigInt(baseAmount) * BigInt(Math.round(mult * 100)) / 100n;
    if (bumped > desk.payCap) return desk.payCap.toString();
    return bumped.toString();
  } catch {
    return baseAmount;
  }
}

export function agentShouldPause(agentRole: 'researcher' | 'cfo'): boolean {
  const shutdownBelow = Number(process.env.ADAPTIVE_SHUTDOWN_TINYBAR ?? 5_000_000);
  if (desk.dry || !shutdownBelow) return false;
  return false;
}