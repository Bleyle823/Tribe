import { desk } from '../desk/config.js';
import { treasury } from '../treasury/config.js';

export type WorkbenchLink = { label: string; url: string; note?: string };

/** Polymarket + Uniswap web apps for browser work on the agent's own screen (plugins handle APIs). */
export function defiWorkbenchLinks(): WorkbenchLink[] {
  const links: WorkbenchLink[] = [];
  const poly =
    process.env.POLYMARKET_MARKET_URL?.trim()
    || (desk.conditionId ? `https://polymarket.com?conditionId=${encodeURIComponent(desk.conditionId)}` : 'https://polymarket.com');
  links.push({
    label: 'Polymarket',
    url: poly,
    note: 'Charts, event pages, and UI details beyond polymarket_* API tools.',
  });

  const chain = treasury.evmChainId;
  const chainParam = chain === 84_532 ? 'base' : chain === 11_155_111 ? 'sepolia' : chain === 1 ? 'mainnet' : '';
  const uni = chainParam
    ? `https://app.uniswap.org/swap?chain=${chainParam}`
    : 'https://app.uniswap.org/swap';
  links.push({
    label: 'Uniswap',
    url: uni,
    note: 'Wallet UI, token picker, and live routing; pair with uniswap_quote_swap / swap_via_uniswap.',
  });
  return links;
}