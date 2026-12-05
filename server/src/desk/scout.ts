import { desk } from './config.js';

export type DeskSide = { side: 'YES' | 'NO' | 'thin'; yes: number; no: number; count: number };

type Leader = { user_id?: string; user?: string };
type Position = { outcome?: string; size?: number; current_size?: number; condition_id?: string; conditionId?: string };

/** Majority open size among the week's top PnL traders on the owner's pinned condition. */
export async function scoutBook(override?: 'YES' | 'NO' | 'thin'): Promise<DeskSide> {
  if (override) {
    return override === 'YES'
      ? { side: 'YES', yes: 6, no: 2, count: 8 }
      : override === 'NO'
        ? { side: 'NO', yes: 2, no: 6, count: 8 }
        : { side: 'thin', yes: 0, no: 0, count: 0 };
  }
  if (!desk.conditionId) return { side: 'thin', yes: 0, no: 0, count: 0 };

  const board = await fetch(`https://data-api.polymarket.com/v2/leaderboard?time_period=week&sort_by=PNL&limit=10`);
  if (!board.ok) return { side: 'thin', yes: 0, no: 0, count: 0 };
  const listed = (await board.json()) as { data?: Leader[] } | Leader[];
  const rows = Array.isArray(listed) ? listed : listed.data ?? [];
  let yes = 0;
  let no = 0;
  let count = 0;
  for (const row of rows) {
    const user = row.user_id ?? row.user;
    if (!user) continue;
    const res = await fetch(`https://data-api.polymarket.com/v2/positions?user=${encodeURIComponent(user)}&limit=100&status=OPEN`);
    if (!res.ok) continue;
    const body = (await res.json()) as { data?: Position[] } | Position[];
    const positions = Array.isArray(body) ? body : body.data ?? [];
    let held = false;
    for (const p of positions) {
      const condition = p.condition_id ?? p.conditionId ?? '';
      if (condition !== desk.conditionId) continue;
      const size = Number(p.current_size ?? p.size ?? 0);
      const outcome = (p.outcome ?? '').toUpperCase();
      if (outcome.startsWith('Y')) yes += size;
      else if (outcome.startsWith('N')) no += size;
      else continue;
      held = true;
    }
    if (held) count++;
  }
  if (count < 3 || yes === no) return { side: 'thin', yes, no, count };
  return { side: yes > no ? 'YES' : 'NO', yes, no, count };
}
