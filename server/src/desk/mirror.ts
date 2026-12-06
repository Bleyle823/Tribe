import { desk } from './config.js';

const mirrorBase = () =>
  (process.env.HEDERA_MIRROR_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1').replace(/\/$/, '');

/** Best-effort payer account from a mirror transaction (first debited account). */
export async function payerAccountFromTx(txId: string): Promise<string | null> {
  if (!txId || desk.dry) return null;
  try {
    const id = encodeURIComponent(txId);
    const res = await fetch(`${mirrorBase()}/transactions/${id}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      transactions?: { transfers?: { account: string; amount: number }[] }[];
    };
    const transfers = body.transactions?.[0]?.transfers ?? [];
    const debit = transfers.find((t) => t.amount < 0);
    return debit?.account ?? null;
  } catch {
    return null;
  }
}

export function txIdFromPaymentHeader(header: string): string | null {
  try {
    const parsed = JSON.parse(header) as { transactionId?: string };
    return parsed.transactionId ?? null;
  } catch {
    return header.includes('@') ? header : null;
  }
}