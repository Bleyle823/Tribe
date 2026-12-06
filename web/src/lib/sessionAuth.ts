const KEY = 'tribe_session_token';

export function getSessionToken(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string) {
  try {
    sessionStorage.setItem(KEY, token);
  } catch {
    /* private mode / blocked storage */
  }
}

export function clearSessionToken() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Headers for credentialed API calls when cookies are blocked (e.g. embedded preview). */
export function sessionAuthHeaders(): Record<string, string> {
  const t = getSessionToken();
  if (!t) return {};
  return { Authorization: `Bearer ${t}` };
}

export function eventsUrl(): string {
  const t = getSessionToken();
  return t ? `/api/events?session=${encodeURIComponent(t)}` : '/api/events';
}

export function screenWebSocketUrl(botId: string, mode: 'watch' | 'control'): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const t = getSessionToken();
  const q = new URLSearchParams({ mode });
  if (t) q.set('session', t);
  return `${proto}://${location.host}/api/bots/${botId}/screen?${q}`;
}