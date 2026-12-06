import { desk, type Role } from './config.js';
import { accountFor } from './identity.js';

export type AgentWallet = { accountId: string; privateKey: string | null };

/** Repo keys are ECDSA hex from Portal / generateECDSA. */
export async function parsePrivateKey(hex: string) {
  const sdk = await import('@hashgraph/sdk');
  return sdk.PrivateKey.fromStringECDSA(hex.replace(/^0x/i, ''));
}

/** Hedera account + signing key for a desk role (agent operates its own balance). */
export function walletFor(role: Role): AgentWallet {
  const accountId = accountFor(role);
  const fromEnv = process.env[`HEDERA_${role.toUpperCase()}_PRIVATE_KEY`];
  if (fromEnv) return { accountId, privateKey: fromEnv };
  if (desk.operatorId && desk.operatorKey && accountId === desk.operatorId) {
    return { accountId, privateKey: desk.operatorKey };
  }
  return { accountId, privateKey: null };
}

/** Accounts controlled by the human builder (payments from these do not count as external revenue). */
export function builderAccounts(): Set<string> {
  const out = new Set<string>();
  for (const id of [desk.operatorId, process.env.HEDERA_OWNER_ACCOUNT, process.env.HEDERA_BUILDER_ACCOUNT]) {
    if (id) out.add(id);
  }
  for (const part of (process.env.HEDERA_BUILDER_ACCOUNTS ?? '').split(',')) {
    const t = part.trim();
    if (t) out.add(t);
  }
  return out;
}

export function isExternalCounterparty(accountId: string) {
  if (!accountId) return false;
  return !builderAccounts().has(accountId);
}

export function hashscanTx(txId: string, mainnet = false) {
  const net = mainnet ? 'mainnet' : 'testnet';
  return `https://hashscan.io/${net}/transaction/${txId}`;
}

export function hashscanAccount(accountId: string, mainnet = false) {
  const net = mainnet ? 'mainnet' : 'testnet';
  return `https://hashscan.io/${net}/account/${accountId}`;
}