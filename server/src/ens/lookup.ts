import { normalize } from 'viem/ens';
import { desk } from '../desk/config.js';
import { ensSepoliaExplorerUrl } from './explorer.js';
import { publicClient } from './sepolia.js';

const AGENT_TEXT_KEYS = [
  'description',
  'url',
  'endpoint',
  'hedera-account',
  'agent-id',
  'x402-url',
  'a2a',
  'mcp',
  'pay-asset',
  'pay-chain',
  'hcs-topic',
] as const;

/** Parent's resolver on Sepolia when ENS_RESOLVER is unset. */
export async function resolverForName(fullName: string): Promise<string | null> {
  try {
    const client = publicClient();
    const name = normalize(fullName);
    const resolver = await client.getEnsResolver({ name });
    return resolver ?? null;
  } catch {
    return null;
  }
}

export async function resolveEnsName(domain: string): Promise<string | null> {
  try {
    const client = publicClient();
    return await client.getEnsAddress({ name: normalize(domain) });
  } catch {
    return null;
  }
}

export async function formatDomainDetails(domain: string): Promise<string> {
  const name = normalize(domain);
  const client = publicClient();
  const [address, resolver] = await Promise.all([
    client.getEnsAddress({ name }).catch(() => null),
    client.getEnsResolver({ name }).catch(() => null),
  ]);
  const texts: Record<string, string> = {};
  for (const key of AGENT_TEXT_KEYS) {
    try {
      const v = await client.getEnsText({ name, key });
      if (v) texts[key] = v;
    } catch {
      /* skip */
    }
  }
  const lines = [
    `ENS Domain: ${name}`,
    `Network: Sepolia (chainId 11155111)`,
    `Parent config ENS_PARENT: ${desk.parent}`,
    `Address: ${address ?? 'None'}`,
    `Resolver: ${resolver ?? 'None'}`,
    `Explorer: ${ensSepoliaExplorerUrl(name)}`,
  ];
  if (Object.keys(texts).length) {
    lines.push('Text records:');
    for (const [k, v] of Object.entries(texts)) lines.push(`  ${k}: ${v}`);
  } else {
    lines.push('Text records: (none set on Sepolia)');
  }
  return lines.join('\n');
}