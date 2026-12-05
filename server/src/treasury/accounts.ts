import { privateKeyToAccount } from 'viem/accounts';
import { db } from '../db.js';
import { botByDeskRole } from '../desk/botFleet.js';
import { desk } from '../desk/config.js';
import { treasury } from './config.js';

export type TreasuryAccounts = {
  hederaAccount: string;
  evmAddress: string;
  evmChainId: number;
  cfoBotId: string | null;
};

function botRow(botId: string) {
  return db.prepare('SELECT * FROM bots WHERE id=?').get(botId) as {
    hedera_account?: string;
    evm_address?: string;
    evm_chain_id?: number;
  } | undefined;
}

/** CFO bot treasury accounts for this user; EVM falls back to the env treasury key address. */
export function accountsForUser(userId: string): TreasuryAccounts {
  const cfo = botByDeskRole(userId, 'cfo');
  const row = cfo?.botId ? botRow(cfo.botId) : undefined;
  const hedera = (row?.hedera_account ?? cfo?.hederaAccount ?? desk.operatorId ?? '').trim();
  let evmAddress = (row?.evm_address ?? '').trim();
  if (!evmAddress && treasury.evmPrivateKey) {
    try {
      const key = treasury.evmPrivateKey.startsWith('0x') ? treasury.evmPrivateKey : `0x${treasury.evmPrivateKey}`;
      evmAddress = privateKeyToAccount(key as `0x${string}`).address;
    } catch {
      evmAddress = '';
    }
  }
  const chain = row?.evm_chain_id ? Number(row.evm_chain_id) : treasury.evmChainId;
  return {
    hederaAccount: hedera || '0.0.0',
    evmAddress,
    evmChainId: chain,
    cfoBotId: cfo?.botId ?? null,
  };
}

export function isCfoBot(botId: string): boolean {
  const row = db.prepare('SELECT desk_role FROM bots WHERE id=?').get(botId) as { desk_role?: string } | undefined;
  return row?.desk_role === 'cfo';
}