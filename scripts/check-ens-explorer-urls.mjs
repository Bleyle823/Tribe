#!/usr/bin/env node
/**
 * Fail CI/start if production bundles still point at the invalid host sepolia.app.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = 'sepolia.app/ens/name';
const dirs = [
  path.join(root, 'web/dist'),
  path.join(root, 'server/dist'),
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(js|css|html|mjs)$/.test(ent.name)) out.push(p);
  }
  return out;
}

const hits = [];
for (const dir of dirs) {
  for (const file of walk(dir)) {
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes(bad)) hits.push(path.relative(root, file));
  }
}

if (hits.length) {
  console.error(`Invalid ENS explorer URL (${bad}) found in built output:`);
  for (const f of hits) console.error(`  - ${f}`);
  console.error('Run npm run build and use https://sepolia.app.ens.domains/<name>');
  process.exit(1);
}

console.log('ENS explorer URLs OK in dist');