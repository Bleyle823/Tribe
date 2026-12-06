#!/usr/bin/env node
/**
 * After you fund operator EVM on the Portal faucet:
 *   0x732e7f6c7eeb262e9862fb27d5ee78ee9c93d029
 *
 * Polls mirror → completes hollow account → creates agent wallets → updates .env
 *
 * Usage: node --env-file=.env scripts/hedera-after-manual-fund.mjs
 *        node --env-file=.env scripts/hedera-after-manual-fund.mjs --wait  # poll up to 10 min
 */
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import {
  PrivateKey,
  Client,
  TransferTransaction,
  Hbar,
  AccountCreateTransaction,
} from '@hashgraph/sdk';

const wait = process.argv.includes('--wait');
const operatorKeyHex = process.env.HEDERA_PRIVATE_KEY;
if (!operatorKeyHex) {
  console.error('Set HEDERA_PRIVATE_KEY in .env');
  process.exit(1);
}
const operatorKey = PrivateKey.fromStringECDSA(operatorKeyHex.replace(/^0x/i, ''));
const evm = `0x${operatorKey.publicKey.toEvmAddress()}`;
const mirror = (process.env.HEDERA_MIRROR_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1').replace(/\/$/, '');

async function accountId() {
  const res = await fetch(`${mirror}/accounts/${evm}`);
  if (!res.ok) return null;
  const body = await res.json();
  return typeof body.account === 'string' ? body.account : null;
}

async function waitForAccount() {
  let id = process.env.HEDERA_ACCOUNT_ID || (await accountId());
  if (id) return id;
  if (!wait) {
    console.error(`No account on mirror yet for ${evm}. Fund on https://portal.hedera.com/faucet then re-run with --wait`);
    process.exit(1);
  }
  console.log('Waiting for faucet (up to 10 min)...', evm);
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    id = await accountId();
    if (id) {
      console.log('Found', id);
      return id;
    }
  }
  throw new Error('timeout waiting for mirror');
}

async function completeHollow(operatorId) {
  const client = Client.forTestnet();
  client.setOperator(operatorId, operatorKey);
  const tx = await new TransferTransaction().addHbarTransfer(operatorId, new Hbar(0)).execute(client);
  await tx.getReceipt(client);
  console.log('Hollow account completed (or already active)');
}

async function createChild(operatorId, initialHbar) {
  const key = PrivateKey.generateECDSA();
  const client = Client.forTestnet();
  client.setOperator(operatorId, operatorKey);
  const tx = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key)
    .setInitialBalance(new Hbar(initialHbar))
    .execute(client);
  const id = (await tx.getReceipt(client)).accountId?.toString();
  if (!id) throw new Error('child create failed');
  return { accountId: id, privateKey: key.toStringRaw(), evm: `0x${key.publicKey.toEvmAddress()}` };
}

console.log('Operator EVM to fund:', evm);
const operatorId = await waitForAccount();

try {
  await completeHollow(operatorId);
} catch (e) {
  console.warn('complete:', (e).message);
}

const accounts = {};
for (const [role, hbar] of [
  ['researcher', 5],
  ['cfo', 5],
  ['inference_vendor', 2],
  ['external_payer', 3],
]) {
  console.log('Creating', role, '...');
  accounts[role] = await createChild(operatorId, hbar);
  console.log(' ', accounts[role].accountId, accounts[role].evm);
  writeFileSync('data/hedera-agents.local.json', JSON.stringify({ operatorId, evm, accounts, at: new Date().toISOString() }, null, 2));
}

const payload = { operatorId, evm, accounts, at: new Date().toISOString() };
writeFileSync('data/hedera-agents.local.json', JSON.stringify(payload, null, 2));

const lines = {
  HEDERA_ACCOUNT_ID: operatorId,
  HEDERA_RESEARCHER_ACCOUNT: accounts.researcher.accountId,
  HEDERA_RESEARCHER_PRIVATE_KEY: accounts.researcher.privateKey,
  HEDERA_CFO_ACCOUNT: accounts.cfo.accountId,
  HEDERA_CFO_PRIVATE_KEY: accounts.cfo.privateKey,
  HEDERA_INFERENCE_VENDOR_ACCOUNT: accounts.inference_vendor.accountId,
  EXTERNAL_PAYER_ACCOUNT: accounts.external_payer.accountId,
  EXTERNAL_PAYER_PRIVATE_KEY: accounts.external_payer.privateKey,
  HEDERA_BUILDER_ACCOUNTS: operatorId,
  TRIBE_DESK_DRY: '0',
  INFERENCE_COST_TINYBAR: '100000',
};

let env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
for (const [k, v] of Object.entries(lines)) {
  const re = new RegExp(`^${k}=.*$`, 'm');
  const line = `${k}=${v}`;
  env = re.test(env) ? env.replace(re, line) : `${env.trimEnd()}\n${line}\n`;
}
writeFileSync('.env', env);
console.log('\nDone. Operator needs ~15+ HBAR left for rails + x402. Next:');
console.log('  node --env-file=.env scripts/hedera-e2e-live.mjs');