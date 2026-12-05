import crypto from 'node:crypto';
import { SpendRefused } from '../desk/x402.js';
import { desk } from '../desk/config.js';
import { treasury } from './config.js';
import { insertTreasuryEntry, treasuryRefUsed, type TreasuryEntry } from './store.js';

export { SpendRefused };

export type SpendResult = {
  entry: TreasuryEntry;
  amountOut: string | null;
  quoteOnly: boolean;
};

/**
 * Single spend path for treasury swaps: cap check, ref uniqueness, ledger row, dry without keys.
 */
export async function guardedTreasurySpend(opts: {
  userId: string;
  botId: string;
  kind: TreasuryEntry['kind'];
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  reason: string;
  cap: bigint;
  refSeed: string;
  quoteAmountOut?: string;
  run: () => Promise<{ txId: string | null; explorerUrl: string | null; amountOut?: string }>;
}): Promise<SpendResult> {
  let amount: bigint;
  try {
    amount = BigInt(opts.amountIn);
  } catch {
    throw new SpendRefused('amountIn must be an integer string');
  }
  if (amount <= 0n) throw new SpendRefused('amountIn must be positive');
  if (amount > opts.cap) throw new SpendRefused(`amount ${opts.amountIn} is over the cap ${opts.cap.toString()}`);

  const ref = crypto.createHash('sha256').update(opts.refSeed).digest('hex').slice(0, 24);
  if (treasuryRefUsed(ref)) throw new SpendRefused(`This swap was already recorded (${ref}). Not paid again.`);

  let txId: string | null = null;
  let explorerUrl: string | null = null;
  let amountOut = opts.quoteAmountOut ?? null;
  let dry = treasury.dry;

  if (!treasury.dry) {
    const out = await opts.run();
    txId = out.txId;
    explorerUrl = out.explorerUrl;
    if (out.amountOut) amountOut = out.amountOut;
    dry = !txId;
  }

  const entry: TreasuryEntry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    userId: opts.userId,
    botId: opts.botId,
    kind: opts.kind,
    tokenIn: opts.tokenIn,
    tokenOut: opts.tokenOut,
    amountIn: opts.amountIn,
    amountOut,
    ref,
    reason: opts.reason,
    dry,
    txId,
    explorerUrl,
  };
  insertTreasuryEntry(entry);
  return { entry, amountOut, quoteOnly: dry };
}

export function assertHederaTokenAllowed(token: string) {
  const t = token.toUpperCase();
  if (t === 'HBAR' || t === '0.0.0' || t === '') return;
  const allow = treasury.hederaTokenAllowlist();
  if (!allow.length && desk.tokenId && token === desk.tokenId) return;
  if (!allow.length) throw new SpendRefused('No HTS tokens are allowlisted for swaps');
  if (!allow.includes(token)) throw new SpendRefused(`${token} is not on the Hedera token allowlist`);
}

export function assertEvmTokenAllowed(token: string) {
  const t = token.toLowerCase();
  if (t === 'native' || t === 'eth') return;
  const allow = treasury.evmTokenAllowlist();
  if (!allow.length) throw new SpendRefused('No ERC-20 tokens are allowlisted for swaps');
  if (!allow.includes(t)) throw new SpendRefused(`${token} is not on the EVM token allowlist`);
}

export function hederaCapFor(tokenIn: string): bigint {
  const t = tokenIn.toUpperCase();
  if (t === 'HBAR' || t === '0.0.0') return treasury.swapCapTinybar;
  return treasury.swapCapToken;
}