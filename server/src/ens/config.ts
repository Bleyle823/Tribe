import { desk } from '../desk/config.js';
import { ENS_SEPOLIA_EXPLORER } from './explorer.js';
import { effectiveResolver } from './sepolia.js';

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
export async function ensChainStatus(): Promise<EnsChainStatus> {
  const configured = (process.env.ENS_RESOLVER ?? '').trim();
  const key = (process.env.SEPOLIA_PRIVATE_KEY ?? '').trim();
  const blockers: string[] = [];
  if (!desk.ensLive) blockers.push('Set ENS_LIVE=1 to read and write agent profiles on Sepolia.');
  if (!key) blockers.push('Set SEPOLIA_PRIVATE_KEY (Sepolia ETH for gas) to publish text records.');
  let resolverAddr = '';
  const configuredOk = /^0x[0-9a-fA-F]{40}$/.test(configured) && !/^0x0{40}$/i.test(configured);
  if (configuredOk) resolverAddr = configured;
  else {
    const inferred = await effectiveResolver();
    if (inferred) resolverAddr = inferred;
    else blockers.push('Set ENS_RESOLVER or register ENS_PARENT on Sepolia so a resolver can be discovered.');
  }
  if (!desk.parent.includes('.')) blockers.push('ENS_PARENT should be a full name (e.g. bleyleteam.eth).');
  const resolverOk = !!resolverAddr;
  return {
    network: 'sepolia',
    chainId: 11155111,
    parent: desk.parent,
    ensLive: desk.ensLive,
    sepoliaRpc: desk.sepoliaRpc,
    resolver: resolverAddr,
    canPublish: desk.ensLive && !!key && resolverOk,
    canResolveOnChain: desk.ensLive,
    blockers,
    explorerBase: `${ENS_SEPOLIA_EXPLORER}/`,
  };
}