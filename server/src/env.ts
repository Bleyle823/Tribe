import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

/** A secret from NAME, or from the file named by NAME_FILE (so keys need not sit in .env). */
function secret(name: string): string {
  const direct = process.env[name];
  if (direct) return direct;
  const file = process.env[`${name}_FILE`];
  if (file) return fs.readFileSync(file, 'utf8').trim();
  throw new Error(`Missing env ${name} (or ${name}_FILE)`);
}

/**
 * SESSION_SECRET signs sessions, the agents' /mcp tokens and the owner sign-in key, so a guessable
 * one (the placeholder from .env.example, or anything short) would let anyone in.
 */
function sessionSecret(): string {
  const v = req('SESSION_SECRET');
  if (/^change-me/i.test(v) || v.length < 16) {
    throw new Error('SESSION_SECRET is the example placeholder or too short. Set it to a long random value, e.g. `openssl rand -hex 32`.');
  }
  return v;
}

/** True for http(s)://localhost, 127.x.x.x and [::1] URLs. */
export function isLoopbackUrl(u: string): boolean {
  try {
    const h = new URL(u).hostname.replace(/^\[|\]$/g, '');
    return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\.\d+\.\d+\.\d+$/.test(h);
  } catch {
    return false;
  }
}

/** TRIBE_<name>, or BOTHQ_/GROKBOT_<name> from earlier project names. */
export function compatEnv(name: string): string | undefined {
  return process.env[`TRIBE_${name}`] ?? process.env[`BOTHQ_${name}`] ?? process.env[`GROKBOT_${name}`];
}

/** Default database file. Older installs may still use data/bothq.db or data/grokbot.db. */
function defaultDbPath(): string {
  const current = new URL('../../data/tribe.db', import.meta.url).pathname;
  const bothq = new URL('../../data/bothq.db', import.meta.url).pathname;
  const legacy = new URL('../../data/grokbot.db', import.meta.url).pathname;
  if (fs.existsSync(current)) return current;
  if (fs.existsSync(bothq)) return bothq;
  if (fs.existsSync(legacy)) return legacy;
  return current;
}

const hermesHome = process.env.HERMES_HOME_PRIMARY ?? path.join(os.homedir(), '.hermes');

function normalizePublicUrl(raw: string): string {
  const v = raw.trim().replace(/\/+$/, '');
  if (!v) return v;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/** Cursor / Grok Live Apps and similar hosts inject CURSOR_APP_ID; public URL may arrive after publish. */
function resolveDeployedUrls(): { appUrl: string; serverUrl: string } {
  const port = Number(process.env.PORT ?? 8787);
  const candidates = [
    process.env.CURSOR_APP_URL,
    process.env.APP_URL,
    process.env.SERVER_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.FLY_APP_NAME ? `https://${process.env.FLY_APP_NAME}.fly.dev` : '',
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  ].map((s) => (s ?? '').trim()).filter(Boolean);
  for (const c of candidates) {
    const url = normalizePublicUrl(c);
    if (url && !isLoopbackUrl(url)) return { appUrl: url, serverUrl: url };
  }
  const app = (process.env.APP_URL ?? 'http://localhost:5173').trim();
  const server = (process.env.SERVER_URL ?? `http://localhost:${port}`).trim();
  return { appUrl: app, serverUrl: server };
}

const deployed = resolveDeployedUrls();
const appUrl = deployed.appUrl;
const serverUrl = deployed.serverUrl;
const cursorHosted = Boolean(process.env.CURSOR_APP_ID?.trim() || process.env.TRIBE_HOSTED === '1');

/** `hermes` CLI: env override, else monorepo install (Cloud Agent), else PATH. */
function resolveHermesBin(): string {
  const fromEnv = process.env.HERMES_BIN?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const bundled = new URL('../../node_modules/.bin/hermes', import.meta.url).pathname;
  if (fs.existsSync(bundled)) return bundled;
  return fromEnv || 'hermes';
}

export const env = {
  port: Number(process.env.PORT ?? 8787),
  /**
   * Interface to listen on. Unset = this machine only (127.0.0.1) while APP_URL is a local address,
   * so a development server is not offered to the whole network; otherwise every interface (what an
   * Orgo public URL needs). HOST, when set, always wins.
   */
  host: process.env.HOST || (isLoopbackUrl(appUrl) ? '127.0.0.1' : undefined),
  appUrl,
  /** Public URL of this server, used for OAuth callbacks. */
  serverUrl,
  /** Cursor Live App / Grok Build hosted runtime (secrets from Apps dashboard, no .env file). */
  cursorHosted,
  /** The app is only reachable at a local address (development). Some conveniences are limited to this. */
  localOnly: isLoopbackUrl(appUrl),
  xaiKey: (() => {
    const k = process.env.XAI_API_KEY?.trim();
    if (k) return k;
    if (cursorHosted) {
      console.warn('[env] XAI_API_KEY unset in Cursor hosting — x_search and xAI voice/STT are off until the secret is added.');
      return '';
    }
    return req('XAI_API_KEY');
  })(),
  xaiModel: process.env.XAI_MODEL ?? 'grok-4.7',
  composioKey: req('COMPOSIO_API_KEY'),
  orgoKey: secret('ORGO_API_KEY'),
  sessionSecret: sessionSecret(),
  /** Email-only sign-in for testing. Honoured only when APP_URL is a local address (see routes.ts). */
  devLogin: process.env.DEV_LOGIN === '1' && isLoopbackUrl(appUrl),
  dbPath: process.env.DB_PATH ?? (cursorHosted ? '/tmp/tribe.db' : defaultDbPath()),

  // ---- Hermes engine ----
  /** The `hermes` CLI used to start a gateway for each extra bot. */
  hermesBin: resolveHermesBin(),
  /** The primary bot's Hermes home and API server (an agent that already runs; never restarted by us). */
  hermesHome,
  hermesUrl: (process.env.HERMES_URL ?? 'http://127.0.0.1:8642').replace(/\/+$/, ''),
  hermesKey: process.env.HERMES_KEY ?? '',
  /** Where each extra bot's own Hermes home lives. Must be outside ~/.hermes so it is a separate tenant. */
  enginesDir: process.env.ENGINES_DIR ?? (cursorHosted ? '/tmp/tribe-engines' : new URL('../../data/engines', import.meta.url).pathname),
  enginePortBase: Number(process.env.ENGINE_PORT_BASE ?? 8650),
  /** URL the Hermes gateways use to reach this server's MCP endpoint. */
  mcpBaseUrl: (process.env.MCP_BASE_URL ?? (isLoopbackUrl(serverUrl) ? `http://127.0.0.1:${process.env.PORT ?? 8787}` : serverUrl)).replace(/\/+$/, ''),
  /** Extra MCP servers every managed bot gets, as a JSON object of Hermes `mcp_servers` entries (e.g. X's XMCP). */
  extraMcpServers: process.env.EXTRA_MCP_SERVERS ?? '',
  primaryBotName: process.env.PRIMARY_BOT_NAME ?? 'Doug',
  primaryBotLabel: process.env.PRIMARY_BOT_LABEL ?? 'Chief of Staff',
  /** When set, every managed Hermes home is pinned to this provider + model (e.g. OpenRouter solar-mini). */
  hermesDefaultProvider: (process.env.HERMES_DEFAULT_PROVIDER ?? '').trim(),
  hermesDefaultModel: (process.env.HERMES_DEFAULT_MODEL ?? '').trim(),

  // ---- Runway Dev (speech + optional Hermes MCP) ----
  runwayApiSecret: (process.env.RUNWAYML_API_SECRET ?? process.env.RUNWAY_API_KEY ?? '').trim(),
  /** TTS model: eleven_v4 (accurate), eleven_v4_turbo, eleven_v3, seed_audio */
  runwayTtsModel: (process.env.RUNWAY_TTS_MODEL ?? 'eleven_v4').trim(),
  runwayTtsPreset: (process.env.RUNWAY_TTS_PRESET ?? 'Maya').trim(),
  /** When true, enables useSpeakerBoost on Eleven models (clearer, slightly higher latency). */
  runwayTtsSpeakerBoost: process.env.RUNWAY_TTS_SPEAKER_BOOST !== '0',
  runwayDevMcpUrl: (process.env.RUNWAY_DEV_MCP_URL ?? 'https://dev.runwayml.com/mcp').trim(),
  /** runway | xai — Tribe voice preview / office replies when Runway key is set */
  voiceTtsProvider: (process.env.TRIBE_VOICE_TTS_PROVIDER ?? 'runway').trim().toLowerCase(),
  /** Voice calls: runway (Hermes + Runway TTS) or xai (Grok realtime). Default runway when Runway key is set. */
  voiceCallProvider: (process.env.TRIBE_VOICE_CALL_PROVIDER ?? '').trim().toLowerCase(),

  // ---- computers (Orgo) ----
  /** Primary Orgo computer (chief-of-staff screen + shared fallback when per-role ids are unset). */
  orgoComputerId: process.env.ORGO_COMPUTER_ID ?? '',
  /** Optional dedicated Orgo computer per desk agent; unset roles share ORGO_COMPUTER_ID (one screen each). */
  orgoComputerResearcher: (process.env.ORGO_COMPUTER_RESEARCHER ?? '').trim(),
  orgoComputerScout: (process.env.ORGO_COMPUTER_SCOUT ?? '').trim(),
  orgoComputerCfo: (process.env.ORGO_COMPUTER_CFO ?? '').trim(),
  /** This server runs on that computer, so shell commands run locally instead of through Orgo's API. */
  localBox: process.env.TRIBE_LOCAL === '1' || process.env.HQ_LOCAL === '1',
  /**
   * DevTools URL of a Chrome that already runs on the default screen and belongs to the primary bot
   * (e.g. http://127.0.0.1:9333). When set, we never start or stop that screen's Chrome ourselves.
   */
  primaryCdpUrl: process.env.PRIMARY_CDP_URL ?? '',
  /** Bots that can each have a screen (Orgo allows four screens on one Linux computer). */
  maxBots: Number(process.env.MAX_BOTS ?? 4),
  /**
   * Comma-separated emails allowed to sign in. Empty = anyone, but only while APP_URL is a local
   * address; on a public URL an empty list lets nobody in, and a session whose address is not on
   * the list stops working (see routes.ts maySignIn, lib/auth.ts userFromToken).
   */
  allowedEmails: (process.env.ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  /** Public demo: any email may sign in (Google or open email join). */
  openSignIn: process.env.TRIBE_OPEN_SIGNIN === '1',
  /** Optional shared code for judge/demo sign-in on Cursor hosted apps (Apps secret). */
  judgeCode: (process.env.TRIBE_JUDGE_CODE ?? '').trim(),
  /**
   * The account of whoever runs the computer. Only its bots may be bound to the agent that already
   * lives there (the primary engine: that agent's memory, its messaging, the main screen). Unset =
   * any account while APP_URL is a local address (development), no account on a public URL (see
   * engine.ts mayUsePrimary).
   */
  ownerEmail: (process.env.OWNER_EMAIL ?? '').trim().toLowerCase(),
};

/** Orgo computer id for a desk role, or empty to use the shared ORGO_COMPUTER_ID. */
export function orgoComputerForDeskRole(role: string): string {
  const m: Record<string, string> = {
    researcher: env.orgoComputerResearcher,
    scout: env.orgoComputerScout,
    cfo: env.orgoComputerCfo,
  };
  return m[role] ?? '';
}

if (process.env.DEV_LOGIN === '1' && !env.devLogin && !env.cursorHosted) {
  console.warn('[env] DEV_LOGIN=1 is ignored because APP_URL is not a local address. Use scripts/sign-in-link.sh instead.');
}
if (env.cursorHosted) {
  console.log(`[env] Cursor hosted mode appUrl=${env.appUrl} mcpBaseUrl=${env.mcpBaseUrl}`);
}
if (!env.localOnly && !env.allowedEmails.length && !env.openSignIn) {
  console.warn('[env] ALLOWED_EMAILS is empty and APP_URL is public: nobody can sign in unless TRIBE_OPEN_SIGNIN=1. Set ALLOWED_EMAILS or open sign-in to let people in.');
}
export function voiceCallUsesRunway(): boolean {
  if (env.voiceCallProvider === 'xai') return false;
  if (env.voiceCallProvider === 'runway') return Boolean(env.runwayApiSecret);
  return Boolean(env.runwayApiSecret);
}

if (!env.localOnly && !env.ownerEmail) {
  console.warn("[env] OWNER_EMAIL is not set and APP_URL is public: no new bot is bound to the computer's own agent, each gets an agent of its own. Set OWNER_EMAIL to the account that should have it.");
}
