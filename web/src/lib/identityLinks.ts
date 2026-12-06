/** Prefer Sepolia when the deployment uses ENS_LIVE on testnet (default for hackathon demo). */
export function ensExplorerNameUrl(name: string): string {
  const norm = name.trim().toLowerCase().replace(/\.$/, '');
  if (!norm) return 'https://app.ens.domains/';
  return `https://sepolia.app/ens/name/${encodeURIComponent(norm)}`;
}

export function hashscanAccountUrl(accountId: string): string {
  const id = accountId.trim();
  if (!/^0\.0\.\d+$/.test(id)) return 'https://hashscan.io/testnet';
  return `https://hashscan.io/testnet/account/${id}`;
}

export function absoluteServiceUrl(pathOrUrl: string): string {
  const raw = pathOrUrl.trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = (import.meta.env.VITE_SERVER_URL as string | undefined) || window.location.origin;
  return `${base.replace(/\/$/, '')}${raw.startsWith('/') ? raw : `/${raw}`}`;
}