#!/usr/bin/env node
/**
 * Full testnet bootstrap when HEDERA_PAT is set (Portal faucet API).
 * 1) Fund operator EVM alias (creates hollow account if needed)
 * 2) Resolve account id on mirror
 * 3) Complete hollow account with operator key
 * 4) Create agent accounts + print .env
 *
 * Usage: node --env-file=.env scripts/hedera-fund-and-provision.mjs
 */
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { PrivateKey, Client, TransferTransaction, Hbar, AccountCreateTransaction } from '@hashgraph/sdk';

const PAT = process.env.HEDERA_PAT;
const operatorKeyHex = process.env.HEDERA_PRIVATE_KEY;
if (!PAT || !operatorKeyHex) {
  console.error('Need HEDERA_PAT (Portal personal access token) and HEDERA_PRIVATE_KEY in .env');
  process.exit(1);
}

const operatorKey = PrivateKey.fromStringECDSA(operatorKeyHex);
const evm = `0x${operatorKey.publicKey.toEvmAddress()}`;
const mirror = (process.env.HEDERA_MIRROR_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1').replace(/\/$/, '');

async function faucet(address, amount = 10) {
  const res = await fetch('https://portal.hedera.com/api/disbursement/cli', {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAT}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, amount, network: 'testnet' }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`faucet ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

async function accountIdForEvm() {
  const res = await fetch(`${mirror}/accounts/${evm}`);
  if (!res.ok) return null;
  const body = await res.json();
  return typeof body.account === 'string' ? body.account : body.accounts?.[0]?.account ?? null;
}

async function completeHollow(accountId) {
  const client = Client.forTestnet();
  client.setOperator(accountId, operatorKey);
  const tx = await new TransferTransaction()
    .addHbarTransfer(accountId, new Hbar(0))
    .execute(client);
  await tx.getReceipt(client);
  return tx.transactionId.toString();
}

async function createChild(operatorId, initialHbar = 5) {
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

console.log('Operator EVM', evm);
console.log('Funding operator via Portal API...');
const fund = await faucet(evm, 10);
console.log('Faucet tx', fund.transactionId);

let operatorId = process.env.HEDERA_ACCOUNT_ID || (await accountIdForEvm());
for (let i = 0; i < 15 && !operatorId; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  operatorId = await accountIdForEvm();
}
if (!operatorId) throw new Error('mirror did not show operator account yet');
console.log('Operator account', operatorId);

try {
  const done = await completeHollow(operatorId);
  console.log('Completed hollow account', done);
} catch (e) {
  console.warn('complete hollow (may already be complete):', e.message);
}

const accounts = {};
for (const [role, hbar] of [
  ['researcher', 5],
  ['cfo', 5],
  ['inference_vendor', 2],
  ['external_payer', 3],
]) {
  accounts[role] = await createChild(operatorId, hbar);
  console.log('Created', role, accounts[role].accountId);
}

const lines = {
  HEDERA_ACCOUNT_ID: operatorId,
  HEDERA_RESEARCHER_ACCOUNT: accounts.researcher.accountId,
  HEDERA_RESEARCHER_PRIVATE_KEY: accounts.researcher.privateKey,
  HEDERA_CFO_ACCOUNT: accounts.cfo.accountId,
  HEDERA_CFO_PRIVATE_KEY: accounts.cfo.privateKey,
  HEDERA_SCOUT_ACCOUNT: process.env.HEDERA_SCOUT_ACCOUNT || accounts.researcher.accountId,
  HEDERA_INFERENCE_VENDOR_ACCOUNT: accounts.inference_vendor.accountId,
  EXTERNAL_PAYER_ACCOUNT: accounts.external_payer.accountId,
  EXTERNAL_PAYER_PRIVATE_KEY: accounts.external_payer.privateKey,
  HEDERA_BUILDER_ACCOUNTS: operatorId,
  TRIBE_DESK_DRY: '0',
  INFERENCE_COST_TINYBAR: '100000',
  HEADLINE_AMOUNT: '1000000',
  BRIEF_AMOUNT: '2000000',
};

writeFileSync('data/hedera-agents.local.json', JSON.stringify({ operatorId, evm, accounts, fund }, null, 2));

const envPath = '.env';
let envText = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
for (const [k, v] of Object.entries(lines)) {
  const re = new RegExp(`^${k}=.*$`, 'm');
  const line = `${k}=${v}`;
  envText = re.test(envText) ? envText.replace(re, line) : `${envText.trimEnd()}\n${line}\n`;
}
writeFileSync(envPath, envText);
console.log('\nUpdated .env with agent accounts. Run: node --env-file=.env scripts/hedera-e2e-live.mjs');