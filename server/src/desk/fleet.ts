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
    const chain = desk.ensLive ? await readSepolia(fromEnsBot.name) : null;
    const record = chain ? { ...fromEnsBot, ...chain, onSepolia: true } : fromEnsBot;
    return { ...record, source: chain ? 'sepolia' : 'fleet', consentOk: consentOkForRecord(record) };
  }
  const role = ROLES.find((r) => norm === `${r}.${desk.parent}` || norm === r);
  if (!role) return null;
  const local = recordOf(role, userId);
  const chain = desk.ensLive ? await readSepolia(local.name) : null;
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
      const chain = await readSepolia(rec.name);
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

async function readSepolia(name: string): Promise<Partial<AgentRecord> | null> {
  try {
    const { createPublicClient, http } = await import('viem');
    const { sepolia } = await import('viem/chains');
    const client = createPublicClient({ chain: sepolia, transport: http(desk.sepoliaRpc) });
    const text = (key: string) => client.getEnsText({ name, key });
    const hederaAccount = await text('hedera-account');
    if (!hederaAccount) return null;
    const [description, endpoint, agentId, x402Url, a2aUrl, mcpUrl, asset, topic] = await Promise.all([
      text('description'),
      text('endpoint'),
      text('agent-id'),
      text('x402-url'),
      text('a2a'),
      text('mcp'),
      text('pay-asset'),
      text('hcs-topic'),
    ]);
    return {
      hederaAccount,
      description: description || undefined,
      endpoint: endpoint || undefined,
      hcs14: agentId || undefined,
      x402Url: x402Url || undefined,
      a2aUrl: a2aUrl || undefined,
      mcpUrl: mcpUrl || undefined,
      asset: asset || undefined,
      hcsTopic: topic || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Write the fleet's text records to Sepolia when ENS_LIVE=1 and SEPOLIA_PRIVATE_KEY is set.
 * Without those, the subtree still exists in the desk and resolve() serves it.
 */
export async function publishToSepolia(userId: string): Promise<{ published: boolean; reason: string; names: string[] }> {
  const key = process.env.SEPOLIA_PRIVATE_KEY;
  const resolver = process.env.ENS_RESOLVER ?? '';
  if (!desk.ensLive || !key) {
    return { published: false, reason: 'Set ENS_LIVE=1 and SEPOLIA_PRIVATE_KEY to write the subtree on Sepolia. Resolve still serves the fleet.', names: [] };
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(resolver) || /^0x0{40}$/i.test(resolver)) {
    return { published: false, reason: 'Set ENS_RESOLVER to the Permissioned Resolver. Records stay on the fleet until then.', names: [] };
  }
  const { createWalletClient, http, keccak256, toBytes } = await import('viem');
  const { privateKeyToAccount } = await import('viem/accounts');
  const { sepolia } = await import('viem/chains');
  const hashName = (name: string) => {
    let node = `0x${'00'.repeat(32)}` as `0x${string}`;
    for (const label of name.split('.').reverse()) {
      if (!label) continue;
      node = keccak256(new Uint8Array([...toBytes(node), ...toBytes(keccak256(toBytes(label)))])) as `0x${string}`;
    }
    return node;
  };
  const account = privateKeyToAccount(key as `0x${string}`);
  const wallet = createWalletClient({ account, chain: sepolia, transport: http(desk.sepoliaRpc) });
  const records = recordsToPublish(userId);
  let wrote = 0;
  for (const rec of records) {
    for (const [keyName, value] of textRecordPairs(rec)) {
      if (!value) continue;
      await wallet.writeContract({
        address: resolver as `0x${string}`,
        abi: [{ type: 'function', name: 'setText', stateMutability: 'nonpayable', inputs: [{ name: 'node', type: 'bytes32' }, { name: 'key', type: 'string' }, { name: 'value', type: 'string' }], outputs: [] }],
        functionName: 'setText',
        args: [hashName(rec.name), keyName, value],
      });
      wrote++;
    }
    if (rec.role && ROLES.includes(rec.role)) {
      saveFleet(rec.role, { ...rec, onSepolia: true });
    }
  }
  return {
    published: wrote > 0,
    reason: `Submitted ${wrote} setText calls for ${records.length} name(s) from ${account.address}.`,
    names: records.map((r) => r.name),
  };
}
