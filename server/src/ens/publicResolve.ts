import { resolveName, type Resolved } from '../desk/fleet.js';
import { ensSepoliaExplorerUrl } from './explorer.js';

/** Judge-friendly agent profile (no session secrets). */
export function publicAgentProfile(rec: Resolved) {
  return {
    name: rec.name,
    source: rec.source,
    onSepolia: rec.onSepolia,
    description: rec.description,
    hederaAccount: rec.hederaAccount,
    hcs14: rec.hcs14,
    registryId: rec.hcs14,
    mcpUrl: rec.mcpUrl,
    a2aUrl: rec.a2aUrl,
    x402Url: rec.x402Url,
    endpoint: rec.endpoint,
    payAsset: rec.asset,
    payChain: rec.chain,
    accounts: rec.accounts,
    eac: rec.eac,
    consentOk: rec.consentOk,
    explorerUrl: ensSepoliaExplorerUrl(rec.name),
  };
}