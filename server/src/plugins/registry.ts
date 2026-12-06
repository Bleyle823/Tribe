import type { PluginManifest, PluginToolDef } from './types.js';
import { listMarkets, marketById, marketHistory, marketPrices } from './providers/polymarket-api.js';
import { quoteUniswapSwap, swapViaUniswap, uniswapPluginEnabled } from './providers/uniswap-trading.js';
import { agentGenerateSpeech, runwayPluginEnabled } from './providers/runway-speech.js';

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

const polymarketManifest: PluginManifest = {
  id: 'polymarket',
  name: 'Polymarket',
  version: '1.0.0',
  description: 'Prediction market data (polymarket-mcp parity on Gamma/CLOB APIs).',
  enableEnv: 'TRIBE_PLUGIN_POLYMARKET',
  track: 'hedera',
  tools: [
    {
      name: 'polymarket_list_markets',
      description: 'List Polymarket markets (open or resolved). Use before trading thesis or desk research.',
      parameters: obj({
        status: { type: 'string', enum: ['open', 'resolved'] },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
        offset: { type: 'integer', minimum: 0 },
      }),
      activity: 'searching_web',
      label: 'Listing Polymarket markets',
      impl: async (a) => ({
        output: JSON.stringify(
          await listMarkets({
            status: a.status === 'resolved' ? 'resolved' : 'open',
            limit: Number(a.limit ?? 10),
            offset: Number(a.offset ?? 0),
          }),
        ),
        summary: 'Polymarket markets',
      }),
    },
    {
      name: 'polymarket_market_info',
      description: 'Detailed market metadata for a condition id or slug.',
      parameters: obj({ market_id: { type: 'string' } }, ['market_id']),
      activity: 'working',
      label: 'Polymarket market info',
      impl: async (a) => ({ output: JSON.stringify(await marketById(String(a.market_id))), summary: 'Market info' }),
    },
    {
      name: 'polymarket_market_prices',
      description: 'Current outcome prices and implied probabilities.',
      parameters: obj({ market_id: { type: 'string' } }, ['market_id']),
      activity: 'working',
      label: 'Polymarket prices',
      impl: async (a) => ({ output: JSON.stringify(await marketPrices(String(a.market_id))), summary: 'Market prices' }),
    },
    {
      name: 'polymarket_market_history',
      description: 'Historical prices for a market (1d, 7d, 30d, all).',
      parameters: obj({
        market_id: { type: 'string' },
        timeframe: { type: 'string', enum: ['1d', '7d', '30d', 'all'] },
      }, ['market_id']),
      activity: 'working',
      label: 'Polymarket history',
      impl: async (a) => ({
        output: JSON.stringify(
          await marketHistory(String(a.market_id), String(a.timeframe ?? '7d')),
        ),
        summary: 'Market history',
      }),
    },
  ],
};

const uniswapManifest: PluginManifest = {
  id: 'uniswap',
  name: 'Uniswap Trading API',
  version: '1.0.0',
  description: 'Quotes and swaps via Uniswap Trading API (uniswap-ai swap-integration pattern).',
  enableEnv: 'TRIBE_PLUGIN_UNISWAP',
  track: 'uniswap',
  tools: [
    {
      name: 'uniswap_quote_swap',
      description: 'Quote an exact-input swap on the configured EVM chain via Uniswap Trading API. Read-only.',
      parameters: obj({
        tokenIn: { type: 'string' },
        tokenOut: { type: 'string' },
        amountIn: { type: 'string', description: 'Integer base units.' },
      }, ['tokenIn', 'tokenOut', 'amountIn']),
      activity: 'working',
      label: 'Uniswap quote',
      impl: async (a, ctx) => {
        const { accountsForUser } = await import('../treasury/accounts.js');
        const accts = accountsForUser(ctx.userId);
        const q = await quoteUniswapSwap(
          { tokenIn: String(a.tokenIn), tokenOut: String(a.tokenOut), amountIn: String(a.amountIn) },
          accts.evmAddress,
        );
        return { output: JSON.stringify(q), summary: 'Uniswap quote' };
      },
    },
    {
      name: 'swap_via_uniswap',
      description: 'Execute a swap through Uniswap Trading API on the treasury EVM chain. CFO desk bot only; respects TREASURY_EVM caps.',
      parameters: obj({
        tokenIn: { type: 'string' },
        tokenOut: { type: 'string' },
        amountIn: { type: 'string' },
        slippageBps: { type: 'integer' },
        reason: { type: 'string' },
      }, ['tokenIn', 'tokenOut', 'amountIn', 'slippageBps', 'reason']),
      activity: 'on_its_computer',
      label: 'Uniswap swap',
      impl: async (a, ctx) => {
        const { isCfoBot } = await import('../treasury/accounts.js');
        if (!isCfoBot(ctx.botId)) return { output: 'Only the CFO desk bot can swap via Uniswap.' };
        const { accountsForUser } = await import('../treasury/accounts.js');
        const { SpendRefused } = await import('../treasury/execute.js');
        try {
          const out = await swapViaUniswap(
            {
              userId: ctx.userId,
              botId: ctx.botId,
              tokenIn: String(a.tokenIn),
              tokenOut: String(a.tokenOut),
              amountIn: String(a.amountIn),
              slippageBps: Number(a.slippageBps ?? 50),
              reason: String(a.reason ?? 'uniswap swap'),
            },
            accountsForUser(ctx.userId).evmAddress,
          );
          return {
            output: JSON.stringify(out),
            summary: out.entry.dry ? 'Uniswap swap quoted (dry)' : 'Uniswap swap submitted',
          };
        } catch (e) {
          if (e instanceof SpendRefused) return { output: e.message };
          throw e;
        }
      },
    },
  ],
};

const runwayManifest: PluginManifest = {
  id: 'runway',
  name: 'Runway speech',
  version: '1.0.0',
  description: 'Text-to-speech via Runway Dev API (eleven_v4). Complements Runway Dev MCP on Hermes gateways.',
  enableEnv: 'TRIBE_PLUGIN_RUNWAY',
  track: 'runway',
  tools: [
    {
      name: 'runway_generate_speech',
      description: 'Synthesize spoken audio from text using Runway text_to_speech (preset voices). Returns base64 MP3 when small enough.',
      parameters: obj({
        text: { type: 'string' },
        voice: { type: 'string', description: 'Runway preset name, e.g. Maya or luna-mapped preset.' },
        speed: { type: 'number' },
        language: { type: 'string', description: 'ISO language code or auto.' },
      }, ['text']),
      activity: 'working',
      label: 'Runway speech',
      impl: async (a) => {
        const r = await agentGenerateSpeech({
          text: String(a.text),
          voice: a.voice ? String(a.voice) : undefined,
          speed: a.speed != null ? Number(a.speed) : undefined,
          language: a.language ? String(a.language) : undefined,
        });
        return { output: JSON.stringify(r), summary: `Runway speech (${r.bytes} bytes)` };
      },
    },
  ],
};

const MANIFESTS: PluginManifest[] = [polymarketManifest, uniswapManifest, runwayManifest];

function envEnabled(m: PluginManifest): boolean {
  if (m.id === 'polymarket') {
    return process.env.TRIBE_PLUGIN_POLYMARKET !== '0';
  }
  if (m.id === 'uniswap') {
    if (process.env.TRIBE_PLUGIN_UNISWAP === '0') return false;
    return uniswapPluginEnabled() || process.env.TRIBE_PLUGIN_UNISWAP === '1';
  }
  if (m.id === 'runway') {
    if (process.env.TRIBE_PLUGIN_RUNWAY === '0') return false;
    return runwayPluginEnabled() || process.env.TRIBE_PLUGIN_RUNWAY === '1';
  }
  const key = m.enableEnv;
  if (!key) return true;
  const v = process.env[key];
  if (v === '0' || v === 'false') return false;
  return v === '1' || v === undefined || v === '';
}

export function listPlugins() {
  return MANIFESTS.map((m) => ({
    id: m.id,
    name: m.name,
    version: m.version,
    description: m.description,
    track: m.track,
    enabled: envEnabled(m),
    tools: m.tools.map((t) => t.name),
  }));
}

export function getPluginTools(): PluginToolDef[] {
  const out: PluginToolDef[] = [];
  for (const m of MANIFESTS) {
    if (!envEnabled(m)) continue;
    out.push(...m.tools);
  }
  return out;
}