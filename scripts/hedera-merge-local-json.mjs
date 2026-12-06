#!/usr/bin/env node
/** Merge data/hedera-agents.local.json (from local fund script) into .env */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const path = 'data/hedera-agents.local.json';
if (!existsSync(path)) {
  console.error('Missing', path, '— run hedera-fund-and-provision.mjs on your laptop first, then copy the file here.');
  process.exit(1);
}
const data = JSON.parse(readFileSync(path, 'utf8'));
const a = data.accounts ?? {};
const lines = {
  HEDERA_ACCOUNT_ID: data.operatorId,
  HEDERA_RESEARCHER_ACCOUNT: a.researcher?.accountId,
  HEDERA_RESEARCHER_PRIVATE_KEY: a.researcher?.privateKey,
  HEDERA_CFO_ACCOUNT: a.cfo?.accountId,
  HEDERA_CFO_PRIVATE_KEY: a.cfo?.privateKey,
  HEDERA_INFERENCE_VENDOR_ACCOUNT: a.inference_vendor?.accountId,
  EXTERNAL_PAYER_ACCOUNT: a.external_payer?.accountId,
  EXTERNAL_PAYER_PRIVATE_KEY: a.external_payer?.privateKey,
  HEDERA_BUILDER_ACCOUNTS: data.operatorId,
  TRIBE_DESK_DRY: '0',
  INFERENCE_COST_TINYBAR: '100000',
};
let env = readFileSync('.env', 'utf8');
for (const [k, v] of Object.entries(lines)) {
  if (!v) continue;
  const re = new RegExp(`^${k}=.*$`, 'm');
  const line = `${k}=${v}`;
  env = re.test(env) ? env.replace(re, line) : `${env.trimEnd()}\n${line}\n`;
}
writeFileSync('.env', env);
console.log('Merged', path, 'into .env');