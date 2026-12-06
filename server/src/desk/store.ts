import { db } from '../db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS desk_receipts (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  agent TEXT NOT NULL,
  vendor TEXT NOT NULL,
  url TEXT NOT NULL,
  amount TEXT NOT NULL,
  pay_to TEXT NOT NULL,
  ref TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  status INTEGER NOT NULL,
  dry INTEGER NOT NULL,
  tx_id TEXT
);
CREATE TABLE IF NOT EXISTS desk_decisions (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  headline TEXT NOT NULL,
  research_side TEXT NOT NULL,
  scout_side TEXT NOT NULL,
  scout_count INTEGER NOT NULL,
  oracle_price TEXT NOT NULL,
  oracle_source TEXT NOT NULL,
  action TEXT NOT NULL,
  stake_side TEXT,
  amount TEXT NOT NULL,
  tx_id TEXT,
  hcs_id TEXT,
  reason TEXT NOT NULL,
  dry INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS desk_fleet (
  role TEXT PRIMARY KEY,
  record TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS desk_poses (
  role TEXT PRIMARY KEY,
  pose TEXT NOT NULL,
  line TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS desk_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS desk_agent_ledger (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  agent_role TEXT NOT NULL,
  agent_account TEXT NOT NULL,
  counterparty_account TEXT NOT NULL,
  external_revenue INTEGER NOT NULL,
  vendor TEXT NOT NULL,
  amount TEXT NOT NULL,
  asset TEXT NOT NULL,
  tx_id TEXT,
  hashscan TEXT,
  dry INTEGER NOT NULL,
  ref TEXT,
  note TEXT,
  hcs_id TEXT
);
`);

export type Receipt = {
  id: string;
  at: string;
  agent: string;
  vendor: string;
  url: string;
  amount: string;
  payTo: string;
  ref: string;
  reason: string;
  status: number;
  dry: boolean;
  txId: string | null;
};

export type DecisionRow = {
  id: string;
  at: string;
  headline: string;
  researchSide: string;
  scoutSide: string;
  scoutCount: number;
  oraclePrice: string;
  oracleSource: string;
  action: 'stake' | 'hold' | 'scheduled';
  stakeSide: string | null;
  amount: string;
  txId: string | null;
  hcsId: string | null;
  reason: string;
  dry: boolean;
};

export function insertReceipt(r: Receipt) {
  db.prepare(
    `INSERT INTO desk_receipts(id,at,agent,vendor,url,amount,pay_to,ref,reason,status,dry,tx_id)
     VALUES (@id,@at,@agent,@vendor,@url,@amount,@payTo,@ref,@reason,@status,@dry,@txId)`,
  ).run({ ...r, dry: r.dry ? 1 : 0 });
}

export function refUsed(ref: string): boolean {
  return !!db.prepare('SELECT 1 FROM desk_receipts WHERE ref=?').get(ref);
}

export function insertDecision(d: DecisionRow) {
  db.prepare(
    `INSERT INTO desk_decisions(id,at,headline,research_side,scout_side,scout_count,oracle_price,oracle_source,action,stake_side,amount,tx_id,hcs_id,reason,dry)
     VALUES (@id,@at,@headline,@researchSide,@scoutSide,@scoutCount,@oraclePrice,@oracleSource,@action,@stakeSide,@amount,@txId,@hcsId,@reason,@dry)`,
  ).run({ ...d, dry: d.dry ? 1 : 0 });
}

export function listDecisions(limit = 20): DecisionRow[] {
  const rows = db.prepare('SELECT * FROM desk_decisions ORDER BY at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map(mapDecision);
}

export type LedgerRow = {
  id: string;
  at: string;
  kind: 'revenue' | 'cost';
  agentRole: string;
  agentAccount: string;
  counterpartyAccount: string;
  externalRevenue: number;
  vendor: string;
  amount: string;
  asset: string;
  txId: string | null;
  hashscan: string | null;
  dry: boolean;
  ref: string | null;
  note: string | null;
  hcsId: string | null;
};

export function insertLedgerRow(r: LedgerRow) {
  db.prepare(
    `INSERT INTO desk_agent_ledger(id,at,kind,agent_role,agent_account,counterparty_account,external_revenue,vendor,amount,asset,tx_id,hashscan,dry,ref,note,hcs_id)
     VALUES (@id,@at,@kind,@agentRole,@agentAccount,@counterpartyAccount,@externalRevenue,@vendor,@amount,@asset,@txId,@hashscan,@dry,@ref,@note,@hcsId)`,
  ).run({
    ...r,
    externalRevenue: r.externalRevenue ? 1 : 0,
    dry: r.dry ? 1 : 0,
  });
}

export function listLedger(limit = 50): LedgerRow[] {
  const rows = db.prepare('SELECT * FROM desk_agent_ledger ORDER BY at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    at: String(r.at),
    kind: r.kind as LedgerRow['kind'],
    agentRole: String(r.agent_role),
    agentAccount: String(r.agent_account),
    counterpartyAccount: String(r.counterparty_account),
    externalRevenue: r.external_revenue === 1 ? 1 : 0,
    vendor: String(r.vendor),
    amount: String(r.amount),
    asset: String(r.asset),
    txId: r.tx_id ? String(r.tx_id) : null,
    hashscan: r.hashscan ? String(r.hashscan) : null,
    dry: r.dry === 1,
    ref: r.ref ? String(r.ref) : null,
    note: r.note ? String(r.note) : null,
    hcsId: r.hcs_id ? String(r.hcs_id) : null,
  }));
}

export function listReceipts(limit = 20): Receipt[] {
  const rows = db.prepare('SELECT * FROM desk_receipts ORDER BY at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    at: String(r.at),
    agent: String(r.agent),
    vendor: String(r.vendor),
    url: String(r.url),
    amount: String(r.amount),
    payTo: String(r.pay_to),
    ref: String(r.ref),
    reason: String(r.reason),
    status: Number(r.status),
    dry: r.dry === 1,
    txId: r.tx_id ? String(r.tx_id) : null,
  }));
}

function mapDecision(r: Record<string, unknown>): DecisionRow {
  return {
    id: String(r.id),
    at: String(r.at),
    headline: String(r.headline),
    researchSide: String(r.research_side),
    scoutSide: String(r.scout_side),
    scoutCount: Number(r.scout_count),
    oraclePrice: String(r.oracle_price),
    oracleSource: String(r.oracle_source),
    action: r.action as DecisionRow['action'],
    stakeSide: r.stake_side ? String(r.stake_side) : null,
    amount: String(r.amount),
    txId: r.tx_id ? String(r.tx_id) : null,
    hcsId: r.hcs_id ? String(r.hcs_id) : null,
    reason: String(r.reason),
    dry: r.dry === 1,
  };
}

export function saveFleet(role: string, record: unknown) {
  db.prepare('INSERT INTO desk_fleet(role, record) VALUES(?, ?) ON CONFLICT(role) DO UPDATE SET record=excluded.record').run(role, JSON.stringify(record));
}

export function loadFleet<T>(role: string): T | null {
  const row = db.prepare('SELECT record FROM desk_fleet WHERE role=?').get(role) as { record: string } | undefined;
  return row ? (JSON.parse(row.record) as T) : null;
}

export function setPose(role: string, pose: string, line: string) {
  db.prepare('INSERT INTO desk_poses(role, pose, line) VALUES(?,?,?) ON CONFLICT(role) DO UPDATE SET pose=excluded.pose, line=excluded.line').run(role, pose, line);
}

export function setting(key: string): string {
  const row = db.prepare('SELECT value FROM desk_settings WHERE key=?').get(key) as { value: string } | undefined;
  return row?.value ?? '';
}

export function putSetting(key: string, value: string) {
  db.prepare('INSERT INTO desk_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
}

export function poses(): Record<string, { pose: string; line: string }> {
  const rows = db.prepare('SELECT role, pose, line FROM desk_poses').all() as { role: string; pose: string; line: string }[];
  return Object.fromEntries(rows.map((r) => [r.role, { pose: r.pose, line: r.line }]));
}
