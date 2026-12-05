/** Polymarket read API — aligned with polymarket-mcp tools (Gamma + data-api). */

const GAMMA = 'https://gamma-api.polymarket.com';

export async function listMarkets(opts: { status?: string; limit?: number; offset?: number }) {
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const offset = Math.max(opts.offset ?? 0, 0);
  const closed = opts.status === 'resolved' ? 'true' : 'false';
  const res = await fetch(`${GAMMA}/markets?closed=${closed}&limit=${limit}&offset=${offset}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Polymarket list failed (${res.status})`);
  const rows = (await res.json()) as Record<string, unknown>[];
  return rows.map((m) => ({
    conditionId: String(m.conditionId ?? m.condition_id ?? ''),
    slug: m.slug,
    question: m.question,
    active: m.active,
    closed: m.closed,
    volume: m.volume,
    endDate: m.endDate ?? m.end_date_iso,
  }));
}

export async function marketById(marketId: string) {
  const slug = marketId.trim();
  const tryUrls = [
    `${GAMMA}/markets/${encodeURIComponent(slug)}`,
    `${GAMMA}/markets?slug=${encodeURIComponent(slug)}`,
  ];
  for (const url of tryUrls) {
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) continue;
    const body = await res.json();
    if (Array.isArray(body) && body[0]) return body[0];
    if (body && typeof body === 'object') return body;
  }
  throw new Error(`Market not found: ${marketId}`);
}

export async function marketPrices(marketId: string) {
  const m = (await marketById(marketId)) as Record<string, unknown>;
  const outcomes = (m.outcomes as string) ?? '[]';
  const prices = (m.outcomePrices as string) ?? '[]';
  let outcomeList: string[] = [];
  let priceList: string[] = [];
  try {
    outcomeList = JSON.parse(outcomes);
    priceList = JSON.parse(prices);
  } catch {
  // gamma returns stringified arrays
  }
  return {
    question: m.question,
    conditionId: m.conditionId ?? m.condition_id,
    prices: outcomeList.map((label, i) => ({
      outcome: label,
      price: priceList[i] ?? null,
      probability: priceList[i] ? `${(Number(priceList[i]) * 100).toFixed(1)}%` : null,
    })),
  };
}

export async function marketHistory(marketId: string, timeframe: string) {
  const m = (await marketById(marketId)) as Record<string, unknown>;
  const tokenId = (m.clobTokenIds as string) ?? '';
  const ids: string[] = [];
  try {
    ids.push(...JSON.parse(tokenId));
  } catch {
  // optional
  }
  if (!ids[0]) {
    return { question: m.question, timeframe, points: [] as { t: string; p: string }[] };
  }
  const interval = timeframe === '1d' ? '1h' : timeframe === '30d' ? '1d' : '6h';
  const res = await fetch(
    `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(ids[0])}&interval=${interval}&fidelity=60`,
    { signal: AbortSignal.timeout(12_000) },
  );
  if (!res.ok) return { question: m.question, timeframe, points: [] };
  const body = (await res.json()) as { history?: { t: number; p: number }[] };
  const points = (body.history ?? []).slice(-40).map((h) => ({ t: new Date(h.t * 1000).toISOString(), p: String(h.p) }));
  return { question: m.question, timeframe, points };
}