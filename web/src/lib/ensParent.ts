let cachedParent: string | null = null;

/** ENS_PARENT from the API (defaults to tribe.eth until loaded). */
export function ensParentFallback() {
  return cachedParent ?? 'tribe.eth';
}

export async function loadEnsParent(): Promise<string> {
  if (cachedParent) return cachedParent;
  try {
    const res = await fetch('/api/health');
    const data = (await res.json()) as { ensParent?: string };
    cachedParent = (data.ensParent ?? 'tribe.eth').toLowerCase();
  } catch {
    cachedParent = 'tribe.eth';
  }
  return cachedParent;
}