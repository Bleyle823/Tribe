#!/usr/bin/env node
/**
 * Live E2E: external brief payment + desk decide (CFO→researcher, researcher→vendor).
 * Requires funded .env from scripts/hedera-fund-and-provision.mjs
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.env.SERVER_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');

async function waitServer(maxSec = 90) {
  const start = Date.now();
  while (Date.now() - start < maxSec * 1000) {
    try {
      const r = await fetch(`${base}/api/x402/economics`);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('API not up at ' + base);
}

function run(cmd, args, env = process.env) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { cwd: root, env, stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`${cmd} exit ${c}`))));
  });
}

const server = spawn('npm', ['run', 'start', '-w', 'server'], {
  cwd: root,
  env: { ...process.env, TRIBE_DESK_DRY: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', () => {});
server.stderr.on('data', () => {});

try {
  await waitServer();
  console.log('API ready at', base);

  console.log('\n--- External x402 brief ---');
  await run('node', ['--env-file=.env', 'scripts/hedera-external-x402-demo.mjs']);

  console.log('\n--- Desk decide (subcontract + inference) ---');
  await run('node', ['--import', 'tsx', '--env-file=.env', '-e', "import { decide } from './server/src/desk/decide.ts'; const row = await decide('agree'); console.log('decide', row.action, 'dry', row.dry);"]);

  const econ = await (await fetch(`${base}/api/x402/economics`)).json();
  console.log('\n--- Qualification ---');
  console.log(JSON.stringify(econ.qualification, null, 2));
  for (const r of (econ.rows ?? []).slice(0, 15)) {
    console.log([r.kind, r.agentRole, r.vendor, r.externalRevenue ? 'EXT' : '', r.hashscan || (r.dry ? 'dry' : '')].join(' '));
  }

  if (!econ.qualification?.hasExternalRevenue || !econ.qualification?.hasAgentSpend) {
    console.error('\nE2E incomplete (see qualification flags above).');
    process.exitCode = 1;
  } else {
    console.log('\nE2E OK — prize demo paths satisfied.');
  }
} finally {
  server.kill('SIGTERM');
}