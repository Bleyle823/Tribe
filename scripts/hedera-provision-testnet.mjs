#!/usr/bin/env node
/**
 * Provision Hedera testnet agent wallets from a funded operator (HEDERA_ACCOUNT_ID + HEDERA_PRIVATE_KEY).
 * Creates researcher, CFO, inference vendor, and external demo payer accounts; prints .env lines.
 */
import { writeFileSync } from 'node:fs';
import {
  AccountCreateTransaction,
  Client,
  Hbar,
  PrivateKey,
  TransferTransaction,
} from '@hashgraph/sdk';

const operatorId = process.env.HEDERA_ACCOUNT_ID;
const operatorKey = process.env.HEDERA_PRIVATE_KEY;
if (!operatorId || !operatorKey) {
  console.error('Set HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY (fund operator EVM on portal faucet first).');
  process.exit(1);
}

const client = Client.forTestnet();
client.setOperator(operatorId, operatorKey);

async function createAccount(initialHbar = 2) {
  const key = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key)
    .setInitialBalance(new Hbar(initialHbar))
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const id = receipt.accountId?.toString();
  if (!id) throw new Error('no account id');
  return { accountId: id, privateKey: key.toStringRaw(), evm: `0x${key.publicKey.toEvmAddress()}` };
}

const roles = ['researcher', 'cfo', 'inference_vendor', 'external_payer'];
const out = { operatorId, createdAt: new Date().toISOString(), accounts: {} };
for (const role of roles) {
  const hbar = role === 'external_payer' ? 3 : 5;
  console.log('Creating', role, '...');
  out.accounts[role] = await createAccount(hbar);
  console.log(role, out.accounts[role].accountId, out.accounts[role].evm);
}

const path = new URL('../data/hedera-agents.local.json', import.meta.url);
writeFileSync(path, JSON.stringify(out, null, 2));
console.log('\nWrote', path.pathname);

console.log('\n# Add to .env:');
console.log(`HEDERA_RESEARCHER_ACCOUNT=${out.accounts.researcher.accountId}`);
console.log(`HEDERA_RESEARCHER_PRIVATE_KEY=${out.accounts.researcher.privateKey}`);
console.log(`HEDERA_CFO_ACCOUNT=${out.accounts.cfo.accountId}`);
console.log(`HEDERA_CFO_PRIVATE_KEY=${out.accounts.cfo.privateKey}`);
console.log(`HEDERA_INFERENCE_VENDOR_ACCOUNT=${out.accounts.inference_vendor.accountId}`);
console.log(`EXTERNAL_PAYER_ACCOUNT=${out.accounts.external_payer.accountId}`);
console.log(`EXTERNAL_PAYER_PRIVATE_KEY=${out.accounts.external_payer.privateKey}`);
console.log(`HEDERA_BUILDER_ACCOUNTS=${operatorId}`);
console.log('TRIBE_DESK_DRY=0');
console.log('INFERENCE_COST_TINYBAR=100000');