import type { AgentRecord } from '../desk/fleet.js';

/** Canonical ENS text keys for Tribe agents (publish + read must stay in sync). */
export function agentTextRecordPairs(rec: AgentRecord): [string, string][] {
  const pairs: [string, string][] = [
    ['description', rec.description],
    ['url', rec.endpoint],
    ['endpoint', rec.endpoint],
    ['hedera-account', rec.hederaAccount],
    ['agent-id', rec.hcs14],
    ['registry', rec.hcs14],
    ['x402-url', rec.x402Url],
    ['a2a', rec.a2aUrl],
    ['mcp', rec.mcpUrl],
    ['pay-asset', rec.asset],
    ['pay-chain', rec.chain],
    ['hcs-topic', rec.hcsTopic],
    ['accounts', JSON.stringify(rec.accounts)],
    ['eac', JSON.stringify(rec.eac)],
  ];
  const seen = new Set<string>();
  const out: [string, string][] = [];
  for (const [k, v] of pairs) {
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push([k, v]);
  }
  return out;
}

export function parseAccountsJson(raw: string | null | undefined): AgentRecord['accounts'] | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const v = JSON.parse(raw) as AgentRecord['accounts'];
    return Array.isArray(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

export function parseEacJson(raw: string | null | undefined): AgentRecord['eac'] | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const v = JSON.parse(raw) as AgentRecord['eac'];
    if (v && Array.isArray(v.agentMayEdit) && Array.isArray(v.ownerKeeps)) return v;
    return undefined;
  } catch {
    return undefined;
  }
}