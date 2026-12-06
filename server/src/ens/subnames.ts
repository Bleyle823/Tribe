import { addEnsContracts } from '@ensdomains/ensjs';
import { setRecords } from '@ensdomains/ensjs/wallet/v2';
import { getOwner } from '@ensdomains/ensjs/public/v2';
import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { normalize } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { desk } from '../desk/config.js';
import { effectiveResolver, publicClient } from './sepolia.js';

export const DESK_SUBNAME_LABELS = ['researcher', 'scout', 'cfo'] as const;

export async function subnameOnChainStatus(label: string, parent = desk.parent) {
  const full = normalize(`${label}.${parent}`);
  const client = publicClient();
  const description = await client.getEnsText({ name: full, key: 'description' }).catch(() => null);
  const hedera = await client.getEnsText({ name: full, key: 'hedera-account' }).catch(() => null);
  return { label, full, exists: !!(description || hedera), hasDescription: !!description, hasHedera: !!hedera };
}

export type CreateSubnamesResult = {
  created: string[];
  skipped: string[];
  failed: { label: string; error: string }[];
  parentOwner: Address;
  publisher: Address;
  mode: 'ensv2-resolver-records';
};

/**
 * ENSv2: desk subnames as resolver data under ENS_PARENT (no UserRegistry `register`).
 * Requires SEPOLIA_PRIVATE_KEY for a wallet that may set text on the parent's Permissioned Resolver.
 */
export async function createDeskSubnames(
  labels: string[] = [...DESK_SUBNAME_LABELS],
): Promise<CreateSubnamesResult> {
  const key = process.env.SEPOLIA_PRIVATE_KEY?.trim();
  if (!key) throw new Error('SEPOLIA_PRIVATE_KEY is not set');
  const pk = (key.startsWith('0x') ? key : `0x${key}`) as Hex;
  const account = privateKeyToAccount(pk);
  const chain = addEnsContracts(sepolia);
  const transport = http(desk.sepoliaRpc);
  const pub = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });
  const parent = normalize(desk.parent);
  const parentOwner = await getOwner(pub, { name: parent });
  const resolver = await effectiveResolver();
  if (!resolver) throw new Error('No resolver for ENS_PARENT on Sepolia');

  const result: CreateSubnamesResult = {
    created: [],
    skipped: [],
    failed: [],
    parentOwner,
    publisher: account.address,
    mode: 'ensv2-resolver-records',
  };

  for (const raw of labels) {
    const label = raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!label) continue;
    const status = await subnameOnChainStatus(label);
    if (status.exists) {
      result.skipped.push(status.full);
      continue;
    }
    const full = status.full;
    try {
      const hash = await setRecords(wallet, {
        name: full,
        resolverAddress: resolver,
        texts: [{ key: 'description', value: `Tribe ${label}` }],
      });
      await pub.waitForTransactionReceipt({ hash });
      result.created.push(full);
    } catch (e) {
      result.failed.push({ label, error: (e as Error).message?.slice(0, 200) ?? 'setRecords failed' });
    }
  }
  return result;
}