import { db } from '../db.js';
import { createBot } from '../createBot.js';
import { compatEnv, env } from '../env.js';
import { ROLES, type Role } from './config.js';
import { accountFor } from './identity.js';
import { botByDeskRole, ensureEnsSubnamesForUser } from './botFleet.js';

const BLURB: Record<Role, string> = {
  researcher: 'Buys a headline and says which side it supports.',
  scout: 'Reads Polymarket’s top traders on the pinned market.',
  cfo: 'Stakes on Hedera only when the brief and the traders agree.',
};

const PROVISIONAL: Record<Role, string> = {
  researcher: '0.0.8000001',
  scout: '0.0.8000002',
  cfo: '0.0.8000003',
};

const META: Record<Role, { name: string; label: string; avatarShape: string; avatarColor: string; ensSubname: string; instructions: string }> = {
  researcher: {
    name: 'Researcher',
    label: 'Desk · Research',
    avatarShape: 'teardrop',
    avatarColor: 'yellow',
    ensSubname: 'researcher',
    instructions:
      'You are the desk researcher. Use run_news_trader_brief, x_search, and desk tools for headlines and thesis. Use polymarket_* plugins for prices when helpful. When you need the full event UI or charts, call open_defi_workbench and use browser/computer tools on your own screen. Stay concise; scout and CFO depend on your brief.',
  },
  scout: {
    name: 'Scout',
    label: 'Desk · Scout',
    avatarShape: 'leaf',
    avatarColor: 'cyan',
    ensSubname: 'scout',
    instructions:
      'You are the desk scout. Use polymarket_* plugin tools and get_prediction_context for leaderboard and prices. Open open_defi_workbench and browse Polymarket on your computer for trader/event details the API does not return. Summarize smart money; do not trade unless asked.',
  },
  cfo: {
    name: 'CFO',
    label: 'Desk · Treasury',
    avatarShape: 'gem',
    avatarColor: 'violet',
    ensSubname: 'cfo',
    instructions:
      'You are the desk CFO. Run desk decisions and capped swaps (Hedera, swap_via_uniswap / uniswap_quote_swap). Use plugins for quotes and execution; use open_defi_workbench + browser tools to verify Uniswap UI, wallets, or explorers when needed. Stake only when brief and scout align; respect caps.',
  },
};

export function seedDeskAgentsEnabled(): boolean {
  if (compatEnv('SEED_DESK_AGENTS') === '0') return false;
  if (process.env.TRIBE_SEED_DESK_AGENTS === '0') return false;
  return true;
}

/** Ensure researcher, scout, and CFO bots exist for this user (idempotent). */
export function ensureDeskAgentsForUser(userId: string): void {
  if (!seedDeskAgentsEnabled()) return;
  for (const role of ROLES) {
    if (botByDeskRole(userId, role)) continue;
    const m = META[role];
    const hederaAccount = accountFor(role) || PROVISIONAL[role];
    try {
      createBot(userId, {
        name: m.name,
        label: m.label,
        description: BLURB[role],
        instructions: m.instructions,
        avatarShape: m.avatarShape,
        avatarColor: m.avatarColor,
        // Shared dev DBs may already have researcher/scout/cfo ENS names from another account.
        ensSubname: env.localOnly && !process.env.ENS_PARENT?.trim() ? '' : m.ensSubname,
        hederaAccount,
        deskRole: role,
        mode: 'teammate',
      });
    } catch (e: any) {
      console.warn(`[desk] could not seed ${role} for ${userId}: ${e?.message ?? e}`);
      break;
    }
  }
  ensureEnsSubnamesForUser(userId);
}

/** Backfill default desk agents for every account (safe on restart). */
export function ensureDeskAgentsForAllUsers(): void {
  if (!seedDeskAgentsEnabled()) return;
  const ids = (db.prepare('SELECT id FROM users').all() as { id: string }[]).map((r) => r.id);
  for (const id of ids) ensureDeskAgentsForUser(id);
}