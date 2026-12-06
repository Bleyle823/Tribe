import { addEnsContracts } from '@ensdomains/ensjs';
import { setRecords } from '@ensdomains/ensjs/wallet/v2';
import { createPublicClient, createWalletClient, http, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { normalize } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { desk } from '../desk/config.js';
import type { AgentRecord } from '../desk/fleet.js';
import { resolverForName } from './lookup.js';

const chain = addEnsContracts(sepolia);

/** ENS global keys + Tribe agent fields (see README / fleet.buildRecord). */
export type AgentTextPair = [key: string, value: string];

export function publicClient() {
  return createPublicClient({ chain, transport: http(desk.sepoliaRpc) });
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

/** Read Tribe agent text records from Sepolia (Universal Resolver + parent Permissioned Resolver). */
export async function readAgentTexts(fullName: string): Promise<Partial<AgentRecord> | null> {
  if (!desk.ensLive) return null;
  try {
    const name = normalize(fullName);
    const client = publicClient();
    const text = (key: string) => client.getEnsText({ name, key });
    const hederaAccount = await text('hedera-account');
    const description = await text('description');
    if (!hederaAccount && !description) return null;
    const [endpoint, agentId, x402Url, a2aUrl, mcpUrl, asset, topic, url] = await Promise.all([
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
      hederaAccount: hederaAccount || undefined,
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

/**
 * Write agent profiles on Sepolia using ENSv2 Permissioned Resolver setters (DNS-encoded names).
 * Subnames such as researcher.parent.eth do not need a separate registry `register` call.
 */
export async function publishRecords(records: AgentRecord[]): Promise<{ published: boolean; txs: number; reason: string }> {
  const key = process.env.SEPOLIA_PRIVATE_KEY?.trim();
  if (!desk.ensLive || !key) {
    return { published: false, txs: 0, reason: 'Set ENS_LIVE=1 and SEPOLIA_PRIVATE_KEY to publish on Sepolia.' };
  }
  const resolver = await effectiveResolver(records[0]);
  if (!resolver) {
    return { published: false, txs: 0, reason: 'Set ENS_RESOLVER or ensure the parent name has a resolver on Sepolia.' };
  }
  const pk = (key.startsWith('0x') ? key : `0x${key}`) as Hex;
  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain, transport: http(desk.sepoliaRpc) });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let txs = 0;
  const failed: string[] = [];
  for (const rec of records) {
    const texts = recordToTexts(rec).map(([keyName, value]) => ({ key: keyName, value }));
    if (!texts.length) continue;
    const name = normalize(rec.name);
    const chunkSize = 6;
    for (let i = 0; i < texts.length; i += chunkSize) {
      const chunk = texts.slice(i, i + chunkSize);
      try {
        await setRecords(wallet, { name, resolverAddress: resolver, texts: chunk });
        txs++;
        await wait(2500);
      } catch {
        failed.push(rec.name);
        break;
      }
    }
  }
  return {
    published: txs > 0,
    txs,
    reason: txs
      ? `Submitted ${txs} resolver batch(es) from ${account.address} on Sepolia${failed.length ? `; failed: ${[...new Set(failed)].join(', ')}` : ''}.`
      : 'No records to publish.',
  };
}