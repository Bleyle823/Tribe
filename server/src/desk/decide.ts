import crypto from 'node:crypto';
import { desk } from './config.js';
import { adaptiveAmount } from './adaptive.js';
import { payInferenceFromResearcher } from './inferenceSpend.js';
import { buy, SpendRefused } from './x402.js';
import { scoutBook, type DeskSide } from './scout.js';
import { ensureRails, logDecision, scheduleStake, stake } from './hedera.js';
import { insertDecision, setPose, type DecisionRow } from './store.js';

export type Headline = { headline: string; supports: 'YES' | 'NO' };

const FIXTURE: Headline = {
  headline: 'HBAR holds the strike into the close',
  supports: 'YES',
};

export async function readHeadline(userId?: string): Promise<Headline> {
  const amount = await adaptiveAmount(desk.headlineAmount, 'cfo');
  try {
    const headline = await buy({
      agent: 'cfo',
      vendor: 'headline',
      url: `${desk.publicBase}/api/x402/headline`,
      amount,
      reason: 'subcontract headline for the pinned market',
      payeeRole: 'researcher',
      userId,
      fulfill: () => FIXTURE,
    });
    await payInferenceFromResearcher({ ref: `headline-${amount}`, userId });
    return headline;
  } catch (e) {
    // One headline payment covers later decisions in this process. A direct buy() of the same ref still throws.
    if (e instanceof SpendRefused && e.message.includes('already signed')) return FIXTURE;
    throw e;
  }
}

export async function oraclePrice(): Promise<{ price: string; source: string }> {
  try {
    const res = await fetch('https://min-api.cryptocompare.com/data/price?fsym=HBAR&tsyms=USD');
    if (!res.ok) throw new Error('price unavailable');
    const body = await res.json() as { USD?: number };
    if (!body.USD) throw new Error('no usd');
    return { price: String(body.USD), source: 'cryptocompare HBAR/USD' };
  } catch {
    return { price: 'unavailable', source: 'none' };
  }
}

export type Scenario = 'agree' | 'disagree' | 'overcap';

/** Researcher side, scout side, then stake, schedule, or hold. The model does not choose the size. */
export async function decide(scenario: Scenario = 'agree', userId?: string): Promise<DecisionRow> {
  await ensureRails();
  setPose('researcher', 'reading', 'paying for the headline');
  setPose('scout', 'comparing', 'reading the leaderboard');
  setPose('cfo', 'idle', 'waiting');

  const headline = await readHeadline(userId);
  const researchSide = headline.supports;
  const book: DeskSide = scenario === 'disagree'
    ? await scoutBook('NO')
    : await scoutBook(desk.conditionId ? undefined : 'YES');
  const price = await oraclePrice();
  setPose('researcher', 'idle', researchSide);
  setPose('scout', 'idle', book.side);

  const amount = scenario === 'overcap' ? desk.capTinybar + 1 : desk.stakeTinybar;
  const agree = book.side !== 'thin' && book.side === researchSide;
  let action: DecisionRow['action'] = 'hold';
  let stakeSide: 'YES' | 'NO' | null = null;
  let txId: string | null = null;
  let reason: string;

  if (!agree) {
    reason = book.side === 'thin'
      ? 'Too few of the top traders have a position on the pinned market.'
      : `The brief says ${researchSide} and the top traders say ${book.side}.`;
    setPose('cfo', 'holding', 'holding');
  } else if (amount > desk.capTinybar) {
    action = 'scheduled';
    stakeSide = researchSide;
    reason = `Both say ${researchSide}, and ${amount} tinybar is over the cap. Waiting for the owner.`;
    setPose('cfo', 'holding', 'waiting for a signature');
    const scheduled = await scheduleStake(researchSide, amount);
    txId = scheduled.id;
  } else {
    action = 'stake';
    stakeSide = researchSide;
    reason = `The brief and the top traders both say ${researchSide}. Price ${price.price} (${price.source}).`;
    setPose('cfo', 'staking', `staking ${researchSide}`);
    const sent = await stake(researchSide, amount);
    txId = sent.id;
  }

  const hcs = await logDecision({
    headline: headline.headline,
    researchSide,
    scoutSide: book.side,
    scoutCount: book.count,
    oraclePrice: price.price,
    oracleSource: price.source,
    action,
    stakeSide,
    amount: String(amount),
    txId,
    reason,
  });

  const row: DecisionRow = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    headline: headline.headline,
    researchSide,
    scoutSide: book.side,
    scoutCount: book.count,
    oraclePrice: price.price,
    oracleSource: price.source,
    action,
    stakeSide,
    amount: String(amount),
    txId,
    hcsId: hcs.id,
    reason,
    dry: desk.dry || hcs.dry,
  };
  insertDecision(row);
  if (action !== 'stake') setPose('cfo', 'holding', action === 'scheduled' ? 'waiting for a signature' : 'holding');
  return row;
}
