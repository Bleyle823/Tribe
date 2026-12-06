import { addEnsContracts } from '@ensdomains/ensjs';
import { createSubname } from '@ensdomains/ensjs/wallet/v2';
import { getNameRegistries, getOwner } from '@ensdomains/ensjs/public/v2';
import {
  createPublicClient,
  createWalletClient,
  http,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { normalize } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { desk } from '../desk/config.js';
import { resolverForName } from './lookup.js';

export const DESK_SUBNAME_LABELS = ['researcher', 'scout', 'cfo'] as const;

/** Parent's user registry on Sepolia (ENSv2). */
export async function parentRegistryAddress(parent = desk.parent): Promise<Address | null> {
  const chain = addEnsContracts(sepolia);
  const client = createPublicClient({ chain, transport: http(desk.sepoliaRpc) });
  const registries = await getNameRegistries(client, { name: normalize(parent) });
  const last = registries.filter((a) => a !== zeroAddress).at(-1);
  return last ?? null;
}

export async function subnameOnChainStatus(label: string, parent = desk.parent) {
  const full = `${label}.${parent}`;
  const chain = addEnsContracts(sepolia);
  const client = createPublicClient({ chain, transport: http(desk.sepoliaRpc) });
  const owner = await getOwner(client, { name: normalize(full) });
  const exists = owner !== zeroAddress;
  return { label, full, exists, owner };
}

export type CreateSubnamesResult = {
  created: string[];
  skipped: string[];
  failed: { label: string; error: string }[];
  parentOwner: Address;
  publisher: Address;
  registryAddress: Address | null;
};

/**
 * Register desk subnames under ENS_PARENT on Sepolia (ENSv2 `register` on the parent registry).
 * Requires SEPOLIA_PRIVATE_KEY to be a wallet with registrar permission on the parent (typically the name owner).
 */
export async function createDeskSubnames(
  labels: string[] = [...DESK_SUBNAME_LABELS],
): Promise<CreateSubnamesResult> {
  const key = process.env.SEPOLIA_PRIVATE_KEY?.trim();
  if (!key) throw new Error('SEPOLIA_PRIVATE_KEY is not set');
  const account = privateKeyToAccount((key.startsWith('0x') ? key : `0x${key}`) as Hex);
  const chain = addEnsContracts(sepolia);
  const transport = http(desk.sepoliaRpc);
  const publicClient = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });
  const parent = normalize(desk.parent);
  const parentOwner = await getOwner(publicClient, { name: parent });
  const registryAddress = await parentRegistryAddress(parent);
  if (!registryAddress) throw new Error(`Could not find ENSv2 registry for ${parent}`);
  const resolver =
    (process.env.ENS_RESOLVER?.trim() as Address | undefined) ||
    ((await resolverForName(parent)) as Address | null) ||
    zeroAddress;
  if (resolver === zeroAddress) throw new Error('No resolver for parent; set ENS_RESOLVER or fix parent on Sepolia');

  const result: CreateSubnamesResult = {
    created: [],
    skipped: [],
    failed: [],
    parentOwner,
    publisher: account.address,
    registryAddress,
  };

  for (const raw of labels) {
    const label = raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!label) continue;
    const status = await subnameOnChainStatus(label);
    if (status.exists) {
      result.skipped.push(status.full);
      continue;
    }
    try {
      const hash = await createSubname(wallet, {
        registryAddress,
        label,
        owner: account.address,
        subregistryAddress: zeroAddress,
        resolverAddress: resolver,
        roleBitmap: 0n,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      result.created.push(`${label}.${desk.parent}`);
    } catch (e) {
      result.failed.push({ label, error: (e as Error).message?.slice(0, 200) ?? 'register failed' });
    }
  }
  return result;
}