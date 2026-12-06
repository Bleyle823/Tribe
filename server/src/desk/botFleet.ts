import { db } from '../db.js';
import { env } from '../env.js';
import { desk, ROLES, type Role } from './config.js';
import { consentValid, hcs14, signConsent } from './identity.js';
import type { AgentRecord } from './fleet.js';
import { loadFleet, saveFleet } from './store.js';

export type DeskRoleField = Role | '';

export function normalizeSubname(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
}

export function fullEnsName(subname: string): string {
  const label = normalizeSubname(subname);
  return label ? `${label}.${desk.parent}` : '';
}

/** ENS name shown in UI and published for desk roles (matches Sepolia labels like researcher.bleyleteam.eth). */
export function discoverableEnsName(row: {
  ens_subname?: string;
  desk_role?: string;
  is_primary?: number | boolean;
}): string {
  const deskRole = (row.desk_role ?? '') as DeskRoleField;
  if (deskRole && ROLES.includes(deskRole as Role)) {
    return `${deskRole}.${desk.parent}`;
  }
  if (row.is_primary) {
    const sub = normalizeSubname(env.primaryBotName) || 'doug';
    return `${sub}.${desk.parent}`;
  }
  return fullEnsName(row.ens_subname ?? '');
}

function provisionalAccount(botId: string) {
  const n = Number.parseInt(botId.replace(/\D/g, '').slice(-7) || '1', 10) % 9_000_000;
  return `0.0.${8_000_000 + n}`;
}

export function buildRecordFromBot(row: {
  id: string;
  name: string;
  description: string;
  ens_subname?: string;
  hedera_account?: string;
  desk_role?: string;
}): AgentRecord | null {
  const ensName = discoverableEnsName(row);
  const deskRole = (row.desk_role ?? '') as DeskRoleField;
  if (!ensName && !deskRole && !row.hedera_account) return null;
  const account = (row.hedera_account ?? '').trim() || provisionalAccount(row.id);
  const role: Role = deskRole && ROLES.includes(deskRole as Role) ? (deskRole as Role) : 'researcher';
  const id = hcs14(ensName || `${row.id}.${desk.parent}`, account);
  const base = desk.publicBase;
  const consentKey = deskRole && ROLES.includes(deskRole as Role) ? (deskRole as Role) : row.id;
  return {
    botId: row.id,
    displayName: row.name,
    role,
    name: ensName || `${normalizeSubname(row.name) || 'agent'}.${desk.parent}`,
    description: row.description || '',
    endpoint: `${base}/api/x402/bots/${row.id}/brief`,
    hederaAccount: account,
    evmAlias: '',
    hcs14: id.id,
    x402Url: `${base}/api/x402/bots/${row.id}/brief`,
    a2aUrl: `${base}/api/desk/a2a/bot/${row.id}`,
    mcpUrl: `${base}/mcp/${row.id}`,
    asset: desk.tokenId || 'HBAR',
    chain: 'hedera:testnet',
    accounts: [{ id: account, consent: signConsent(deskRole && ROLES.includes(deskRole as Role) ? (deskRole as Role) : row.id, account, row.id) }],
    hcsTopic: desk.topicId,
    eac: { agentMayEdit: ['description', 'endpoint'], ownerKeeps: ['transfer', 'renew', 'resolver'] },
    onSepolia: false,
  };
}

/** Bots on this account that participate in ENS / Hedera or a desk role. */
export function botsWithIdentity(userId: string) {
  const rows = db.prepare(
    `SELECT * FROM bots WHERE user_id=? AND COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0
     AND (COALESCE(ens_subname,'')<>'' OR COALESCE(hedera_account,'')<>'' OR COALESCE(desk_role,'')<>'')`,
  ).all(userId) as any[];
  return rows.map((r) => ({ row: r, record: buildRecordFromBot(r) })).filter((x): x is { row: any; record: AgentRecord } => !!x.record);
}

export function botByDeskRole(userId: string, role: Role): AgentRecord | null {
  const row = db.prepare(
    `SELECT * FROM bots WHERE user_id=? AND desk_role=? AND COALESCE(hidden,0)=0 LIMIT 1`,
  ).get(userId, role) as any;
  return row ? buildRecordFromBot(row) : null;
}

export function recordForBotId(botId: string): AgentRecord | null {
  const row = db.prepare('SELECT * FROM bots WHERE id=?').get(botId) as any;
  return row ? buildRecordFromBot(row) : null;
}

export function findBotByEnsName(ensName: string): AgentRecord | null {
  const norm = ensName.toLowerCase().replace(/\.$/, '');
  const parent = `.${desk.parent}`;
  if (!norm.endsWith(parent)) return null;
  const sub = norm.slice(0, -parent.length);
  const row = db.prepare(
    `SELECT * FROM bots WHERE lower(ens_subname)=? AND COALESCE(hidden,0)=0 LIMIT 1`,
  ).get(sub) as any;
  return row ? buildRecordFromBot(row) : null;
}

/** Resolve a full ENS name to this user's bot (desk roles use canonical Sepolia labels). */
export function findBotByEnsNameForUser(userId: string, ensName: string): AgentRecord | null {
  const norm = ensName.toLowerCase().replace(/\.$/, '');
  const parent = `.${desk.parent}`;
  if (!norm.endsWith(parent)) return null;
  const sub = norm.slice(0, -parent.length);
  const role = ROLES.find((r) => r === sub);
  if (role) {
    const fromRole = botByDeskRole(userId, role);
    if (fromRole) return fromRole;
  }
  const primarySub = normalizeSubname(env.primaryBotName) || 'doug';
  if (sub === primarySub) {
    const primary = db.prepare(
      `SELECT * FROM bots WHERE user_id=? AND is_primary=1 AND COALESCE(hidden,0)=0 LIMIT 1`,
    ).get(userId) as any;
    if (primary) return buildRecordFromBot(primary);
  }
  const row = db.prepare(
    `SELECT * FROM bots WHERE user_id=? AND lower(ens_subname)=? AND COALESCE(hidden,0)=0 LIMIT 1`,
  ).get(userId, sub) as any;
  return row ? buildRecordFromBot(row) : null;
}

/** Legacy desk_fleet rows when no bot is assigned to a pipeline role. */
export function legacyRecord(role: Role): AgentRecord | null {
  return loadFleet<AgentRecord>(role);
}

export function saveLegacyFromBot(role: Role, record: AgentRecord) {
  saveFleet(role, record);
}

export function patchBotIdentity(
  botId: string,
  patch: { ensSubname?: string; hederaAccount?: string; deskRole?: DeskRoleField; description?: string },
  asAgent: boolean,
) {
  const row = db.prepare('SELECT * FROM bots WHERE id=?').get(botId) as any;
  if (!row) throw new Error('bot not found');
  if (asAgent) {
    for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
      if (patch[key] === undefined) continue;
      if (key !== 'description') throw new Error(`This agent cannot edit ${key}`);
    }
  }
  const ensSubname = patch.ensSubname !== undefined ? normalizeSubname(patch.ensSubname) : (row.ens_subname ?? '');
  const hederaAccount = patch.hederaAccount !== undefined ? patch.hederaAccount.trim() : (row.hedera_account ?? '');
  const deskRole = patch.deskRole !== undefined ? patch.deskRole : (row.desk_role ?? '');
  if (deskRole && !ROLES.includes(deskRole as Role)) throw new Error('desk role must be researcher, scout, cfo, or empty');
  if (deskRole) {
    const clash = db.prepare(
      `SELECT id FROM bots WHERE user_id=? AND desk_role=? AND id<>? LIMIT 1`,
    ).get(row.user_id, deskRole, botId) as { id: string } | undefined;
    if (clash) throw new Error(`Another bot already has the ${deskRole} desk role`);
  }
  let finalEns = ensSubname;
  if (!finalEns && deskRole && ROLES.includes(deskRole as Role)) finalEns = normalizeSubname(deskRole);
  if (finalEns) {
    const clashEns = db.prepare(
      `SELECT id FROM bots WHERE user_id=? AND lower(ens_subname)=? AND id<>? LIMIT 1`,
    ).get(row.user_id, finalEns, botId) as { id: string } | undefined;
    if (clashEns) throw new Error(`ENS subname ${finalEns} is already taken`);
  }
  db.prepare('UPDATE bots SET ens_subname=?, hedera_account=?, desk_role=?, description=COALESCE(?, description), updated_at=? WHERE id=?').run(
    finalEns,
    hederaAccount,
    deskRole,
    patch.description ?? null,
    Date.now(),
    botId,
  );
  const next = db.prepare('SELECT * FROM bots WHERE id=?').get(botId) as any;
  const record = buildRecordFromBot(next);
  if (record && deskRole && ROLES.includes(deskRole as Role)) saveLegacyFromBot(deskRole as Role, record);
  return next;
}

export function consentOkForRecord(record: AgentRecord): boolean {
  return record.accounts.every((a) => consentValid(record.role, a.id, a.consent, record.botId));
}

function subnameTaken(userId: string, sub: string, exceptBotId: string): boolean {
  if (!sub) return true;
  return !!db.prepare(
    `SELECT id FROM bots WHERE user_id=? AND lower(ens_subname)=? AND id<>? LIMIT 1`,
  ).get(userId, sub, exceptBotId);
}

function canonicalSubnameForRow(r: {
  desk_role?: string;
  is_primary?: number;
  ens_subname?: string;
}): string | null {
  const deskRole = (r.desk_role ?? '') as DeskRoleField;
  if (deskRole && ROLES.includes(deskRole as Role)) return deskRole;
  if (r.is_primary) return normalizeSubname(env.primaryBotName) || 'doug';
  return null;
}

/** Desk roles and the primary bot use canonical Sepolia labels; fix legacy suffixed subnames. */
export function reconcileEnsSubnamesForUser(userId: string) {
  const rows = db.prepare(
    `SELECT id, desk_role, is_primary, ens_subname FROM bots WHERE user_id=? AND COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0`,
  ).all(userId) as { id: string; desk_role: string; is_primary: number; ens_subname: string }[];
  const ts = Date.now();
  for (const r of rows) {
    const want = canonicalSubnameForRow(r);
    if (!want) continue;
    const have = normalizeSubname(r.ens_subname ?? '');
    if (have === want) continue;
    if (subnameTaken(userId, want, r.id)) {
      const other = db.prepare(
        `SELECT id FROM bots WHERE user_id=? AND lower(ens_subname)=? AND id<>? LIMIT 1`,
      ).get(userId, want, r.id) as { id: string } | undefined;
      if (other) {
        const displaced = db.prepare('SELECT * FROM bots WHERE id=?').get(other.id) as any;
        const alt = allocateSubname(userId, displaced.name || displaced.desk_role || 'agent', displaced.id);
        if (alt) db.prepare('UPDATE bots SET ens_subname=?, updated_at=? WHERE id=?').run(alt, ts, displaced.id);
      }
    }
    db.prepare('UPDATE bots SET ens_subname=?, updated_at=? WHERE id=?').run(want, ts, r.id);
  }
}

/** Pick a user-unique ens_subname; suffix with a bot id fragment on clash. */
function allocateSubname(userId: string, preferred: string, botId: string): string | null {
  const base = normalizeSubname(preferred);
  if (!base) return null;
  const shortId = botId.replace(/^bot_/i, '').toLowerCase().slice(0, 6);
  const candidates = shortId && shortId !== base ? [base, `${base}-${shortId}`.slice(0, 32)] : [base];
  for (const c of candidates) {
    if (!subnameTaken(userId, c, botId)) return c;
  }
  return null;
}

/** Assign ENS subnames to every agent bot under ENS_PARENT when missing. */
export function ensureEnsSubnamesForAllUsers() {
  const ids = (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((r) => r.id);
  for (const id of ids) ensureEnsSubnamesForUser(id);
}

export function ensureEnsSubnamesForUser(userId: string) {
  reconcileEnsSubnamesForUser(userId);
  const rows = db.prepare(
    `SELECT id, name, is_primary, desk_role, ens_subname FROM bots WHERE user_id=? AND COALESCE(kind,'agent')<>'room' AND COALESCE(hidden,0)=0`,
  ).all(userId) as { id: string; name: string; is_primary: number; desk_role: string; ens_subname: string }[];
  const ts = Date.now();
  for (const r of rows) {
    if (r.ens_subname?.trim()) continue;
    let preferred: string;
    if (r.desk_role && ROLES.includes(r.desk_role as Role)) {
      preferred = r.desk_role;
    } else if (r.is_primary) {
      preferred = normalizeSubname(env.primaryBotName) || 'chief';
    } else {
      preferred = r.name;
    }
    const sub = allocateSubname(userId, preferred, r.id);
    if (!sub) continue;
    db.prepare('UPDATE bots SET ens_subname=?, updated_at=? WHERE id=?').run(sub, ts, r.id);
  }
}

export function identityFieldsFromRow(r: any) {
  const rec = buildRecordFromBot(r);
  if (!rec) {
    return {
      mcpUrl: '',
      a2aUrl: '',
      x402Url: '',
      payAsset: '',
      payChain: '',
      endpoint: '',
    };
  }
  return {
    mcpUrl: rec.mcpUrl,
    a2aUrl: rec.a2aUrl,
    x402Url: rec.x402Url,
    payAsset: rec.asset,
    payChain: rec.chain,
    endpoint: rec.endpoint,
  };
}