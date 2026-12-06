import type { Context, MiddlewareHandler } from 'hono';
import crypto from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { env } from '../env.js';
import { db, now } from '../db.js';
import { token } from './ids.js';
import type { User } from '../types.js';

const COOKIE = 'tribe_session';
/** Older cookie names; still read so existing sign-ins keep working. */
const LEGACY_COOKIES = ['bothq_session', 'grokbot_session'] as const;
const TTL_MS = 30 * 24 * 3600 * 1000;

export type AuthVars = { Variables: { user: User } };

function sessionCookieSecure(c: Context): boolean {
  if (env.appUrl.startsWith('https:')) return true;
  // HTTPS previews (e.g. Cursor) still hit the API over loopback via Vite; browsers drop non-Secure cookies on https:// pages.
  if (c.req.header('x-tribe-https') === '1') return true;
  const host = (c.req.header('host') ?? '').toLowerCase();
  return host.includes('.cursorvm.com') || host.includes('.cursor.com') || host.includes('.cvm.dev') || host.includes('.grok.bot');
}

/** `owner`: the session was made with the owner key (or a sign-in link made with it), see userFromToken. */
export function createSession(c: Context, userId: string, opts: { owner?: boolean } = {}): string {
  const t = token();
  db.prepare('INSERT INTO auth_sessions(token,user_id,created_at,expires_at,owner) VALUES (?,?,?,?,?)').run(t, userId, now(), now() + TTL_MS, opts.owner ? 1 : 0);
  const secure = sessionCookieSecure(c);
  setCookie(c, COOKIE, t, {
    httpOnly: true,
    sameSite: secure ? 'None' : 'Lax',
    secure,
    path: '/',
    maxAge: TTL_MS / 1000,
  });
  return t;
}

function sessionTokenFromCookieHeader(cookieHeader: string | undefined): string | undefined {
  const parts = cookieHeader?.split(/;\s*/) ?? [];
  for (const name of [COOKIE, ...LEGACY_COOKIES]) {
    const m = parts.find((p) => p.startsWith(`${name}=`));
    if (m) return decodeURIComponent(m.slice(name.length + 1));
  }
  return undefined;
}

/** Session token from cookie, bearer header, `X-Tribe-Session`, or `?session=` (SSE / WebSocket when cookies are blocked). */
export function sessionTokenFromParts(parts: {
  cookieHeader?: string;
  authorization?: string;
  tribeSessionHeader?: string;
  querySession?: string;
}): string | undefined {
  const fromCookie = sessionTokenFromCookieHeader(parts.cookieHeader);
  if (fromCookie) return fromCookie;
  const auth = parts.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice('Bearer '.length).trim();
  if (parts.tribeSessionHeader?.trim()) return parts.tribeSessionHeader.trim();
  if (parts.querySession?.trim()) return parts.querySession.trim();
  return undefined;
}

export function sessionTokenFromRequest(c: Context): string | undefined {
  return sessionTokenFromParts({
    cookieHeader: c.req.header('cookie'),
    authorization: c.req.header('authorization'),
    tribeSessionHeader: c.req.header('x-tribe-session'),
    querySession: c.req.query('session'),
  });
}

export function userFromRequest(c: Context): User | null {
  return userFromToken(sessionTokenFromRequest(c));
}

export function destroySession(c: Context) {
  const t = sessionTokenFromRequest(c);
  if (t) db.prepare('DELETE FROM auth_sessions WHERE token=?').run(t);
  for (const name of [COOKIE, ...LEGACY_COOKIES]) {
    if (getCookie(c, name) !== undefined) deleteCookie(c, name, { path: '/' });
  }
}

/**
 * The user a session token stands for. On a public URL the allowlist is asked on every request, not
 * only at sign-in: an account made while the instance was open, or since taken off ALLOWED_EMAILS,
 * is signed out even though its cookie is still good. A session made with the owner key is kept:
 * whoever runs the server let that browser in on purpose, whatever the list says.
 */
export function userFromToken(t: string | undefined): User | null {
  if (!t) return null;
  const r = db
    .prepare('SELECT u.*, s.owner AS session_owner FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?')
    .get(t, now()) as any;
  if (!r) return null;
  if (!env.localOnly && !r.session_owner && !env.openSignIn && !env.allowedEmails.includes(String(r.email).toLowerCase())) return null;
  return { id: r.id, email: r.email, name: r.name, avatarUrl: r.avatar_url };
}

export function userFromCookieHeader(cookieHeader: string | undefined): User | null {
  return userFromToken(sessionTokenFromCookieHeader(cookieHeader));
}

export const requireUser: MiddlewareHandler<AuthVars> = async (c, next) => {
  const u = userFromRequest(c);
  if (!u) return c.json({ error: 'unauthenticated' }, 401);
  c.set('user', u);
  await next();
};

const originOf = (u: string) => { try { return new URL(u).origin; } catch { return null; } };
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'] as const;

/** Local dev is often opened as localhost or 127.0.0.1; treat them as the same app origin for CSRF / screen sockets. */
function appOriginVariants(url: string): string[] {
  const o = originOf(url);
  if (!o) return [];
  try {
    const u = new URL(o);
    if (!LOOPBACK_HOSTS.includes(u.hostname as (typeof LOOPBACK_HOSTS)[number])) return [o];
    const port = u.port ? `:${u.port}` : '';
    return LOOPBACK_HOSTS.map((h) => `${u.protocol}//${h}${port}`);
  } catch {
    return [o];
  }
}

/** Origins the web app is served from: APP_URL, and SERVER_URL when the server serves the built app itself. */
const appOrigins = new Set([env.appUrl, env.serverUrl].flatMap(appOriginVariants));

/** Cloud / IDE previews (Cursor) often embed the app in a parent frame, so fetches are `cross-site` but Origin is still the preview host. */
export function isTrustedPreviewOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return isTrustedPreviewHostname(host);
  } catch {
    return false;
  }
}

function isTrustedPreviewHostname(host: string): boolean {
  return (
    host.endsWith('.cursorvm.com')
    || host === 'cursorvm.com'
    || host.endsWith('.cursor.com')
    || host === 'cursor.com'
    || host.endsWith('.agent.cvm.dev')
    || host.endsWith('.cvm.dev')
    || host.endsWith('.apps.grok.bot')
    || host.endsWith('.grok.bot')
  );
}

/** Cursor port-forward previews put the app on a `*.cursorvm.com` Host even when Origin is missing on the socket. */
export function isTrustedPreviewHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  return isTrustedPreviewHostname(hostHeader.split(':')[0].toLowerCase());
}

/** Browser may open the bot screen socket (VNC relay). */
export function mayOpenScreenSocket(origin: string | undefined, fetchSite: string | undefined, host: string | undefined): boolean {
  return isSameOriginRequest(origin, fetchSite) || isTrustedPreviewHost(host);
}

/**
 * Whether a request may act with the user's cookie. Browsers say where a request comes from
 * (Sec-Fetch-Site, Origin); anything from another site is refused, so a page elsewhere (including
 * another app under the same parent domain) cannot post to the API or open the screen socket as
 * the signed-in user. Requests without those headers come from scripts, not browsers, and carry no
 * ambient cookie.
 */
export function isSameOriginRequest(origin: string | undefined, fetchSite: string | undefined): boolean {
  if (fetchSite === 'same-origin' || fetchSite === 'none') return true;
  if (isTrustedPreviewOrigin(origin)) return true;
  if (origin && appOrigins.has(origin)) return true;
  if (fetchSite) return false;
  if (origin) return appOrigins.has(origin);
  return true;
}

/** Refuses cross-site requests that could change something (anything but GET/HEAD/OPTIONS). */
export const sameOriginWrites: MiddlewareHandler = async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !isSameOriginRequest(c.req.header('origin'), c.req.header('sec-fetch-site'))) {
    return c.json({ error: 'cross-site request refused' }, 403);
  }
  await next();
};

/** A socket peer on this machine (127.0.0.0/8, ::1, or an IPv4-mapped loopback). */
export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.replace(/^::ffff:/i, '');
  return a === '::1' || /^127\.\d+\.\d+\.\d+$/.test(a);
}

/** The socket peer of a request, with an IPv4-mapped address in its plain form. */
export function peerAddress(c: Context): string {
  return (getConnInfo(c).remote.address ?? 'unknown').replace(/^::ffff:/i, '');
}

/**
 * A small in-memory limit on how often something may happen per key, here per socket peer address:
 * at most `max` times in any `windowMs`. It lives in this process (a restart forgets it) and holds
 * a few timestamps per address.
 *
 * The peer address is used, never a forwarding header, which the caller could write. So behind a
 * proxy that connects from one address (a public URL forwarder) all visitors share one count and
 * the limit is a limit for everyone together: it still caps what abuse can cost, at the price that
 * a flood from one visitor can use up the allowance of the others until the window has passed.
 */
export function rateLimit(max: number, windowMs: number) {
  const seen = new Map<string, number[]>();
  const recent = (key: string) => (seen.get(key) ?? []).filter((t) => t > now() - windowMs);
  return {
    /** Whether `key` has used up its allowance (nothing is counted). */
    full: (key: string) => recent(key).length >= max,
    /** Count one more for `key`. */
    count(key: string) {
      // Addresses that have gone quiet are dropped now and then, so the map cannot grow without end.
      if (seen.size > 5000) for (const k of seen.keys()) if (!recent(k).length) seen.delete(k);
      seen.set(key, [...recent(key), now()]);
    },
    /** Seconds until `key` may try again (for Retry-After). */
    retryAfter: (key: string) => Math.max(1, Math.ceil(((recent(key)[0] ?? now()) + windowMs - now()) / 1000)),
  };
}

/** Headers a proxy adds when it passes a request on. A program calling from this machine sends none of them. */
const FORWARDING_HEADERS = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via'];

/**
 * Whether a request was made on this machine and not passed on from elsewhere: the socket peer is a
 * loopback address and no forwarding header is present. For the endpoints only local programs use
 * (owner sign-in, the agents' /mcp). The headers matter because a proxy on this machine (a public
 * URL forwarder, a tunnel) connects from loopback as well. One that adds none of these headers
 * cannot be told from a local caller, which is why those endpoints still ask for their key. Sending
 * such a header oneself only gets a caller refused, never let in.
 */
export function isLocalRequest(c: Context): boolean {
  if (FORWARDING_HEADERS.some((h) => c.req.header(h) !== undefined)) return false;
  return isLoopbackAddress(peerAddress(c));
}

/**
 * Dev email sign-in: same machine, or a browser on a trusted IDE preview origin (Cursor port forward).
 * Still requires DEV_LOGIN=1 and the usual allowlist in findOrCreateUser.
 */
export function canDevLogin(c: Context): boolean {
  if (process.env.DEV_LOGIN !== '1') return false;
  // Public APP_URL: env.devLogin is false — dev route stays off even when DEV_LOGIN=1 in config.
  if (!env.devLogin) return false;
  if (isLocalRequest(c)) return true;
  if (isTrustedPreviewHost(c.req.header('host'))) return true;
  return isSameOriginRequest(c.req.header('origin'), c.req.header('sec-fetch-site'));
}

/**
 * Key for signing in from the machine the server runs on (POST /api/auth/owner). It is derived from
 * SESSION_SECRET, so only someone who can read the server's .env can make it:
 *   printf 'owner-login' | openssl dgst -sha256 -hmac "$SESSION_SECRET" -r | cut -d' ' -f1
 */
export function isOwnerKey(given: string): boolean {
  const want = crypto.createHmac('sha256', env.sessionSecret).update('owner-login').digest();
  const got = Buffer.from(given, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Shared judge/demo code for Cursor hosted runtimes (TRIBE_JUDGE_CODE). */
export function isJudgeCode(given: string): boolean {
  const secret = env.judgeCode;
  if (!secret) return false;
  const want = Buffer.from(secret, 'utf8');
  const got = Buffer.from(String(given ?? ''), 'utf8');
  if (want.length !== got.length) return false;
  return crypto.timingSafeEqual(want, got);
}
