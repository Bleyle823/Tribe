/** Sepolia ENS app — not `sepolia.app` (NXDOMAIN). */
export const ENS_SEPOLIA_EXPLORER = 'https://sepolia.app.ens.domains';

export function ensSepoliaExplorerUrl(name: string): string {
  const norm = name.trim().toLowerCase().replace(/\.$/, '');
  if (!norm) return ENS_SEPOLIA_EXPLORER;
  return `${ENS_SEPOLIA_EXPLORER}/${encodeURIComponent(norm)}`;
}