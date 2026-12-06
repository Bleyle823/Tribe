import crypto from 'node:crypto';
import { desk, type Role } from './config.js';
import { resolveName } from './fleet.js';
import { walletFor } from './agentWallet.js';
import { recordX402Exchange } from './economics.js';
import { ensureRails, signExactTransfer } from './hedera.js';
import { insertReceipt, refUsed, type Receipt } from './store.js';

export class SpendRefused extends Error {}

const SELLER_DECLINED = /verification temporarily unavailable|payment verification failed|please retry/i;

export type PaymentRequired = {
  x402Version: 2;
  scheme: 'exact';
  network: 'hedera:testnet';
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { feePayer: string };
  resource: { url: string; description: string };
};

export function challenge(url: string, description: string, amount: string, payTo: string): PaymentRequired {
  return {
    x402Version: 2,
    scheme: 'exact',
    network: desk.network,
    amount,
    asset: desk.tokenId || '0.0.0',
    payTo,
    maxTimeoutSeconds: 180,
    extra: { feePayer: desk.feePayer },
    resource: { url, description },
  };
}

const signedRefs = new Set<string>();

/** A 402 is payable only when its payTo is the account the ENS name just resolved to. */
async function assertChallengePayee(url: string, account: string, name: string, agent: string) {
  try {
    const probe = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (probe.status !== 402) return;
    const body = await probe.json() as { payTo?: string };
    if (body.payTo !== account) throw new SpendRefused(`${agent}: payee ${body.payTo ?? 'missing'} is not ${name}`);
  } catch (e) {
    if (e instanceof SpendRefused) throw e;
  }
}

/**
 * The only way an agent pays. Host allowlist, per-call cap, payee pinned to the ENS record,
 * and no second attempt after a payment was signed.
 */
export async function buy<T>(opts: {
  agent: Role;
  vendor: string;
  url: string;
  amount: string;
  reason: string;
  payeeRole: Role;
  userId?: string;
  fulfill: () => T;
}): Promise<T> {
  await ensureRails();
  const host = new URL(opts.url).host;
  const allowed = host === '127.0.0.1' || host === 'localhost' || host.endsWith('polymarket.com') || opts.url.startsWith(desk.publicBase);
  if (!allowed) throw new SpendRefused(`${opts.agent}: ${host} is not on the allowlist`);
  if (BigInt(opts.amount) > desk.payCap) throw new SpendRefused(`${opts.agent}: price ${opts.amount} is over the cap ${desk.payCap}`);

  const payee = await resolveName(opts.payeeRole, opts.userId);
  if (!payee) throw new SpendRefused(`${opts.agent}: ${opts.payeeRole} did not resolve`);
  const ref = crypto.createHash('sha256').update(`${opts.agent}|${opts.url}|${opts.amount}|${payee.hederaAccount}`).digest('hex').slice(0, 24);
  if (refUsed(ref) || signedRefs.has(ref)) {
    throw new SpendRefused(`${opts.agent}: ${opts.vendor} was already signed for ${ref}. Not paid again.`);
  }

  await assertChallengePayee(opts.url, payee.hederaAccount, payee.name, opts.agent);
  const quote = challenge(opts.url, opts.reason, opts.amount, payee.hederaAccount);
  if (quote.payTo !== payee.hederaAccount) throw new SpendRefused(`${opts.agent}: payee ${quote.payTo} is not ${payee.name}`);

  let txId: string | null = null;
  let dry = desk.dry;
  const payerWallet = walletFor(opts.agent);
  if (!desk.dry && !payerWallet.privateKey) {
    throw new SpendRefused(`${opts.agent}: no Hedera key for account ${payerWallet.accountId} (set HEDERA_${opts.agent.toUpperCase()}_PRIVATE_KEY)`);
  }

  if (!desk.dry) {
    signedRefs.add(ref);
    try {
      const transaction = await signExactTransfer({
        payerAccount: payerWallet.accountId,
        payerKey: payerWallet.privateKey!,
        payTo: quote.payTo,
        amount: quote.amount,
        asset: quote.asset,
        feePayer: quote.extra.feePayer,
      });
      const paymentRequirements = {
        scheme: quote.scheme,
        network: quote.network,
        amount: quote.amount,
        asset: quote.asset,
        payTo: quote.payTo,
        maxTimeoutSeconds: quote.maxTimeoutSeconds,
        extra: quote.extra,
        resource: quote.resource,
      };
      const settled = await fetch(`${desk.facilitator}/settle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          x402Version: 2,
          paymentRequirements,
          paymentPayload: {
            x402Version: 2,
            accepted: paymentRequirements,
            payload: { transaction },
          },
        }),
      });
      const body = await settled.json() as {
        success?: boolean;
        transactionId?: string;
        transaction?: string;
        error?: string;
        errorReason?: string;
      };
      const settledTx = body.transactionId ?? body.transaction ?? null;
      const pendingOk =
        settledTx &&
        (body.errorReason === 'settlement_pending' || body.errorReason === 'already_processed');
      if (body.success || pendingOk) {
        txId = settledTx;
        dry = false;
      } else if (!body.success) {
        const msg = body.error ?? body.errorReason ?? 'settle failed';
        if (!SELLER_DECLINED.test(msg)) {
          throw new SpendRefused(`${opts.vendor}: the call failed after the payment was signed. Not retried.`);
        }
        signedRefs.delete(ref);
        throw new Error(msg);
      }
    } catch (e) {
      if (e instanceof SpendRefused) throw e;
      if (signedRefs.has(ref)) throw new SpendRefused(`${opts.vendor}: the call failed after the payment was signed (${String((e as Error).message).slice(0, 80)}). Not retried.`);
      throw e;
    }
  }

  const data = opts.fulfill();
  const receipt: Receipt = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    agent: opts.agent,
    vendor: opts.vendor,
    url: opts.url,
    amount: opts.amount,
    payTo: payee.hederaAccount,
    ref,
    reason: opts.reason,
    status: 200,
    dry,
    txId,
  };
  insertReceipt(receipt);
  await recordX402Exchange({
    payerRole: opts.agent,
    payerAccount: payerWallet.accountId,
    payeeRole: opts.payeeRole,
    payeeAccount: payee.hederaAccount,
    vendor: opts.vendor,
    amount: opts.amount,
    asset: quote.asset,
    txId,
    dry,
    ref,
  });
  return data;
}
