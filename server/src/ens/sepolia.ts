import { addEnsContracts } from '@ensdomains/ensjs';
import { createPublicClient, createWalletClient, http, keccak256, toBytes, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { normalize } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { desk } from '../desk/config.js';
import type { AgentRecord } from '../desk/fleet.js';
import { resolverForName } from './lookup.js';

const chain = addEnsContracts(sepolia);

const PERMISSIONED_RESOLVER_ABI = [
  {
    type: 'function',
    name: 'setText',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'node', type: 'bytes32' },
      { name: 'key', type: 'string' },
      { name: 'value', type: 'string' },
    ],
    outputs: [],
  },
] as const;

/** ENS global keys + Tribe agent fields (see README / fleet.buildRecord). */
export type AgentTextPair = [key: string, value: string];

export function publicClient() {
  return createPublicClient({ chain, transport: http(desk.sepoliaRpc) });
}

function namehash(name: string): Hex {
  let node = `0x${'00'.repeat(32)}` as Hex;
  for (const label of name.split('.').reverse()) {
    if (!label) continue;
    node = keccak256(new Uint8Array([...toBytes(node), ...toBytes(keccak256(toBytes(label)))])) as Hex;
  }
  return node;
}

function recordToTexts(rec: AgentRecord): AgentTextPair[] {
  const pairs: AgentTextPair[] = [
    ['description', rec.description],
    ['url', rec.endpoint],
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
  ];
  const seen = new Set<string>();
  const out: AgentTextPair[] = [];
  for (const [k, v] of pairs) {
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push([k, v]);
  }
  return out;
}

/** Read Tribe agent text records from Sepolia (Permissioned or Public resolver via Universal Resolver). */
export async function readAgentTexts(fullName: string): Promise<Partial<AgentRecord> | null> {
  if (!desk.ensLive) return null;
  try {
    const name = normalize(fullName);
    const client = publicClient();
    const text = (key: string) => client.getEnsText({ name, key });
    const hederaAccount = await text('hedera-account');
    if (!hederaAccount) return null;
    const [description, endpoint, agentId, x402Url, a2aUrl, mcpUrl, asset, topic, url] = await Promise.all([
      text('description'),
      text('endpoint'),
      text('agent-id'),
      text('x402-url'),
      text('a2a'),
      text('mcp'),
      text('pay-asset'),
      text('hcs-topic'),
      text('url'),
    ]);
    return {
      hederaAccount,
      description: description || undefined,
      endpoint: endpoint || url || undefined,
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

export async function effectiveResolver(record?: AgentRecord): Promise<Hex | null> {
  const configured = process.env.ENS_RESOLVER?.trim();
  if (configured && /^0x[0-9a-fA-F]{40}$/.test(configured) && !/^0x0{40}$/i.test(configured)) {
    return configured as Hex;
  }
  const fromName = await resolverForName(record?.name ?? desk.parent);
  if (fromName && /^0x[0-9a-fA-F]{40}$/.test(fromName) && !/^0x0{40}$/i.test(fromName)) return fromName as Hex;
  return null;
}

export async function publishRecords(records: AgentRecord[]): Promise<{ published: boolean; txs: number; reason: string }> {
  const key = process.env.SEPOLIA_PRIVATE_KEY?.trim();
  if (!desk.ensLive || !key) {
    return { published: false, txs: 0, reason: 'Set ENS_LIVE=1 and SEPOLIA_PRIVATE_KEY to publish on Sepolia.' };
  }
  const resolver = await effectiveResolver(records[0]);
  if (!resolver) {
    return { published: false, txs: 0, reason: 'Set ENS_RESOLVER or ensure the parent name has a resolver on Sepolia.' };
  }
  const account = privateKeyToAccount(key as Hex);
  const wallet = createWalletClient({ account, chain, transport: http(desk.sepoliaRpc) });
  let txs = 0;
  for (const rec of records) {
    const node = namehash(normalize(rec.name));
    for (const [keyName, value] of recordToTexts(rec)) {
      await wallet.writeContract({
        address: resolver,
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: 'setText',
        args: [node, keyName, value],
      });
      txs++;
    }
  }
  return {
    published: txs > 0,
    txs,
    reason: txs
      ? `Submitted ${txs} setText transactions from ${account.address} on Sepolia.`
      : 'No records to publish.',
  };
}