import { desk } from '../desk/config.js';

export type EnsChainStatus = {
  network: 'sepolia';
  chainId: 11155111;
  parent: string;
  ensLive: boolean;
  sepoliaRpc: string;
  resolver: string;
  canPublish: boolean;
  canResolveOnChain: boolean;
  blockers: string[];
  explorerBase: string;
};

/** What the UI needs to show ENS setup without exposing secrets. */
export function ensChainStatus(): EnsChainStatus {
  const resolver = (process.env.ENS_RESOLVER ?? '').trim();
  const key = (process.env.SEPOLIA_PRIVATE_KEY ?? '').trim();
  const blockers: string[] = [];
  if (!desk.ensLive) blockers.push('Set ENS_LIVE=1 to read and write agent profiles on Sepolia.');
  if (!key) blockers.push('Set SEPOLIA_PRIVATE_KEY (Sepolia ETH for gas) to publish text records.');
  const resolverOk = /^0x[0-9a-fA-F]{40}$/.test(resolver) && !/^0x0{40}$/i.test(resolver);
  if (!resolverOk) blockers.push('Set ENS_RESOLVER to your Permissioned Resolver contract on Sepolia.');
  if (!desk.parent.includes('.')) blockers.push('ENS_PARENT should be a full name (e.g. tribe.eth).');
  return {
    network: 'sepolia',
    chainId: 11155111,
    parent: desk.parent,
    ensLive: desk.ensLive,
    sepoliaRpc: desk.sepoliaRpc,
    resolver: resolverOk ? resolver : '',
    canPublish: desk.ensLive && !!key && resolverOk,
    canResolveOnChain: desk.ensLive,
    blockers,
    explorerBase: 'https://sepolia.app/ens/name/',
  };
}