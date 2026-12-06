/** Sepolia ENS app deep link for a full name. */
export function ensSepoliaUrl(fullName: string) {
  const name = fullName.trim().toLowerCase();
  if (!name) return 'https://sepolia.app/';
  return `https://sepolia.app/ens/name/${encodeURIComponent(name)}`;
}