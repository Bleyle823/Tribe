/** Per-browser settings in localStorage under `tribe.<name>`. Older keys (`bothq.*`, `grokbot.*`) are still read. */
export function lsGet(name: string): string | null {
  try {
    return localStorage.getItem(`tribe.${name}`)
      ?? localStorage.getItem(`bothq.${name}`)
      ?? localStorage.getItem(`grokbot.${name}`);
  } catch { return null; }
}

export function lsSet(name: string, value: string) {
  try { localStorage.setItem(`tribe.${name}`, value); } catch { /* storage unavailable */ }
}