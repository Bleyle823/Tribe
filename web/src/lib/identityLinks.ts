/** Sepolia ENS manager (official app host; `sepolia.app` is not a valid DNS name). */
export const ENS_SEPOLIA_EXPLORER = 'https://sepolia.app.ens.domains';

export function ensExplorerNameUrl(name: string): string {
  const norm = name.trim().toLowerCase().replace(/\.$/, '');
  if (!norm) return ENS_SEPOLIA_EXPLORER;
  return `${ENS_SEPOLIA_EXPLORER}/${encodeURIComponent(norm)}`;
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