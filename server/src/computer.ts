import { db, now } from './db.js';
import { env, orgoComputerForDeskRole } from './env.js';
import { hub } from './lib/hub.js';
import { orgo, OrgoError, type OrgoScreen } from './orgo.js';
import { cdpPortFor, dressScreen, resetScreen, undressScreen, type DeskBot } from './desk.js';
import { box } from './box.js';
import { libraryRoot, profilesRoot } from './paths.js';
import type { ComputerState } from './types.js';

/**
 * Orgo computers for the team. By default everyone shares ORGO_COMPUTER_ID (one screen per bot).
 * Set ORGO_COMPUTER_RESEARCHER / _SCOUT / _CFO for a dedicated machine per desk agent (default screen
 * on that host). The primary bot keeps the main computer's default screen when it uses the primary
 * engine. Computers are never created or deleted from here: they are somebody's working machines.
 */

/** Orgo allows this many screens on one Linux computer, the default one included. */
export const MAX_SCREENS = 4;

export interface BotScreen { computerId: string; screenId: string; width?: number; height?: number }

function requireOrgoId(id: string | undefined | null): string {
  const v = (id ?? '').trim();
  if (!v) throw new Error('ORGO_COMPUTER_ID is not set, so there is no computer for the bots to use.');
  return v;
}

function botDeskRole(botId: string): string {
  return ((db.prepare('SELECT desk_role FROM bots WHERE id=?').get(botId) as any)?.desk_role ?? '') as string;
}

const isPrimaryEngine = (botId: string) => (db.prepare('SELECT engine FROM bots WHERE id=?').get(botId) as any)?.engine === 'primary';

/** Default Orgo display (:99) — bound to the primary Hermes agent or the account's chief-of-staff bot. */
function usesDefaultScreen(botId: string): boolean {
  const r = db.prepare('SELECT engine, is_primary FROM bots WHERE id=?').get(botId) as any;
  if (!r) return false;
  return r.engine === 'primary' || !!r.is_primary;
}

/** Orgo host this bot's screen and shell commands should use. */
export function orgoIdForBot(botId: string): string {
  if (isPrimaryEngine(botId)) return requireOrgoId(env.orgoComputerId);
  const role = botDeskRole(botId);
  const dedicated = role && orgoComputerForDeskRole(role);
  if (dedicated) return dedicated;
  return requireOrgoId(env.orgoComputerId);
}

function dedicatedComputer(botId: string): boolean {
  const role = botDeskRole(botId);
  return !!(role && orgoComputerForDeskRole(role));
}

function takenScreenIds(orgoId: string): Set<string> {
  const rows = db.prepare('SELECT screen_id, orgo_id FROM screens').all() as { screen_id: string; orgo_id: string | null }[];
  const fallback = env.orgoComputerId;
  return new Set(rows.filter((r) => (r.orgo_id?.trim() || fallback) === orgoId).map((r) => r.screen_id));
}

function rowFor(userId: string) {
  let r = db.prepare('SELECT * FROM computers WHERE user_id=?').get(userId) as any;
  if (!r) {
    db.prepare("INSERT INTO computers(user_id,orgo_id,status,updated_at) VALUES (?, ?, 'starting', ?)").run(userId, env.orgoComputerId || null, now());
    r = db.prepare('SELECT * FROM computers WHERE user_id=?').get(userId);
  }
  const id = env.orgoComputerId.trim();
  if (id && r.orgo_id !== id) {
    db.prepare('UPDATE computers SET orgo_id=? WHERE user_id=?').run(id, userId);
    r.orgo_id = id;
  }
  if (id && r.error === 'ORGO_COMPUTER_ID is not set.') {
    db.prepare("UPDATE computers SET error=NULL, status='absent', orgo_id=? WHERE user_id=?").run(id, userId);
    r.error = null;
    r.status = 'absent';
  }
  return r;
}

/** On startup: log the configured Orgo computer and clear stale "not set" errors from before .env was filled in. */
export async function initOrgoComputer(): Promise<void> {
  const id = env.orgoComputerId.trim();
  if (!id) {
    console.warn('[computer] ORGO_COMPUTER_ID is unset — Orgo screens and desk commands are disabled.');
    return;
  }
  try {
    const c = await orgo.getComputer(id);
    const status = mapStatus(c.asleep ? 'suspended' : c.status);
    console.log(`[computer] Orgo computer ${id} (${c.name}) — ${c.status}${c.asleep ? ' (asleep)' : ''}`);
    db.prepare(`UPDATE computers SET orgo_id=?, error=NULL, status=? WHERE error=?`).run(id, status, 'ORGO_COMPUTER_ID is not set.');
  } catch (e: any) {
    const msg = e instanceof OrgoError && e.status === 404
      ? `Orgo computer ${id} was not found with ORGO_API_KEY — check ORGO_COMPUTER_ID.`
      : String(e?.message ?? e);
    console.error(`[computer] ${msg}`);
  }
}

function setStatus(userId: string, status: ComputerState['status'], error: string | null = null) {
  rowFor(userId);
  db.prepare('UPDATE computers SET status=?, orgo_id=?, error=?, updated_at=? WHERE user_id=?').run(status, env.orgoComputerId || null, error, now(), userId);
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
}

export function computerState(userId: string): ComputerState {
  const r = rowFor(userId);
  const screens = (db.prepare('SELECT bot_id, screen_id, width, height FROM screens WHERE user_id=?').all(userId) as any[]).map((s) => ({
    botId: s.bot_id as string,
    screenId: s.screen_id as string,
    ...(s.width && s.height ? { width: s.width as number, height: s.height as number } : {}),
  }));
  return { status: r.status, orgoId: env.orgoComputerId || r.orgo_id, error: r.error, screens, maxScreens: Math.min(env.maxBots, MAX_SCREENS) };
}

function mapStatus(s: string): ComputerState['status'] {
  if (s === 'running') return 'running';
  if (s === 'creating') return 'creating';
  if (s === 'suspended') return 'suspended';
  if (s === 'suspending') return 'suspending';
  if (s === 'resuming') return 'resuming';
  if (s === 'frozen' || s === 'stopped') return 'stopped';
  if (s === 'error') return 'error';
  return 'starting';
}

async function waitRunning(id: string, timeoutMs = 240_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const c = await orgo.getComputer(id);
    if (c.status === 'running' && !c.asleep) return;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Timed out waiting for the computer to start');
}

const checkedAt = new Map<string, number>();
const inflight = new Map<string, Promise<string>>();

/** Make sure an Orgo computer is awake. Returns its Orgo id. */
export function ensureComputer(userId: string, orgoId?: string): Promise<string> {
  const id = requireOrgoId(orgoId ?? env.orgoComputerId);
  const last = checkedAt.get(id) ?? 0;
  if (Date.now() - last < 30_000) return Promise.resolve(id);
  const running = inflight.get(id);
  if (running) return running;
  const p = (async () => {
    try {
      const c = await orgo.getComputer(id);
      if (c.status === 'running' && !c.asleep) {
        if (id === env.orgoComputerId && rowFor(userId).status !== 'running') setStatus(userId, 'running');
      } else if (c.status === 'suspended' || c.status === 'suspending' || c.asleep) {
        console.log(`[computer] waking ${id} (was ${c.status})`);
        if (id === env.orgoComputerId) setStatus(userId, 'resuming');
        for (let i = 0; i < 40 && (await orgo.getComputer(id)).status === 'suspending'; i++) await new Promise((res) => setTimeout(res, 3000));
        await orgo.resume(id);
        await waitRunning(id);
        if (id === env.orgoComputerId) setStatus(userId, 'running');
      } else if (c.status === 'frozen' || c.status === 'stopped' || c.status === 'error') {
        if (id === env.orgoComputerId) setStatus(userId, 'starting');
        await orgo.start(id);
        await waitRunning(id);
        if (id === env.orgoComputerId) setStatus(userId, 'running');
      } else {
        if (id === env.orgoComputerId) setStatus(userId, mapStatus(c.status));
        await waitRunning(id);
        if (id === env.orgoComputerId) setStatus(userId, 'running');
      }
      checkedAt.set(id, Date.now());
      return id;
    } catch (e: any) {
      const msg = e instanceof OrgoError && e.status === 404 ? `Orgo computer ${id} was not found with this Orgo key.` : String(e?.message ?? e);
      if (id === env.orgoComputerId) setStatus(userId, 'error', msg);
      throw new Error(msg);
    } finally {
      inflight.delete(id);
    }
  })();
  inflight.set(id, p);
  return p;
}

function deskBot(botId: string): DeskBot | null {
  const b = db.prepare('SELECT id, name, label, avatar_shape, avatar_color FROM bots WHERE id=?').get(botId) as any;
  return b ? { id: b.id, name: b.name, label: b.label ?? '', avatarShape: b.avatar_shape, avatarColor: b.avatar_color } : null;
}

/** The primary bot's own Chrome (when PRIMARY_CDP_URL names one) is never started or stopped by us. */
const managesChrome = (botId: string) => !(isPrimaryEngine(botId) && env.primaryCdpUrl);

const verified = new Map<string, number>();
const leasing = new Map<string, Promise<BotScreen>>();
const dressing = new Map<string, Promise<void>>();

function saveSize(botId: string, s: OrgoScreen | undefined) {
  if (s?.width && s?.height) db.prepare('UPDATE screens SET width=?, height=? WHERE bot_id=?').run(s.width, s.height, botId);
}

/** This bot's screen on the shared computer; leases one the first time. */
export function screenFor(userId: string, botId: string): Promise<BotScreen> {
  const running = leasing.get(botId);
  if (running) return running;
  const p = lease(userId, botId).finally(() => leasing.delete(botId));
  leasing.set(botId, p);
  return p;
}

async function lease(userId: string, botId: string): Promise<BotScreen> {
  const id = await ensureComputer(userId, orgoIdForBot(botId));
  const mine = db.prepare('SELECT screen_id, width, height, orgo_id FROM screens WHERE bot_id=?').get(botId) as any;
  if (mine && (mine.orgo_id?.trim() || env.orgoComputerId) === id) {
    const fresh = Date.now() - (verified.get(botId) ?? 0) < 120_000;
    if (fresh || mine.screen_id === 'default') {
      db.prepare('UPDATE screens SET last_used_at=?, orgo_id=? WHERE bot_id=?').run(now(), id, botId);
      return { computerId: id, screenId: mine.screen_id, width: mine.width ?? undefined, height: mine.height ?? undefined };
    }
    try {
      const s = await orgo.getScreen(id, mine.screen_id);
      verified.set(botId, Date.now());
      saveSize(botId, s);
      db.prepare('UPDATE screens SET last_used_at=?, orgo_id=? WHERE bot_id=?').run(now(), id, botId);
      return { computerId: id, screenId: mine.screen_id, width: s?.width ?? mine.width ?? undefined, height: s?.height ?? mine.height ?? undefined };
    } catch {
      // The screen is gone (the computer restarted): lease again below.
      db.prepare('DELETE FROM screens WHERE bot_id=?').run(botId);
      dressing.delete(botId);
    }
  } else if (mine) {
    db.prepare('DELETE FROM screens WHERE bot_id=?').run(botId);
    dressing.delete(botId);
  }

  const taken = takenScreenIds(id);
  const existing = await orgo.listScreens(id);
  let screen: OrgoScreen | undefined;
  const ownHost = dedicatedComputer(botId) || usesDefaultScreen(botId);
  if (ownHost) {
    screen = existing.find((s) => s.id === 'default' || s.default) ?? ({ id: 'default', display: ':99', width: 0, height: 0, default: true } as OrgoScreen);
    screen = { ...screen, id: 'default' };
  } else {
    screen = existing.find((s) => s.id !== 'default' && !s.default && !taken.has(s.id));
    if (!screen) {
      if (existing.length >= MAX_SCREENS) throw new Error(`Every screen on the computer is in use (${MAX_SCREENS} at most). Remove a bot to free one.`);
      screen = await orgo.createScreen(id);
    }
  }
  db.prepare('INSERT OR REPLACE INTO screens(bot_id,user_id,screen_id,last_used_at,width,height,orgo_id) VALUES (?,?,?,?,?,?,?)').run(botId, userId, screen.id, now(), screen.width || null, screen.height || null, id);
  verified.set(botId, Date.now());
  hub.emit(userId, { type: 'computer', state: computerState(userId) });
  return { computerId: id, screenId: screen.id, width: screen.width || undefined, height: screen.height || undefined };
}

/**
 * The bot's screen, dressed as its own computer (wallpaper, dock, its Chrome on its home screen).
 * Dressing happens once per server run per bot, and again when `redress` is set (rename, new colour).
 */
export async function readyScreen(userId: string, botId: string, opts: { redress?: boolean } = {}): Promise<BotScreen> {
  const s = await screenFor(userId, botId);
  if (opts.redress) dressing.delete(botId);
  let d = dressing.get(botId);
  if (!d) {
    const bot = deskBot(botId);
    d = bot
      ? dressScreen(bot, s.screenId, { manageChrome: managesChrome(botId), computerId: s.computerId }).catch((e) => {
          console.warn(`[computer] could not dress ${s.screenId} for ${botId}: ${e?.message ?? e}`);
          dressing.delete(botId);
        })
      : Promise.resolve();
    dressing.set(botId, d);
  }
  await d;
  return s;
}

/** DevTools address of the Chrome on this bot's screen (for Hermes' browser tools). */
export function cdpUrlFor(botId: string, screenId: string): string {
  if (isPrimaryEngine(botId) && env.primaryCdpUrl) return env.primaryCdpUrl;
  return `http://127.0.0.1:${cdpPortFor(screenId)}`;
}

/**
 * Called before a bot starts working: its screen is leased and dressed, and the browser we run for it
 * answers. Without this a bot's first turn finds no browser and goes off to start one of its own.
 */
export async function screenForWork(userId: string, botId: string): Promise<void> {
  if (!env.orgoComputerId) return;
  if (!managesChrome(botId)) {
    // It brings its own browser, so nothing it needs depends on the dressing: don't make it wait.
    void readyScreen(userId, botId).catch((e) => console.warn(`[computer] screen not ready for ${botId}: ${e?.message ?? e}`));
    return;
  }
  const s = await readyScreen(userId, botId);
  if (!env.localBox) return;
  const alive = await fetch(`${cdpUrlFor(botId, s.screenId)}/json/version`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
  if (!alive) await readyScreen(userId, botId, { redress: true });
}

/** Close everything on the bot's screen and bring its browser back to the home screen. Logins stay. */
export async function resetBotScreen(userId: string, botId: string): Promise<void> {
  const s = await screenFor(userId, botId);
  const bot = deskBot(botId);
  if (bot) await resetScreen(bot, s.screenId, { manageChrome: managesChrome(botId), computerId: s.computerId });
}

/** The bot is gone: stop what we ran on its screen and free the screen for the next bot. */
export async function releaseScreen(botId: string): Promise<void> {
  const mine = db.prepare('SELECT screen_id, user_id FROM screens WHERE bot_id=?').get(botId) as any;
  if (!mine) return;
  db.prepare('DELETE FROM screens WHERE bot_id=?').run(botId);
  dressing.delete(botId);
  verified.delete(botId);
  if (mine.screen_id !== 'default') {
    const cid = (mine.orgo_id?.trim() || orgoIdForBot(botId));
    try { await undressScreen(botId, mine.screen_id, { computerId: cid }); } catch (e: any) { console.warn(`[computer] undress failed: ${e?.message ?? e}`); }
  }
  hub.emit(mine.user_id, { type: 'computer', state: computerState(mine.user_id) });
}

/** Open HTTPS URLs in this bot's Chrome on its screen (for DeFi UIs plugins do not cover). */
export async function openBrowserUrls(userId: string, botId: string, urls: string[]): Promise<string[]> {
  if (!env.orgoComputerId && !env.localBox) return [];
  const s = await readyScreen(userId, botId);
  const profile = `${profilesRoot()}/${botId}`;
  const opened: string[] = [];
  for (const raw of urls) {
    const url = raw.trim();
    if (!/^https:\/\//i.test(url)) continue;
    const cmd = `(command -v google-chrome-stable || command -v google-chrome || command -v chromium) | head -1 | xargs -I{} {} --user-data-dir=${box.quote(profile)} --new-tab ${box.quote(url)} >/dev/null 2>&1 &`;
    await box.bash(cmd, 12, s.screenId, s.computerId);
    opened.push(url);
  }
  return opened;
}

/** A deleted bot leaves nothing behind on the computer: its browser profile and its Library folder go. */
export async function forgetBotFiles(botId: string): Promise<void> {
  if (!/^bot_[\w-]+$/.test(botId)) return;
  let cid = env.orgoComputerId;
  try { cid = orgoIdForBot(botId); } catch { /* no orgo configured */ }
  await box.bash(`rm -rf -- ${box.quote(`${profilesRoot()}/${botId}`)} ${box.quote(`${libraryRoot()}/${botId}`)}`, 60, null, cid);
}

/** The shared computer is never suspended from the app (other things live on it). */
export async function suspendComputer(_userId: string, _reason = 'manual'): Promise<void> {}

/** Refresh status and screen sizes from Orgo (cheap; used when the UI opens). */
export async function refreshComputer(userId: string): Promise<ComputerState> {
  if (!env.orgoComputerId) {
    setStatus(userId, 'error', 'ORGO_COMPUTER_ID is not set.');
    return computerState(userId);
  }
  try {
    const c = await orgo.getComputer(env.orgoComputerId);
    const s = mapStatus(c.asleep ? 'suspended' : c.status);
    const r = rowFor(userId);
    if (s !== r.status || r.error) setStatus(userId, s);
    if (s === 'running') {
      const screens = await orgo.listScreens(env.orgoComputerId);
      const byId = new Map(screens.map((x) => [x.default ? 'default' : x.id, x]));
      for (const row of db.prepare('SELECT bot_id, screen_id FROM screens WHERE user_id=?').all(userId) as any[]) saveSize(row.bot_id, byId.get(row.screen_id));
    }
  } catch (e: any) {
    setStatus(userId, 'error', e instanceof OrgoError && e.status === 404 ? 'The computer was not found with this Orgo key.' : String(e?.message ?? e));
  }
  return computerState(userId);
}
