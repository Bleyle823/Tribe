import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

/** Minimal .env loader for CLI scripts (does not override existing process.env). */
export function loadDotenv(file = path.join(process.cwd(), '../.env')) {
  const resolved = path.resolve(file);
  if (!existsSync(resolved)) return;
  for (const line of readFileSync(resolved, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 1) continue;
    const key = t.slice(0, i).trim();
    let val = t.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}