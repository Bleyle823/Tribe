/**
 * Smoke-test OpenRouter solar-mini through a managed Hermes gateway (no Tribe UI).
 * Requires OPENROUTER_API_KEY + HERMES_DEFAULT_* in .env and a running gateway on ENGINE_PORT_BASE.
 */
import fs from 'node:fs';
import path from 'node:path';

const provider = process.env.HERMES_DEFAULT_PROVIDER ?? 'openrouter';
const model = process.env.HERMES_DEFAULT_MODEL ?? 'upstage/solar-mini-4-5';
const enginesDir = process.env.ENGINES_DIR ?? path.join(process.cwd(), 'data/engines');
const botId = process.argv[2] ?? fs.readdirSync(enginesDir).find((d) => d.startsWith('bot_'));
if (!botId) throw new Error('No engine home under data/engines');

const envText = fs.readFileSync(path.join(enginesDir, botId, '.env'), 'utf8');
const key = /^\s*API_SERVER_KEY=(.*)$/m.exec(envText)?.[1]?.trim();
const port = /^\s*API_SERVER_PORT=(.*)$/m.exec(envText)?.[1]?.trim() ?? '8650';
if (!key) throw new Error(`No API_SERVER_KEY in ${botId}/.env`);

const health = await fetch(`http://127.0.0.1:${port}/health`);
if (!health.ok) throw new Error(`Gateway not up on ${port}: ${health.status}`);

const res = await fetch(`http://127.0.0.1:${port}/v1/responses`, {
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
  body: JSON.stringify({
    model,
    provider,
    input: 'Reply with exactly: solar-ok',
    stream: false,
    store: false,
  }),
});
if (!res.ok) throw new Error(await res.text());

const body = await res.json();
const msg = Array.isArray(body?.output) ? body.output.find((o) => o?.type === 'message') : null;
const text = msg?.content?.[0]?.text ?? '';
if (!String(text).includes('solar-ok')) throw new Error(`Unexpected reply: ${text}`);
console.log(`openrouter chat ok bot=${botId} model=${model} reply=${text.trim()}`);