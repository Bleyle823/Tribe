import { db } from '../db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS treasury_ledger (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  token_in TEXT NOT NULL,
  token_out TEXT NOT NULL,
  amount_in TEXT NOT NULL,
  amount_out TEXT,
  ref TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  dry INTEGER NOT NULL,
  tx_id TEXT,
  explorer_url TEXT
);
`);

export type TreasuryEntry = {
  id: string;
  at: string;
  userId: string;
  botId: string;
  kind: 'hedera_swap' | 'evm_swap';
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string | null;
  ref: string;
  reason: string;
  dry: boolean;
  txId: string | null;
  explorerUrl: string | null;
};

export function treasuryRefUsed(ref: string): boolean {
  return !!db.prepare('SELECT 1 FROM treasury_ledger WHERE ref=?').get(ref);
}

export function insertTreasuryEntry(e: TreasuryEntry) {
  db.prepare(
    `INSERT INTO treasury_ledger(id,at,user_id,bot_id,kind,token_in,token_out,amount_in,amount_out,ref,reason,dry,tx_id,explorer_url)
     VALUES (@id,@at,@userId,@botId,@kind,@tokenIn,@tokenOut,@amountIn,@amountOut,@ref,@reason,@dry,@txId,@explorerUrl)`,
  ).run({
    ...e,
    amountOut: e.amountOut ?? null,
    dry: e.dry ? 1 : 0,
    txId: e.txId ?? null,
    explorerUrl: e.explorerUrl ?? null,
  });
}

export function listTreasury(userId: string, limit = 30): TreasuryEntry[] {
  const rows = db
    .prepare('SELECT * FROM treasury_ledger WHERE user_id=? ORDER BY at DESC LIMIT ?')
    .all(userId, limit) as Record<string, unknown>[];
  return rows.map(mapTreasury);
}

export function listTreasuryAll(limit = 40): TreasuryEntry[] {
  const rows = db.prepare('SELECT * FROM treasury_ledger ORDER BY at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map(mapTreasury);
}

function mapTreasury(r: Record<string, unknown>): TreasuryEntry {
  return {
    id: String(r.id),
    at: String(r.at),
    userId: String(r.user_id),
    botId: String(r.bot_id),
    kind: r.kind as TreasuryEntry['kind'],
    tokenIn: String(r.token_in),
    tokenOut: String(r.token_out),
    amountIn: String(r.amount_in),
    amountOut: r.amount_out != null ? String(r.amount_out) : null,
    ref: String(r.ref),
    reason: String(r.reason),
    dry: r.dry === 1,
    txId: r.tx_id ? String(r.tx_id) : null,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : null,
  };
}