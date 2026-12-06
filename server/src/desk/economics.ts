import crypto from 'node:crypto';
import { desk, type Role } from './config.js';
import { builderAccounts, hashscanTx, isExternalCounterparty } from './agentWallet.js';
import { logAgentLedger } from './hedera.js';
import { insertLedgerRow, listLedger, type LedgerRow } from './store.js';

export type LedgerInput = {
  kind: 'revenue' | 'cost';
  agentRole: Role;
  agentAccount: string;
  counterpartyAccount: string;
  vendor: string;
  amount: string;
  asset: string;
  txId: string | null;
  dry: boolean;
  ref?: string;
  note?: string;
};

/** Double-entry style line item for one agent; mirrored to HCS when live. */
export async function recordLedgerEntry(input: LedgerInput): Promise<LedgerRow> {
  const external = isExternalCounterparty(input.counterpartyAccount);
  const row: LedgerRow = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    kind: input.kind,
    agentRole: input.agentRole,
    agentAccount: input.agentAccount,
    counterpartyAccount: input.counterpartyAccount,
    externalRevenue: input.kind === 'revenue' && external ? 1 : 0,
    vendor: input.vendor,
    amount: input.amount,
    asset: input.asset,
    txId: input.txId,
    hashscan: input.txId && !input.dry ? hashscanTx(input.txId) : null,
    dry: input.dry,
    ref: input.ref ?? null,
    note: input.note ?? null,
    hcsId: null,
  };
  if (!input.dry) {
    const hcs = await logAgentLedger(row);
    row.hcsId = hcs.id;
  }
  insertLedgerRow(row);
  return row;
}

/** After an x402 buy: cost for payer agent, revenue for payee agent. */
export async function recordX402Exchange(opts: {
  payerRole: Role;
  payerAccount: string;
  payeeRole: Role;
  payeeAccount: string;
  vendor: string;
  amount: string;
  asset: string;
  txId: string | null;
  dry: boolean;
  ref: string;
}) {
  const asset = opts.asset || desk.tokenId || 'HBAR';
  await recordLedgerEntry({
    kind: 'cost',
    agentRole: opts.payerRole,
    agentAccount: opts.payerAccount,
    counterpartyAccount: opts.payeeAccount,
    vendor: opts.vendor,
    amount: opts.amount,
    asset,
    txId: opts.txId,
    dry: opts.dry,
    ref: opts.ref,
    note: `x402 subcontract to ${opts.payeeRole}`,
  });
  await recordLedgerEntry({
    kind: 'revenue',
    agentRole: opts.payeeRole,
    agentAccount: opts.payeeAccount,
    counterpartyAccount: opts.payerAccount,
    vendor: opts.vendor,
    amount: opts.amount,
    asset,
    txId: opts.txId,
    dry: opts.dry,
    ref: opts.ref,
    note: `x402 sale to ${opts.payerRole}`,
  });
}

export function economicsSummary(limit = 100) {
  const rows = listLedger(limit);
  const byAgent: Record<string, { revenue: bigint; cost: bigint; externalRevenue: bigint }> = {};
  for (const r of rows) {
    const key = r.agentRole;
    if (!byAgent[key]) byAgent[key] = { revenue: 0n, cost: 0n, externalRevenue: 0n };
    const amt = BigInt(r.amount);
    if (r.kind === 'revenue') {
      byAgent[key].revenue += amt;
      if (r.externalRevenue) byAgent[key].externalRevenue += amt;
    } else byAgent[key].cost += amt;
  }
  const hasExternalRevenue = rows.some((r) => r.kind === 'revenue' && r.externalRevenue && !r.dry);
  const hasLiveCost = rows.some((r) => r.kind === 'cost' && !r.dry);
  const hasLiveRevenue = rows.some((r) => r.kind === 'revenue' && !r.dry);
  const builders = [...builderAccounts()];
  return {
    rows,
    byAgent: Object.fromEntries(
      Object.entries(byAgent).map(([role, v]) => [
        role,
        {
          revenue: v.revenue.toString(),
          cost: v.cost.toString(),
          externalRevenue: v.externalRevenue.toString(),
          margin: (v.revenue - v.cost).toString(),
        },
      ]),
    ),
    qualification: {
      hasExternalRevenue,
      hasAgentSpend: hasLiveCost,
      hasOnChainRevenue: hasLiveRevenue,
      builderAccounts: builders,
      prizeNotes: [
        'External revenue requires a payer account outside HEDERA_BUILDER_ACCOUNTS / operator / owner.',
        'Agent spend requires a live cost line signed from an agent Hedera account.',
        'All qualifying txs should appear on HashScan via ledger hashscan URLs.',
      ],
    },
    topicId: desk.topicId || null,
    network: desk.network,
  };
}