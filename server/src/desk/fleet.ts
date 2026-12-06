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

/** The three desk pipeline agents (researcher, scout, CFO), always bot-backed when seeded. */
export function deskPipeline(userId: string): AgentRecord[] {
  ensureFleet();
  return ROLES.map((role) => botByDeskRole(userId, role) ?? loadFleet<AgentRecord>(role)!);
}

export function teamAgents(userId: string) {
  return deskPipeline(userId);
}

/** Unique ENS names to publish for this user's fleet subtree. */
export function recordsToPublish(userId: string): AgentRecord[] {
  const seen = new Set<string>();
  const out: AgentRecord[] = [];
  const add = (rec: AgentRecord) => {
    const k = rec.name.toLowerCase();
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push(rec);
  };
  for (const rec of deskPipeline(userId)) add(rec);
  for (const { record } of botsWithIdentity(userId)) add(record);
  return out;
}

function textRecordPairs(rec: AgentRecord): [string, string][] {
  return [
    ['description', rec.description],
    ['endpoint', rec.endpoint],
    ['hedera-account', rec.hederaAccount],
    ['agent-id', rec.hcs14],
    ['x402-url', rec.x402Url],
    ['a2a', rec.a2aUrl],
    ['mcp', rec.mcpUrl],
    ['pay-asset', rec.asset],
    ['pay-chain', rec.chain],
    ['hcs-topic', rec.hcsTopic],
    ['accounts', JSON.stringify(rec.accounts)],
    ['eac', JSON.stringify(rec.eac)],
  ];
}

async function enrichWithSepolia(records: AgentRecord[]): Promise<AgentRecord[]> {
  if (!desk.ensLive) return records;
  return Promise.all(
    records.map(async (rec) => {
      const chain = await readAgentTexts(rec.name);
      return chain ? { ...rec, ...chain, onSepolia: true } : rec;
    }),
  );
}

export async function deskPipelineResolved(userId: string) {
  return enrichWithSepolia(deskPipeline(userId));
}

export function agentRecordJson(rec: AgentRecord, pose?: { pose: string; line: string }) {
  return {
    botId: rec.botId,
    role: rec.role,
    displayName: rec.displayName ?? rec.role,
    name: rec.name,
    description: rec.description,
    hederaAccount: rec.hederaAccount,
    hcs14: rec.hcs14,
    endpoint: rec.endpoint,
    x402Url: rec.x402Url,
    a2aUrl: rec.a2aUrl,
    mcpUrl: rec.mcpUrl,
    asset: rec.asset,
    chain: rec.chain,
    onSepolia: rec.onSepolia,
    pose: pose ?? { pose: 'idle', line: 'idle' },
  };
}

export { fullEnsName, normalizeSubname, buildRecordFromBot, patchBotIdentity } from './botFleet.js';

/**
 * Write agent text records to Sepolia for the desk fleet and every bot on this account with an ENS name.
 */
export async function publishToSepolia(userId?: string): Promise<{ published: boolean; reason: string; txs?: number; names: string[] }> {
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
  return {
    published: result.published,
    reason: result.reason,
    txs: result.txs,
    names: records.map((r) => r.name),
  };
}
