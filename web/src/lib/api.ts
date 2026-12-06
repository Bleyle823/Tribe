import type { Bot, BotIntegration, ComputerState, LiveState, Routine, Row, Toolkit, User } from '@shared/types';
import { clearSessionToken, sessionAuthHeaders, setSessionToken } from './sessionAuth';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const DEFAULT_FETCH_MS = 12_000;

async function req<T>(method: string, path: string, body?: unknown, timeoutMs = DEFAULT_FETCH_MS): Promise<T> {
  const headers: Record<string, string> = { ...sessionAuthHeaders() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: Object.keys(headers).length ? headers : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* not json */ }
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export interface AppsResponse { apps: Toolkit[]; connected: string[]; categories: string[]; total: number }

export interface RoomMember { id: string; name: string; label: string; avatarShape: string; avatarColor: string }

export const api = {
  me: () => req<{ user: User | null; devLogin: boolean; googleLogin: boolean; openEmailSignIn?: boolean; judgeSignIn?: boolean }>('GET', '/auth/me'),
  /** Cookie session → token for WebSocket/SSE when third-party cookies are blocked in a preview. */
  syncSession: () => req<{ sessionToken: string }>('POST', '/auth/session-sync'),
  devLogin: async (email: string, name?: string) => {
    const res = await req<{ ok: true; sessionToken?: string }>('POST', '/auth/dev', { email, name });
    if (res.sessionToken) setSessionToken(res.sessionToken);
    return res;
  },
  joinWithEmail: async (email: string, name?: string) => {
    const res = await req<{ ok: true; sessionToken?: string }>('POST', '/auth/join', { email, name });
    if (res.sessionToken) setSessionToken(res.sessionToken);
    return res;
  },
  judgeLogin: async (code: string, email: string, name?: string) => {
    const res = await req<{ ok: true; sessionToken?: string }>('POST', '/auth/judge', { code, email, name });
    if (res.sessionToken) setSessionToken(res.sessionToken);
    return res;
  },
  logout: async () => {
    clearSessionToken();
    return req<{ ok: true }>('POST', '/auth/logout');
  },

  bots: () => req<{ bots: Bot[]; live: LiveState[] }>('GET', '/bots'),
  createBot: (b: Pick<Bot, 'name' | 'avatarShape' | 'avatarColor' | 'mode'> & Partial<Pick<Bot, 'ensSubname' | 'hederaAccount' | 'deskRole'>>) => req<{ bot: Bot }>('POST', '/bots', b),
  markRead: (id: string) => req<{ ok: true }>('POST', `/bots/${id}/read`),
  rows: (id: string) => req<{ generation: number; rows: Row[] }>('GET', `/bots/${id}/rows`),
  send: (id: string, text: string) => req<{ row: Row }>('POST', `/bots/${id}/messages`, { text }),
  interrupt: (id: string) => req<{ ok: true }>('POST', `/bots/${id}/interrupt`),
  fresh: (id: string) => req<{ ok: true }>('POST', `/bots/${id}/fresh`),

  approve: (approvalId: string, decision: 'allow' | 'always' | 'deny') => req<{ ok: true }>('POST', `/approvals/${approvalId}`, { decision }),
  answer: (id: string, seq: number, answer: string) => req<{ ok: true }>('POST', `/bots/${id}/cards/${seq}/answer`, { answer }),
  dismiss: (id: string, seq: number) => req<{ ok: true }>('POST', `/bots/${id}/cards/${seq}/dismiss`),

  integrations: (id: string) => req<{ integrations: BotIntegration[] }>('GET', `/bots/${id}/integrations`),
  routines: (id: string) => req<{ routines: Routine[] }>('GET', `/bots/${id}/routines`),
  setRoutine: (rid: string, enabled: boolean) => req<{ routine: Routine }>('PATCH', `/routines/${rid}`, { enabled }),

  computer: () => req<{ computer: ComputerState }>('GET', '/computer'),
  ensureComputer: () => req<{ computer: ComputerState }>('POST', '/computer/ensure'),

  apps: (search = '', category = '') => req<AppsResponse>('GET', `/apps?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`),
  connect: (slug: string, botId?: string, seq?: number) => req<{ redirectUrl: string }>('POST', `/apps/${slug}/connect`, { botId, seq }),
  disconnect: (slug: string) => req<{ ok: true }>('DELETE', `/apps/${slug}`),

  roomMembers: (id: string) => req<{ members: RoomMember[] }>('GET', `/rooms/${id}/members`),
  setRoomMembers: (id: string, botIds: string[]) => req<{ ok: true; members: string[] }>('PUT', `/rooms/${id}/members`, { botIds }),
  createRoom: (name: string, botIds: string[]) => req<{ id: string }>('POST', '/rooms', { name, botIds }),
};

let connectPopup: Window | null = null;

/** Open a Composio redirect in a centered popup. */
export function openPopup(url: string) {
  const w = 520, h = 680;
  const left = window.screenX + (window.outerWidth - w) / 2;
  const top = window.screenY + (window.outerHeight - h) / 2;
  connectPopup = window.open(url, 'tribe-connect', `width=${w},height=${h},left=${left},top=${top}`);
  return connectPopup;
}

/** The "app connected" note from our OAuth callback page: it must come from the popup we opened or from this app's own origin. */
export function isConnectedMessage(e: MessageEvent): boolean {
  const type = (e.data as { type?: string } | null)?.type;
  if (type !== 'tribe-connected' && type !== 'bothq-connected') return false;
  return e.origin === window.location.origin || (connectPopup !== null && e.source === connectPopup);
}
