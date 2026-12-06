import { readAgentTexts, publishRecords } from '../ens/sepolia.js';
import { desk, ROLES, type Role } from './config.js';
import { accountFor, agentMayEdit, consentValid, hcs14, signConsent } from './identity.js';
import { loadFleet, saveFleet } from './store.js';
import { botByDeskRole, botsWithIdentity, findBotByEnsName, consentOkForRecord } from './botFleet.js';

export type AgentRecord = {
  /** Set when this record is backed by a Tribe bot (Doug, etc.). */
  botId?: string;
  displayName?: string;
  role: Role;
  name: string;
  description: string;
  endpoint: string;
  hederaAccount: string;
  evmAlias: string;
  hcs14: string;
  x402Url: string;
  a2aUrl: string;
  mcpUrl: string;
  asset: string;
  chain: 'hedera:testnet';
  accounts: { id: string; consent: string }[];
  hcsTopic: string;
  eac: { agentMayEdit: string[]; ownerKeeps: string[] };
  /** True once a Sepolia resolver returned this name. */
  onSepolia: boolean;
};

const BLURB: Record<Role, string> = {
  researcher: 'Buys a headline and says which side it supports.',
  scout: 'Reads Polymarket’s top traders on the pinned market.',
  cfo: 'Stakes on Hedera only when the brief and the traders agree.',
};

function provisionalAccount(role: Role) {
  const set = accountFor(role);
  if (set) return set;
  const n = { researcher: '0.0.8000001', scout: '0.0.8000002', cfo: '0.0.8000003' }[role];
  return n;
}

export function buildRecord(role: Role, account = provisionalAccount(role)): AgentRecord {
  const name = `${role}.${desk.parent}`;
  const id = hcs14(name, account);
  const base = desk.publicBase;
  const accountConsent = signConsent(role, account);
  return {
    role,
    name,
    description: BLURB[role],
    endpoint: `${base}/api/x402/${role === 'researcher' ? 'brief' : 'headline'}`,
    hederaAccount: account,
    evmAlias: '',
    hcs14: id.id,
    x402Url: `${base}/api/x402/${role === 'researcher' ? 'brief' : 'headline'}`,
    a2aUrl: `${base}/api/desk/a2a/${role}`,
    mcpUrl: `${base}/mcp/${role}`,
    asset: desk.tokenId || 'HBAR',
    chain: 'hedera:testnet',
    accounts: [{ id: account, consent: accountConsent }],
    hcsTopic: desk.topicId,
    eac: { agentMayEdit: ['description', 'endpoint'], ownerKeeps: ['transfer', 'renew', 'resolver'] },
    onSepolia: false,
  };
}

export function ensureFleet() {
  for (const role of ROLES) {
    if (!loadFleet<AgentRecord>(role)) saveFleet(role, buildRecord(role));
  }
}

export function fleet(): AgentRecord[] {
  ensureFleet();
  return ROLES.map((role) => loadFleet<AgentRecord>(role)!);
}

export function recordOf(role: Role, userId?: string): AgentRecord {
  if (userId) {
    const fromBot = botByDeskRole(userId, role);
    if (fromBot) return fromBot;
  }
  ensureFleet();
  return loadFleet<AgentRecord>(role)!;
}

export function editRecord(role: Role, patch: Partial<Pick<AgentRecord, 'description' | 'endpoint' | 'hederaAccount'>>, asAgent: boolean) {
  const current = recordOf(role);
  for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
    if (patch[key] === undefined) continue;
    if (asAgent && !agentMayEdit(key)) {
      throw new Error(`${role} cannot edit ${key}`);
    }
  }
  const next = { ...current, ...patch, onSepolia: false };
  if (patch.hederaAccount && patch.hederaAccount !== current.hederaAccount) {
    const id = hcs14(current.name, patch.hederaAccount);
    next.hcs14 = id.id;
    next.accounts = [{ id: patch.hederaAccount, consent: signConsent(role, patch.hederaAccount) }];
  }
  saveFleet(role, next);
  return next;
}

export type Resolved = AgentRecord & { source: 'sepolia' | 'fleet'; consentOk: boolean };

/** Resolve a name. Sepolia wins when ENS_LIVE=1 and the text record is set. The client never embeds an address. */
export async function resolveName(name: string, userId?: string): Promise<Resolved | null> {
  ensureFleet();
  const norm = name.toLowerCase().replace(/\.$/, '');
  const fromEnsBot = findBotByEnsName(norm);
  if (fromEnsBot) {
    const chain = desk.ensLive ? await readAgentTexts(fromEnsBot.name) : null;
    const record = chain ? { ...fromEnsBot, ...chain, onSepolia: true } : fromEnsBot;
    return { ...record, source: chain ? 'sepolia' : 'fleet', consentOk: consentOkForRecord(record) };
  }
  const role = ROLES.find((r) => norm === `${r}.${desk.parent}` || norm === r);
  if (!role) return null;
  const local = recordOf(role, userId);
  const chain = desk.ensLive ? await readAgentTexts(local.name) : null;
  const record = chain ? { ...local, ...chain, onSepolia: true } : local;
  const consentOk = consentOkForRecord(record);
  return { ...record, source: chain ? 'sepolia' : 'fleet', consentOk };
}

export function teamAgents(userId: string) {
  const tied = botsWithIdentity(userId);
  if (tied.length) return tied.map((t) => t.record);
  ensureFleet();
  return fleet();
}

export { fullEnsName, normalizeSubname, buildRecordFromBot, patchBotIdentity } from './botFleet.js';

/**
 * Write agent text records to Sepolia for the desk fleet and every bot on this account with an ENS name.
 */
export async function publishToSepolia(userId?: string): Promise<{ published: boolean; reason: string; txs?: number }> {
  const records: AgentRecord[] = [];
  const seen = new Set<string>();
  const add = (r: AgentRecord) => {
    if (seen.has(r.name)) return;
    seen.add(r.name);
    records.push(r);
  };
  if (userId) {
    for (const r of teamAgents(userId)) add(r);
  } else {
    ensureFleet();
    for (const role of ROLES) add(recordOf(role));
  }
  const result = await publishRecords(records);
  return { published: result.published, reason: result.reason, txs: result.txs };
}
