#!/usr/bin/env node
/**
 * Merge KEY=value pairs from JSON into .env without printing secrets.
 * Used after Composio GITHUB_LIST_REPOSITORY_VARIABLES (or similar).
 *
 * Usage:
 *   node scripts/merge-env-from-json.mjs --dotenv=.env < vars.json
 *
 * vars.json shape: { "variables": [{ "name": "XAI_API_KEY", "value": "..." }, ...] }
 * or flat: { "XAI_API_KEY": "...", "COMPOSIO_API_KEY": "..." }
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envArg = process.argv.find((a) => a.startsWith('--dotenv='));
const envPath = resolve(process.cwd(), envArg?.slice('--dotenv='.length) ?? '.env');

const raw = readFileSync(0, 'utf8');
let payload;
try {
  payload = JSON.parse(raw);
} catch {
  console.error('stdin must be JSON');
  process.exit(1);
}

const pairs = {};
if (Array.isArray(payload.variables)) {
  for (const v of payload.variables) {
    if (v?.name && v.value != null && String(v.value).trim() !== '') pairs[v.name] = String(v.value);
  }
} else {
  for (const [k, v] of Object.entries(payload)) {
    if (v != null && String(v).trim() !== '') pairs[k] = String(v);
  }
}

const allow = new Set(
  (process.env.TRIBE_ENV_MERGE_ALLOWLIST ??
    'XAI_API_KEY,COMPOSIO_API_KEY,UNISWAP_API_KEY,UNISWAP_TRADING_API_KEY,ONEINCH_API_KEY,POLYMARKET_KEY,POLYMARKET_FUNDER,SEPOLIA_PRIVATE_KEY,HEDERA_ACCOUNT_ID,HEDERA_PRIVATE_KEY,HERMES_KEY'
  ).split(',').map((s) => s.trim()).filter(Boolean),
);

const merged = Object.keys(pairs).filter((k) => allow.has(k));
if (merged.length === 0) {
  console.log('No allowed keys with values to merge (set TRIBE_ENV_MERGE_ALLOWLIST to widen).');
  process.exit(0);
}

let lines = [];
try {
  lines = readFileSync(envPath, 'utf8').split('\n');
} catch (e) {
  if (e?.code !== 'ENOENT') throw e;
  lines = [];
}

const index = new Map();
for (let i = 0; i < lines.length; i++) {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(lines[i]);
  if (m) index.set(m[1], i);
}

for (const key of merged) {
  const line = `${key}=${pairs[key]}`;
  if (index.has(key)) lines[index.get(key)] = line;
  else lines.push(line);
}

writeFileSync(envPath, lines.join('\n').replace(/\n*$/, '\n'));
console.log(`Updated .env keys: ${merged.join(', ')}`);