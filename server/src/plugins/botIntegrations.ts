import { fullEnsName } from '../desk/botFleet.js';
import { getBotRow } from '../store.js';
import { catalog, connectedToolkits } from '../composio.js';
import { isCfoBot } from '../treasury/accounts.js';
import type { BotIntegration } from '../types.js';
import { listPlugins } from './registry.js';

/**
 * Integrations this bot can reach through Tribe tools (plugins, desk, treasury) plus the user's
 * connected Composio apps (shared across agents on the account).
 */
export async function integrationsForBot(userId: string, botId: string): Promise<BotIntegration[]> {
  const row = getBotRow(botId);
  if (!row || row.user_id !== userId) return [];
  const deskRole = (row.desk_role ?? '') as string;
  const out: BotIntegration[] = [];

  out.push({
    id: 'xai',
    name: 'xAI',
    kind: 'builtin',
    description: 'Grok search (X) and voice',
    logo: '/plugins/xai.svg',
  });

  if (deskRole) {
    out.push({
      id: 'hedera-desk',
      name: 'Hedera Desk',
      kind: 'desk',
      description: 'News trader desk on Hedera testnet',
      logo: '/plugins/hedera.svg',
    });
    out.push({
      id: 'ens',
      name: 'ENS',
      kind: 'desk',
      description: row.ens_subname ? fullEnsName(row.ens_subname) : 'Agent identity on Sepolia',
      logo: '/ens-mark-blue.svg',
    });
  }

  for (const p of listPlugins()) {
    if (!p.enabled) continue;
    const badge = p.id === 'uniswap' && !isCfoBot(botId) ? 'Quote' : undefined;
    const browse =
      p.id === 'polymarket' || p.id === 'uniswap'
        ? ' · APIs + browser on agent computer (open_defi_workbench)'
        : '';
    out.push({
      id: p.id,
      name: p.name,
      kind: 'plugin',
      description: `${p.description}${browse}`,
      logo: `/plugins/${p.id}.svg`,
      badge,
      track: p.track,
    });
  }

  if (isCfoBot(botId)) {
    out.push({
      id: 'treasury',
      name: 'Treasury',
      kind: 'desk',
      description: 'Hedera & EVM swaps',
      logo: '/plugins/treasury.svg',
    });
  }

  const connected = await connectedToolkits(userId).catch(() => new Set<string>());
  const items = connected.size ? await catalog() : [];
  const bySlug = new Map(items.map((t) => [t.slug, t]));
  for (const slug of connected) {
    const t = bySlug.get(slug);
    out.push({
      id: `app:${slug}`,
      name: t?.name ?? slug,
      kind: 'composio',
      description: t?.description,
      logo: t?.logo,
    });
  }
  if (!connected.size) {
    out.push({
      id: 'composio',
      name: 'Composio',
      kind: 'builtin',
      description: 'Connect Gmail, Slack, GitHub, and more',
      logo: '/plugins/composio.svg',
    });
  }

  return out;
}