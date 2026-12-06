import { desk } from './config.js';
import { recordLedgerEntry } from './economics.js';
import { transferFromAgent } from './hedera.js';
import { isExternalCounterparty, walletFor } from './agentWallet.js';

/** Pay the inference/data vendor from researcher earnings (qualifying agent spend). */
export async function payInferenceFromResearcher(opts: { ref: string; userId?: string }) {
  const vendor = process.env.HEDERA_INFERENCE_VENDOR_ACCOUNT ?? '';
  const amount = process.env.INFERENCE_COST_AMOUNT ?? process.env.INFERENCE_COST_TINYBAR ?? '500000';
  const asset = desk.tokenId || 'HBAR';
  if (!vendor) {
    return { skipped: true, reason: 'HEDERA_INFERENCE_VENDOR_ACCOUNT not set' };
  }
  const sent = await transferFromAgent({
    agent: 'researcher',
    payTo: vendor,
    amount,
    asset,
    memo: `inference:${opts.ref}`,
  });
  await recordLedgerEntry({
    kind: 'cost',
    agentRole: 'researcher',
    agentAccount: walletFor('researcher').accountId,
    counterpartyAccount: vendor,
    vendor: 'xai-inference',
    amount,
    asset,
    txId: sent.dry ? null : sent.id,
    dry: sent.dry,
    ref: opts.ref,
    note: isExternalCounterparty(vendor) ? 'inference vendor (external)' : 'inference vendor',
  });
  return { skipped: false, txId: sent.id, dry: sent.dry, hashscan: sent.hashscan };
}